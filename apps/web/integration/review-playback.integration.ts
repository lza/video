import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { readSql, writeSql } from "@video/db";
import {
  encryptSecret,
  masterKeyRingFromEnvironment,
} from "@video/shared/crypto";
import { POST as createReviewSession } from "../src/app/api/assets/[id]/play-session/route";
import { POST as consumeClearKey } from "../src/app/api/drm/clearkey/route";
import {
  UnavailableStoragePort,
  type StoragePort,
} from "../src/server/storage-port";
import { configureStoragePort } from "../src/server/storage-runtime";
import { digestOpaqueToken } from "../src/server/tokens";

async function expectPlaybackTicketConsumed(token: string) {
  const rows = await readSql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM playback_tickets
    WHERE token_digest = ${digestOpaqueToken(token)}
  `;
  expect(rows[0]?.count).toBe(0);
}

class ReviewStoragePort implements StoragePort {
  failGrant = false;
  onGrant: (() => Promise<void>) | null = null;
  readonly grants: {
    bucketPurpose: "REVIEW";
    assetId: string;
    objectPrefix: string;
    manifestObjectKey: string;
    allowedActions: readonly ["GetObject"];
    expiresInSeconds: 1800;
  }[] = [];

  async createMultipart(): Promise<{ uploadId: string }> {
    throw new Error("Not used by review playback test");
  }

  async signUploadPart(): Promise<string> {
    throw new Error("Not used by review playback test");
  }

  async listParts() {
    throw new Error("Not used by review playback test");
  }

  async completeMultipart(): Promise<{ etag: string }> {
    throw new Error("Not used by review playback test");
  }

  async abortMultipart(): Promise<void> {
    throw new Error("Not used by review playback test");
  }

  async headObject() {
    return { exists: false, byteSize: null, etag: null };
  }

  async createReviewDirectoryGrant(input: {
    readonly bucketPurpose: "REVIEW";
    readonly assetId: string;
    readonly objectPrefix: string;
    readonly manifestObjectKey: string;
    readonly allowedActions: readonly ["GetObject"];
    readonly expiresInSeconds: 1800;
  }) {
    if (this.failGrant) throw new Error("Review storage grant failed");
    if (this.onGrant !== null) await this.onGrant();
    this.grants.push(input);
    return {
      accessKeyId: "temporary-access-key",
      secretAccessKey: "temporary-secret-key",
      sessionToken: "temporary-session-token",
      manifestUrl: "https://review.test/manifest.m3u8",
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  async signArchiveRead(): Promise<string> {
    throw new Error("Not used by review playback test");
  }

  async health() {
    return { healthy: true };
  }
}

function post(url: string, body: unknown) {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("WP-04 review content security", () => {
  const storage = new ReviewStoragePort();
  const previousEnvironment = {
    currentVersion: process.env["MASTER_KEY_CURRENT_VERSION"],
    keyV1: process.env["MASTER_KEY_V1"],
    keyV2: process.env["MASTER_KEY_V2"],
    keyV3: process.env["MASTER_KEY_V3"],
  };
  const masterKey = Buffer.alloc(32, 0x7a).toString("hex");
  const keyRing = masterKeyRingFromEnvironment({
    MASTER_KEY_CURRENT_VERSION: "v1",
    MASTER_KEY_V1: masterKey,
  });
  const clearKey = Buffer.from("0123456789abcdef");
  const encryptedClearKey = encryptSecret(clearKey, keyRing);

  beforeAll(() => {
    process.env["MASTER_KEY_CURRENT_VERSION"] = "v1";
    process.env["MASTER_KEY_V1"] = masterKey;
    delete process.env["MASTER_KEY_V2"];
    delete process.env["MASTER_KEY_V3"];
    configureStoragePort(storage);
  });

  afterAll(() => {
    if (previousEnvironment.currentVersion === undefined)
      delete process.env["MASTER_KEY_CURRENT_VERSION"];
    else
      process.env["MASTER_KEY_CURRENT_VERSION"] =
        previousEnvironment.currentVersion;
    if (previousEnvironment.keyV1 === undefined)
      delete process.env["MASTER_KEY_V1"];
    else process.env["MASTER_KEY_V1"] = previousEnvironment.keyV1;
    if (previousEnvironment.keyV2 === undefined)
      delete process.env["MASTER_KEY_V2"];
    else process.env["MASTER_KEY_V2"] = previousEnvironment.keyV2;
    if (previousEnvironment.keyV3 === undefined)
      delete process.env["MASTER_KEY_V3"];
    else process.env["MASTER_KEY_V3"] = previousEnvironment.keyV3;
    configureStoragePort(new UnavailableStoragePort());
  });

  async function createReviewAsset() {
    const assetId = uuidv7();
    const requestId = uuidv7();
    const resourceId = uuidv7();
    const mappingId = uuidv7();
    const planId = uuidv7();
    const objectKey = `assets/${assetId}/enc/manifest.m3u8`;
    await writeSql`
      INSERT INTO media_assets
        (id, client_request_id, original_filename, mime_type, byte_size, status)
      VALUES
        (${assetId}::uuid, ${requestId}::uuid, 'review.mp4', 'video/mp4', 1024, 'REVIEW_READY')
    `;
    await writeSql`
      INSERT INTO logical_resources (id, asset_id, resource_type)
      VALUES (${resourceId}::uuid, ${assetId}::uuid, 'VIDEO_MANIFEST')
    `;
    await writeSql`
      INSERT INTO storage_mappings
        (id, logical_resource_id, object_key, storage_purpose, byte_size, sha256, validation_status, validated_at)
      VALUES
        (${mappingId}::uuid, ${resourceId}::uuid, ${objectKey}, 'REVIEW', 1024,
         ${"a".repeat(64)}, 'VALID', now())
    `;
    await writeSql`
      INSERT INTO packaging_plans
        (id, asset_id, stage, input_track_ids, output_config)
      VALUES
        (${planId}::uuid, ${assetId}::uuid, 'P0', '[]'::jsonb,
         ${JSON.stringify({ encryptedClearKey, keyId: "review-key-01" })}::jsonb)
    `;
    return assetId;
  }

  it("maps review storage grant failures to DEPENDENCY_UNAVAILABLE", async () => {
    const assetId = await createReviewAsset();
    storage.failGrant = true;
    try {
      const response = await createReviewSession(
        post(`http://localhost/api/assets/${assetId}/play-session`, {}),
      );
      expect(response.status).toBe(503);
      expect((await response.json()).error.code).toBe("DEPENDENCY_UNAVAILABLE");
      const tickets = await readSql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM playback_tickets
        WHERE asset_id = ${assetId}::uuid
      `;
      expect(tickets[0]?.count).toBe(0);
    } finally {
      storage.failGrant = false;
    }
  });

  it("rejects missing Assets, non-review states and missing review manifests", async () => {
    const missingAsset = await createReviewSession(
      post(`http://localhost/api/assets/${uuidv7()}/play-session`, {}),
    );
    expect(missingAsset.status).toBe(404);

    const nonReviewAsset = await createReviewAsset();
    await writeSql`
      UPDATE media_assets SET status = 'PUBLISHING'
      WHERE id = ${nonReviewAsset}::uuid
    `;
    const conflict = await createReviewSession(
      post(`http://localhost/api/assets/${nonReviewAsset}/play-session`, {}),
    );
    expect(conflict.status).toBe(409);
    const conflictTickets = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM playback_tickets
      WHERE asset_id = ${nonReviewAsset}::uuid
    `;
    expect(conflictTickets[0]?.count).toBe(0);

    const noManifestAsset = uuidv7();
    await writeSql`
      INSERT INTO media_assets
        (id, client_request_id, original_filename, mime_type, byte_size, status)
      VALUES
        (${noManifestAsset}::uuid, ${uuidv7()}::uuid, 'missing-manifest.mp4',
         'video/mp4', 1024, 'REVIEW_READY')
    `;
    const missingManifest = await createReviewSession(
      post(`http://localhost/api/assets/${noManifestAsset}/play-session`, {}),
    );
    expect(missingManifest.status).toBe(404);
    const missingManifestTickets = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM playback_tickets
      WHERE asset_id = ${noManifestAsset}::uuid
    `;
    expect(missingManifestTickets[0]?.count).toBe(0);
  });

  it("rejects a review manifest invalidated while the storage grant is created", async () => {
    const assetId = await createReviewAsset();
    storage.onGrant = async () => {
      await writeSql`
        UPDATE storage_mappings
        SET validation_status = 'INVALID'
        WHERE logical_resource_id IN (
          SELECT id FROM logical_resources WHERE asset_id = ${assetId}::uuid
        )
          AND storage_purpose = 'REVIEW'
      `;
    };
    try {
      const response = await createReviewSession(
        post(`http://localhost/api/assets/${assetId}/play-session`, {}),
      );
      expect(response.status).toBe(404);
      const tickets = await readSql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM playback_tickets
        WHERE asset_id = ${assetId}::uuid
      `;
      expect(tickets[0]?.count).toBe(0);
    } finally {
      storage.onGrant = null;
    }
  });

  it("does not return a created storage grant when PlaybackTicket persistence fails", async () => {
    const assetId = await createReviewAsset();
    const grantsBefore = storage.grants.length;
    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_review_playback_ticket_insert()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        RAISE EXCEPTION 'injected review PlaybackTicket insert failure';
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_review_playback_ticket_insert
      BEFORE INSERT ON playback_tickets
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_review_playback_ticket_insert()
    `;

    try {
      const response = await createReviewSession(
        post(`http://localhost/api/assets/${assetId}/play-session`, {}),
      );
      expect(response.status).toBe(500);
      expect(storage.grants).toHaveLength(grantsBefore + 1);
      const tickets = await readSql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM playback_tickets
        WHERE asset_id = ${assetId}::uuid
      `;
      expect(tickets[0]?.count).toBe(0);
      const body = await response.json();
      expect(body).not.toHaveProperty("directoryGrant");
      expect(body).not.toHaveProperty("playbackTicket");
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_review_playback_ticket_insert
        ON playback_tickets
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_review_playback_ticket_insert()
      `;
    }
  });

  it("issues a read-only asset-prefix grant and consumes a one-time ClearKey ticket", async () => {
    const assetId = await createReviewAsset();
    const session = await createReviewSession(
      post(`http://localhost/api/assets/${assetId}/play-session`, {}),
    );
    expect(session.status).toBe(200);
    expect(session.headers.get("cache-control")).toContain("no-store");
    const issued = await session.json();
    expect(issued.manifestUrl).toBe("https://review.test/manifest.m3u8");
    expect(issued.directoryGrant.expiresAt).toBeDefined();
    expect(issued.playbackTicket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(storage.grants.at(-1)).toEqual({
      bucketPurpose: "REVIEW",
      assetId,
      objectPrefix: `assets/${assetId}/enc/`,
      manifestObjectKey: `assets/${assetId}/enc/manifest.m3u8`,
      allowedActions: ["GetObject"],
      expiresInSeconds: 1800,
    });

    const keyResponse = await consumeClearKey(
      post("http://localhost/api/drm/clearkey", {
        ticket: issued.playbackTicket,
      }),
    );
    expect(keyResponse.status).toBe(200);
    expect(keyResponse.headers.get("cache-control")).toContain("no-store");
    const keyBody = await keyResponse.json();
    expect(keyBody.keys[0]).toEqual({
      kty: "oct",
      kid: "review-key-01",
      k: clearKey.toString("base64url"),
    });

    const replay = await consumeClearKey(
      post("http://localhost/api/drm/clearkey", {
        ticket: issued.playbackTicket,
      }),
    );
    expect(replay.status).toBe(404);
    await expectPlaybackTicketConsumed(issued.playbackTicket);
  });

  it("rejects malformed tickets and maps missing or invalid ClearKey material", async () => {
    const malformed = await consumeClearKey(
      post("http://localhost/api/drm/clearkey", { ticket: "short" }),
    );
    expect(malformed.status).toBe(400);
    const unknown = await consumeClearKey(
      post("http://localhost/api/drm/clearkey", {
        ticket: Buffer.alloc(32, 0x31).toString("base64url"),
      }),
    );
    expect(unknown.status).toBe(404);

    const noPlanAsset = await createReviewAsset();
    await writeSql`
      DELETE FROM packaging_plans WHERE asset_id = ${noPlanAsset}::uuid
    `;
    const noPlanSession = await createReviewSession(
      post(`http://localhost/api/assets/${noPlanAsset}/play-session`, {}),
    );
    const noPlanTicket = await noPlanSession.json();
    expect(
      (
        await consumeClearKey(
          post("http://localhost/api/drm/clearkey", {
            ticket: noPlanTicket.playbackTicket,
          }),
        )
      ).status,
    ).toBe(503);
    await expectPlaybackTicketConsumed(noPlanTicket.playbackTicket);

    const noKeyAsset = await createReviewAsset();
    const noKeySession = await createReviewSession(
      post(`http://localhost/api/assets/${noKeyAsset}/play-session`, {}),
    );
    const noKeyTicket = await noKeySession.json();
    const originalKey = process.env["MASTER_KEY_V1"];
    delete process.env["MASTER_KEY_V1"];
    try {
      const response = await consumeClearKey(
        post("http://localhost/api/drm/clearkey", {
          ticket: noKeyTicket.playbackTicket,
        }),
      );
      expect(response.status).toBe(503);
      await expectPlaybackTicketConsumed(noKeyTicket.playbackTicket);
    } finally {
      if (originalKey === undefined) delete process.env["MASTER_KEY_V1"];
      else process.env["MASTER_KEY_V1"] = originalKey;
    }

    const invalidCipherAsset = await createReviewAsset();
    await writeSql`
      UPDATE packaging_plans
      SET output_config = jsonb_set(
        output_config,
        '{encryptedClearKey}',
        '"not-a-valid-ciphertext"'::jsonb
      )
      WHERE asset_id = ${invalidCipherAsset}::uuid AND stage = 'P0'
    `;
    const invalidCipherSession = await createReviewSession(
      post(
        `http://localhost/api/assets/${invalidCipherAsset}/play-session`,
        {},
      ),
    );
    const invalidCipherTicket = await invalidCipherSession.json();
    expect(
      (
        await consumeClearKey(
          post("http://localhost/api/drm/clearkey", {
            ticket: invalidCipherTicket.playbackTicket,
          }),
        )
      ).status,
    ).toBe(503);
    await expectPlaybackTicketConsumed(invalidCipherTicket.playbackTicket);

    const shortKeyAsset = await createReviewAsset();
    const shortEncryptedKey = encryptSecret(
      Buffer.from("0123456789abcde"),
      keyRing,
    );
    await writeSql`
      UPDATE packaging_plans
      SET output_config = jsonb_build_object(
        'encryptedClearKey', ${shortEncryptedKey}::text,
        'keyId', 'short-key'
      )
      WHERE asset_id = ${shortKeyAsset}::uuid AND stage = 'P0'
    `;
    const shortKeySession = await createReviewSession(
      post(`http://localhost/api/assets/${shortKeyAsset}/play-session`, {}),
    );
    const shortKeyTicket = await shortKeySession.json();
    expect(
      (
        await consumeClearKey(
          post("http://localhost/api/drm/clearkey", {
            ticket: shortKeyTicket.playbackTicket,
          }),
        )
      ).status,
    ).toBe(503);
    await expectPlaybackTicketConsumed(shortKeyTicket.playbackTicket);
  });

  it("allows one concurrent ClearKey ticket consumer", async () => {
    const assetId = await createReviewAsset();
    const session = await createReviewSession(
      post(`http://localhost/api/assets/${assetId}/play-session`, {}),
    );
    expect(session.status).toBe(200);
    const issued = await session.json();

    const responses = await Promise.all([
      consumeClearKey(
        post("http://localhost/api/drm/clearkey", {
          ticket: issued.playbackTicket,
        }),
      ),
      consumeClearKey(
        post("http://localhost/api/drm/clearkey", {
          ticket: issued.playbackTicket,
        }),
      ),
    ]);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 404]);
    const winner = responses.find((response) => response.status === 200);
    expect(winner).toBeDefined();
    expect((await winner!.json()).keys[0]).toEqual({
      kty: "oct",
      kid: "review-key-01",
      k: clearKey.toString("base64url"),
    });
    await expectPlaybackTicketConsumed(issued.playbackTicket);
  });

  it("rejects a ticket if the asset leaves REVIEW_READY before key delivery", async () => {
    const assetId = await createReviewAsset();
    const session = await createReviewSession(
      post(`http://localhost/api/assets/${assetId}/play-session`, {}),
    );
    const issued = await session.json();
    await writeSql`
      UPDATE media_assets SET status = 'PUBLISHING' WHERE id = ${assetId}::uuid
    `;
    const response = await consumeClearKey(
      post("http://localhost/api/drm/clearkey", {
        ticket: issued.playbackTicket,
      }),
    );
    expect(response.status).toBe(403);
    await expectPlaybackTicketConsumed(issued.playbackTicket);
  });
});
