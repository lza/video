import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { z } from "zod";
import {
  decryptSecret,
  masterKeyRingFromEnvironment,
} from "@video/shared/crypto";
import { ApiError, withApiHandler } from "@/server/api";
import { digestOpaqueToken } from "@/server/tokens";

export const dynamic = "force-dynamic";

const requestSchema = z
  .object({
    ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  })
  .strict();

export const POST = withApiHandler<z.infer<typeof requestSchema>>(
  async (_request, context) => {
    const digest = digestOpaqueToken(context.body.ticket);
    const consumed = await writeSql<{ asset_id: string }[]>`
    DELETE FROM playback_tickets
    WHERE token_digest = ${digest} AND expires_at > now()
    RETURNING asset_id
  `;
    const ticket = consumed[0];
    if (ticket === undefined)
      throw new ApiError(
        404,
        "NOT_FOUND",
        "Playback ticket is invalid or already consumed",
      );

    const asset = await writeSql<{ status: string }[]>`
    SELECT status FROM media_assets WHERE id = ${ticket["asset_id"]}::uuid LIMIT 1
  `;
    if (asset[0]?.status !== "REVIEW_READY") {
      throw new ApiError(
        403,
        "CONFLICT",
        "Playback ticket is not valid for review content",
      );
    }

    const plans = await writeSql<
      { encrypted_clear_key: string | null; key_id: string | null }[]
    >`
    SELECT output_config ->> 'encryptedClearKey' AS encrypted_clear_key,
           output_config ->> 'keyId' AS key_id
    FROM packaging_plans
    WHERE asset_id = ${ticket.asset_id}::uuid AND stage = 'P0'
    ORDER BY created_at DESC LIMIT 1
  `;
    const plan = plans[0];
    if (
      plan?.encrypted_clear_key === null ||
      plan?.encrypted_clear_key === undefined ||
      plan.key_id === null ||
      plan.key_id === undefined
    ) {
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Review decryption material is unavailable",
      );
    }

    const currentVersion = process.env["MASTER_KEY_CURRENT_VERSION"];
    const keyV1 = process.env["MASTER_KEY_V1"];
    if (currentVersion === undefined || keyV1 === undefined) {
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Master key ring is not configured",
      );
    }
    let clearKey: Buffer;
    try {
      const ring = masterKeyRingFromEnvironment({
        MASTER_KEY_CURRENT_VERSION: currentVersion,
        MASTER_KEY_V1: keyV1,
        ...(process.env["MASTER_KEY_V2"] === undefined
          ? {}
          : { MASTER_KEY_V2: process.env["MASTER_KEY_V2"] }),
        ...(process.env["MASTER_KEY_V3"] === undefined
          ? {}
          : { MASTER_KEY_V3: process.env["MASTER_KEY_V3"] }),
      });
      clearKey = decryptSecret(plan.encrypted_clear_key, ring);
    } catch {
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Review decryption material could not be verified",
      );
    }
    if (clearKey.byteLength !== 16) {
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Review content key has an invalid size",
      );
    }
    return NextResponse.json(
      {
        keys: [
          { kty: "oct", kid: plan.key_id, k: clearKey.toString("base64url") },
        ],
        type: "temporary",
      },
      {
        headers: {
          "cache-control": "no-store, private",
          "content-type": "application/json",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  {
    body: requestSchema,
    rateLimit: { limit: 40, windowMs: 60_000 },
  },
);
