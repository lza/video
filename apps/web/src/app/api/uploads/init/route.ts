import { NextResponse } from "next/server";
import { uploadInitRequestSchema } from "@video/shared";
import { withApiHandler } from "@/server/api";
import { initializeUpload } from "@/server/uploads";

export const dynamic = "force-dynamic";

export const POST = withApiHandler<Parameters<typeof initializeUpload>[0]>(
  async (request, context) => {
    const result = await initializeUpload(
      context.body,
      request.headers.get("idempotency-key"),
    );
    return NextResponse.json(result, {
      status: 201,
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
  {
    body: uploadInitRequestSchema,
    readOnlyWrite: true,
    rateLimit: {
      limit: 60,
      windowMs: 60_000,
      burst: { limit: 15, windowMs: 10_000 },
    },
  },
);
