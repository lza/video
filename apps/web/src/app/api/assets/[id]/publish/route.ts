import { v7 as uuidv7 } from "uuid";
import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { ApiError, parseUuidPath, withApiHandler } from "@/server/api";
import { emptyBodySchema } from "@/server/api";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(
  async (_request, context) => {
    const assetId = context.url.pathname.split("/").at(-2);
    if (assetId === undefined)
      throw new ApiError(400, "VALIDATION_ERROR", "Missing Asset ID");
    const jobId = uuidv7();
    await writeSql.begin(async (tx) => {
      const rows = await tx<{ id: string }[]>`
      UPDATE media_assets
      SET status = 'PUBLISHING', updated_at = now()
      WHERE id = ${assetId}::uuid AND status = 'REVIEW_READY'
      RETURNING id
    `;
      if (rows.length !== 1)
        throw new ApiError(409, "CONFLICT", "Asset is not ready to publish");
      await tx`
      INSERT INTO outbox_events (id, aggregate_id, event_type, payload)
      VALUES (${uuidv7()}::uuid, ${assetId}::uuid, 'START_PUBLISHER',
        ${JSON.stringify({ assetId, jobId })}::jsonb)
    `;
    });
    return NextResponse.json(
      { assetId, status: "PUBLISHING", jobId },
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  {
    body: emptyBodySchema,
    readOnlyWrite: true,
    rateLimit: { limit: 60, windowMs: 60_000, burst: { limit: 15, windowMs: 10_000 } },
  },
);
