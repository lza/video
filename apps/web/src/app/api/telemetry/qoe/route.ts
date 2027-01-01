import { NextResponse } from "next/server";
import { qoeTelemetryRequestSchema } from "@video/shared";
import { safeLogger } from "@video/shared/logger";
import { withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(
  async (_request, context) => {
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
