import { v7 as uuidv7 } from "uuid";
import { NextResponse } from "next/server";
import { readSql, writeSql } from "@video/db";
import {
  ApiError,
  emptyBodySchema,
  parseUuidPath,
  withApiHandler,
} from "@/server/api";
import { issueOpaqueToken } from "@/server/tokens";
import { storagePort } from "@/server/storage-runtime";

export const dynamic = "force-dynamic";

export const POST = withApiHandler(
  async (_request, context) => {
    const assetId = parseUuidPath(
      context.url.pathname.split("/").at(-2),
      "Asset ID",
    );
    const assets = await readSql<{ status: string }[]>`
    SELECT status FROM media_assets WHERE id = ${assetId}::uuid LIMIT 1
  `;
    if (assets[0] === undefined)
      throw new ApiError(404, "NOT_FOUND", "Asset not found");
    if (assets[0].status !== "REVIEW_READY") {
      throw new ApiError(
        409,
        "CONFLICT",
        "Asset is not available for review playback",
      );
    }
    const manifests = await readSql<{ object_key: string }[]>`
    SELECT sm.object_key
    FROM storage_mappings sm
    JOIN logical_resources lr ON lr.id = sm.logical_resource_id
    WHERE lr.asset_id = ${assetId}::uuid
      AND lr.resource_type = 'VIDEO_MANIFEST'
      AND sm.storage_purpose = 'REVIEW'
      AND sm.validation_status = 'VALID'
    LIMIT 1
  `;
    if (manifests[0] === undefined)
      throw new ApiError(404, "NOT_FOUND", "Review manifest not found");

    let grant: Awaited<
      ReturnType<typeof storagePort.createReviewDirectoryGrant>
    >;
    try {
      grant = await storagePort.createReviewDirectoryGrant({
        bucketPurpose: "REVIEW",
        assetId,
        objectPrefix: `assets/${assetId}/enc/`,
        manifestObjectKey: manifests[0].object_key,
        allowedActions: ["GetObject"],
        expiresInSeconds: 1800,
      });
    } catch {
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Review storage is unavailable",
      );
    }
    const issued = issueOpaqueToken();
    const expiresAt = new Date(Date.now() + 30_000);
    await writeSql.begin(async (tx) => {
      const currentAsset = await tx<{ status: string }[]>`
        SELECT status FROM media_assets
        WHERE id = ${assetId}::uuid
        FOR SHARE
      `;
      if (currentAsset[0] === undefined)
        throw new ApiError(404, "NOT_FOUND", "Asset not found");
      if (currentAsset[0].status !== "REVIEW_READY") {
        throw new ApiError(
          409,
          "CONFLICT",
          "Asset is not available for review playback",
        );
      }
      const currentManifest = await tx<{ id: string }[]>`
        SELECT sm.id
        FROM storage_mappings sm
        JOIN logical_resources lr ON lr.id = sm.logical_resource_id
        WHERE lr.asset_id = ${assetId}::uuid
          AND lr.resource_type = 'VIDEO_MANIFEST'
          AND sm.storage_purpose = 'REVIEW'
          AND sm.validation_status = 'VALID'
          AND sm.object_key = ${manifests[0]!.object_key}
        LIMIT 1
        FOR SHARE OF lr, sm
      `;
      if (currentManifest[0] === undefined) {
        throw new ApiError(404, "NOT_FOUND", "Review manifest not found");
      }
      await tx`
        INSERT INTO playback_tickets (id, asset_id, token_digest, expires_at)
        VALUES (${uuidv7()}::uuid, ${assetId}::uuid, ${issued.digest}, ${expiresAt.toISOString()})
      `;
    });
    return NextResponse.json(
      {
        manifestUrl: grant.manifestUrl,
        directoryGrant: {
          accessKeyId: grant.accessKeyId,
          secretAccessKey: grant.secretAccessKey,
          sessionToken: grant.sessionToken,
          expiresAt: grant.expiresAt,
        },
        playbackTicket: issued.token,
        ticketExpiresAt: expiresAt.toISOString(),
      },
      {
        headers: {
          "cache-control": "no-store, private",
          "content-disposition": "inline",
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
