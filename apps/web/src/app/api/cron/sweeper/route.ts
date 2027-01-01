import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { withApiHandler } from "@/server/api";
import { storagePort } from "@/server/storage-runtime";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(async () => {
  const selected = await writeSql.begin(async (tx) => {
    const playback = await tx<{ id: string }[]>\`
      DELETE FROM playback_tickets WHERE expires_at <= now() RETURNING id
    \`;
    const handoff = await tx<{ id: string }[]>\`
      DELETE FROM mobile_handoff_tickets
      WHERE expires_at <= now() AND status IN ('ACTIVE', 'REVOKED')
      RETURNING id
    \`;
    await tx\`
      UPDATE upload_sessions
      SET status = 'EXPIRED', updated_at = now()
      WHERE status = 'ACTIVE' AND expires_at <= now()
    \`;
    const expired = await tx<{
      id: string;
      asset_id: string;
      object_key: string;
      provider_upload_id: string;
    }[]>\`
      SELECT id, asset_id, object_key, provider_upload_id
      FROM upload_sessions
      WHERE status IN ('EXPIRED', 'ABORTING')
      ORDER BY expires_at
      LIMIT 100
      FOR UPDATE SKIP LOCKED
    \`;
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
        await tx\`
          UPDATE upload_sessions SET status = 'ABORTED', aborted_at = now(), updated_at = now()
          WHERE id = ${session.id}::uuid AND status IN ('EXPIRED', 'ABORTING')
        \`;
        await tx\`
          UPDATE media_assets SET status = 'ABORTED', updated_at = now()
          WHERE id = ${session.asset_id}::uuid AND status = 'UPLOADING'
        \`;
        await tx\`
          UPDATE mobile_handoff_tickets SET status = 'REVOKED'
          WHERE claimed_asset_id = ${session.asset_id}::uuid AND status = 'CLAIMED'
        \`;
      });
      aborted += 1;
    } catch {
      cleanupFailed += 1;
    }
  }

  return NextResponse.json({
    playbackTicketsDeleted: selected.playback,
    handoffTicketsDeleted: selected.handoff,
    expiredUploadsFound: selected.expired.length,
    uploadsAborted: aborted,
    cleanupFailed,
  }, {
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}, { rateLimit: { limit: 40, windowMs: 60_000 } });
