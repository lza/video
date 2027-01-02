import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { readSql, writeSql } from "@video/db";
import * as database from "@video/db";
import { POST as archiveUrl } from "../src/app/api/assets/[id]/archive-url/route";
import { POST as publishAsset } from "../src/app/api/assets/[id]/publish/route";
import { POST as retryAsset } from "../src/app/api/assets/[id]/retry/route";
import { POST as createShareLink } from "../src/app/api/assets/[id]/share/route";
import { POST as createReviewPlayback } from "../src/app/api/assets/[id]/play-session/route";
import { GET as assetCounts } from "../src/app/api/assets/counts/route";
import { GET as listAssets } from "../src/app/api/assets/route";
import { GET as assetStream } from "../src/app/api/assets/stream/route";
import { POST as runSweeper } from "../src/app/api/cron/sweeper/route";
import { GET as handoffStatus } from "../src/app/api/handoff/[token]/status/route";
import { GET as healthPing } from "../src/app/api/health/ping/route";
import { POST as playShare } from "../src/app/api/share/[token]/play/route";
import { GET as systemHealth } from "../src/app/api/system/health/route";
import { POST as submitQoe } from "../src/app/api/telemetry/qoe/route";
import { POST as chunkComplete } from "../src/app/api/worker/chunk-complete/route";
import { POST as createHandoff } from "../src/app/api/handoff/create/route";
import { GET as claimHandoff } from "../src/app/api/handoff/[token]/claim/route";
import { POST as initializeUpload } from "../src/app/api/uploads/init/route";
import { POST as abortUpload } from "../src/app/api/uploads/abort/route";
import {
  UnavailableStoragePort,
  type StoragePort,
} from "../src/server/storage-port";
import { configureStoragePort } from "../src/server/storage-runtime";
import { digestOpaqueToken, issueOpaqueToken } from "../src/server/tokens";

if (process.env["DATABASE_POOL_URL"] === undefined) {
  throw new Error(
    "DATABASE_POOL_URL is required for web API integration tests",
  );
}

class ControlPlaneStoragePort implements StoragePort {
  readonly archiveKeys: string[] = [];
  readonly abortedUploadIds: string[] = [];
  healthy = true;
  failHealth = false;
  failArchiveSigning = false;
  onSignArchiveRead: (() => Promise<void>) | null = null;
  failAbort = false;
  readonly failedAbortUploadIds = new Set<string>();
  onAbortMultipart: (() => Promise<void>) | null = null;
  onCreateReviewGrant: (() => Promise<void>) | null = null;
  failHeadObject = false;
  readonly failedHeadObjectKeys = new Set<string>();
  headObjectExists = false;
  headObjectByteSize = 1024;
  async createMultipart() {
    return { uploadId: uuidv7() };
  }
  async signUploadPart(input: Parameters<StoragePort["signUploadPart"]>[0]) {
    const url = new URL(`/part/${input.partNumber}`, "https://storage.test");
    url.searchParams.set("expires", String(input.expiresInSeconds));
    return url.toString();
  }
  async listParts() {
    return [{ partNumber: 1, etag: "etag-1", byteSize: 1024 }];
  }
  async completeMultipart() {
    return { etag: "etag-complete" };
  }
  async abortMultipart(input: Parameters<StoragePort["abortMultipart"]>[0]) {
    if (this.failAbort || this.failedAbortUploadIds.has(input.uploadId)) {
      throw new Error("Multipart abort failed");
    }
    if (this.onAbortMultipart !== null) await this.onAbortMultipart();
    this.abortedUploadIds.push(input.uploadId);
  }
  async headObject(input: Parameters<StoragePort["headObject"]>[0]) {
    if (this.failHeadObject || this.failedHeadObjectKeys.has(input.objectKey)) {
      throw new Error("Head object failed");
    }
    return {
      exists: this.headObjectExists,
      byteSize: this.headObjectExists ? this.headObjectByteSize : null,
      etag: this.headObjectExists ? "completed-etag" : null,
    };
  }
  async createReviewDirectoryGrant() {
    if (this.onCreateReviewGrant !== null) await this.onCreateReviewGrant();
    return {
      accessKeyId: "temporary-access-key",
      secretAccessKey: "temporary-secret-key",
      sessionToken: "temporary-session-token",
      manifestUrl: "https://review.test/manifest.m3u8",
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }
  async signArchiveRead(input: Parameters<StoragePort["signArchiveRead"]>[0]) {
    if (this.failArchiveSigning) throw new Error("Storage signing failed");
    if (this.onSignArchiveRead !== null) await this.onSignArchiveRead();
    this.archiveKeys.push(input.objectKey);
    return (
      `https://archive.test/${encodeURIComponent(input.objectKey)}` +
      `?expires=${input.expiresInSeconds}`
    );
  }
  async health() {
    if (this.failHealth) throw new Error("Storage health check failed");
    return { healthy: this.healthy };
  }
}

function post(
  url: string,
  body: unknown = {},
  headers: Record<string, string> = {},
) {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": uuidv7(),
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

async function createAsset(status: string, filename = "control-plane.mp4") {
  const id = uuidv7();
  await writeSql`
    INSERT INTO media_assets
      (id, client_request_id, original_filename, mime_type, byte_size, status)
    VALUES
      (${id}::uuid, ${uuidv7()}::uuid, ${filename}, 'video/mp4', 2048, ${status}::asset_status)
  `;
  return id;
}

async function createManifest(assetId: string, purpose: "PUBLIC" | "ARCHIVE") {
  const resourceId = uuidv7();
  const mappingId = uuidv7();
  const objectKey = `assets/${assetId}/${purpose.toLowerCase()}/manifest.m3u8`;
  await writeSql`
    INSERT INTO logical_resources (id, asset_id, resource_type)
    VALUES (${resourceId}::uuid, ${assetId}::uuid, 'VIDEO_MANIFEST')
  `;
  await writeSql`
    INSERT INTO storage_mappings
      (id, logical_resource_id, object_key, storage_purpose, byte_size, sha256, validation_status, validated_at)
    VALUES
      (${mappingId}::uuid, ${resourceId}::uuid, ${objectKey}, ${purpose}::storage_purpose,
       128, ${"b".repeat(64)}, 'VALID', now())
  `;
  return { resourceId, mappingId, objectKey };
}

describe("WP-04 remaining control-plane routes", () => {
  const storage = new ControlPlaneStoragePort();
  const previousCdn = process.env["PUBLIC_CDN_DOMAIN"];

  beforeAll(() => configureStoragePort(storage));
  afterAll(() => {
    configureStoragePort(new UnavailableStoragePort());
    if (previousCdn === undefined) delete process.env["PUBLIC_CDN_DOMAIN"];
    else process.env["PUBLIC_CDN_DOMAIN"] = previousCdn;
  });

  it("rechecks review Asset state after issuing a storage grant", async () => {
    const assetId = await createAsset("REVIEW_READY");
    await createManifest(assetId, "REVIEW");
    storage.onCreateReviewGrant = async () => {
      await writeSql`
        UPDATE media_assets SET status = 'FAILED'
        WHERE id = ${assetId}::uuid
      `;
    };

    try {
      const response = await createReviewPlayback(
        post(`http://localhost/api/assets/${assetId}/play-session`),
      );
      expect(response.status).toBe(409);
      const tickets = await readSql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM playback_tickets
        WHERE asset_id = ${assetId}::uuid
      `;
      expect(tickets[0]?.count).toBe(0);
    } finally {
      storage.onCreateReviewGrant = null;
    }
  });

  it("serves the liveness probe without a body or dependencies", async () => {
    const response = await healthPing(
      new NextRequest("http://localhost/api/health/ping"),
    );
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("lists safe Asset projections and returns grouped counts", async () => {
    const uploading = await createAsset("UPLOADING");
    await createAsset("FAILED");
    const listed = await listAssets(
      new NextRequest("http://localhost/api/assets?status=UPLOADING&limit=10"),
    );
    expect(listed.status).toBe(200);
    const body = await listed.json();
    expect(
      body.items.some((item: { id: string }) => item.id === uploading),
    ).toBe(true);
    expect(body.items[0]).not.toHaveProperty("metadata");
    expect(body.items[0]).not.toHaveProperty("objectKey");
    const invalidCursor = await listAssets(
      new NextRequest("http://localhost/api/assets?cursor=not-a-cursor"),
    );
    expect(invalidCursor.status).toBe(400);
    const malformedCursor = Buffer.from("{}").toString("base64url");
    const malformedCursorResponse = await listAssets(
      new NextRequest(`http://localhost/api/assets?cursor=${malformedCursor}`),
    );
    expect(malformedCursorResponse.status).toBe(400);
    const invalidUuidCursor = Buffer.from(
      JSON.stringify({
        createdAt: "2030-01-01T00:00:00.000Z",
        id: "not-uuid",
      }),
    ).toString("base64url");
    const invalidUuidCursorResponse = await listAssets(
      new NextRequest(
        `http://localhost/api/assets?cursor=${invalidUuidCursor}`,
      ),
    );
    expect(invalidUuidCursorResponse.status).toBe(400);
    const invalidDateCursor = Buffer.from(
      JSON.stringify({
        createdAt: "not-a-date",
        id: uuidv7(),
      }),
    ).toString("base64url");
    const invalidDateCursorResponse = await listAssets(
      new NextRequest(
        `http://localhost/api/assets?cursor=${invalidDateCursor}`,
      ),
    );
    expect(invalidDateCursorResponse.status).toBe(400);
    const invalidLimit = await listAssets(
      new NextRequest("http://localhost/api/assets?limit=0"),
    );
    expect(invalidLimit.status).toBe(400);
    const invalidStatus = await listAssets(
      new NextRequest("http://localhost/api/assets?status=UNKNOWN"),
    );
    expect(invalidStatus.status).toBe(400);

    const prefix = `cursor-${uuidv7()}`;
    const pageAssetA = await createAsset("UPLOADING", `${prefix}-a.mp4`);
    const pageAssetB = await createAsset("UPLOADING", `${prefix}-b.mp4`);
    await writeSql`
      UPDATE media_assets
      SET created_at = '2030-01-01T00:00:00.000100Z'::timestamptz
      WHERE id = ANY(${[pageAssetA, pageAssetB]}::uuid[])
    `;
    const firstPage = await listAssets(
      new NextRequest(`http://localhost/api/assets?query=${prefix}&limit=1`),
    );
    const firstBody = await firstPage.json();
    expect(firstBody.items).toHaveLength(1);
    expect(firstBody.nextCursor).toEqual(expect.any(String));
    const secondPage = await listAssets(
      new NextRequest(
        `http://localhost/api/assets?query=${prefix}&limit=1&cursor=${encodeURIComponent(firstBody.nextCursor)}`,
      ),
    );
    const secondBody = await secondPage.json();
    expect(secondBody.items).toHaveLength(1);
    expect(secondBody.nextCursor).toBeNull();
    expect(new Set([firstBody.items[0].id, secondBody.items[0].id])).toEqual(
      new Set([pageAssetA, pageAssetB]),
    );

    const counted = await assetCounts(
      new NextRequest("http://localhost/api/assets/counts"),
    );
    expect(counted.status).toBe(200);
    const counts = (await counted.json()).counts;
    expect(Object.keys(counts).sort()).toEqual([
      "ABORTED",
      "FAILED",
      "PUBLISHED",
      "PUBLISHING",
      "REVIEW_READY",
      "TRANSCODING",
      "UPLOADING",
    ]);
    expect(counts.UPLOADING).toBeGreaterThanOrEqual(1);
    expect(counts.FAILED).toBeGreaterThanOrEqual(1);
  });

  it("maps Asset list/count DB failures to 500", async () => {
    const databaseRead = vi.spyOn(database, "readSql");
    try {
      databaseRead.mockRejectedValueOnce(new Error("Asset list query failed"));
      const listed = await listAssets(
        new NextRequest("http://localhost/api/assets"),
      );
      expect(listed.status).toBe(500);
      expect((await listed.json()).error.code).toBe("INTERNAL_ERROR");

      databaseRead.mockRejectedValueOnce(new Error("Counts query failed"));
      const counted = await assetCounts(
        new NextRequest("http://localhost/api/assets/counts"),
      );
      expect(counted.status).toBe(500);
      expect((await counted.json()).error.code).toBe("INTERNAL_ERROR");
    } finally {
      databaseRead.mockRestore();
    }
  });

  it("streams asset events and releases the connection on abort", async () => {
    await createAsset("TRANSCODING");
    const client = "198.51.100.76";
    const controller = new AbortController();
    const response = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", {
        headers: { "x-forwarded-for": client },
        signal: controller.signal,
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const reader = response.body?.getReader();
    expect(reader).toBeDefined();
    const first = await reader!.read();
    expect(new TextDecoder().decode(first.value)).toContain(": connected");
    controller.abort();
    expect((await reader!.read()).done).toBe(true);

    const reconnected = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", {
        headers: { "x-forwarded-for": client },
      }),
    );
    expect(reconnected.status).toBe(200);
    await reconnected.body?.cancel();
  });

