import { NextResponse } from "next/server";
import { readSql } from "@video/db";
import { z } from "zod";
import { qoeTelemetryRequestSchema } from "@video/shared";
import { safeLogger } from "@video/shared/logger";
import { ApiError, withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

export const POST = withApiHandler<z.infer<typeof qoeTelemetryRequestSchema>>(
  async (_request, context) => {
    if (context.body.assetId !== undefined) {
      const assets = await readSql<{ id: string }[]>`
        SELECT id FROM media_assets
        WHERE id = ${context.body.assetId}::uuid
        LIMIT 1
      `;
      if (assets[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Asset not found");
    }

    safeLogger.info("qoe.telemetry", {
      requestId: context.requestId,
      ...context.body,
    });
    return NextResponse.json(
      { accepted: true },
      {
        status: 202,
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  {
    body: qoeTelemetryRequestSchema,
    rateLimit: { limit: 600, windowMs: 60_000 },
  },
);
