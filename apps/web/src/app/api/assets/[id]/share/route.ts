import { v7 as uuidv7 } from "uuid";
import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { z } from "zod";
import { ApiError, parseUuidPath, withApiHandler } from "@/server/api";
import { issueOpaqueToken } from "@/server/tokens";

export const dynamic = "force-dynamic";

const requestSchema = z
  .object({
    maxViews: z.number().int().min(1).max(10_000),
    expiresInHours: z.number().int().min(1).max(168),
  })
  .strict();

export const POST = withApiHandler<z.infer<typeof requestSchema>>(
  async (_request, context) => {
    const assetId = context.url.pathname.split("/").at(-2);
    if (assetId === undefined)
      throw new ApiError(400, "VALIDATION_ERROR", "Missing Asset ID");
    const token = issueOpaqueToken();
    const expiresAt = new Date(
      Date.now() + context.body.expiresInHours * 60 * 60_000,
    );
    const id = uuidv7();
    await writeSql.begin(async (tx) => {
      const asset = await tx<{ status: string }[]>`
      SELECT status FROM media_assets WHERE id = ${assetId}::uuid FOR UPDATE
    `;
      if (asset[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Asset not found");
      if (asset[0].status !== "PUBLISHED") {
        throw new ApiError(
          409,
          "CONFLICT",
          "Share links can only be created for published Assets",
        );
      }
      await tx`
      INSERT INTO asset_share_links (id, asset_id, token_digest, max_views, view_count, expires_at)
      VALUES (${id}::uuid, ${assetId}::uuid, ${token.digest},
        ${context.body.maxViews}, 0, ${expiresAt})
    `;
    });
    return NextResponse.json(
      {
        shareLinkId: id,
        token: token.token,
        maxViews: context.body.maxViews,
        expiresAt: expiresAt.toISOString(),
      },
      {
        status: 201,
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  {
    body: requestSchema,
    readOnlyWrite: true,
    rateLimit: { limit: 60, windowMs: 60_000, burst: { limit: 15, windowMs: 10_000 } },
  },
);