  it("streams Asset updates after an invalid Last-Event-ID fallback", async () => {
    const assetId = await createAsset("UPLOADING");
    await writeSql`
      UPDATE media_assets
      SET updated_at = now() + interval '1 second'
      WHERE id = ${assetId}::uuid
    `;
    const response = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", {
        headers: {
          "x-forwarded-for": "198.51.100.78",
          "last-event-id": "not-a-timestamp",
        },
      }),
    );
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    const connected = await reader.read();
    expect(new TextDecoder().decode(connected.value)).toContain(": connected");

    let found = false;
    for (let index = 0; index < 100 && !found; index += 1) {
      const next = await Promise.race([
        reader.read(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3_000)),
      ]);
      if (next === null || next.done) break;
      found = new TextDecoder().decode(next.value).includes(assetId);
    }
    expect(found).toBe(true);
    await reader.cancel();
  });

  it("resumes SSE after a composite cursor when Assets share an update timestamp", async () => {
    const assetA = await createAsset("UPLOADING", "sse-cursor-a.mp4");
    const assetB = await createAsset("TRANSCODING", "sse-cursor-b.mp4");
    const ordered = await readSql<{ id: string }[]>`
      SELECT id FROM media_assets
      WHERE id = ANY(${[assetA, assetB]}::uuid[])
      ORDER BY id
    `;
    expect(ordered).toHaveLength(2);
    const timestamp = "2099-01-01T00:00:00.000Z";
    await writeSql`
      UPDATE media_assets SET updated_at = ${timestamp}::timestamptz
      WHERE id = ANY(${[assetA, assetB]}::uuid[])
    `;

    const response = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", {
        headers: {
          "x-forwarded-for": "198.51.100.79",
          "last-event-id": `${timestamp}|${ordered[0]!.id}`,
        },
      }),
    );
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    try {
      const connected = await reader.read();
      expect(new TextDecoder().decode(connected.value)).toContain(
        ": connected",
      );
      const next = await reader.read();
      const event = new TextDecoder().decode(next.value);
      expect(event).toContain(ordered[1]!.id);
      expect(event).toContain(`id: ${timestamp}|${ordered[1]!.id}`);
    } finally {
      await reader.cancel();
    }
  });

  it("closes SSE and releases its connection after a database poll failure", async () => {
    const client = "198.51.100.80";
    const readSqlSpy = vi
      .spyOn(database, "readSql")
      .mockRejectedValueOnce(new Error("Database poll failed"));
    const response = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", {
        headers: { "x-forwarded-for": client },
      }),
    );
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    try {
      const connected = await reader.read();
      expect(new TextDecoder().decode(connected.value)).toContain(
        ": connected",
      );
      const failure = await reader.read();
      expect(new TextDecoder().decode(failure.value)).toContain(
        '"code":"DEPENDENCY_UNAVAILABLE"',
      );
      expect(failure.done).toBe(false);
      const closed = await reader.read();
      expect(closed.done).toBe(true);
    } finally {
      await reader.cancel();
      readSqlSpy.mockRestore();
    }

    const reconnected = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", {
        headers: { "x-forwarded-for": client },
      }),
    );
    expect(reconnected.status).toBe(200);
    await reconnected.body?.cancel();
  });

  it("releases SSE resources on consumer cancel and permits reconnect", async () => {
    const headers = {
      "x-forwarded-for": "198.51.100.77",
      "last-event-id": "not-a-timestamp",
    };
    const first = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", { headers }),
    );
    expect(first.status).toBe(200);
    await first.body?.cancel();

    const second = await assetStream(
      new NextRequest("http://localhost/api/assets/stream", { headers }),
    );
    expect(second.status).toBe(200);
    await second.body?.cancel();
  });

  it("enforces the 300-connection SSE limit and releases canceled slots", async () => {
    const headers = { "x-forwarded-for": "203.0.113.25" };
    const request = () =>
      new NextRequest("http://localhost/api/assets/stream", { headers });
    const opened = await Promise.all(
      Array.from({ length: 300 }, () => assetStream(request())),
    );
    expect(opened.every((response) => response.status === 200)).toBe(true);

    const overflow = await assetStream(request());
    expect(overflow.status).toBe(429);
    expect((await overflow.json()).error.code).toBe("RATE_LIMITED");

    await Promise.all(opened.map((response) => response.body?.cancel()));
    const reopened = await assetStream(request());
    expect(reopened.status).toBe(200);
    await reopened.body?.cancel();
  });

  it("signs only a validated archive mapping and rejects missing tracks", async () => {
    const assetId = await createAsset("REVIEW_READY");
    const logicalTrackId = uuidv7();
    await writeSql`
      INSERT INTO logical_tracks (id, asset_id, track_type)
      VALUES (${logicalTrackId}::uuid, ${assetId}::uuid, 'VIDEO')
    `;
    const { mappingId, objectKey } = await createManifest(assetId, "ARCHIVE");
    await writeSql`
      INSERT INTO track_artifacts
        (id, asset_id, logical_track_id, status, object_key, byte_size, sha256,
         archive_mapping_id, validation_status, validated_at)
      VALUES
        (${uuidv7()}::uuid, ${assetId}::uuid, ${logicalTrackId}::uuid,
         'SUCCEEDED', ${objectKey}, 128, ${"c".repeat(64)}, ${mappingId}::uuid, 'VALID', now())
    `;
    const response = await archiveUrl(
      new NextRequest(
        `http://localhost/api/assets/${assetId}/archive-url?trackId=${logicalTrackId}`,
        { method: "POST" },
      ),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).expiresInSeconds).toBe(60);
    expect(storage.archiveKeys).toContain(objectKey);
    const invalidQuery = await archiveUrl(
      new NextRequest(`http://localhost/api/assets/${assetId}/archive-url`, {
        method: "POST",
      }),
    );
    expect(invalidQuery.status).toBe(400);
    storage.failArchiveSigning = true;
    const unavailable = await archiveUrl(
      new NextRequest(
        `http://localhost/api/assets/${assetId}/archive-url?trackId=${logicalTrackId}`,
        { method: "POST" },
      ),
    );
    expect(unavailable.status).toBe(503);
    storage.failArchiveSigning = false;
    storage.onSignArchiveRead = async () => {
      await writeSql`
        UPDATE storage_mappings SET validation_status = 'INVALID'
        WHERE id = ${mappingId}::uuid
      `;
    };
    try {
      const invalidatedMapping = await archiveUrl(
        new NextRequest(
          `http://localhost/api/assets/${assetId}/archive-url?trackId=${logicalTrackId}`,
          { method: "POST" },
        ),
      );
      expect(invalidatedMapping.status).toBe(404);
      const mappingState = await readSql<{ validation_status: string }[]>`
        SELECT validation_status FROM storage_mappings
        WHERE id = ${mappingId}::uuid
      `;
      expect(mappingState[0]?.validation_status).toBe("INVALID");
    } finally {
      storage.onSignArchiveRead = null;
    }
    await writeSql`
      UPDATE storage_mappings SET validation_status = 'VALID'
      WHERE id = ${mappingId}::uuid
    `;
    storage.onSignArchiveRead = async () => {
      await writeSql`
        UPDATE media_assets SET status = 'PUBLISHED'
        WHERE id = ${assetId}::uuid
      `;
    };
    try {
      const raced = await archiveUrl(
        new NextRequest(
          `http://localhost/api/assets/${assetId}/archive-url?trackId=${logicalTrackId}`,
          { method: "POST" },
        ),
      );
      expect(raced.status).toBe(409);
    } finally {
      storage.onSignArchiveRead = null;
    }
    await writeSql`UPDATE media_assets SET status = 'PUBLISHED' WHERE id = ${assetId}::uuid`;
    const published = await archiveUrl(
      new NextRequest(
        `http://localhost/api/assets/${assetId}/archive-url?trackId=${logicalTrackId}`,
        { method: "POST" },
      ),
    );
    expect(published.status).toBe(409);
    const missing = await archiveUrl(
      new NextRequest(
        `http://localhost/api/assets/${assetId}/archive-url?trackId=${uuidv7()}`,
        { method: "POST" },
      ),
    );
    expect(missing.status).toBe(404);

    const foreignAssetId = await createAsset("REVIEW_READY");
    const foreignTrackId = uuidv7();
    await writeSql`
      INSERT INTO logical_tracks (id, asset_id, track_type)
      VALUES (${foreignTrackId}::uuid, ${foreignAssetId}::uuid, 'VIDEO')
    `;
    await writeSql`
      UPDATE media_assets SET status = 'REVIEW_READY'
      WHERE id = ${assetId}::uuid
    `;
    await writeSql`
      INSERT INTO track_artifacts
        (id, asset_id, logical_track_id, status, object_key, byte_size, sha256,
         archive_mapping_id, validation_status, validated_at)
      VALUES
        (${uuidv7()}::uuid, ${assetId}::uuid, ${foreignTrackId}::uuid,
         'SUCCEEDED', ${objectKey}, 128, ${"d".repeat(64)}, ${mappingId}::uuid,
         'VALID', now())
    `;
    const signedCount = storage.archiveKeys.length;
    const mismatchedLogicalTrack = await archiveUrl(
      new NextRequest(
        `http://localhost/api/assets/${assetId}/archive-url?trackId=${foreignTrackId}`,
        { method: "POST" },
      ),
    );
    expect(mismatchedLogicalTrack.status).toBe(404);
    expect(storage.archiveKeys).toHaveLength(signedCount);

    storage.onSignArchiveRead = async () => {
      await writeSql`
        UPDATE logical_tracks SET asset_id = ${foreignAssetId}::uuid
        WHERE id = ${logicalTrackId}::uuid
      `;
    };
    try {
      const ownershipRace = await archiveUrl(
        new NextRequest(
          `http://localhost/api/assets/${assetId}/archive-url?trackId=${logicalTrackId}`,
          { method: "POST" },
        ),
      );
      expect(ownershipRace.status).toBe(404);
    } finally {
      storage.onSignArchiveRead = null;
      await writeSql`
        UPDATE logical_tracks SET asset_id = ${assetId}::uuid
        WHERE id = ${logicalTrackId}::uuid
      `;
    }
  });

  it("returns 404 when Archive references disappear after signing", async () => {
    async function createArchiveFixture() {
      const assetId = await createAsset("REVIEW_READY");
      const logicalTrackId = uuidv7();
      await writeSql`
        INSERT INTO logical_tracks (id, asset_id, track_type)
        VALUES (${logicalTrackId}::uuid, ${assetId}::uuid, 'VIDEO')
      `;
      const { mappingId, objectKey } = await createManifest(assetId, "ARCHIVE");
      await writeSql`
        INSERT INTO track_artifacts
          (id, asset_id, logical_track_id, status, object_key, byte_size, sha256,
           archive_mapping_id, validation_status, validated_at)
        VALUES
          (${uuidv7()}::uuid, ${assetId}::uuid, ${logicalTrackId}::uuid,
           'SUCCEEDED', ${objectKey}, 128, ${"e".repeat(64)}, ${mappingId}::uuid,
           'VALID', now())
      `;
      return { assetId, logicalTrackId, mappingId };
    }

    async function requestArchive(assetId: string, logicalTrackId: string) {
      return archiveUrl(
        new NextRequest(
          `http://localhost/api/assets/${assetId}/archive-url?trackId=${logicalTrackId}`,
          { method: "POST" },
        ),
      );
    }

    const missingMapping = await createArchiveFixture();
    storage.onSignArchiveRead = async () => {
      await writeSql`
        DELETE FROM storage_mappings WHERE id = ${missingMapping.mappingId}::uuid
      `;
    };
    try {
      const response = await requestArchive(
        missingMapping.assetId,
        missingMapping.logicalTrackId,
      );
      expect(response.status).toBe(404);
    } finally {
      storage.onSignArchiveRead = null;
    }

    const missingTrack = await createArchiveFixture();
    storage.onSignArchiveRead = async () => {
      await writeSql`
        DELETE FROM logical_tracks WHERE id = ${missingTrack.logicalTrackId}::uuid
      `;
    };
    try {
      const response = await requestArchive(
        missingTrack.assetId,
        missingTrack.logicalTrackId,
      );
      expect(response.status).toBe(404);
    } finally {
      storage.onSignArchiveRead = null;
    }

    const missingArtifact = await createArchiveFixture();
    storage.onSignArchiveRead = async () => {
      await writeSql`
        DELETE FROM track_artifacts
        WHERE asset_id = ${missingArtifact.assetId}::uuid
          AND logical_track_id = ${missingArtifact.logicalTrackId}::uuid
      `;
    };
    try {
      const response = await requestArchive(
        missingArtifact.assetId,
        missingArtifact.logicalTrackId,
      );
      expect(response.status).toBe(404);
    } finally {
      storage.onSignArchiveRead = null;
    }
  });

  it("publishes REVIEW_READY Assets and writes START_PUBLISHER atomically", async () => {
    const assetId = await createAsset("REVIEW_READY");
    const previousReadOnly = process.env["READ_ONLY_MODE"];
    process.env["READ_ONLY_MODE"] = "true";
    try {
      const readOnly = await publishAsset(
        post(`http://localhost/api/assets/${assetId}/publish`),
      );
      expect(readOnly.status).toBe(503);
    } finally {
      if (previousReadOnly === undefined) delete process.env["READ_ONLY_MODE"];
      else process.env["READ_ONLY_MODE"] = previousReadOnly;
    }
    const response = await publishAsset(
      post(`http://localhost/api/assets/${assetId}/publish`),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).status).toBe("PUBLISHING");
    const state = await readSql<{ status: string }[]>`
      SELECT status FROM media_assets WHERE id = ${assetId}::uuid
    `;
    const events = await readSql<{ event_type: string }[]>`
      SELECT event_type FROM outbox_events WHERE aggregate_id = ${assetId}::uuid
    `;
    expect(state[0]?.status).toBe("PUBLISHING");
    expect(events.map((event) => event.event_type)).toEqual([
      "START_PUBLISHER",
    ]);
    expect(
      (
        await publishAsset(
          post(`http://localhost/api/assets/${assetId}/publish`),
        )
      ).status,
    ).toBe(409);

    const missingAssetId = uuidv7();
    const missingPublish = await publishAsset(
      post(`http://localhost/api/assets/${missingAssetId}/publish`),
    );
    expect(missingPublish.status).toBe(409);
    const missingPublishState = await readSql<
      { asset_count: number; event_count: number }[]
    >`
      SELECT
        (SELECT count(*)::int FROM media_assets
         WHERE id = ${missingAssetId}::uuid) AS asset_count,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = ${missingAssetId}::uuid) AS event_count
    `;
    expect(missingPublishState[0]).toEqual({
      asset_count: 0,
      event_count: 0,
    });
  });

  it("retries FAILED Assets with a source and writes START_MASTER", async () => {
    const assetId = await createAsset("FAILED");
    await writeSql`
      INSERT INTO source_resources
        (id, asset_id, source_kind, object_key, original_filename, mime_type, byte_size)
      VALUES
        (${uuidv7()}::uuid, ${assetId}::uuid, 'VIDEO',
         ${`assets/${assetId}/raw/source.mp4`}, 'source.mp4', 'video/mp4', 2048)
    `;
    const response = await retryAsset(
      post(`http://localhost/api/assets/${assetId}/retry`),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).status).toBe("TRANSCODING");
    const state = await readSql<{ status: string }[]>`
      SELECT status FROM media_assets WHERE id = ${assetId}::uuid
    `;
    const events = await readSql<
      { event_type: string; payload: Record<string, unknown> }[]
    >`
      SELECT event_type, payload FROM outbox_events WHERE aggregate_id = ${assetId}::uuid
    `;
    expect(state[0]?.status).toBe("TRANSCODING");
    expect(events[0]?.event_type).toBe("START_MASTER");
    expect(events[0]?.payload["rawExtension"]).toBe(".mp4");
    expect(
      (await retryAsset(post(`http://localhost/api/assets/${assetId}/retry`)))
        .status,
    ).toBe(409);

    const missingAssetId = uuidv7();
    const missingRetry = await retryAsset(
      post(`http://localhost/api/assets/${missingAssetId}/retry`),
    );
    expect(missingRetry.status).toBe(409);
    const missingRetryState = await readSql<
      { asset_count: number; event_count: number }[]
    >`
      SELECT
        (SELECT count(*)::int FROM media_assets
         WHERE id = ${missingAssetId}::uuid) AS asset_count,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = ${missingAssetId}::uuid) AS event_count
    `;
    expect(missingRetryState[0]).toEqual({
      asset_count: 0,
      event_count: 0,
    });
  });

  it("rejects retry when a FAILED Asset has no source and preserves its state", async () => {
    const assetId = await createAsset("FAILED");
    const response = await retryAsset(
      post(`http://localhost/api/assets/${assetId}/retry`),
    );
    expect(response.status).toBe(409);
    const state = await readSql<{ status: string }[]>`
      SELECT status FROM media_assets WHERE id = ${assetId}::uuid
    `;
    expect(state[0]?.status).toBe("FAILED");
  });

  it("serializes concurrent publish and retry transitions to one Outbox event", async () => {
    const publishAssetId = await createAsset("REVIEW_READY");
    const retryAssetId = await createAsset("FAILED");
    await writeSql`
      INSERT INTO source_resources
        (id, asset_id, source_kind, object_key, original_filename, mime_type, byte_size)
      VALUES
        (${uuidv7()}::uuid, ${retryAssetId}::uuid, 'VIDEO',
         ${`assets/${retryAssetId}/raw/concurrent-retry.mp4`},
         'concurrent-retry.mp4', 'video/mp4', 2048)
    `;

    const [publishResponses, retryResponses] = await Promise.all([
      Promise.all([
        publishAsset(
          post(`http://localhost/api/assets/${publishAssetId}/publish`),
        ),
        publishAsset(
          post(`http://localhost/api/assets/${publishAssetId}/publish`),
        ),
      ]),
      Promise.all([
        retryAsset(post(`http://localhost/api/assets/${retryAssetId}/retry`)),
        retryAsset(post(`http://localhost/api/assets/${retryAssetId}/retry`)),
      ]),
    ]);

    expect(publishResponses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    expect(retryResponses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);

    const states = await readSql<
      { id: string; status: string; event_count: number }[]
    >`
      SELECT id, status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = media_assets.id) AS event_count
      FROM media_assets
      WHERE id = ANY(${[publishAssetId, retryAssetId]}::uuid[])
      ORDER BY id
    `;
    const published = states.find((row) => row.id === publishAssetId);
    const retried = states.find((row) => row.id === retryAssetId);
    expect(published).toEqual({
      id: publishAssetId,
      status: "PUBLISHING",
      event_count: 1,
    });
    expect(retried).toEqual({
      id: retryAssetId,
      status: "TRANSCODING",
      event_count: 1,
    });
  });

  it("rolls back retry, publish and Worker state when Outbox persistence fails", async () => {
    const retryAssetId = await createAsset("FAILED");
    const publishAssetId = await createAsset("REVIEW_READY");
    const workerAssetId = await createAsset("TRANSCODING");
    const jobId = uuidv7();
    await writeSql`
      INSERT INTO source_resources
        (id, asset_id, source_kind, object_key, original_filename, mime_type, byte_size)
      VALUES
        (${uuidv7()}::uuid, ${retryAssetId}::uuid, 'VIDEO',
         ${`assets/${retryAssetId}/raw/source.mp4`}, 'source.mp4', 'video/mp4', 2048)
    `;
    await writeSql`
      INSERT INTO segments
        (id, job_id, asset_id, segment_index, start_ms, end_ms, status)
      VALUES
        (${uuidv7()}::uuid, ${jobId}::uuid, ${workerAssetId}::uuid,
         0, 0, 1000, 'PENDING')
    `;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_control_plane_outbox_insert()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF NEW.event_type IN ('START_MASTER', 'START_PUBLISHER', 'START_PACKAGER') THEN
          RAISE EXCEPTION 'injected control-plane Outbox insert failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_control_plane_outbox_insert
      BEFORE INSERT ON outbox_events
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_control_plane_outbox_insert()
    `;

    try {
      const retryFailed = await retryAsset(
        post(`http://localhost/api/assets/${retryAssetId}/retry`),
      );
      expect(retryFailed.status).toBe(500);
      const retryState = await readSql<
        { status: string; event_count: number }[]
      >`
        SELECT status,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = ${retryAssetId}::uuid AND event_type = 'START_MASTER') AS event_count
        FROM media_assets WHERE id = ${retryAssetId}::uuid
      `;
      expect(retryState[0]).toEqual({ status: "FAILED", event_count: 0 });

      const publishFailed = await publishAsset(
        post(`http://localhost/api/assets/${publishAssetId}/publish`),
      );
      expect(publishFailed.status).toBe(500);
      const publishState = await readSql<
        { status: string; event_count: number }[]
      >`
        SELECT status,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = ${publishAssetId}::uuid AND event_type = 'START_PUBLISHER') AS event_count
        FROM media_assets WHERE id = ${publishAssetId}::uuid
      `;
      expect(publishState[0]).toEqual({
        status: "REVIEW_READY",
        event_count: 0,
      });

      const workerFailed = await chunkComplete(
        post("http://localhost/api/worker/chunk-complete", {
          assetId: workerAssetId,
          jobId,
          chunkIndex: 0,
          totalChunks: 1,
        }),
      );
      expect(workerFailed.status).toBe(500);
      const workerState = await readSql<
        { status: string; event_count: number }[]
      >`
        SELECT s.status,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = ${workerAssetId}::uuid AND event_type = 'START_PACKAGER') AS event_count
        FROM segments s WHERE s.job_id = ${jobId}::uuid
      `;
      expect(workerState[0]).toEqual({ status: "PENDING", event_count: 0 });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_control_plane_outbox_insert ON outbox_events
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_control_plane_outbox_insert()
      `;
    }

    expect(
      (
        await retryAsset(
          post(`http://localhost/api/assets/${retryAssetId}/retry`),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await publishAsset(
          post(`http://localhost/api/assets/${publishAssetId}/publish`),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await chunkComplete(
          post("http://localhost/api/worker/chunk-complete", {
            assetId: workerAssetId,
            jobId,
            chunkIndex: 0,
            totalChunks: 1,
          }),
        )
      ).status,
    ).toBe(200);

    const recovered = await readSql<
      { asset_id: string; status: string; event_count: number }[]
    >`
      SELECT id AS asset_id, status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = media_assets.id) AS event_count
      FROM media_assets
      WHERE id = ANY(${[retryAssetId, publishAssetId, workerAssetId]}::uuid[])
      ORDER BY id
    `;
    expect(recovered).toHaveLength(3);
    expect(recovered.every((row) => row.event_count === 1)).toBe(true);
    const retryState = recovered.find((row) => row.asset_id === retryAssetId);
    const publishState = recovered.find(
      (row) => row.asset_id === publishAssetId,
    );
    const workerState = await readSql<{ status: string }[]>`
      SELECT status FROM segments WHERE job_id = ${jobId}::uuid
    `;
    expect(retryState?.status).toBe("TRANSCODING");
    expect(publishState?.status).toBe("PUBLISHING");
    expect(workerState[0]?.status).toBe("SUCCEEDED");
  });

  it("rejects invalid and non-published share link creation", async () => {
    const assetId = await createAsset("UPLOADING");
    const invalid = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 0,
        expiresInHours: 1,
      }),
    );
    expect(invalid.status).toBe(400);
    const conflict = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    expect(conflict.status).toBe(409);

    const missingAssetId = uuidv7();
    const missing = await createShareLink(
      post(`http://localhost/api/assets/${missingAssetId}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    expect(missing.status).toBe(404);
    const missingLinks = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM asset_share_links
      WHERE asset_id = ${missingAssetId}::uuid
    `;
    expect(missingLinks[0]?.count).toBe(0);
  });

  it("rolls back ShareLink creation when persistence fails", async () => {
    const assetId = await createAsset(
      "PUBLISHED",
      "share-link-insert-failure.mp4",
    );
    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_share_link_insert()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM media_assets
          WHERE id = NEW.asset_id
            AND original_filename = 'share-link-insert-failure.mp4'
        ) THEN
          RAISE EXCEPTION 'injected ShareLink insert failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_share_link_insert
      BEFORE INSERT ON asset_share_links
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_share_link_insert()
    `;

    try {
      const failed = await createShareLink(
        post(`http://localhost/api/assets/${assetId}/share`, {
          maxViews: 2,
          expiresInHours: 1,
        }),
      );
      expect(failed.status).toBe(500);
      const state = await readSql<
        { asset_status: string; share_link_count: number }[]
      >`
        SELECT a.status AS asset_status,
          (SELECT count(*)::int FROM asset_share_links
           WHERE asset_id = a.id) AS share_link_count
        FROM media_assets a WHERE a.id = ${assetId}::uuid
      `;
      expect(state[0]).toEqual({
        asset_status: "PUBLISHED",
        share_link_count: 0,
      });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_share_link_insert ON asset_share_links
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_share_link_insert()
      `;
    }
  });

  it("creates share links only for PUBLISHED Assets and consumes one view", async () => {
    const assetId = await createAsset("PUBLISHED");
    const { objectKey } = await createManifest(assetId, "PUBLIC");
    delete process.env["PUBLIC_CDN_DOMAIN"];
    const created = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    expect(created.status).toBe(201);
    const share = await created.json();
    const digest = digestOpaqueToken(share.token);
    const stored = await readSql<
      { token_digest: string; view_count: number }[]
    >`
      SELECT token_digest, view_count FROM asset_share_links
      WHERE id = ${share.shareLinkId}::uuid
    `;
    expect(stored[0]?.token_digest).toBe(digest);
    expect(stored[0]?.view_count).toBe(0);
    const cdnUnavailable = await playShare(
      post(`http://localhost/api/share/${share.token}/play`),
    );
    expect(cdnUnavailable.status).toBe(503);
    const cdnUnavailableState = await readSql<
      { view_count: number; ticket_count: number }[]
    >`
      SELECT view_count,
        (SELECT count(*)::int FROM playback_tickets
         WHERE asset_id = ${assetId}::uuid) AS ticket_count
      FROM asset_share_links WHERE id = ${share.shareLinkId}::uuid
    `;
    expect(cdnUnavailableState[0]).toEqual({
      view_count: 0,
      ticket_count: 0,
    });

    process.env["PUBLIC_CDN_DOMAIN"] = "not-a-valid-url";
    const malformedCdn = await playShare(
      post(`http://localhost/api/share/${share.token}/play`),
    );
    expect(malformedCdn.status).toBe(500);
    const malformedCdnState = await readSql<
      { view_count: number; ticket_count: number }[]
    >`
      SELECT view_count,
        (SELECT count(*)::int FROM playback_tickets
         WHERE asset_id = ${assetId}::uuid) AS ticket_count
      FROM asset_share_links WHERE id = ${share.shareLinkId}::uuid
    `;
    expect(malformedCdnState[0]).toEqual({
      view_count: 0,
      ticket_count: 0,
    });

    process.env["PUBLIC_CDN_DOMAIN"] = "https://cdn.example.test/";

    const played = await playShare(
      post(`http://localhost/api/share/${share.token}/play`),
    );
    expect(played.status).toBe(200);
    const playback = await played.json();
    expect(playback.manifestUrl).toBe(
      new URL(objectKey, "https://cdn.example.test/").toString(),
    );
    expect(playback.viewCount).toBe(1);
    const after = await readSql<{ view_count: number }[]>`
      SELECT view_count FROM asset_share_links WHERE id = ${share.shareLinkId}::uuid
    `;
    expect(after[0]?.view_count).toBe(1);
    expect(
      (await playShare(post(`http://localhost/api/share/${share.token}/play`)))
        .status,
    ).toBe(404);

    const raceLinkResponse = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    const raceLink = await raceLinkResponse.json();
    const raceResults = await Promise.all([
      playShare(post(`http://localhost/api/share/${raceLink.token}/play`)),
      playShare(post(`http://localhost/api/share/${raceLink.token}/play`)),
    ]);
    expect(raceResults.map((response) => response.status).sort()).toEqual([
      200, 404,
    ]);
    const raceState = await readSql<{ view_count: number }[]>`
      SELECT view_count FROM asset_share_links WHERE id = ${raceLink.shareLinkId}::uuid
    `;
    expect(raceState[0]?.view_count).toBe(1);

    expect(
      (await playShare(post("http://localhost/api/share/bad/play"))).status,
    ).toBe(404);

    const absentShareToken = issueOpaqueToken();
    const absentShare = await playShare(
      post(`http://localhost/api/share/${absentShareToken.token}/play`),
    );
    expect(absentShare.status).toBe(404);
    const absentShareRows = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM asset_share_links
      WHERE token_digest = ${absentShareToken.digest}
    `;
    expect(absentShareRows[0]?.count).toBe(0);

    const revokedLinkResponse = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    const revokedLink = await revokedLinkResponse.json();
    await writeSql`
      UPDATE asset_share_links SET revoked_at = now()
      WHERE id = ${revokedLink.shareLinkId}::uuid
    `;
    expect(
      (
        await playShare(
          post(`http://localhost/api/share/${revokedLink.token}/play`),
        )
      ).status,
    ).toBe(404);

    const expiredLinkResponse = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    const expiredLink = await expiredLinkResponse.json();
    await writeSql`
      UPDATE asset_share_links
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${expiredLink.shareLinkId}::uuid
    `;
    expect(
      (
        await playShare(
          post(`http://localhost/api/share/${expiredLink.token}/play`),
        )
      ).status,
    ).toBe(404);

    const missingManifestAsset = await createAsset("PUBLISHED");
    const missingManifestLink = await createShareLink(
      post(`http://localhost/api/assets/${missingManifestAsset}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    const missingManifest = await missingManifestLink.json();
    expect(
      (
        await playShare(
          post(`http://localhost/api/share/${missingManifest.token}/play`),
        )
      ).status,
    ).toBe(404);
    const missingManifestState = await readSql<
      { view_count: number; ticket_count: number }[]
    >`
      SELECT view_count,
        (SELECT count(*)::int FROM playback_tickets
         WHERE asset_id = ${missingManifestAsset}::uuid) AS ticket_count
      FROM asset_share_links WHERE id = ${missingManifest.shareLinkId}::uuid
    `;
    expect(missingManifestState[0]).toEqual({
      view_count: 0,
      ticket_count: 0,
    });

    const missingAssetId = uuidv7();
    const missingAssetLinkId = uuidv7();
    const missingAssetToken = issueOpaqueToken();
    await writeSql`
      INSERT INTO asset_share_links
        (id, asset_id, token_digest, max_views, view_count, expires_at)
      VALUES (
        ${missingAssetLinkId}::uuid,
        ${missingAssetId}::uuid,
        ${missingAssetToken.digest},
        1,
        0,
        now() + interval '1 hour'
      )
    `;
    const missingAssetPlay = await playShare(
      post(`http://localhost/api/share/${missingAssetToken.token}/play`),
    );
    expect(missingAssetPlay.status).toBe(409);
    const missingAssetState = await readSql<
      { view_count: number; ticket_count: number }[]
    >`
      SELECT view_count,
        (SELECT count(*)::int FROM playback_tickets
         WHERE asset_id = ${missingAssetId}::uuid) AS ticket_count
      FROM asset_share_links WHERE id = ${missingAssetLinkId}::uuid
    `;
    expect(missingAssetState[0]).toEqual({
      view_count: 0,
      ticket_count: 0,
    });

    const suppressedLinkResponse = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 17,
        expiresInHours: 1,
      }),
    );
    expect(suppressedLinkResponse.status).toBe(201);
    const suppressedLink = await suppressedLinkResponse.json();
    const suppressedTicketsBefore = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM playback_tickets
      WHERE asset_id = ${assetId}::uuid
    `;
    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_suppress_share_view_increment()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.max_views = 17 AND NEW.view_count = OLD.view_count + 1 THEN
          RETURN NULL;
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_share_view_increment
      BEFORE UPDATE OF view_count ON asset_share_links
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_share_view_increment()
    `;
    try {
      const suppressed = await playShare(
        post(`http://localhost/api/share/${suppressedLink.token}/play`),
      );
      expect(suppressed.status).toBe(409);
      const suppressedState = await readSql<
        { view_count: number; ticket_count: number }[]
      >`
        SELECT view_count,
          (SELECT count(*)::int FROM playback_tickets
           WHERE asset_id = ${assetId}::uuid) AS ticket_count
        FROM asset_share_links WHERE id = ${suppressedLink.shareLinkId}::uuid
      `;
      expect(suppressedState[0]).toEqual({
        view_count: 0,
        ticket_count: suppressedTicketsBefore[0]?.count,
      });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_share_view_increment ON asset_share_links
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_suppress_share_view_increment()
      `;
    }

    const secondLink = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 2,
        expiresInHours: 1,
      }),
    );
    const second = await secondLink.json();
    const unpublishedTicketsBefore = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM playback_tickets
      WHERE asset_id = ${assetId}::uuid
    `;
    await writeSql`UPDATE media_assets SET status = 'PUBLISHING' WHERE id = ${assetId}::uuid`;
    expect(
      (await playShare(post(`http://localhost/api/share/${second.token}/play`)))
        .status,
    ).toBe(409);
    const unpublishedState = await readSql<
      { view_count: number; ticket_count: number }[]
    >`
      SELECT view_count,
        (SELECT count(*)::int FROM playback_tickets
         WHERE asset_id = ${assetId}::uuid) AS ticket_count
      FROM asset_share_links WHERE id = ${second.shareLinkId}::uuid
    `;
    expect(unpublishedState[0]).toEqual({
      view_count: 0,
      ticket_count: unpublishedTicketsBefore[0]?.count,
    });
  });

  it("rolls back ShareLink view consumption when PlaybackTicket persistence fails", async () => {
    const assetId = await createAsset(
      "PUBLISHED",
      "share-playback-ticket-failure.mp4",
    );
    await createManifest(assetId, "PUBLIC");
    const previousCdn = process.env["PUBLIC_CDN_DOMAIN"];
    process.env["PUBLIC_CDN_DOMAIN"] = "https://cdn.example.test/";
    const created = await createShareLink(
      post(`http://localhost/api/assets/${assetId}/share`, {
        maxViews: 1,
        expiresInHours: 1,
      }),
    );
    expect(created.status).toBe(201);
    const share = await created.json();

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_playback_ticket_insert()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM media_assets
          WHERE id = NEW.asset_id
            AND original_filename = 'share-playback-ticket-failure.mp4'
        ) THEN
          RAISE EXCEPTION 'injected PlaybackTicket insert failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_playback_ticket_insert
      BEFORE INSERT ON playback_tickets
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_playback_ticket_insert()
    `;

    try {
      const failed = await playShare(
        post(`http://localhost/api/share/${share.token}/play`),
      );
      expect(failed.status).toBe(500);
      const rolledBack = await readSql<
        { view_count: number; ticket_count: number }[]
      >`
        SELECT view_count,
          (SELECT count(*)::int FROM playback_tickets
           WHERE asset_id = ${assetId}::uuid) AS ticket_count
        FROM asset_share_links WHERE id = ${share.shareLinkId}::uuid
      `;
      expect(rolledBack[0]).toEqual({ view_count: 0, ticket_count: 0 });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_playback_ticket_insert ON playback_tickets
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_playback_ticket_insert()
      `;
    }

    const recovered = await playShare(
      post(`http://localhost/api/share/${share.token}/play`),
    );
    expect(recovered.status).toBe(200);
    expect((await recovered.json()).viewCount).toBe(1);
    const committed = await readSql<
      { view_count: number; ticket_count: number }[]
    >`
      SELECT view_count,
        (SELECT count(*)::int FROM playback_tickets
         WHERE asset_id = ${assetId}::uuid) AS ticket_count
      FROM asset_share_links WHERE id = ${share.shareLinkId}::uuid
    `;
    expect(committed[0]).toEqual({ view_count: 1, ticket_count: 1 });

    if (previousCdn === undefined) delete process.env["PUBLIC_CDN_DOMAIN"];
    else process.env["PUBLIC_CDN_DOMAIN"] = previousCdn;
  });

  it("reports Handoff status without exposing its token digest", async () => {
    const created = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(created.status).toBe(201);
    const ticket = await created.json();
    const response = await handoffStatus(
      new NextRequest(`http://localhost/api/handoff/${ticket.token}/status`),
    );
    expect(response.status).toBe(200);
    const status = await response.json();
    expect(status.status).toBe("ACTIVE");
    expect(status.assetId).toBeNull();
    expect(status).not.toHaveProperty("tokenDigest");
    const malformed = await handoffStatus(
      new NextRequest("http://localhost/api/handoff/bad/status"),
    );
    expect(malformed.status).toBe(404);
    const missing = await handoffStatus(
      new NextRequest(`http://localhost/api/handoff/${uuidv7()}/status`),
    );
    expect(missing.status).toBe(404);

    const malformedClaim = await claimHandoff(
      new NextRequest("http://localhost/api/handoff/not-a-token/claim"),
    );
    expect(malformedClaim.status).toBe(404);

    const absentTicket = issueOpaqueToken();
    const absentClaim = await claimHandoff(
      new NextRequest(
        `http://localhost/api/handoff/${absentTicket.token}/claim`,
      ),
    );
    expect(absentClaim.status).toBe(404);
    const absentDigestRows = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM mobile_handoff_tickets
      WHERE token_digest = ${digestOpaqueToken(absentTicket.token)}
    `;
    expect(absentDigestRows[0]?.count).toBe(0);

    const expiredHandoff = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    const expiredTicket = await expiredHandoff.json();
    await writeSql`
      UPDATE mobile_handoff_tickets
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${expiredTicket.ticketId}::uuid
    `;
    const expired = await handoffStatus(
      new NextRequest(
        `http://localhost/api/handoff/${expiredTicket.token}/status`,
      ),
    );
    expect(expired.status).toBe(200);
    expect((await expired.json()).status).toBe("EXPIRED");
    const expiredClaim = await claimHandoff(
      new NextRequest(
        `http://localhost/api/handoff/${expiredTicket.token}/claim`,
      ),
    );
    expect(expiredClaim.status).toBe(404);
  });

  it("reports healthy, degraded and failed storage health with cache semantics", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      storage.healthy = true;
      const healthy = await systemHealth(
        new NextRequest("http://localhost/api/system/health"),
      );
      expect(healthy.status).toBe(200);
      const healthyBody = await healthy.json();
      expect(healthyBody).toEqual({
        status: "ok",
        dependencies: { database: "ok", storage: "ok" },
      });

      storage.healthy = false;
      const cachedHealthy = await systemHealth(
        new NextRequest("http://localhost/api/system/health"),
      );
      expect(cachedHealthy.status).toBe(200);
      expect(await cachedHealthy.json()).toEqual(healthyBody);

      vi.setSystemTime(Date.now() + 30_001);
      const degraded = await systemHealth(
        new NextRequest("http://localhost/api/system/health"),
      );
      expect(degraded.status).toBe(503);
      const degradedBody = await degraded.json();
      expect(degradedBody).toEqual({
        status: "degraded",
        dependencies: { database: "ok", storage: "unavailable" },
      });

      storage.failHealth = true;
      await vi.advanceTimersByTimeAsync(30_001);
      const failed = await systemHealth(
        new NextRequest("http://localhost/api/system/health"),
      );
      expect(failed.status).toBe(503);
      expect(await failed.json()).toEqual(degradedBody);
    } finally {
      storage.healthy = true;
      storage.failHealth = false;
      vi.useRealTimers();
    }
  });

  it("reports database-only and combined dependency failures", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const databaseRead = vi.spyOn(database, "readSql");
    try {
      storage.healthy = true;
      storage.failHealth = false;
      await vi.advanceTimersByTimeAsync(100_001);
      databaseRead.mockRejectedValueOnce(
        new Error("Database health check failed"),
      );
      const databaseUnavailable = await systemHealth(
        new NextRequest("http://localhost/api/system/health"),
      );
      expect(databaseUnavailable.status).toBe(503);
      expect(await databaseUnavailable.json()).toEqual({
        status: "degraded",
        dependencies: { database: "unavailable", storage: "ok" },
      });

      await vi.advanceTimersByTimeAsync(30_001);
      storage.failHealth = true;
      databaseRead.mockRejectedValueOnce(
        new Error("Database health check failed"),
      );
      const bothUnavailable = await systemHealth(
        new NextRequest("http://localhost/api/system/health"),
      );
      expect(bothUnavailable.status).toBe(503);
      expect(await bothUnavailable.json()).toEqual({
        status: "degraded",
        dependencies: {
          database: "unavailable",
          storage: "unavailable",
        },
      });
    } finally {
      databaseRead.mockRestore();
      storage.healthy = true;
      storage.failHealth = false;
      vi.useRealTimers();
    }
  });

  it("accepts valid QoE telemetry without changing Asset state", async () => {
    const assetId = await createAsset("REVIEW_READY");
    const response = await submitQoe(
      post("http://localhost/api/telemetry/qoe", {
        assetId,
        startupTimeMs: 1250,
        rebufferCount: 1,
      }),
    );
    expect(response.status).toBe(202);
    expect((await response.json()).accepted).toBe(true);
    const state = await readSql<{ status: string }[]>`
      SELECT status FROM media_assets WHERE id = ${assetId}::uuid
    `;
    expect(state[0]?.status).toBe("REVIEW_READY");
    const outbox = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id = ${assetId}::uuid
    `;
    expect(outbox[0]?.count).toBe(0);

    const unassociated = await submitQoe(
      post("http://localhost/api/telemetry/qoe", {
        selectedHeight: 1080,
        videoCodec: "h264",
      }),
    );
    expect(unassociated.status).toBe(202);
    expect((await unassociated.json()).accepted).toBe(true);

    const missingAsset = await submitQoe(
      post("http://localhost/api/telemetry/qoe", {
        assetId: uuidv7(),
        startupTimeMs: 100,
      }),
    );
    expect(missingAsset.status).toBe(404);
    const afterMissingAsset = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id = ${assetId}::uuid
    `;
    expect(afterMissingAsset[0]?.count).toBe(0);

    const invalid = await submitQoe(
      post("http://localhost/api/telemetry/qoe", {}),
    );
    expect(invalid.status).toBe(400);
  });

  it("maps QoE Asset-association database failure to a server error", async () => {
    const databaseRead = vi.spyOn(database, "readSql");
    databaseRead.mockRejectedValueOnce(new Error("QoE Asset lookup failed"));
    try {
      const response = await submitQoe(
        post("http://localhost/api/telemetry/qoe", {
          assetId: uuidv7(),
          startupTimeMs: 100,
        }),
      );
      expect(response.status).toBe(500);
      expect((await response.json()).error.code).toBe("INTERNAL_ERROR");
    } finally {
      databaseRead.mockRestore();
    }
  });

  it("completes Worker chunks idempotently before emitting START_PACKAGER", async () => {
    const assetId = await createAsset("TRANSCODING");
    const jobId = uuidv7();
    const segmentIds = [uuidv7(), uuidv7()];
    const failedJobId = uuidv7();
    await writeSql`
      INSERT INTO segments (id, job_id, asset_id, segment_index, start_ms, end_ms)
      VALUES
        (${segmentIds[0]}::uuid, ${jobId}::uuid, ${assetId}::uuid, 0, 0, 1000),
        (${segmentIds[1]}::uuid, ${jobId}::uuid, ${assetId}::uuid, 1, 1000, 2000)
    `;
    await writeSql`
      INSERT INTO segments
        (id, job_id, asset_id, segment_index, start_ms, end_ms, status)
      VALUES
        (${uuidv7()}::uuid, ${failedJobId}::uuid, ${assetId}::uuid, 0, 0, 1000, 'FAILED')
    `;
    const payload = (chunkIndex: number) => ({
      assetId,
      jobId,
      chunkIndex,
      totalChunks: 2,
    });
    const concurrent = await Promise.all([
      chunkComplete(
        post("http://localhost/api/worker/chunk-complete", payload(0)),
      ),
      chunkComplete(
        post("http://localhost/api/worker/chunk-complete", payload(0)),
      ),
    ]);
    expect(concurrent.map((response) => response.status)).toEqual([200, 200]);
    const concurrentBodies = await Promise.all(
      concurrent.map((response) => response.json()),
    );
    expect(concurrentBodies.filter((body) => body.duplicate)).toHaveLength(1);
    expect(
      concurrentBodies.filter((body) => body.duplicate === false),
    ).toHaveLength(1);
    const last = await chunkComplete(
      post("http://localhost/api/worker/chunk-complete", payload(1)),
    );
    expect((await last.json()).completed).toBe(true);
    const events = await readSql<{ event_type: string }[]>`
      SELECT event_type FROM outbox_events
      WHERE aggregate_id = ${assetId}::uuid AND event_type = 'START_PACKAGER'
    `;
    expect(events).toHaveLength(1);
    const segments = await readSql<{ status: string }[]>`
      SELECT status FROM segments WHERE job_id = ${jobId}::uuid ORDER BY segment_index
    `;
    expect(segments.slice(0, 2).map((row) => row.status)).toEqual([
      "SUCCEEDED",
      "SUCCEEDED",
    ]);
    expect(
      (
        await chunkComplete(
          post("http://localhost/api/worker/chunk-complete", {
            assetId,
            jobId: failedJobId,
            chunkIndex: 0,
            totalChunks: 1,
          }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await chunkComplete(
          post("http://localhost/api/worker/chunk-complete", {
            assetId,
            jobId: uuidv7(),
            chunkIndex: 0,
            totalChunks: 1,
          }),
        )
      ).status,
    ).toBe(404);
  });

  it("rejects Worker callbacks when declared chunk totals differ from persisted segments", async () => {
    const assetId = await createAsset("TRANSCODING");
    const smallerJobId = uuidv7();
    const largerJobId = uuidv7();
    await writeSql`
      INSERT INTO segments (id, job_id, asset_id, segment_index, start_ms, end_ms)
      VALUES
        (${uuidv7()}::uuid, ${smallerJobId}::uuid, ${assetId}::uuid, 0, 0, 1000),
        (${uuidv7()}::uuid, ${smallerJobId}::uuid, ${assetId}::uuid, 1, 1000, 2000),
        (${uuidv7()}::uuid, ${largerJobId}::uuid, ${assetId}::uuid, 0, 0, 1000),
        (${uuidv7()}::uuid, ${largerJobId}::uuid, ${assetId}::uuid, 1, 1000, 2000)
    `;

    const smallerTotal = await chunkComplete(
      post("http://localhost/api/worker/chunk-complete", {
        assetId,
        jobId: smallerJobId,
        chunkIndex: 0,
        totalChunks: 1,
      }),
    );
    const largerTotal = await chunkComplete(
      post("http://localhost/api/worker/chunk-complete", {
        assetId,
        jobId: largerJobId,
        chunkIndex: 0,
        totalChunks: 3,
      }),
    );
    expect([smallerTotal.status, largerTotal.status]).toEqual([409, 409]);

    const states = await readSql<{ job_id: string; status: string }[]>`
      SELECT job_id, status FROM segments
      WHERE job_id = ANY(${[smallerJobId, largerJobId]}::uuid[])
      ORDER BY job_id, segment_index
    `;
    expect(states).toEqual([
      { job_id: smallerJobId, status: "PENDING" },
      { job_id: smallerJobId, status: "PENDING" },
      { job_id: largerJobId, status: "PENDING" },
      { job_id: largerJobId, status: "PENDING" },
    ]);
    const events = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id = ${assetId}::uuid AND event_type = 'START_PACKAGER'
    `;
    expect(events[0]?.count).toBe(0);
  });

  it("serializes concurrent completion of distinct final Worker chunks", async () => {
    const assetId = await createAsset("TRANSCODING");
    const jobId = uuidv7();
    await writeSql`
      INSERT INTO segments (id, job_id, asset_id, segment_index, start_ms, end_ms)
      VALUES
        (${uuidv7()}::uuid, ${jobId}::uuid, ${assetId}::uuid, 0, 0, 1000),
        (${uuidv7()}::uuid, ${jobId}::uuid, ${assetId}::uuid, 1, 1000, 2000)
    `;

    // A sequence provides a cross-transaction rendezvous: with the old FOR SHARE
    // lock both callbacks enter this trigger before either count query; with the
    // Asset FOR UPDATE fence, the first callback times out and commits before the
    // second can reach the trigger.
    await writeSql`CREATE SEQUENCE public.test_worker_chunk_barrier_seq START 1`;
    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_worker_chunk_barrier()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      DECLARE
        call_number bigint;
        deadline timestamptz;
      BEGIN
        IF OLD.status = 'PENDING' AND NEW.status = 'SUCCEEDED' THEN
          call_number := nextval('public.test_worker_chunk_barrier_seq');
          IF call_number = 1 THEN
            deadline := clock_timestamp() + interval '500 milliseconds';
            WHILE (SELECT last_value FROM public.test_worker_chunk_barrier_seq) < 2
              AND clock_timestamp() < deadline LOOP
              PERFORM pg_sleep(0.01);
            END LOOP;
          END IF;
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_worker_chunk_barrier
      BEFORE UPDATE OF status ON segments
      FOR EACH ROW EXECUTE FUNCTION public.test_worker_chunk_barrier()
    `;

    try {
      const responses = await Promise.all([
        chunkComplete(
          post("http://localhost/api/worker/chunk-complete", {
            assetId,
            jobId,
            chunkIndex: 0,
            totalChunks: 2,
          }),
        ),
        chunkComplete(
          post("http://localhost/api/worker/chunk-complete", {
            assetId,
            jobId,
            chunkIndex: 1,
            totalChunks: 2,
          }),
        ),
      ]);
      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      const bodies = await Promise.all(
        responses.map((response) => response.json()),
      );
      expect(bodies.map((body) => body.completed).sort()).toEqual([
        false,
        true,
      ]);
      expect(bodies.every((body) => body.duplicate === false)).toBe(true);

      const segments = await readSql<{ status: string }[]>`
        SELECT status FROM segments WHERE job_id = ${jobId}::uuid ORDER BY segment_index
      `;
      expect(segments.map((row) => row.status)).toEqual([
        "SUCCEEDED",
        "SUCCEEDED",
      ]);
      const events = await readSql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM outbox_events
        WHERE aggregate_id = ${assetId}::uuid AND event_type = 'START_PACKAGER'
      `;
      expect(events[0]?.count).toBe(1);
    } finally {
      await writeSql`DROP TRIGGER IF EXISTS test_worker_chunk_barrier ON segments`;
      await writeSql`DROP FUNCTION IF EXISTS public.test_worker_chunk_barrier()`;
      await writeSql`DROP SEQUENCE IF EXISTS public.test_worker_chunk_barrier_seq`;
    }
  });

  it("rejects Worker callbacks for missing or non-TRANSCODING Assets", async () => {
    const failedAssetId = await createAsset("FAILED");
    const missingAssetId = uuidv7();
    const failedJobId = uuidv7();
    const missingJobId = uuidv7();
    await writeSql`
      INSERT INTO segments
        (id, job_id, asset_id, segment_index, start_ms, end_ms, status)
      VALUES
        (${uuidv7()}::uuid, ${failedJobId}::uuid, ${failedAssetId}::uuid,
         0, 0, 1000, 'PENDING'),
        (${uuidv7()}::uuid, ${missingJobId}::uuid, ${missingAssetId}::uuid,
         0, 0, 1000, 'PENDING')
    `;

    const failedAssetResponse = await chunkComplete(
      post("http://localhost/api/worker/chunk-complete", {
        assetId: failedAssetId,
        jobId: failedJobId,
        chunkIndex: 0,
        totalChunks: 1,
      }),
    );
    expect(failedAssetResponse.status).toBe(409);
    const missingAssetResponse = await chunkComplete(
      post("http://localhost/api/worker/chunk-complete", {
        assetId: missingAssetId,
        jobId: missingJobId,
        chunkIndex: 0,
        totalChunks: 1,
      }),
    );
    expect(missingAssetResponse.status).toBe(404);

    const segments = await readSql<{ job_id: string; status: string }[]>`
      SELECT job_id, status FROM segments
      WHERE job_id = ANY(${[failedJobId, missingJobId]}::uuid[])
      ORDER BY job_id
    `;
    expect(segments).toEqual([
      { job_id: failedJobId, status: "PENDING" },
      { job_id: missingJobId, status: "PENDING" },
    ]);
    const events = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id = ANY(${[failedAssetId, missingAssetId]}::uuid[])
        AND event_type = 'START_PACKAGER'
    `;
    expect(events[0]?.count).toBe(0);
  });

  it("rejects zero-row Worker completion and rolls back failed packager persistence", async () => {
    const assetId = await createAsset("TRANSCODING");
    const jobId = uuidv7();
    await writeSql`
      INSERT INTO segments (id, job_id, asset_id, segment_index, start_ms, end_ms)
      VALUES (${uuidv7()}::uuid, ${jobId}::uuid, ${assetId}::uuid, 0, 0, 1000)
    `;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_suppress_worker_segment_completion()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.status = 'PENDING' AND NEW.status = 'SUCCEEDED' THEN
          RETURN NULL;
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_worker_segment_completion
      BEFORE UPDATE OF status ON segments
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_worker_segment_completion()
    `;
    try {
      const suppressed = await chunkComplete(
        post("http://localhost/api/worker/chunk-complete", {
          assetId,
          jobId,
          chunkIndex: 0,
          totalChunks: 1,
        }),
      );
      expect(suppressed.status).toBe(409);
      const pending = await readSql<{ status: string }[]>`
        SELECT status FROM segments WHERE job_id = ${jobId}::uuid
      `;
      expect(pending[0]?.status).toBe("PENDING");
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_worker_segment_completion ON segments
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_suppress_worker_segment_completion()
      `;
    }

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_worker_packager_outbox()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF NEW.event_type = 'START_PACKAGER' THEN
          RAISE EXCEPTION 'injected START_PACKAGER persistence failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_worker_packager_outbox
      BEFORE INSERT ON outbox_events
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_worker_packager_outbox()
    `;
    try {
      const failed = await chunkComplete(
        post("http://localhost/api/worker/chunk-complete", {
          assetId,
          jobId,
          chunkIndex: 0,
          totalChunks: 1,
        }),
      );
      expect(failed.status).toBe(500);
      const state = await readSql<{ status: string }[]>`
        SELECT status FROM segments WHERE job_id = ${jobId}::uuid
      `;
      expect(state[0]?.status).toBe("PENDING");
      const events = await readSql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM outbox_events
        WHERE aggregate_id = ${assetId}::uuid AND event_type = 'START_PACKAGER'
      `;
      expect(events[0]?.count).toBe(0);
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_worker_packager_outbox ON outbox_events
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_worker_packager_outbox()
      `;
    }
  });

  it("deletes expired tickets and archives aged completed outbox events", async () => {
    const expiredPlaybackId = uuidv7();
    const retainedPlaybackId = uuidv7();
    const expiredPlaybackDigest = uuidv7().replaceAll("-", "").repeat(2);
    const retainedPlaybackDigest = uuidv7().replaceAll("-", "").repeat(2);
    await writeSql`
      INSERT INTO playback_tickets (id, asset_id, token_digest, expires_at)
      VALUES
        (${expiredPlaybackId}::uuid, ${uuidv7()}::uuid, ${expiredPlaybackDigest}, now() - interval '1 minute'),
        (${retainedPlaybackId}::uuid, ${uuidv7()}::uuid, ${retainedPlaybackDigest}, now() + interval '1 day')
    `;

    const activeHandoffId = uuidv7();
    const revokedHandoffId = uuidv7();
    const consumedHandoffId = uuidv7();
    const claimedHandoffId = uuidv7();
    await writeSql`
      INSERT INTO mobile_handoff_tickets (id, token_digest, status, expires_at)
      VALUES
        (${activeHandoffId}::uuid, ${uuidv7().replaceAll("-", "").repeat(2)}, 'ACTIVE', now() - interval '1 minute'),
        (${revokedHandoffId}::uuid, ${uuidv7().replaceAll("-", "").repeat(2)}, 'REVOKED', now() - interval '1 minute'),
        (${consumedHandoffId}::uuid, ${uuidv7().replaceAll("-", "").repeat(2)}, 'CONSUMED', now() - interval '1 minute'),
        (${claimedHandoffId}::uuid, ${uuidv7().replaceAll("-", "").repeat(2)}, 'CLAIMED', now() - interval '1 minute')
    `;

    const conflictArchiveId = uuidv7();
    const newArchiveId = uuidv7();
    const recentEventId = uuidv7();
    const conflictAggregateId = uuidv7();
    const newAggregateId = uuidv7();
    await writeSql`
      INSERT INTO outbox_history_archive
        (id, aggregate_id, event_type, payload, original_created_at, archived_at)
      VALUES
        (${conflictArchiveId}::uuid, ${conflictAggregateId}::uuid, 'TEST_ARCHIVE', '{}'::jsonb,
         now() - interval '9 days', now() - interval '1 day')
    `;
    await writeSql`
      INSERT INTO outbox_events
        (id, aggregate_id, event_type, payload, status, created_at, processed_at)
      VALUES
        (${conflictArchiveId}::uuid, ${conflictAggregateId}::uuid, 'TEST_ARCHIVE', '{}'::jsonb,
         'COMPLETED', now() - interval '9 days', now() - interval '8 days'),
        (${newArchiveId}::uuid, ${newAggregateId}::uuid, 'TEST_ARCHIVE_NEW', '{}'::jsonb,
         'COMPLETED', now() - interval '9 days', now() - interval '8 days'),
        (${recentEventId}::uuid, ${uuidv7()}::uuid, 'TEST_RECENT', '{}'::jsonb,
         'COMPLETED', now() - interval '2 days', now() - interval '1 day')
    `;

    const response = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.playbackTicketsDeleted).toBeGreaterThanOrEqual(1);
    expect(body.handoffTicketsDeleted).toBeGreaterThanOrEqual(3);
    expect(body.outboxEventsArchived).toBeGreaterThanOrEqual(2);

    const playback = await readSql<{ id: string }[]>`
      SELECT id FROM playback_tickets
      WHERE id = ANY(${[expiredPlaybackId, retainedPlaybackId]}::uuid[])
      ORDER BY id
    `;
    expect(playback.map((row) => row.id)).toEqual([retainedPlaybackId]);
    const handoff = await readSql<{ id: string }[]>`
      SELECT id FROM mobile_handoff_tickets
      WHERE id = ANY(${[activeHandoffId, revokedHandoffId, consumedHandoffId, claimedHandoffId]}::uuid[])
      ORDER BY id
    `;
    expect(handoff.map((row) => row.id)).toEqual([claimedHandoffId]);
    const outbox = await readSql<{ id: string }[]>`
      SELECT id FROM outbox_events
      WHERE id = ANY(${[conflictArchiveId, newArchiveId, recentEventId]}::uuid[])
      ORDER BY id
    `;
    expect(outbox.map((row) => row.id)).toEqual([recentEventId]);
    const archive = await readSql<{ id: string; refreshed: boolean }[]>`
      SELECT id, archived_at > now() - interval '1 minute' AS refreshed
      FROM outbox_history_archive
      WHERE id = ANY(${[conflictArchiveId, newArchiveId]}::uuid[])
      ORDER BY id
    `;
    expect(archive).toHaveLength(2);
    expect(archive.every((row) => row.refreshed)).toBe(true);
  });

  it("rolls back the Sweeper maintenance transaction when archival fails", async () => {
    const playbackId = uuidv7();
    const playbackDigest = uuidv7().replaceAll("-", "").repeat(2);
    const handoffId = uuidv7();
    const handoffDigest = uuidv7().replaceAll("-", "").repeat(2);
    const outboxId = uuidv7();
    const aggregateId = uuidv7();

    await writeSql`
      INSERT INTO playback_tickets (id, asset_id, token_digest, expires_at)
      VALUES (
        ${playbackId}::uuid,
        ${uuidv7()}::uuid,
        ${playbackDigest},
        now() - interval '1 minute'
      )
    `;
    await writeSql`
      INSERT INTO mobile_handoff_tickets (id, token_digest, status, expires_at)
      VALUES (
        ${handoffId}::uuid,
        ${handoffDigest},
        'ACTIVE',
        now() - interval '1 minute'
      )
    `;
    await writeSql`
      INSERT INTO outbox_events
        (id, aggregate_id, event_type, payload, status, created_at, processed_at)
      VALUES (
        ${outboxId}::uuid,
        ${aggregateId}::uuid,
        'TEST_SWEEPER_ARCHIVE_ROLLBACK',
        '{}'::jsonb,
        'COMPLETED',
        now() - interval '9 days',
        now() - interval '8 days'
      )
    `;

    const clientRequestId = uuidv7();
    const initialized = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sweeper-maintenance-rollback.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initialized.status).toBe(201);
    const upload = await initialized.json();
    await writeSql`
      UPDATE upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${upload.uploadSessionId}::uuid
    `;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_sweeper_archive()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF NEW.event_type = 'TEST_SWEEPER_ARCHIVE_ROLLBACK' THEN
          RAISE EXCEPTION 'injected Sweeper archive failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_sweeper_archive
      BEFORE INSERT ON outbox_history_archive
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_sweeper_archive()
    `;
    try {
      const failed = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(failed.status).toBe(500);

      const state = await readSql<
        {
          playback_count: number;
          handoff_count: number;
          outbox_status: string | null;
          archive_count: number;
          session_status: string;
          asset_status: string;
        }[]
      >`
        SELECT
          (SELECT count(*)::int FROM playback_tickets WHERE id = ${playbackId}::uuid) AS playback_count,
          (SELECT count(*)::int FROM mobile_handoff_tickets WHERE id = ${handoffId}::uuid) AS handoff_count,
          (SELECT status FROM outbox_events WHERE id = ${outboxId}::uuid) AS outbox_status,
          (SELECT count(*)::int FROM outbox_history_archive WHERE id = ${outboxId}::uuid) AS archive_count,
          (SELECT status FROM upload_sessions WHERE id = ${upload.uploadSessionId}::uuid) AS session_status,
          (SELECT status FROM media_assets WHERE id = ${upload.assetId}::uuid) AS asset_status
      `;
      expect(state[0]).toEqual({
        playback_count: 1,
        handoff_count: 1,
        outbox_status: "COMPLETED",
        archive_count: 0,
        session_status: "EXPIRED",
        asset_status: "UPLOADING",
      });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_sweeper_archive
        ON outbox_history_archive
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_sweeper_archive()
      `;
    }

    const retried = await runSweeper(post("http://localhost/api/cron/sweeper"));
    expect(retried.status).toBe(200);
    const recovered = await readSql<
      {
        playback_count: number;
        handoff_count: number;
        outbox_count: number;
        archive_count: number;
        session_status: string;
        asset_status: string;
      }[]
    >`
      SELECT
        (SELECT count(*)::int FROM playback_tickets WHERE id = ${playbackId}::uuid) AS playback_count,
        (SELECT count(*)::int FROM mobile_handoff_tickets WHERE id = ${handoffId}::uuid) AS handoff_count,
        (SELECT count(*)::int FROM outbox_events WHERE id = ${outboxId}::uuid) AS outbox_count,
        (SELECT count(*)::int FROM outbox_history_archive WHERE id = ${outboxId}::uuid) AS archive_count,
        (SELECT status FROM upload_sessions WHERE id = ${upload.uploadSessionId}::uuid) AS session_status,
        (SELECT status FROM media_assets WHERE id = ${upload.assetId}::uuid) AS asset_status
    `;
    expect(recovered[0]).toEqual({
      playback_count: 0,
      handoff_count: 0,
      outbox_count: 0,
      archive_count: 1,
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });

  it("does not let concurrent Sweepers claim the same expired upload", async () => {
    const clientRequestId = uuidv7();
    const initialized = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "concurrent-sweeper.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initialized.status).toBe(201);
    const upload = await initialized.json();
    await writeSql`
      UPDATE upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${upload.uploadSessionId}::uuid
    `;

    let signalStarted!: () => void;
    const abortStarted = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    let releaseAbort!: () => void;
    const abortGate = new Promise<void>((resolve) => {
      releaseAbort = resolve;
    });
    const abortedBefore = storage.abortedUploadIds.length;
    storage.onAbortMultipart = async () => {
      storage.onAbortMultipart = null;
      signalStarted();
      await abortGate;
    };

    try {
      const firstSweeper = runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      await abortStarted;

      const secondSweeper = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(secondSweeper.status).toBe(200);
      const secondBody = await secondSweeper.json();
      expect(secondBody.expiredUploadsFound).toBe(0);
      expect(secondBody.uploadsAborted).toBe(0);
      expect(storage.abortedUploadIds).toHaveLength(abortedBefore);

      releaseAbort();
      const firstResponse = await firstSweeper;
      expect(firstResponse.status).toBe(200);
      const firstBody = await firstResponse.json();
      expect(firstBody.expiredUploadsFound).toBe(1);
      expect(firstBody.uploadsAborted).toBe(1);
      expect(firstBody.cleanupFailed).toBe(0);
      expect(storage.abortedUploadIds).toHaveLength(abortedBefore + 1);

      const state = await readSql<
        { session_status: string; asset_status: string }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        WHERE s.id = ${upload.uploadSessionId}::uuid
      `;
      expect(state[0]).toEqual({
        session_status: "ABORTED",
        asset_status: "ABORTED",
      });
    } finally {
      releaseAbort();
      storage.onAbortMultipart = null;
    }
  });

  it("treats Sweeper finalization as idempotent when Manual Abort wins", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(handoffResponse.status).toBe(201);
    const handoff = await handoffResponse.json();
    const clientRequestId = uuidv7();
    const initialized = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "manual-abort-sweeper-race.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initialized.status).toBe(201);
    const upload = await initialized.json();
    await writeSql`
      UPDATE upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${upload.uploadSessionId}::uuid
    `;

    let signalStarted!: () => void;
    const abortStarted = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    let releaseAbort!: () => void;
    const abortGate = new Promise<void>((resolve) => {
      releaseAbort = resolve;
    });
    const abortedBefore = storage.abortedUploadIds.length;
    storage.onAbortMultipart = async () => {
      storage.onAbortMultipart = null;
      signalStarted();
      await abortGate;
    };

    try {
      const sweeperPromise = runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      await abortStarted;

      const manualAbort = await abortUpload(
        post("http://localhost/api/uploads/abort", {
          uploadSessionId: upload.uploadSessionId,
        }),
      );
      expect(manualAbort.status).toBe(200);
      expect((await manualAbort.json()).status).toBe("ABORTED");

      const manualState = await readSql<
        {
          session_status: string;
          asset_status: string;
          handoff_status: string;
        }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS handoff_status
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${upload.uploadSessionId}::uuid
      `;
      expect(manualState[0]).toEqual({
        session_status: "ABORTED",
        asset_status: "ABORTED",
        handoff_status: "REVOKED",
      });

      releaseAbort();
      const sweeperResponse = await sweeperPromise;
      expect(sweeperResponse.status).toBe(200);
      const sweeperBody = await sweeperResponse.json();
      expect(sweeperBody.expiredUploadsFound).toBe(1);
      expect(sweeperBody.uploadsAborted).toBe(1);
      expect(sweeperBody.cleanupFailed).toBe(0);
      expect(storage.abortedUploadIds).toHaveLength(abortedBefore + 2);

      const finalState = await readSql<
        {
          session_status: string;
          asset_status: string;
          handoff_status: string;
          claimed_asset_id: string | null;
        }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS handoff_status, h.claimed_asset_id
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${upload.uploadSessionId}::uuid
      `;
      expect(finalState[0]).toEqual({
        session_status: "ABORTED",
        asset_status: "ABORTED",
        handoff_status: "REVOKED",
        claimed_asset_id: upload.assetId,
      });
    } finally {
      releaseAbort();
      storage.onAbortMultipart = null;
    }
  });

  it("keeps ABORTING after Sweeper finalization rolls back and retries", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(handoffResponse.status).toBe(201);
    const handoff = await handoffResponse.json();
    const abortedBefore = storage.abortedUploadIds.length;
    const clientRequestId = uuidv7();
    const initialized = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sweeper-db-finalization-failure.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initialized.status).toBe(201);
    const upload = await initialized.json();
    await writeSql`
        UPDATE upload_sessions
        SET expires_at = now() - interval '1 minute'
        WHERE id = ${upload.uploadSessionId}::uuid
      `;

    await writeSql`
        CREATE OR REPLACE FUNCTION public.test_reject_sweeper_upload_finalize()
        RETURNS trigger LANGUAGE plpgsql AS $test$
        BEGIN
          IF OLD.status::text = 'ABORTING' AND NEW.status::text = 'ABORTED' THEN
            RAISE EXCEPTION 'injected Sweeper finalization failure';
          END IF;
          RETURN NEW;
        END;
        $test$
      `;
    await writeSql`
        CREATE TRIGGER test_reject_sweeper_upload_finalize
        BEFORE UPDATE OF status ON upload_sessions
        FOR EACH ROW EXECUTE FUNCTION public.test_reject_sweeper_upload_finalize()
      `;
    try {
      const failed = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(failed.status).toBe(200);
      expect((await failed.json()).cleanupFailed).toBe(1);
      const rolledBack = await readSql<
        {
          session_status: string;
          asset_status: string;
          handoff_status: string;
          claimed_asset_id: string | null;
        }[]
      >`
          SELECT s.status AS session_status, a.status AS asset_status,
            h.status AS handoff_status, h.claimed_asset_id
          FROM upload_sessions s JOIN media_assets a ON a.id = s.asset_id
          JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
          WHERE s.id = ${upload.uploadSessionId}::uuid
        `;
      expect(rolledBack[0]).toEqual({
        session_status: "ABORTING",
        asset_status: "UPLOADING",
        handoff_status: "CLAIMED",
        claimed_asset_id: upload.assetId,
      });
      expect(storage.abortedUploadIds.length).toBe(abortedBefore + 1);
    } finally {
      await writeSql`
          DROP TRIGGER IF EXISTS test_reject_sweeper_upload_finalize
          ON upload_sessions
        `;
      await writeSql`
          DROP FUNCTION IF EXISTS public.test_reject_sweeper_upload_finalize()
        `;
    }

    await writeSql`
        UPDATE upload_sessions SET updated_at = now() - interval '3 minutes'
        WHERE id = ${upload.uploadSessionId}::uuid
      `;
    const retried = await runSweeper(post("http://localhost/api/cron/sweeper"));
    expect(retried.status).toBe(200);
    expect((await retried.json()).uploadsAborted).toBe(1);
    const recovered = await readSql<
      {
        session_status: string;
        asset_status: string;
        handoff_status: string;
        claimed_asset_id: string | null;
      }[]
    >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS handoff_status, h.claimed_asset_id
        FROM upload_sessions s JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${upload.uploadSessionId}::uuid
      `;
    expect(recovered[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
      handoff_status: "REVOKED",
      claimed_asset_id: upload.assetId,
    });
  });

  it("keeps an expired upload ABORTING when Asset finalization cannot commit", async () => {
    const clientRequestId = uuidv7();
    const initialized = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sweeper-asset-conflict.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initialized.status).toBe(201);
    const body = await initialized.json();
    await writeSql`
      UPDATE upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${body.uploadSessionId}::uuid
    `;
    await writeSql`
      UPDATE media_assets SET status = 'TRANSCODING'
      WHERE id = ${body.assetId}::uuid
    `;

    const failedCleanup = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const failedBody = await failedCleanup.json();
    expect(failedBody.cleanupFailed).toBeGreaterThanOrEqual(1);
    const retained = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${body.uploadSessionId}::uuid
    `;
    expect(retained[0]).toEqual({
      session_status: "ABORTING",
      asset_status: "TRANSCODING",
    });

    await writeSql`
      UPDATE media_assets SET status = 'UPLOADING'
      WHERE id = ${body.assetId}::uuid
    `;
    await writeSql`
      UPDATE upload_sessions SET updated_at = now() - interval '3 minutes'
      WHERE id = ${body.uploadSessionId}::uuid
    `;
    const recoveredCleanup = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const recoveredBody = await recoveredCleanup.json();
    expect(recoveredBody.uploadsAborted).toBeGreaterThanOrEqual(1);
    const recovered = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${body.uploadSessionId}::uuid
    `;
    expect(recovered[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });

  it("keeps expired upload ABORTING when its Handoff ticket is not CLAIMED", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    const handoff = await handoffResponse.json();
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sweeper-handoff-conflict.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    await writeSql`
      UPDATE upload_sessions SET expires_at = now() - interval '1 minute'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'REVOKED'
      WHERE id = ${handoff.ticketId}::uuid AND status = 'CLAIMED'
    `;
    const failed = await runSweeper(post("http://localhost/api/cron/sweeper"));
    const failedBody = await failed.json();
    expect(failedBody.cleanupFailed).toBe(1);
    const retained = await readSql<
      {
        session_status: string;
        asset_status: string;
        ticket_status: string;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status, h.status AS ticket_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(retained[0]).toEqual({
      session_status: "ABORTING",
      asset_status: "UPLOADING",
      ticket_status: "REVOKED",
    });
    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'CLAIMED'
      WHERE id = ${handoff.ticketId}::uuid AND status = 'REVOKED'
    `;
    await writeSql`
      UPDATE upload_sessions SET updated_at = now() - interval '3 minutes'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const recovered = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const recoveredBody = await recovered.json();
    expect(recoveredBody.uploadsAborted).toBe(1);
    expect(recoveredBody.cleanupFailed).toBe(0);
    const completed = await readSql<
      {
        session_status: string;
        asset_status: string;
        ticket_status: string;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status, h.status AS ticket_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(completed[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
      ticket_status: "REVOKED",
    });
  });
  it("persists EXPIRED before cleanup claim and resumes after claim failure", async () => {
    const clientRequestId = uuidv7();
    const initialized = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "expired-claim-recovery.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initialized.status).toBe(201);
    const upload = await initialized.json();
    await writeSql`
      UPDATE upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${upload.uploadSessionId}::uuid
    `;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_expired_upload_claim()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.status::text = 'EXPIRED' AND NEW.status::text = 'ABORTING' THEN
          RAISE EXCEPTION 'injected expired upload claim failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_expired_upload_claim
      BEFORE UPDATE ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_expired_upload_claim()
    `;

    const abortCountBefore = storage.abortedUploadIds.length;
    try {
      const failedClaim = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(failedClaim.status).toBe(500);
      const expiredState = await readSql<
        { session_status: string; asset_status: string }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        WHERE s.id = ${upload.uploadSessionId}::uuid
      `;
      expect(expiredState[0]).toEqual({
        session_status: "EXPIRED",
        asset_status: "UPLOADING",
      });
      expect(storage.abortedUploadIds).toHaveLength(abortCountBefore);
    } finally {
      await writeSql`DROP TRIGGER IF EXISTS test_reject_expired_upload_claim ON upload_sessions`;
      await writeSql`DROP FUNCTION IF EXISTS public.test_reject_expired_upload_claim()`;
    }

    const recovered = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    expect(recovered.status).toBe(200);
    const body = await recovered.json();
    expect(body.expiredUploadsFound).toBe(1);
    expect(body.uploadsAborted).toBe(1);
    expect(body.cleanupFailed).toBe(0);
    expect(storage.abortedUploadIds).toHaveLength(abortCountBefore + 1);
    const finalState = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${upload.uploadSessionId}::uuid
    `;
    expect(finalState[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });

  it("reconciles expired uploads and retries failed storage cleanup", async () => {
    const empty = await runSweeper(post("http://localhost/api/cron/sweeper"));
    expect(empty.status).toBe(200);
    const emptyBody = await empty.json();
    expect(emptyBody.outboxDispatch).toEqual({
      deferred: true,
      claimed: 0,
      delivered: 0,
      failed: 0,
      leaseLost: 0,
    });
    expect(emptyBody.expiredUploadsFound).toBe(0);

    async function createExpiredUpload() {
      const clientRequestId = uuidv7();
      const initialized = await initializeUpload(
        post(
          "http://localhost/api/uploads/init",
          {
            clientRequestId,
            originalFilename: "sweeper.mp4",
            mimeType: "video/mp4",
            byteSize: 1024,
          },
          { "idempotency-key": clientRequestId },
        ),
      );
      expect(initialized.status).toBe(201);
      const body = await initialized.json();
      await writeSql`
        UPDATE upload_sessions
        SET expires_at = now() - interval '1 minute'
        WHERE id = ${body.uploadSessionId}::uuid
      `;
      return body as { uploadSessionId: string; assetId: string };
    }

    const successful = await createExpiredUpload();
    const aborted = await runSweeper(post("http://localhost/api/cron/sweeper"));
    const abortedBody = await aborted.json();
    expect(abortedBody.expiredUploadsFound).toBe(1);
    expect(abortedBody.uploadsAborted).toBe(1);
    expect(abortedBody.cleanupFailed).toBe(0);
    const successfulState = await readSql<
      { status: string }[]
    >`SELECT status FROM upload_sessions WHERE id = ${successful.uploadSessionId}::uuid`;
    const successfulAsset = await readSql<
      { status: string }[]
    >`SELECT status FROM media_assets WHERE id = ${successful.assetId}::uuid`;
    expect(successfulState[0]?.status).toBe("ABORTED");
    expect(successfulAsset[0]?.status).toBe("ABORTED");

    const completingClientRequestId = uuidv7();
    const completingResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId: completingClientRequestId,
          originalFilename: "completing.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": completingClientRequestId },
      ),
    );
    const completingUpload = await completingResponse.json();
    await writeSql`
      UPDATE upload_sessions SET status = 'COMPLETING',
        updated_at = now() - interval '3 minutes'
      WHERE id = ${completingUpload.uploadSessionId}::uuid
    `;
    const absentObject = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const absentObjectBody = await absentObject.json();
    expect(absentObjectBody.completingUploadsReconciled).toBe(0);
    expect(absentObjectBody.completingUploadFailures).toBe(0);
    const absentObjectState = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions
      WHERE id = ${completingUpload.uploadSessionId}::uuid
    `;
    expect(absentObjectState[0]?.status).toBe("COMPLETING");

    storage.failHeadObject = true;
    const reconcileFailed = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const reconcileFailedBody = await reconcileFailed.json();
    expect(reconcileFailedBody.completingUploadFailures).toBe(1);
    const stillCompleting = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${completingUpload.uploadSessionId}::uuid
    `;
    expect(stillCompleting[0]?.status).toBe("COMPLETING");

    storage.failHeadObject = false;
    storage.headObjectExists = true;
    storage.headObjectByteSize = 2048;
    const mismatch = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const mismatchBody = await mismatch.json();
    expect(mismatchBody.completingUploadsReconciled).toBe(0);
    const mismatchState = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${completingUpload.uploadSessionId}::uuid
    `;
    expect(mismatchState[0]?.status).toBe("COMPLETING");

    storage.headObjectByteSize = 1024;
    const reconciled = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const reconciledBody = await reconciled.json();
    expect(reconciledBody.completingUploadsReconciled).toBe(1);
    const reconciledState = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${completingUpload.uploadSessionId}::uuid
    `;
    expect(reconciledState[0]?.status).toBe("COMPLETED");
    const reconciledAsset = await readSql<{ status: string }[]>`
      SELECT status FROM media_assets WHERE id = ${completingUpload.assetId}::uuid
    `;
    expect(reconciledAsset[0]?.status).toBe("TRANSCODING");

    async function createStaleCompletingUpload() {
      const clientRequestId = uuidv7();
      const response = await initializeUpload(
        post(
          "http://localhost/api/uploads/init",
          {
            clientRequestId,
            originalFilename: "reconcile-isolation.mp4",
            mimeType: "video/mp4",
            byteSize: 1024,
          },
          { "idempotency-key": clientRequestId },
        ),
      );
      expect(response.status).toBe(201);
      const initialized = await response.json();
      const rows = await readSql<{ object_key: string }[]>`
        SELECT object_key FROM upload_sessions
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      await writeSql`
        UPDATE upload_sessions SET status = 'COMPLETING',
          updated_at = now() - interval '3 minutes'
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      return { ...initialized, objectKey: rows[0]?.object_key };
    }

    const failedReconciliation = await createStaleCompletingUpload();
    const successfulReconciliation = await createStaleCompletingUpload();
    expect(failedReconciliation.objectKey).toBeDefined();
    expect(successfulReconciliation.objectKey).toBeDefined();
    storage.failedHeadObjectKeys.add(failedReconciliation.objectKey!);
    const isolatedReconciliation = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const isolatedBody = await isolatedReconciliation.json();
    expect(isolatedBody.completingUploadsReconciled).toBe(1);
    expect(isolatedBody.completingUploadFailures).toBe(1);
    const failedSession = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions
      WHERE id = ${failedReconciliation.uploadSessionId}::uuid
    `;
    const successfulSession = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions
      WHERE id = ${successfulReconciliation.uploadSessionId}::uuid
    `;
    expect(failedSession[0]?.status).toBe("COMPLETING");
    expect(successfulSession[0]?.status).toBe("COMPLETED");
    const successfulAssetState = await readSql<{ status: string }[]>`
      SELECT status FROM media_assets
      WHERE id = ${successfulReconciliation.assetId}::uuid
    `;
    expect(successfulAssetState[0]?.status).toBe("TRANSCODING");
    const isolatedEvents = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id IN (
        ${failedReconciliation.assetId}::uuid,
        ${successfulReconciliation.assetId}::uuid
      ) AND event_type = 'START_MASTER'
    `;
    expect(isolatedEvents[0]?.count).toBe(1);

    storage.failedHeadObjectKeys.delete(failedReconciliation.objectKey!);
    await writeSql`
      UPDATE upload_sessions SET updated_at = now() - interval '3 minutes'
      WHERE id = ${failedReconciliation.uploadSessionId}::uuid
    `;
    const retriedReconciliation = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const retriedReconciliationBody = await retriedReconciliation.json();
    expect(retriedReconciliationBody.completingUploadsReconciled).toBe(1);
    expect(retriedReconciliationBody.completingUploadFailures).toBe(0);
    const recoveredSession = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions
      WHERE id = ${failedReconciliation.uploadSessionId}::uuid
    `;
    expect(recoveredSession[0]?.status).toBe("COMPLETED");
    const retry = await createExpiredUpload();
    const sibling = await createExpiredUpload();
    const failedUpload = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${retry.uploadSessionId}::uuid
    `;
    const failedUploadId = failedUpload[0]?.provider_upload_id;
    expect(failedUploadId).toBeDefined();
    storage.failedAbortUploadIds.add(failedUploadId!);
    const failedCleanup = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const failedBody = await failedCleanup.json();
    expect(failedBody.expiredUploadsFound).toBe(2);
    expect(failedBody.uploadsAborted).toBe(1);
    expect(failedBody.cleanupFailed).toBe(1);
    const pending = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${retry.uploadSessionId}::uuid
    `;
    const siblingState = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${sibling.uploadSessionId}::uuid
    `;
    expect(pending[0]?.status).toBe("ABORTING");
    expect(siblingState[0]?.status).toBe("ABORTED");

    storage.failedAbortUploadIds.delete(failedUploadId!);
    await writeSql`
      UPDATE upload_sessions
      SET updated_at = now() - interval '3 minutes'
      WHERE id = ${retry.uploadSessionId}::uuid
    `;
    const retried = await runSweeper(post("http://localhost/api/cron/sweeper"));
    const retriedBody = await retried.json();
    expect(retriedBody.uploadsAborted).toBe(1);
    expect(retriedBody.cleanupFailed).toBe(0);
    const finalState = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${retry.uploadSessionId}::uuid
    `;
    expect(finalState[0]?.status).toBe("ABORTED");
  });

  it("keeps Sweeper retryable for duplicate Handoff references", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(handoffResponse.status).toBe(201);
    const handoff = await handoffResponse.json();
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sweeper-multiple-handoffs.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const duplicateTicketId = uuidv7();
    await writeSql`
      INSERT INTO mobile_handoff_tickets
        (id, token_digest, status, claimed_asset_id, expires_at)
      VALUES (
        ${duplicateTicketId}::uuid,
        ${uuidv7().replaceAll("-", "").repeat(2)},
        'CLAIMED',
        ${initialized.assetId}::uuid,
        now() + interval '1 hour'
      )
    `;
    await writeSql`
      UPDATE upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;

    const failed = await runSweeper(post("http://localhost/api/cron/sweeper"));
    expect(failed.status).toBe(200);
    const failedBody = await failed.json();
    expect(failedBody.expiredUploadsFound).toBe(1);
    expect(failedBody.uploadsAborted).toBe(0);
    expect(failedBody.cleanupFailed).toBe(1);
    const retained = await readSql<
      {
        session_status: string;
        asset_status: string;
        handoff_count: number;
        claimed_count: number;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        (SELECT count(*)::int FROM mobile_handoff_tickets
         WHERE claimed_asset_id = a.id) AS handoff_count,
        (SELECT count(*)::int FROM mobile_handoff_tickets
         WHERE claimed_asset_id = a.id AND status = 'CLAIMED') AS claimed_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(retained[0]).toEqual({
      session_status: "ABORTING",
      asset_status: "UPLOADING",
      handoff_count: 2,
      claimed_count: 2,
    });

    await writeSql`
      DELETE FROM mobile_handoff_tickets WHERE id = ${duplicateTicketId}::uuid
    `;
    await writeSql`
      UPDATE upload_sessions
      SET updated_at = now() - interval '3 minutes'
      WHERE id = ${initialized.uploadSessionId}::uuid AND status = 'ABORTING'
    `;
    const recovered = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    expect(recovered.status).toBe(200);
    const recoveredBody = await recovered.json();
    expect(recoveredBody.uploadsAborted).toBe(1);
    expect(recoveredBody.cleanupFailed).toBe(0);
    const terminal = await readSql<
      { session_status: string; asset_status: string; handoff_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        h.status AS handoff_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(terminal[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
      handoff_status: "REVOKED",
    });
  });

  it("preserves EXPIRED when Sweeper marking or cleanup-claim updates affect zero rows", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sweeper-zero-row-claims.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    await writeSql`
      UPDATE upload_sessions SET expires_at = now() - interval '1 minute'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_suppress_sweeper_expiry_mark()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.status::text = 'ACTIVE' AND NEW.status::text = 'EXPIRED' THEN
          RETURN NULL;
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_sweeper_expiry_mark
      BEFORE UPDATE OF status ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_sweeper_expiry_mark()
    `;
    try {
      const markingFailure = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(markingFailure.status).toBe(500);
      const stillActive = await readSql<{ status: string }[]>`
        SELECT status FROM upload_sessions
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      expect(stillActive[0]?.status).toBe("ACTIVE");
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_sweeper_expiry_mark ON upload_sessions
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_suppress_sweeper_expiry_mark()
      `;
    }

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_suppress_sweeper_expiry_claim()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.status::text = 'EXPIRED' AND NEW.status::text = 'ABORTING' THEN
          RETURN NULL;
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_sweeper_expiry_claim
      BEFORE UPDATE OF status ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_sweeper_expiry_claim()
    `;
    try {
      const claimFailure = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(claimFailure.status).toBe(500);
      const stillExpired = await readSql<{ status: string }[]>`
        SELECT status FROM upload_sessions
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      expect(stillExpired[0]?.status).toBe("EXPIRED");
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_sweeper_expiry_claim ON upload_sessions
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_suppress_sweeper_expiry_claim()
      `;
    }

    const recovered = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    expect(recovered.status).toBe(200);
    const terminal = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(terminal[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });

  it("rolls back each Sweeper finalization affected-row mismatch and recovers", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(handoffResponse.status).toBe(201);
    const handoff = await handoffResponse.json();
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sweeper-affected-row-branches.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    await writeSql`
      UPDATE upload_sessions SET expires_at = now() - interval '1 minute'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_suppress_sweeper_finalize_rows()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF TG_TABLE_NAME = 'upload_sessions'
          AND OLD.status::text = 'ABORTING' AND NEW.status::text = 'ABORTED' THEN
          RETURN NULL;
        END IF;
        IF TG_TABLE_NAME = 'media_assets'
          AND OLD.status::text = 'UPLOADING' AND NEW.status::text = 'ABORTED' THEN
          RETURN NULL;
        END IF;
        IF TG_TABLE_NAME = 'mobile_handoff_tickets'
          AND OLD.status::text = 'CLAIMED' AND NEW.status::text = 'REVOKED' THEN
          RETURN NULL;
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_sweeper_session_row
      BEFORE UPDATE OF status ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_sweeper_finalize_rows()
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_sweeper_asset_row
      BEFORE UPDATE OF status ON media_assets
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_sweeper_finalize_rows()
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_sweeper_handoff_row
      BEFORE UPDATE OF status ON mobile_handoff_tickets
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_sweeper_finalize_rows()
    `;

    const assertPending = async () => {
      const state = await readSql<
        {
          session_status: string;
          asset_status: string;
          handoff_status: string;
        }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS handoff_status
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${initialized.uploadSessionId}::uuid
      `;
      expect(state[0]).toEqual({
        session_status: "ABORTING",
        asset_status: "UPLOADING",
        handoff_status: "CLAIMED",
      });
    };

    const retrySweeper = async () => {
      await writeSql`
        UPDATE upload_sessions SET updated_at = now() - interval '3 minutes'
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      const response = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(response.status).toBe(200);
      expect((await response.json()).cleanupFailed).toBe(1);
      await assertPending();
    };

    try {
      const sessionFailure = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(sessionFailure.status).toBe(200);
      expect((await sessionFailure.json()).cleanupFailed).toBe(1);
      await assertPending();

      await writeSql`
        DROP TRIGGER test_suppress_sweeper_session_row ON upload_sessions
      `;
      await retrySweeper();

      await writeSql`
        DROP TRIGGER test_suppress_sweeper_asset_row ON media_assets
      `;
      await retrySweeper();

      await writeSql`
        DROP TRIGGER test_suppress_sweeper_handoff_row ON mobile_handoff_tickets
      `;
      await writeSql`
        UPDATE upload_sessions SET updated_at = now() - interval '3 minutes'
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      const recovered = await runSweeper(
        post("http://localhost/api/cron/sweeper"),
      );
      expect(recovered.status).toBe(200);
      expect((await recovered.json()).uploadsAborted).toBe(1);
      const terminal = await readSql<
        {
          session_status: string;
          asset_status: string;
          handoff_status: string;
        }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS handoff_status
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${initialized.uploadSessionId}::uuid
      `;
      expect(terminal[0]).toEqual({
        session_status: "ABORTED",
        asset_status: "ABORTED",
        handoff_status: "REVOKED",
      });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_sweeper_session_row ON upload_sessions
      `;
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_sweeper_asset_row ON media_assets
      `;
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_sweeper_handoff_row ON mobile_handoff_tickets
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_suppress_sweeper_finalize_rows()
      `;
    }
  });
});
