import { NextResponse } from "next/server";
import { uploadCompleteRequestSchema } from "@video/shared";
import { withApiHandler } from "@/server/api";
import { completeUpload } from "@/server/uploads";

export const dynamic = "force-dynamic";

export const POST = withApiHandler<Parameters<typeof completeUpload>[0]>(
  async (_request, context) => {
    const result = await completeUpload(context.body);
    return NextResponse.json(result, {
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
  {
    body: uploadCompleteRequestSchema,
    maxBodyBytes: 2 * 1024 * 1024,
    readOnlyWrite: true,
    rateLimit: {
      limit: 60,
      windowMs: 60_000,
      burst: { limit: 15, windowMs: 10_000 },
    },
  },
);
