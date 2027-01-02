import { v7 as uuidv7 } from "uuid";
import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { ApiError, emptyBodySchema, withApiHandler } from "@/server/api";
import { issueOpaqueToken, digestOpaqueToken } from "@/server/tokens";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(
  async (_request, context) => {
    const rawToken = context.url.pathname.split("/").at(-2);
    if (rawToken === undefined)
      throw new ApiError(404, "NOT_FOUND", "Share link not found");
    let digest: string;
    try {
      digest = digestOpaqueToken(rawToken);
    } catch {
      throw new ApiError(404, "NOT_FOUND", "Share link not found");
    }
    const cdnDomain = process.env["PUBLIC_CDN_DOMAIN"];
    if (cdnDomain === undefined)
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Public CDN is not configured",
      );
    const issued = issueOpaqueToken();
    const expiresAt = new Date(Date.now() + 30_000);
    const result = await writeSql.begin(async (tx) => {
      const links = await tx<
        {
          id: string;
          asset_id: string;
          max_views: number;
          view_count: number;
        }[]
      >`
      SELECT id, asset_id, max_views, view_count
      FROM asset_share_links
      WHERE token_digest = ${digest} AND revoked_at IS NULL AND expires_at > now()
        AND view_count < max_views
      FOR UPDATE
    `;
      const link = links[0];
      if (link === undefined)
        throw new ApiError(
          404,
          "NOT_FOUND",
          "Share link is expired, revoked or exhausted",
        );
      const assets = await tx<{ status: string }[]>`
      SELECT status FROM media_assets WHERE id = ${link.asset_id}::uuid
    `;
      if (assets[0]?.status !== "PUBLISHED") {
        throw new ApiError(409, "CONFLICT", "Asset is not published");
      }
      const manifest = await tx<{ object_key: string }[]>`
      SELECT sm.object_key
      FROM storage_mappings sm
      JOIN logical_resources lr ON lr.id = sm.logical_resource_id
      WHERE lr.asset_id = ${link.asset_id}::uuid
        AND lr.resource_type = 'VIDEO_MANIFEST'
        AND sm.storage_purpose = 'PUBLIC' AND sm.validation_status = 'VALID'
      LIMIT 1
    `;
      if (manifest[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Published manifest not found");
      // Construct the response URL before consuming a view or issuing a ticket.
      // A malformed CDN base must roll back the entire share-play transaction.
      const manifestUrl = new URL(
        manifest[0].object_key,
        cdnDomain.endsWith("/") ? cdnDomain : `${cdnDomain}/`,
      ).toString();
      const incremented = await tx<{ view_count: number }[]>`
      UPDATE asset_share_links SET view_count = view_count + 1
      WHERE id = ${link.id}::uuid AND revoked_at IS NULL
        AND expires_at > now() AND view_count < max_views
      RETURNING view_count
    `;
      if (incremented.length !== 1)
        throw new ApiError(
          409,
          "CONFLICT",
          "Share view limit has been reached",
        );
      await tx`
      INSERT INTO playback_tickets (id, asset_id, token_digest, expires_at)
      VALUES (${uuidv7()}::uuid, ${link.asset_id}::uuid, ${issued.digest}, ${expiresAt.toISOString()})
    `;
      return {
        assetId: link.asset_id,
        manifestUrl,
        viewCount: incremented[0]!.view_count,
      };
    });
    return NextResponse.json(
      {
        assetId: result.assetId,
        manifestUrl: result.manifestUrl,
        playbackTicket: issued.token,
        ticketExpiresAt: expiresAt.toISOString(),
        viewCount: result.viewCount,
      },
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
    rateLimit: { limit: 40, windowMs: 60_000 },
  },
);
