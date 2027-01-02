import { NextResponse } from "next/server";
import { uploadStatusQuerySchema } from "@video/shared";
import { ApiError, withApiHandler } from "@/server/api";
import { getUploadStatus } from "@/server/uploads";

export const dynamic = "force-dynamic";

export const GET = withApiHandler(
  async (_request, context) => {
    const parsed = uploadStatusQuerySchema.safeParse(
      Object.fromEntries(context.url.searchParams.entries()),
    );
    if (!parsed.success)
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Invalid upload session query",
      );
    return NextResponse.json(
      await getUploadStatus(parsed.data.uploadSessionId),
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  { rateLimit: { limit: 600, windowMs: 60_000 } },
);
