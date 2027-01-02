import { v7 as uuidv7 } from "uuid";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeSql } from "@video/db";
import { workerChunkCompleteRequestSchema } from "@video/shared";
import { ApiError, withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

export const POST = withApiHandler<
  z.infer<typeof workerChunkCompleteRequestSchema>
>(
  async (_request, context) => {
    const input = context.body;
    const updated = await writeSql.begin(async (tx) => {
      const assets = await tx<{ status: string }[]>`
        SELECT status FROM media_assets
        WHERE id = ${input.assetId}::uuid
        FOR UPDATE
      `;
      if (assets[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Asset not found");

      const segment = await tx<{ id: string; status: string }[]>`
        SELECT id, status FROM segments
        WHERE asset_id = ${input.assetId}::uuid AND job_id = ${input.jobId}::uuid
          AND segment_index = ${input.chunkIndex}
        FOR UPDATE
      `;
      if (segment[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Segment not found");
      if (segment[0].status === "SUCCEEDED")
        return { duplicate: true, completed: false };
      if (segment[0].status === "FAILED")
        throw new ApiError(409, "CONFLICT", "Segment has failed");
      if (assets[0].status !== "TRANSCODING")
        throw new ApiError(
          409,
          "CONFLICT",
          "Asset is not accepting Worker chunk callbacks",
        );
      const completedSegment = await tx<{ id: string }[]>`
        UPDATE segments SET status = 'SUCCEEDED', updated_at = now()
        WHERE id = ${segment[0].id}::uuid
          AND status = ${segment[0].status}::segment_status
        RETURNING id
      `;
      if (completedSegment[0] === undefined)
        throw new ApiError(409, "CONFLICT", "Segment state changed");
      const counts = await tx<{ total: number; succeeded: number }[]>`
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded
      FROM segments WHERE job_id = ${input.jobId}::uuid
    `;
      if (counts[0]?.total !== input.totalChunks) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Worker chunk total does not match the persisted job",
        );
      }
      const complete = counts[0]?.succeeded === input.totalChunks;
      if (complete) {
        await tx`
        INSERT INTO outbox_events (id, aggregate_id, event_type, payload)
        VALUES (${uuidv7()}::uuid, ${input.assetId}::uuid, 'START_PACKAGER',
          ${JSON.stringify({ assetId: input.assetId, jobId: input.jobId, totalChunks: input.totalChunks })}::jsonb)
        ON CONFLICT DO NOTHING
      `;
      }
      return { duplicate: false, completed: complete };
    });
    return NextResponse.json(
      { accepted: true, ...updated },
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  {
    body: workerChunkCompleteRequestSchema,
    rateLimit: { limit: 600, windowMs: 60_000 },
  },
);
