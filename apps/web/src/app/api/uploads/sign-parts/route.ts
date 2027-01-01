import { NextResponse } from "next/server";
import { uploadSignPartsRequestSchema } from "@video/shared";
import { withApiHandler } from "@/server/api";
import { signUploadParts } from "@/server/uploads";

export const dynamic = "force-dynamic";

export const POST = withApiHandler<Parameters<typeof signUploadParts>[0]>(
  async (_request, context) => {
    const result = await signUploadParts(context.body);
    return NextResponse.json(result, {
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
  {
    body: uploadSignPartsRequestSchema,
    readOnlyWrite: true,
    rateLimit: {
      limit: 60,
      windowMs: 60_000,
      burst: { limit: 15, windowMs: 10_000 },
    },
  },
);
