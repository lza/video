import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { withApiHandler } from "@/server/api";
import { storagePort } from "@/server/storage-runtime";
import { reconcileCompletingUploads } from "@/server/uploads";
import { drainOutboxBatch } from "@/server/outbox-dispatch";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(
  async () => {
    const completing = await reconcileCompletingUploads();
    const outbox = await drainOutboxBatch();
    // Persist expiry in a bounded transaction before claiming cleanup.
    // If the process stops after this commit, the next Sweeper can resume EXPIRED rows.
    await writeSql.begin(async (tx) => {
      const candidates = await tx<{ id: string }[]>`
        SELECT id FROM upload_sessions
        WHERE status = 'ACTIVE' AND expires_at <= now()
        ORDER BY expires_at
        LIMIT 100
        FOR UPDATE SKIP LOCKED
      `;
      if (candidates.length === 0) return;
      const ids = candidates.map((row) => row.id);
      const marked = await tx<{ id: string }[]>`
        UPDATE upload_sessions
        SET status = 'EXPIRED', updated_at = now()
        WHERE id = ANY(${ids}::uuid[]) AND status = 'ACTIVE'
        RETURNING id
      `;
      if (marked.length !== candidates.length) {
        throw new Error("Expired upload state changed during Sweeper marking");
      }
    });
    const selected = await writeSql.begin(async (tx) => {
      const playback = await tx<{ id: string }[]>`
      DELETE FROM playback_tickets WHERE expires_at <= now() RETURNING id
    `;
      const archived = await tx<{ id: string }[]>`
      WITH candidates AS (
        SELECT id, aggregate_id, event_type, payload, created_at
        FROM outbox_events
        WHERE status = 'COMPLETED'
          AND processed_at <= now() - interval '7 days'
        ORDER BY processed_at
        LIMIT 100
        FOR UPDATE SKIP LOCKED
      ),
      copied AS (
        INSERT INTO outbox_history_archive
          (id, aggregate_id, event_type, payload, original_created_at)
        SELECT id, aggregate_id, event_type, payload, created_at
        FROM candidates
        ON CONFLICT (id) DO UPDATE SET archived_at = now()
        RETURNING id
      )
      DELETE FROM outbox_events
      WHERE id IN (SELECT id FROM copied)
      RETURNING id
    `;
      const handoff = await tx<{ id: string }[]>`
      DELETE FROM mobile_handoff_tickets
      WHERE expires_at <= now() AND status IN ('ACTIVE', 'REVOKED', 'CONSUMED')
      RETURNING id
    `;
      const expired = await tx<
        {
          id: string;
          asset_id: string;
          object_key: string;
          provider_upload_id: string;
        }[]
      >`
      SELECT id, asset_id, object_key, provider_upload_id
      FROM upload_sessions
      WHERE status = 'EXPIRED'
         OR (status = 'ABORTING' AND updated_at <= now() - interval '2 minutes')
      ORDER BY expires_at
      LIMIT 100
      FOR UPDATE SKIP LOCKED
    `;
      if (expired.length > 0) {
        const ids = expired.map((row) => row.id);
        const claimed = await tx<{ id: string }[]>`
          UPDATE upload_sessions SET status = 'ABORTING', updated_at = now()
          WHERE id = ANY(${ids}::uuid[]) AND status IN ('EXPIRED', 'ABORTING')
          RETURNING id
        `;
        if (claimed.length !== expired.length) {
          throw new Error(
            "Upload cleanup claim changed during Sweeper selection",
          );
        }
      }
      return {
        playback: playback.length,
        handoff: handoff.length,
        archived: archived.length,
        expired,
      };
    });

    let aborted = 0;
    let cleanupFailed = 0;
    for (const session of selected.expired) {
      try {
        await storagePort.abortMultipart({
          bucketPurpose: "SOURCE",
          objectKey: session.object_key,
          uploadId: session.provider_upload_id,
        });
        await writeSql.begin(async (tx) => {
          const handoffTickets = await tx<{ id: string; status: string }[]>`
            SELECT id, status FROM mobile_handoff_tickets
            WHERE claimed_asset_id = ${session.asset_id}::uuid
            FOR UPDATE
          `;
          const current = await tx<
            { session_status: string; asset_status: string }[]
          >`
            SELECT s.status AS session_status, a.status AS asset_status
            FROM upload_sessions s
            JOIN media_assets a ON a.id = s.asset_id
            WHERE s.id = ${session.id}::uuid
            FOR UPDATE OF s, a
          `;
          if (
            current[0]?.session_status === "ABORTED" &&
            current[0]?.asset_status === "ABORTED" &&
            (handoffTickets.length === 0 ||
              (handoffTickets.length === 1 &&
                handoffTickets[0]?.status === "REVOKED"))
          ) {
            return;
          }
          if (
            handoffTickets.length > 1 ||
            handoffTickets.some((ticket) => ticket.status !== "CLAIMED")
          ) {
            throw new Error(
              "Handoff ticket state changed during Sweeper cleanup",
            );
          }
          const finalizedSession = await tx<{ id: string }[]>`
            UPDATE upload_sessions
            SET status = 'ABORTED', aborted_at = now(), updated_at = now()
            WHERE id = ${session.id}::uuid AND status = 'ABORTING'
            RETURNING id
          `;
          if (finalizedSession.length !== 1) {
            const current = await tx<
              { session_status: string; asset_status: string }[]
            >`
              SELECT s.status AS session_status, a.status AS asset_status
              FROM upload_sessions s
              JOIN media_assets a ON a.id = s.asset_id
              WHERE s.id = ${session.id}::uuid
              FOR UPDATE OF s, a
            `;
            if (
              current[0]?.session_status === "ABORTED" &&
              current[0]?.asset_status === "ABORTED" &&
              (handoffTickets.length === 0 ||
                (handoffTickets.length === 1 &&
                  handoffTickets[0]?.status === "REVOKED"))
            ) {
              return;
            }
            throw new Error(
              "Upload session state changed during Sweeper cleanup",
            );
          }
          const finalizedAsset = await tx<{ id: string }[]>`
            UPDATE media_assets SET status = 'ABORTED', updated_at = now()
            WHERE id = ${session.asset_id}::uuid AND status = 'UPLOADING'
            RETURNING id
          `;
          if (finalizedAsset.length !== 1) {
            throw new Error("Asset state changed during Sweeper cleanup");
          }
          if (handoffTickets.length === 1) {
            const revoked = await tx<{ id: string }[]>`
              UPDATE mobile_handoff_tickets SET status = 'REVOKED'
              WHERE id = ${handoffTickets[0]!.id}::uuid AND status = 'CLAIMED'
              RETURNING id
            `;
            if (revoked.length !== 1) {
              throw new Error(
                "Handoff ticket state changed during Sweeper cleanup",
              );
            }
          }
        });
        aborted += 1;
      } catch {
        cleanupFailed += 1;
      }
    }

    return NextResponse.json(
      {
        playbackTicketsDeleted: selected.playback,
        handoffTicketsDeleted: selected.handoff,
        outboxEventsArchived: selected.archived,
        expiredUploadsFound: selected.expired.length,
        uploadsAborted: aborted,
        cleanupFailed,
        completingUploadsReconciled: completing.completed,
        completingUploadFailures: completing.failed,
        outboxDispatch: outbox,
      },
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  { rateLimit: { limit: 40, windowMs: 60_000 } },
);
