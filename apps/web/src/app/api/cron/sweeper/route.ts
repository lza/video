import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { withApiHandler } from "@/server/api";
import { storagePort } from "@/server/storage-runtime";
import { reconcileCompletingUploads } from "@/server/uploads";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(
  async () => {
    const completing = await reconcileCompletingUploads();
    const selected = await writeSql.begin(async (tx) => {
      const playback = await tx<{ id: string }[]>`
      DELETE FROM playback_tickets WHERE expires_at <= now() RETURNING id
    `;
      const handoff = await tx<{ id: string }[]>`
      DELETE FROM mobile_handoff_tickets
      WHERE expires_at <= now() AND status IN ('ACTIVE', 'REVOKED')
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
      WHERE (status = 'ACTIVE' AND expires_at <= now())
         OR (status = 'ABORTING' AND updated_at <= now() - interval '2 minutes')
      ORDER BY expires_at
      LIMIT 100
      FOR UPDATE SKIP LOCKED
    `;
      if (expired.length > 0) {
        const ids = expired.map((row) => row.id);
        await tx`
        UPDATE upload_sessions SET status = 'ABORTING', updated_at = now()
        WHERE id = ANY(${ids}::uuid[])
      `;
      }
      return { playback: playback.length, handoff: handoff.length, expired };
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
          await tx`
          UPDATE upload_sessions SET status = 'ABORTED', aborted_at = now(), updated_at = now()
          WHERE id = ${session.id}::uuid AND status = 'ABORTING'
        `;
          await tx`
          UPDATE media_assets SET status = 'ABORTED', updated_at = now()
          WHERE id = ${session.asset_id}::uuid AND status = 'UPLOADING'
        `;
          await tx`
          UPDATE mobile_handoff_tickets SET status = 'REVOKED'
          WHERE claimed_asset_id = ${session.asset_id}::uuid AND status = 'CLAIMED'
        `;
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
        expiredUploadsFound: selected.expired.length,
        uploadsAborted: aborted,
        cleanupFailed,
        completingUploadsReconciled: completing.completed,
        completingUploadFailures: completing.failed,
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
