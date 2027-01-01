import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(async () => {
  const deleted = await writeSql.begin(async (tx) => {
    const playback = await tx<{ id: string }[]>\`
      DELETE FROM playback_tickets WHERE expires_at <= now() RETURNING id
    \`;
    const handoff = await tx<{ id: string }[]>\`
      DELETE FROM mobile_handoff_tickets
      WHERE expires_at <= now() AND status IN ('ACTIVE', 'REVOKED')
      RETURNING id
    \`;
    const expired = await tx<{ id: string; asset_id: string }[]>\`
      UPDATE upload_sessions
      SET status = 'EXPIRED', updated_at = now()
      WHERE status = 'ACTIVE' AND expires_at <= now()
      RETURNING id, asset_id
    \`;
    return { playback: playback.length, handoff: handoff.length, expiredUploads: expired };
  });
  return NextResponse.json({
    playbackTicketsDeleted: deleted.playback,
    handoffTicketsDeleted: deleted.handoff,
    expiredUploadSessions: deleted.expiredUploads.length,
  }, {
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}, { rateLimit: { limit: 40, windowMs: 60_000 } });
