import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { readSql, writeSql } from "@video/db";
import { POST as createHandoff } from "../src/app/api/handoff/create/route";
import { GET as handoffStatus } from "../src/app/api/handoff/[token]/status/route";
import { GET as claimHandoff } from "../src/app/api/handoff/[token]/claim/route";
import { POST as initializeUpload } from "../src/app/api/uploads/init/route";
import { GET as getUploadStatus } from "../src/app/api/uploads/status/route";
import { POST as signUploadParts } from "../src/app/api/uploads/sign-parts/route";
import { POST as completeUpload } from "../src/app/api/uploads/complete/route";
import { POST as abortUpload } from "../src/app/api/uploads/abort/route";
import { POST as retryAsset } from "../src/app/api/assets/[id]/retry/route";
import {
  UnavailableStoragePort,
  type StoragePort,
} from "../src/server/storage-port";
import { configureStoragePort } from "../src/server/storage-runtime";
import { reconcileCompletingUploads } from "../src/server/uploads";

if (process.env["DATABASE_POOL_URL"] === undefined) {
  throw new Error(
    "DATABASE_POOL_URL is required for web API integration tests",
  );
}

class TestStoragePort implements StoragePort {
  readonly uploads = new Map<
    string,
    { objectKey: string; completed: boolean; aborted: boolean }
  >();
  readonly signedParts: { expectedPartBytes: number; contentType: string }[] =
    [];
  failCreateMultipart = false;
  beforeCreateMultipart: (() => Promise<void>) | undefined = undefined;
  failSignUploadPart = false;
  beforeSignUploadPart: (() => Promise<void>) | undefined = undefined;
  failListParts = false;
  failCompleteMultipart = false;
  returnEmptyCompletionEtag = false;
  failHeadObject = false;
  headObjectByteSizeOverride: number | undefined = undefined;
  failAbortMultipart = false;
  beforeAbortMultipart: (() => Promise<void>) | undefined = undefined;
  beforeListParts: (() => Promise<void>) | undefined = undefined;
  afterListParts: (() => Promise<void>) | undefined = undefined;

  async createMultipart(input: {
    readonly bucketPurpose:
      "SOURCE" | "REVIEW" | "ARCHIVE" | "PUBLIC" | "VISUAL";
    readonly objectKey: string;
    readonly contentType: string;
  }): Promise<{ uploadId: string }> {
    if (this.failCreateMultipart) throw new Error("Create multipart failed");
    if (this.beforeCreateMultipart !== undefined) {
      await this.beforeCreateMultipart();
    }
    const uploadId = uuidv7();
    this.uploads.set(uploadId, {
      objectKey: input.objectKey,
      completed: false,
      aborted: false,
    });
    return { uploadId };
  }

  async signUploadPart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
    readonly partNumber: number;
    readonly expectedPartBytes: number;
    readonly contentType: string;
    readonly expiresInSeconds: 300;
  }): Promise<string> {
    if (this.failSignUploadPart) throw new Error("Sign part failed");
    if (this.beforeSignUploadPart !== undefined) {
      const callback = this.beforeSignUploadPart;
      this.beforeSignUploadPart = undefined;
      await callback();
    }
    this.signedParts.push({
      expectedPartBytes: input.expectedPartBytes,
      contentType: input.contentType,
    });
    return `https://storage.test/${input.partNumber}?expires=${input.expiresInSeconds}`;
  }

  async listParts(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
  }) {
    if (this.failListParts) throw new Error("List parts failed");
    if (this.beforeListParts !== undefined) {
      await this.beforeListParts();
    }
    const upload = this.uploads.get(input.uploadId);
    if (upload === undefined || upload.aborted) throw new Error("NoSuchUpload");
    const parts = [{ partNumber: 1, etag: "etag-1", byteSize: 1024 }];
    if (this.afterListParts !== undefined) {
      const callback = this.afterListParts;
      this.afterListParts = undefined;
      await callback();
    }
    return parts;
  }

  async completeMultipart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
    readonly parts: readonly {
      readonly partNumber: number;
      readonly etag: string;
    }[];
  }): Promise<{ etag: string }> {
    if (this.failCompleteMultipart)
      throw new Error("Complete multipart failed");
    const upload = this.uploads.get(input.uploadId);
    if (upload === undefined || upload.aborted) throw new Error("NoSuchUpload");
    upload.completed = true;
    return { etag: this.returnEmptyCompletionEtag ? "" : "completed-etag" };
  }

  async abortMultipart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
  }): Promise<void> {
    if (this.failAbortMultipart) throw new Error("Abort multipart failed");
    if (this.beforeAbortMultipart !== undefined) {
      const callback = this.beforeAbortMultipart;
      this.beforeAbortMultipart = undefined;
      await callback();
    }
    const upload = this.uploads.get(input.uploadId);
    if (upload !== undefined) upload.aborted = true;
  }

  beforeHeadObject: (() => Promise<void>) | undefined = undefined;

  async headObject(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
  }) {
    if (this.failHeadObject) throw new Error("Head object failed");
    if (this.beforeHeadObject !== undefined) {
      const callback = this.beforeHeadObject;
      this.beforeHeadObject = undefined;
      await callback();
    }
    const upload = [...this.uploads.values()].find(
      (candidate) => candidate.objectKey === input.objectKey,
    );
    return {
      exists: upload?.completed ?? false,
      byteSize:
        upload?.completed === true
          ? (this.headObjectByteSizeOverride ?? 1024)
          : null,
      etag: upload?.completed === true ? "completed-etag" : null,
    };
  }

  async createReviewDirectoryGrant() {
    return {
      accessKeyId: "temporary-access-key",
      secretAccessKey: "temporary-secret-key",
      sessionToken: "temporary-session-token",
      manifestUrl: "https://review.test/manifest.m3u8",
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  async signArchiveRead(): Promise<string> {
    return "https://archive.test/signed";
  }

  async health() {
    return { healthy: true };
  }
}

function post(
  url: string,
  body: unknown,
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

describe("WP-04 upload and handoff API integration", () => {
  const storage = new TestStoragePort();

  beforeAll(() => configureStoragePort(storage));
  afterAll(() => configureStoragePort(new UnavailableStoragePort()));

  it("rejects invalid upload initialization preconditions", async () => {
    const previousUploadCount = storage.uploads.size;
    const mismatchedKeyId = uuidv7();
    const mismatchedKey = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId: mismatchedKeyId,
          originalFilename: "idempotency-key.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": uuidv7() },
      ),
    );
    expect(mismatchedKey.status).toBe(400);

    const mismatchedMimeId = uuidv7();
    const mismatchedMime = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId: mismatchedMimeId,
          originalFilename: "mime-mismatch.mp4",
          mimeType: "image/png",
          byteSize: 1024,
        },
        { "idempotency-key": mismatchedMimeId },
      ),
    );
    expect(mismatchedMime.status).toBe(400);

    const persisted = await readSql<
      { asset_count: number; session_count: number }[]
    >`
      SELECT
        (SELECT count(*)::int FROM media_assets
         WHERE client_request_id = ANY(${[mismatchedKeyId, mismatchedMimeId]}::uuid[])) AS asset_count,
        (SELECT count(*)::int FROM upload_sessions s
         JOIN media_assets a ON a.id = s.asset_id
         WHERE a.client_request_id = ANY(${[mismatchedKeyId, mismatchedMimeId]}::uuid[])) AS session_count
    `;
    expect(persisted[0]).toEqual({ asset_count: 0, session_count: 0 });
    expect(storage.uploads.size).toBe(previousUploadCount);
  });

  it("returns not found for unknown upload sessions", async () => {
    const uploadSessionId = uuidv7();
    const previousUploadCount = storage.uploads.size;

    const status = await getUploadStatus(
      new NextRequest(
        `http://localhost/api/uploads/status?uploadSessionId=${uploadSessionId}`,
      ),
    );
    expect(status.status).toBe(404);

    const signed = await signUploadParts(
      post("http://localhost/api/uploads/sign-parts", {
        uploadSessionId,
        partNumbers: [1],
      }),
    );
    expect(signed.status).toBe(404);

    const completed = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(completed.status).toBe(404);

    const aborted = await abortUpload(
      post("http://localhost/api/uploads/abort", { uploadSessionId }),
    );
    expect(aborted.status).toBe(404);

    const persisted = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM upload_sessions
      WHERE id = ${uploadSessionId}::uuid
    `;
    expect(persisted[0]?.count).toBe(0);
    expect(storage.uploads.size).toBe(previousUploadCount);
  });

  it("rejects idempotent replay after Asset or session state changes", async () => {
    const makeUpload = async (filename: string) => {
      const clientRequestId = uuidv7();
      const body = {
        clientRequestId,
        originalFilename: filename,
        mimeType: "video/mp4",
        byteSize: 1024,
      };
      const response = await initializeUpload(
        post("http://localhost/api/uploads/init", body, {
          "idempotency-key": clientRequestId,
        }),
      );
      expect(response.status).toBe(201);
      return { clientRequestId, body, result: await response.json() };
    };

    const failedAsset = await makeUpload("idempotency-failed-asset.mp4");
    await writeSql`
      UPDATE media_assets SET status = 'FAILED'
      WHERE id = ${failedAsset.result.assetId}::uuid
    `;
    const failedReplay = await initializeUpload(
      post("http://localhost/api/uploads/init", failedAsset.body, {
        "idempotency-key": failedAsset.clientRequestId,
      }),
    );
    expect(failedReplay.status).toBe(409);
    const failedAssetState = await readSql<
      { asset_status: string; session_count: number }[]
    >`
      SELECT a.status AS asset_status,
        (SELECT count(*)::int FROM upload_sessions
         WHERE asset_id = a.id) AS session_count
      FROM media_assets a WHERE a.id = ${failedAsset.result.assetId}::uuid
    `;
    expect(failedAssetState[0]).toEqual({
      asset_status: "FAILED",
      session_count: 1,
    });

    const inactiveSession = await makeUpload(
      "idempotency-inactive-session.mp4",
    );
    await writeSql`
      UPDATE upload_sessions
      SET status = 'EXPIRED', expires_at = now() - interval '1 minute'
      WHERE id = ${inactiveSession.result.uploadSessionId}::uuid
    `;
    const inactiveReplay = await initializeUpload(
      post("http://localhost/api/uploads/init", inactiveSession.body, {
        "idempotency-key": inactiveSession.clientRequestId,
      }),
    );
    expect(inactiveReplay.status).toBe(409);
    const inactiveState = await readSql<
      { asset_status: string; session_status: string; session_count: number }[]
    >`
      SELECT a.status AS asset_status, s.status AS session_status,
        (SELECT count(*)::int FROM upload_sessions
         WHERE asset_id = a.id) AS session_count
      FROM media_assets a
      JOIN upload_sessions s ON s.asset_id = a.id
      WHERE a.id = ${inactiveSession.result.assetId}::uuid
    `;
    expect(inactiveState[0]).toEqual({
      asset_status: "UPLOADING",
      session_status: "EXPIRED",
      session_count: 1,
    });
  });

  it("initializes idempotently, signs bounded parts, completes and persists the worker event", async () => {
    const previousUploadCount = storage.uploads.size;
    const clientRequestId = uuidv7();
    const requestBody = {
      clientRequestId,
      originalFilename: "source.mp4",
      mimeType: "video/mp4",
      byteSize: 1024,
    };
    const first = await initializeUpload(
      post("http://localhost/api/uploads/init", requestBody, {
        "idempotency-key": clientRequestId,
      }),
    );
    expect(first.status).toBe(201);
    const initialized = await first.json();
    expect(initialized).not.toHaveProperty("objectKey");
    expect(initialized).not.toHaveProperty("providerUploadId");

    const repeated = await initializeUpload(
      post("http://localhost/api/uploads/init", requestBody, {
        "idempotency-key": clientRequestId,
      }),
    );
    const repeatedBody = await repeated.json();
    expect(repeatedBody.assetId).toBe(initialized.assetId);
    expect(repeatedBody.uploadSessionId).toBe(initialized.uploadSessionId);
    expect(storage.uploads.size).toBe(previousUploadCount + 1);

    const status = await getUploadStatus(
      new NextRequest(
        `http://localhost/api/uploads/status?uploadSessionId=${initialized.uploadSessionId}`,
      ),
    );
    expect(status.status).toBe(200);
    expect((await status.json()).status).toBe("ACTIVE");
    const invalidStatus = await getUploadStatus(
      new NextRequest("http://localhost/api/uploads/status"),
    );
    expect(invalidStatus.status).toBe(400);
    const missingStatus = await getUploadStatus(
      new NextRequest(
        `http://localhost/api/uploads/status?uploadSessionId=${uuidv7()}`,
      ),
    );
    expect(missingStatus.status).toBe(404);

    const signed = await signUploadParts(
      post("http://localhost/api/uploads/sign-parts", {
        uploadSessionId: initialized.uploadSessionId,
        partNumbers: [1],
      }),
    );
    const signedBody = await signed.json();
    expect(signedBody.parts[0].expectedByteSize).toBe(1024);
    expect(storage.signedParts[0]).toEqual({
      expectedPartBytes: 1024,
      contentType: "video/mp4",
    });

    const completionBody = {
      uploadSessionId: initialized.uploadSessionId,
      parts: [{ partNumber: 1, etag: "etag-1" }],
    };
    const completed = await completeUpload(
      post("http://localhost/api/uploads/complete", completionBody),
    );
    expect(completed.status).toBe(200);
    expect((await completed.json()).status).toBe("TRANSCODING");

    const duplicate = await completeUpload(
      post("http://localhost/api/uploads/complete", completionBody),
    );
    expect((await duplicate.json()).alreadyCompleted).toBe(true);

    const assets = await readSql<
      { status: string }[]
    >`SELECT status FROM media_assets WHERE id = ${initialized.assetId}::uuid`;
    expect(assets[0]?.status).toBe("TRANSCODING");
    const sessions = await readSql<
      { status: string }[]
    >`SELECT status FROM upload_sessions WHERE id = ${initialized.uploadSessionId}::uuid`;
    expect(sessions[0]?.status).toBe("COMPLETED");
    const events = await readSql<
      { payload: Record<string, unknown> }[]
    >`SELECT payload FROM outbox_events WHERE aggregate_id = ${initialized.assetId}::uuid AND event_type = 'START_MASTER'`;
    expect(events).toHaveLength(1);
    expect(events[0]?.payload["rawExtension"]).toBe(".mp4");
  });

  it("reuses the persisted job id when another finalizer wins", async () => {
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
          originalFilename: "concurrent-finalization.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const sessionRows = await readSql<
      { object_key: string; provider_upload_id: string }[]
    >`
      SELECT object_key, provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const session = sessionRows[0];
    if (session === undefined) {
      throw new Error("Expected upload session to exist");
    }
    const upload = storage.uploads.get(session.provider_upload_id);
    if (upload === undefined) {
      throw new Error("Expected provider multipart upload to exist");
    }
    upload.completed = true;
    await writeSql`
      UPDATE upload_sessions SET status = 'COMPLETING', updated_at = now()
      WHERE id = ${initialized.uploadSessionId}::uuid AND status = 'ACTIVE'
    `;

    const persistedJobId = uuidv7();
    storage.beforeHeadObject = async () => {
      await writeSql.begin(async (tx) => {
        await tx`
          UPDATE upload_sessions
          SET status = 'COMPLETED', completed_at = now(), updated_at = now()
          WHERE id = ${initialized.uploadSessionId}::uuid
            AND status = 'COMPLETING'
        `;
        await tx`
          UPDATE media_assets
          SET status = 'TRANSCODING', progress_percent = 0, updated_at = now()
          WHERE id = ${initialized.assetId}::uuid AND status = 'UPLOADING'
        `;
        await tx`
          INSERT INTO outbox_events (id, aggregate_id, event_type, payload)
          VALUES (
            ${uuidv7()}::uuid,
            ${initialized.assetId}::uuid,
            'START_MASTER',
            ${JSON.stringify({
              assetId: initialized.assetId,
              jobId: persistedJobId,
              rawKey: session.object_key,
              rawExtension: ".mp4",
              rawFileSize: 1024,
            })}::jsonb
          )
        `;
        await tx`
          UPDATE mobile_handoff_tickets SET status = 'CONSUMED'
          WHERE id = ${handoff.ticketId}::uuid AND status = 'CLAIMED'
        `;
      });
    };

    const response = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).jobId).toBe(persistedJobId);
    const events = await readSql<{ payload: Record<string, unknown> }[]>`
      SELECT payload FROM outbox_events
      WHERE aggregate_id = ${initialized.assetId}::uuid
        AND event_type = 'START_MASTER'
    `;
    expect(events).toHaveLength(1);
    expect(events[0]?.payload["jobId"]).toBe(persistedJobId);
    const handoffState = await readSql<{ status: string }[]>`
      SELECT status FROM mobile_handoff_tickets
      WHERE id = ${handoff.ticketId}::uuid
    `;
    expect(handoffState[0]?.status).toBe("CONSUMED");
  });
  it("rejects finalization when the session changes or its completion event is missing", async () => {
    async function createCompletingUpload(filename: string) {
      const clientRequestId = uuidv7();
      const initializedResponse = await initializeUpload(
        post(
          "http://localhost/api/uploads/init",
          {
            clientRequestId,
            originalFilename: filename,
            mimeType: "video/mp4",
            byteSize: 1024,
          },
          { "idempotency-key": clientRequestId },
        ),
      );
      expect(initializedResponse.status).toBe(201);
      const initialized = await initializedResponse.json();
      const rows = await readSql<
        { object_key: string; provider_upload_id: string }[]
      >`
        SELECT object_key, provider_upload_id FROM upload_sessions
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      const providerUpload = storage.uploads.get(rows[0]!.provider_upload_id);
      expect(providerUpload).toBeDefined();
      providerUpload!.completed = true;
      await writeSql`
        UPDATE upload_sessions SET status = 'COMPLETING', updated_at = now()
        WHERE id = ${initialized.uploadSessionId}::uuid AND status = 'ACTIVE'
      `;
      return initialized as { uploadSessionId: string; assetId: string };
    }

    const changedSession = await createCompletingUpload(
      "finalizer-session-race.mp4",
    );
    storage.beforeHeadObject = async () => {
      await writeSql`
        UPDATE upload_sessions SET status = 'ABORTING'
        WHERE id = ${changedSession.uploadSessionId}::uuid
      `;
    };
    const changedResponse = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: changedSession.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(changedResponse.status).toBe(409);
    expect((await changedResponse.json()).error.code).toBe("CONFLICT");
    const changedState = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${changedSession.uploadSessionId}::uuid
    `;
    expect(changedState[0]).toEqual({
      session_status: "ABORTING",
      asset_status: "UPLOADING",
    });
    const changedEvents = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id = ${changedSession.assetId}::uuid
        AND event_type = 'START_MASTER'
    `;
    expect(changedEvents[0]?.count).toBe(0);

    const missingEventSession = await createCompletingUpload(
      "finalizer-missing-event.mp4",
    );
    storage.beforeHeadObject = async () => {
      await writeSql`
        UPDATE upload_sessions SET status = 'COMPLETED'
        WHERE id = ${missingEventSession.uploadSessionId}::uuid
      `;
    };
    const missingEventResponse = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: missingEventSession.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(missingEventResponse.status).toBe(409);
    expect((await missingEventResponse.json()).error.code).toBe("CONFLICT");
    const missingEventState = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${missingEventSession.uploadSessionId}::uuid
    `;
    expect(missingEventState[0]).toEqual({
      session_status: "COMPLETED",
      asset_status: "UPLOADING",
    });
    const missingEvents = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id = ${missingEventSession.assetId}::uuid
        AND event_type = 'START_MASTER'
    `;
    expect(missingEvents[0]?.count).toBe(0);
  });

  it("does not complete multipart after a concurrent abort wins the session claim", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "completion-abort-race.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const providerRows = await readSql<{ provider_upload_id: string }>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const providerUploadId = providerRows[0]?.provider_upload_id;
    if (providerUploadId === undefined) {
      throw new Error("Expected provider upload ID to exist");
    }

    let signalPartsListed!: () => void;
    let releaseCompletion!: () => void;
    const partsListed = new Promise<void>((resolve) => {
      signalPartsListed = resolve;
    });
    const completionGate = new Promise<void>((resolve) => {
      releaseCompletion = resolve;
    });
    storage.afterListParts = async () => {
      signalPartsListed();
      await completionGate;
    };

    const completion = completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    await partsListed;

    const aborted = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(aborted.status).toBe(200);
    expect((await aborted.json()).status).toBe("ABORTED");

    releaseCompletion();
    const rejectedCompletion = await completion;
    expect(rejectedCompletion.status).toBe(409);
    expect((await rejectedCompletion.json()).error.code).toBe("CONFLICT");

    const persisted = await readSql<
      { session_status: string; asset_status: string; event_count: number }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(persisted[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
      event_count: 0,
    });
    expect(storage.uploads.get(providerUploadId)?.completed).toBe(false);
    expect(storage.uploads.get(providerUploadId)?.aborted).toBe(true);
  });

  it("allows only one concurrent completion claim", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "concurrent-complete.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    const initialized = await initializedResponse.json();

    let arrivals = 0;
    let releaseGate: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    storage.beforeListParts = async () => {
      arrivals += 1;
      if (arrivals === 2) releaseGate?.();
      await gate;
    };
    const completionBody = {
      uploadSessionId: initialized.uploadSessionId,
      parts: [{ partNumber: 1, etag: "etag-1" }],
    };
    const responses = await Promise.all([
      completeUpload(
        post("http://localhost/api/uploads/complete", completionBody),
      ),
      completeUpload(
        post("http://localhost/api/uploads/complete", completionBody),
      ),
    ]);
    storage.beforeListParts = undefined;
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    const events = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM outbox_events
      WHERE aggregate_id = ${initialized.assetId}::uuid
        AND event_type = 'START_MASTER'
    `;
    expect(events[0]?.count).toBe(1);
  });

  it("rolls back completion when the Asset is no longer UPLOADING", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "asset-state-conflict.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const rows = await readSql<{ provider_upload_id: string }[]>`
        SELECT provider_upload_id FROM upload_sessions
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
    const upload = storage.uploads.get(rows[0]!.provider_upload_id);
    if (upload === undefined) {
      throw new Error("Expected provider multipart upload to exist");
    }
    upload.completed = true;
    await writeSql`
        UPDATE upload_sessions SET status = 'COMPLETING', updated_at = now()
        WHERE id = ${initialized.uploadSessionId}::uuid AND status = 'ACTIVE'
      `;
    await writeSql`
        UPDATE media_assets SET status = 'TRANSCODING'
        WHERE id = ${initialized.assetId}::uuid
      `;

    const response = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("CONFLICT");
    const state = await readSql<
      { session_status: string; asset_status: string; event_count: number }[]
    >`
        SELECT s.status AS session_status, a.status AS asset_status,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        WHERE s.id = ${initialized.uploadSessionId}::uuid
      `;
    expect(state[0]).toEqual({
      session_status: "COMPLETING",
      asset_status: "TRANSCODING",
      event_count: 0,
    });
  });

  it("rejects a COMPLETING object with the wrong size", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "wrong-size.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    const initialized = await initializedResponse.json();
    const rows = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const upload = storage.uploads.get(rows[0]!.provider_upload_id);
    if (upload === undefined) {
      throw new Error("Expected provider multipart upload to exist");
    }
    upload.completed = true;
    await writeSql`
      UPDATE upload_sessions SET status = 'COMPLETING', updated_at = now()
      WHERE id = ${initialized.uploadSessionId}::uuid AND status = 'ACTIVE'
    `;
    storage.headObjectByteSizeOverride = 512;

    const response = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    storage.headObjectByteSizeOverride = undefined;
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("DEPENDENCY_UNAVAILABLE");
    const state = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(state[0]).toEqual({
      session_status: "COMPLETING",
      asset_status: "UPLOADING",
    });
  });
  it("keeps inconclusive stale COMPLETING sessions retryable during reconciliation", async () => {
    const missingRequestId = uuidv7();
    const missingInit = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId: missingRequestId,
          originalFilename: "reconcile-missing.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": missingRequestId },
      ),
    );
    const missing = await missingInit.json();

    const wrongSizeRequestId = uuidv7();
    const wrongSizeInit = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId: wrongSizeRequestId,
          originalFilename: "reconcile-wrong-size.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": wrongSizeRequestId },
      ),
    );
    const wrongSize = await wrongSizeInit.json();
    const providerRows = await readSql<
      { id: string; provider_upload_id: string }[]
    >`
      SELECT id, provider_upload_id FROM upload_sessions
      WHERE id IN (${missing.uploadSessionId}::uuid, ${wrongSize.uploadSessionId}::uuid)
      ORDER BY id
    `;
    const wrongSizeProvider = storage.uploads.get(
      providerRows.find((row) => row.id === wrongSize.uploadSessionId)!
        .provider_upload_id,
    );
    if (wrongSizeProvider === undefined) {
      throw new Error("Expected wrong-size provider upload to exist");
    }
    wrongSizeProvider.completed = true;

    await writeSql`
      UPDATE upload_sessions
      SET status = 'COMPLETING', updated_at = now() - interval '3 minutes'
      WHERE id IN (${missing.uploadSessionId}::uuid, ${wrongSize.uploadSessionId}::uuid)
    `;
    storage.headObjectByteSizeOverride = 512;
    try {
      await expect(reconcileCompletingUploads()).resolves.toEqual({
        completed: 0,
        failed: 0,
      });
    } finally {
      storage.headObjectByteSizeOverride = undefined;
    }

    const state = await readSql<
      {
        session_id: string;
        session_status: string;
        asset_status: string;
        event_count: number;
      }[]
    >`
      SELECT s.id AS session_id, s.status AS session_status,
        a.status AS asset_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id IN (${missing.uploadSessionId}::uuid, ${wrongSize.uploadSessionId}::uuid)
      ORDER BY s.id
    `;
    expect(state).toEqual(
      [missing.uploadSessionId, wrongSize.uploadSessionId]
        .sort()
        .map((sessionId) => ({
          session_id: sessionId,
          session_status: "COMPLETING",
          asset_status: "UPLOADING",
          event_count: 0,
        })),
    );

    // Do not leave stale rows for the later Sweeper integration suite.
    wrongSizeProvider.completed = false;
    await writeSql`
      UPDATE upload_sessions
      SET status = 'ACTIVE', updated_at = now()
      WHERE id IN (${missing.uploadSessionId}::uuid, ${wrongSize.uploadSessionId}::uuid)
    `;
  });

  it("counts reconciliation storage failures without mutating stale COMPLETING state", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "reconcile-storage-failure.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    await writeSql`
      UPDATE upload_sessions
      SET status = 'COMPLETING', updated_at = now() - interval '3 minutes'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;

    storage.failHeadObject = true;
    try {
      await expect(reconcileCompletingUploads()).resolves.toEqual({
        completed: 0,
        failed: 1,
      });
    } finally {
      storage.failHeadObject = false;
    }

    const state = await readSql<
      { session_status: string; asset_status: string; event_count: number }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(state[0]).toEqual({
      session_status: "COMPLETING",
      asset_status: "UPLOADING",
      event_count: 0,
    });

    await writeSql`
      UPDATE upload_sessions
      SET status = 'ACTIVE', updated_at = now()
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
  });
  it("retries after multipart completion integrity failures", async () => {
    const emptyEtagRequestId = uuidv7();
    const emptyEtagInit = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId: emptyEtagRequestId,
          originalFilename: "empty-etag.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": emptyEtagRequestId },
      ),
    );
    const emptyEtagUpload = await emptyEtagInit.json();
    storage.returnEmptyCompletionEtag = true;
    const emptyEtagResponse = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: emptyEtagUpload.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    storage.returnEmptyCompletionEtag = false;
    expect(emptyEtagResponse.status).toBe(503);
    const emptyEtagRetry = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: emptyEtagUpload.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(emptyEtagRetry.status).toBe(200);

    const badHeadRequestId = uuidv7();
    const badHeadInit = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId: badHeadRequestId,
          originalFilename: "bad-head.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": badHeadRequestId },
      ),
    );
    const badHeadUpload = await badHeadInit.json();
    storage.headObjectByteSizeOverride = 512;
    const badHeadResponse = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: badHeadUpload.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    storage.headObjectByteSizeOverride = undefined;
    expect(badHeadResponse.status).toBe(503);
    const badHeadRetry = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: badHeadUpload.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(badHeadRetry.status).toBe(200);
  });
  it("maps upload provider failures and resumes COMPLETING sessions safely", async () => {
    const clientRequestId = uuidv7();
    const requestBody = {
      clientRequestId,
      originalFilename: "retryable.mp4",
      mimeType: "video/mp4",
      byteSize: 1024,
    };
    storage.failCreateMultipart = true;
    const unavailableInit = await initializeUpload(
      post("http://localhost/api/uploads/init", requestBody, {
        "idempotency-key": clientRequestId,
      }),
    );
    expect(unavailableInit.status).toBe(503);
    const unavailableState = await readSql<
      { asset_count: number; session_count: number }[]
    >`
      SELECT
        (SELECT count(*)::int FROM media_assets
         WHERE client_request_id = ${clientRequestId}::uuid) AS asset_count,
        (SELECT count(*)::int FROM upload_sessions s
         JOIN media_assets a ON a.id = s.asset_id
         WHERE a.client_request_id = ${clientRequestId}::uuid) AS session_count
    `;
    expect(unavailableState[0]).toEqual({ asset_count: 0, session_count: 0 });
    storage.failCreateMultipart = false;

    const initializedResponse = await initializeUpload(
      post("http://localhost/api/uploads/init", requestBody, {
        "idempotency-key": clientRequestId,
      }),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const signInput = {
      uploadSessionId: initialized.uploadSessionId,
      partNumbers: [1],
    };
    storage.failSignUploadPart = true;
    expect(
      (
        await signUploadParts(
          post("http://localhost/api/uploads/sign-parts", signInput),
        )
      ).status,
    ).toBe(503);
    storage.failSignUploadPart = false;
    expect(
      (
        await signUploadParts(
          post("http://localhost/api/uploads/sign-parts", {
            uploadSessionId: initialized.uploadSessionId,
            partNumbers: [2],
          }),
        )
      ).status,
    ).toBe(400);

    const completionBody = {
      uploadSessionId: initialized.uploadSessionId,
      parts: [{ partNumber: 1, etag: "etag-1" }],
    };
    storage.failListParts = true;
    expect(
      (
        await completeUpload(
          post("http://localhost/api/uploads/complete", completionBody),
        )
      ).status,
    ).toBe(503);
    storage.failListParts = false;

    storage.failHeadObject = true;
    expect(
      (
        await completeUpload(
          post("http://localhost/api/uploads/complete", completionBody),
        )
      ).status,
    ).toBe(503);
    storage.failHeadObject = false;
    const completing = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    expect(completing[0]?.status).toBe("COMPLETING");

    storage.failCompleteMultipart = true;
    expect(
      (
        await completeUpload(
          post("http://localhost/api/uploads/complete", completionBody),
        )
      ).status,
    ).toBe(503);
    storage.failCompleteMultipart = false;
    const uploadRecord = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const providerUpload = storage.uploads.get(
      uploadRecord[0]!.provider_upload_id,
    );
    if (providerUpload === undefined) {
      throw new Error("Expected the multipart upload to remain available");
    }
    providerUpload.completed = true;
    const recovered = await completeUpload(
      post("http://localhost/api/uploads/complete", completionBody),
    );
    expect(recovered.status).toBe(200);
    expect((await recovered.json()).status).toBe("TRANSCODING");
    expect(
      (
        await abortUpload(
          post("http://localhost/api/uploads/abort", {
            uploadSessionId: initialized.uploadSessionId,
          }),
        )
      ).status,
    ).toBe(409);
  });

  it("rolls back manual abort when the Asset is no longer UPLOADING", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "manual-abort-asset-conflict.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const sessionRows = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const providerUpload = storage.uploads.get(
      sessionRows[0]!.provider_upload_id,
    );
    expect(providerUpload).toBeDefined();
    await writeSql`
      UPDATE media_assets SET status = 'TRANSCODING'
      WHERE id = ${initialized.assetId}::uuid
    `;

    const failed = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(failed.status).toBe(409);
    expect((await failed.json()).error.code).toBe("CONFLICT");
    expect(providerUpload!.aborted).toBe(true);
    const rolledBack = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(rolledBack[0]).toEqual({
      session_status: "ABORTING",
      asset_status: "TRANSCODING",
    });

    await writeSql`
      UPDATE media_assets SET status = 'UPLOADING'
      WHERE id = ${initialized.assetId}::uuid
    `;
    const recovered = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(recovered.status).toBe(200);
    const completed = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(completed[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });

  it("returns idempotent success when concurrent abort requests finalize the same session", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "concurrent-manual-abort.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    let signalEntered!: () => void;
    let releaseAbort!: () => void;
    const abortEntered = new Promise<void>((resolve) => {
      signalEntered = resolve;
    });
    const abortGate = new Promise<void>((resolve) => {
      releaseAbort = resolve;
    });
    storage.beforeAbortMultipart = async () => {
      signalEntered();
      await abortGate;
    };
    const firstAbort = abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    await abortEntered;
    const secondAbort = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(secondAbort.status).toBe(200);
    releaseAbort();
    const firstResponse = await firstAbort;
    expect(firstResponse.status).toBe(200);
    expect(await firstResponse.json()).toMatchObject({
      uploadSessionId: initialized.uploadSessionId,
      status: "ABORTED",
    });
    const persisted = await readSql<
      {
        session_status: string;
        asset_status: string;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(persisted[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });
  it("replays the winning upload session when identical initialization requests race", async () => {
    const clientRequestId = uuidv7();
    const previousUploadIds = new Set(storage.uploads.keys());
    let arrivals = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    storage.beforeCreateMultipart = async () => {
      arrivals += 1;
      if (arrivals === 2) release();
      await gate;
    };
    const makeRequest = () =>
      initializeUpload(
        post(
          "http://localhost/api/uploads/init",
          {
            clientRequestId,
            originalFilename: "concurrent-idempotent-init.mp4",
            mimeType: "video/mp4",
            byteSize: 1024,
          },
          { "idempotency-key": clientRequestId },
        ),
      );
    const [first, second] = await Promise.all([makeRequest(), makeRequest()]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const [firstBody, secondBody] = await Promise.all([
      first.json(),
      second.json(),
    ]);
    expect(secondBody).toEqual(firstBody);
    const persisted = await readSql<
      {
        asset_count: number;
        session_count: number;
      }[]
    >`
      SELECT
        (SELECT count(*)::int FROM media_assets WHERE client_request_id = ${clientRequestId}::uuid) AS asset_count,
        (SELECT count(*)::int FROM upload_sessions WHERE asset_id = (SELECT id FROM media_assets WHERE client_request_id = ${clientRequestId}::uuid)) AS session_count
    `;
    expect(persisted[0]).toEqual({ asset_count: 1, session_count: 1 });
    const providerUploads = [...storage.uploads.entries()]
      .filter(([id]) => !previousUploadIds.has(id))
      .map(([, upload]) => upload);
    expect(providerUploads).toHaveLength(2);
    expect(providerUploads.filter((upload) => upload.aborted)).toHaveLength(1);
    expect(providerUploads.filter((upload) => !upload.aborted)).toHaveLength(1);
  });
  it("rolls back manual abort when its claimed Handoff ticket is no longer CLAIMED", async () => {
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
          originalFilename: "manual-abort-handoff-conflict.mp4",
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
      UPDATE mobile_handoff_tickets SET status = 'REVOKED'
      WHERE id = ${handoff.ticketId}::uuid AND status = 'CLAIMED'
    `;
    const failed = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(failed.status).toBe(409);
    expect((await failed.json()).error.code).toBe("CONFLICT");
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
    const recovered = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(recovered.status).toBe(200);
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
  it("rejects manual abort with multiple claimed Handoff tickets and recovers", async () => {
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
          originalFilename: "manual-abort-multiple-handoffs.mp4",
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

    const rejected = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(rejected.status).toBe(409);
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
    const recovered = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(recovered.status).toBe(200);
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

  it("keeps manual abort retryable when provider cleanup succeeds but DB finalization rolls back", async () => {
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
          originalFilename: "manual-abort-db-rollback.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const sessionRows = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const providerUpload = storage.uploads.get(
      sessionRows[0]!.provider_upload_id,
    );
    if (providerUpload === undefined) {
      throw new Error("Expected provider multipart upload to exist");
    }

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_manual_abort_finalize()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.status::text = 'ABORTING' AND NEW.status::text = 'ABORTED' THEN
          RAISE EXCEPTION 'injected manual abort finalization failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_manual_abort_finalize
      BEFORE UPDATE OF status ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_manual_abort_finalize()
    `;
    try {
      const failed = await abortUpload(
        post("http://localhost/api/uploads/abort", {
          uploadSessionId: initialized.uploadSessionId,
        }),
      );
      expect(failed.status).toBe(503);
      expect((await failed.json()).error.code).toBe("DEPENDENCY_UNAVAILABLE");
      expect(providerUpload.aborted).toBe(true);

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
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${initialized.uploadSessionId}::uuid
      `;
      expect(rolledBack[0]).toEqual({
        session_status: "ABORTING",
        asset_status: "UPLOADING",
        handoff_status: "CLAIMED",
        claimed_asset_id: initialized.assetId,
      });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_manual_abort_finalize ON upload_sessions
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_manual_abort_finalize()
      `;
    }

    const recovered = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(recovered.status).toBe(200);
    expect((await recovered.json()).status).toBe("ABORTED");
    expect(providerUpload.aborted).toBe(true);

    const completed = await readSql<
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
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(completed[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
      handoff_status: "REVOKED",
      claimed_asset_id: initialized.assetId,
    });
  });

  it("retains ABORTING state when provider cleanup fails and retries safely", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "abort-retry.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    const initialized = await initializedResponse.json();
    storage.failAbortMultipart = true;
    const failed = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(failed.status).toBe(503);
    const pending = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    expect(pending[0]?.status).toBe("ABORTING");

    storage.failAbortMultipart = false;
    const retried = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(retried.status).toBe(200);
    expect((await retried.json()).status).toBe("ABORTED");

    const repeatedAbort = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(repeatedAbort.status).toBe(200);
    expect((await repeatedAbort.json()).status).toBe("ABORTED");

    const repeatedInit = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "abort-retry.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(repeatedInit.status).toBe(409);
  });

  it("does not return signed part URLs after a concurrent abort wins", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "sign-abort-race.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();

    let releaseSigning: (() => void) | undefined;
    let signingStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      signingStarted = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseSigning = resolve;
    });
    storage.beforeSignUploadPart = async () => {
      signingStarted?.();
      await gate;
    };

    const signing = signUploadParts(
      post("http://localhost/api/uploads/sign-parts", {
        uploadSessionId: initialized.uploadSessionId,
        partNumbers: [1],
      }),
    );
    await started;
    const aborted = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(aborted.status).toBe(200);
    expect((await aborted.json()).status).toBe("ABORTED");

    releaseSigning?.();
    const signed = await signing;
    expect(signed.status).toBe(409);
    expect((await signed.json()).error.code).toBe("CONFLICT");

    const state = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(state[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });

  it("rejects expired ACTIVE sessions without mutating upload state", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "expired-upload.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    await writeSql`
      UPDATE upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;

    const signResponse = await signUploadParts(
      post("http://localhost/api/uploads/sign-parts", {
        uploadSessionId: initialized.uploadSessionId,
        partNumbers: [1],
      }),
    );
    expect(signResponse.status).toBe(409);

    const completeResponse = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(completeResponse.status).toBe(409);

    const state = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(state[0]).toEqual({
      session_status: "ACTIVE",
      asset_status: "UPLOADING",
    });

    const aborted = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(aborted.status).toBe(200);
    expect((await aborted.json()).status).toBe("ABORTED");
  });

  it("allows Manual Abort to clean an EXPIRED upload session", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "manual-abort-expired.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    await writeSql`
      UPDATE upload_sessions
      SET status = 'EXPIRED', expires_at = now() - interval '1 minute'
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;

    const aborted = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(aborted.status).toBe(200);
    expect((await aborted.json()).status).toBe("ABORTED");
    const state = await readSql<
      { session_status: string; asset_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(state[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
    });
  });

  it("serializes concurrent handoff claims to one upload session", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    const handoff = await handoffResponse.json();
    const clientRequestIds = [uuidv7(), uuidv7()];
    const responses = await Promise.all(
      clientRequestIds.map((clientRequestId) =>
        initializeUpload(
          post(
            "http://localhost/api/uploads/init",
            {
              clientRequestId,
              originalFilename: "concurrent-handoff.mp4",
              mimeType: "video/mp4",
              byteSize: 1024,
              handoffToken: handoff.token,
            },
            { "idempotency-key": clientRequestId },
          ),
        ),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    const successful = responses.find((response) => response.status === 201);
    expect(successful).toBeDefined();
    const upload = await successful!.json();
    const ticket = await readSql<
      { status: string; claimed_asset_id: string | null }[]
    >`
      SELECT status, claimed_asset_id FROM mobile_handoff_tickets
      WHERE id = ${handoff.ticketId}::uuid
    `;
    expect(ticket[0]?.status).toBe("CLAIMED");
    expect(ticket[0]?.claimed_asset_id).toBe(upload.assetId);
    const sessions = await readSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM upload_sessions
      WHERE asset_id = ${upload.assetId}::uuid
    `;
    expect(sessions[0]?.count).toBe(1);
  });

  it("leaves failed initialization compensation to the bucket lifecycle", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(handoffResponse.status).toBe(201);
    const handoff = await handoffResponse.json();
    const clientRequestId = uuidv7();
    const previousUploadIds = new Set(storage.uploads.keys());

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_handoff_lifecycle_session_insert()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM media_assets
          WHERE id = NEW.asset_id
            AND original_filename = 'wp04-handoff-lifecycle-fallback.mp4'
        ) THEN
          RAISE EXCEPTION 'injected upload session persistence failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_handoff_lifecycle_session_insert
      BEFORE INSERT ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_handoff_lifecycle_session_insert()
    `;
    storage.failAbortMultipart = true;
    try {
      const response = await initializeUpload(
        post(
          "http://localhost/api/uploads/init",
          {
            clientRequestId,
            originalFilename: "wp04-handoff-lifecycle-fallback.mp4",
            mimeType: "video/mp4",
            byteSize: 1024,
            handoffToken: handoff.token,
          },
          { "idempotency-key": clientRequestId },
        ),
      );
      expect(response.status).toBe(409);

      const ticket = await readSql<
        { status: string; claimed_asset_id: string | null }[]
      >`
        SELECT status, claimed_asset_id
        FROM mobile_handoff_tickets WHERE id = ${handoff.ticketId}::uuid
      `;
      expect(ticket[0]).toEqual({ status: "ACTIVE", claimed_asset_id: null });

      const persisted = await readSql<
        {
          asset_count: number;
          source_resource_count: number;
          session_count: number;
        }[]
      >`
        SELECT
          (SELECT count(*)::int FROM media_assets
           WHERE client_request_id = ${clientRequestId}::uuid) AS asset_count,
          (SELECT count(*)::int FROM source_resources sr
           JOIN media_assets a ON a.id = sr.asset_id
           WHERE a.client_request_id = ${clientRequestId}::uuid) AS source_resource_count,
          (SELECT count(*)::int FROM upload_sessions s
           JOIN media_assets a ON a.id = s.asset_id
           WHERE a.client_request_id = ${clientRequestId}::uuid) AS session_count
      `;
      expect(persisted[0]).toEqual({
        asset_count: 0,
        source_resource_count: 0,
        session_count: 0,
      });

      const uncompensated = [...storage.uploads.entries()].filter(
        ([uploadId]) => !previousUploadIds.has(uploadId),
      );
      expect(uncompensated).toHaveLength(1);
      expect(uncompensated[0]?.[1].aborted).toBe(false);
    } finally {
      storage.failAbortMultipart = false;
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_handoff_lifecycle_session_insert ON upload_sessions
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_handoff_lifecycle_session_insert()
      `;
    }
  });

  it("rolls back a Handoff claim when upload initialization persistence fails", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(handoffResponse.status).toBe(201);
    const handoff = await handoffResponse.json();
    const clientRequestId = uuidv7();
    const previousUploadIds = new Set(storage.uploads.keys());

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_handoff_session_insert()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM media_assets
          WHERE id = NEW.asset_id
            AND original_filename = 'wp04-handoff-claim-rollback.mp4'
        ) THEN
          RAISE EXCEPTION 'injected upload session persistence failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_handoff_session_insert
      BEFORE INSERT ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_handoff_session_insert()
    `;
    try {
      const response = await initializeUpload(
        post(
          "http://localhost/api/uploads/init",
          {
            clientRequestId,
            originalFilename: "wp04-handoff-claim-rollback.mp4",
            mimeType: "video/mp4",
            byteSize: 1024,
            handoffToken: handoff.token,
          },
          { "idempotency-key": clientRequestId },
        ),
      );
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe("CONFLICT");

      const ticket = await readSql<
        { status: string; claimed_asset_id: string | null }[]
      >`
        SELECT status, claimed_asset_id
        FROM mobile_handoff_tickets WHERE id = ${handoff.ticketId}::uuid
      `;
      expect(ticket[0]).toEqual({
        status: "ACTIVE",
        claimed_asset_id: null,
      });

      const persisted = await readSql<
        {
          asset_count: number;
          source_resource_count: number;
          session_count: number;
        }[]
      >`
        SELECT
          (SELECT count(*)::int FROM media_assets
           WHERE client_request_id = ${clientRequestId}::uuid) AS asset_count,
          (SELECT count(*)::int FROM source_resources sr
           JOIN media_assets a ON a.id = sr.asset_id
           WHERE a.client_request_id = ${clientRequestId}::uuid) AS source_resource_count,
          (SELECT count(*)::int FROM upload_sessions s
           JOIN media_assets a ON a.id = s.asset_id
           WHERE a.client_request_id = ${clientRequestId}::uuid) AS session_count
      `;
      expect(persisted[0]).toEqual({
        asset_count: 0,
        source_resource_count: 0,
        session_count: 0,
      });

      const compensated = [...storage.uploads.entries()].filter(
        ([uploadId]) => !previousUploadIds.has(uploadId),
      );
      expect(compensated).toHaveLength(1);
      expect(compensated[0]?.[1].aborted).toBe(true);
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_handoff_session_insert ON upload_sessions
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_handoff_session_insert()
      `;
    }
  });

  it("rolls back Finalizer state when START_MASTER insertion fails", async () => {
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
          originalFilename: "wp04-finalizer-outbox-failure.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const rows = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const upload = storage.uploads.get(rows[0]!.provider_upload_id);
    if (upload === undefined) {
      throw new Error("Expected provider multipart upload to exist");
    }
    upload.completed = true;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_finalizer_outbox_insert()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF NEW.event_type = 'START_MASTER' AND EXISTS (
          SELECT 1 FROM media_assets
          WHERE id = NEW.aggregate_id
            AND original_filename = 'wp04-finalizer-outbox-failure.mp4'
        ) THEN
          RAISE EXCEPTION 'injected Finalizer Outbox insert failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_finalizer_outbox_insert
      BEFORE INSERT ON outbox_events
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_finalizer_outbox_insert()
    `;
    try {
      const failed = await completeUpload(
        post("http://localhost/api/uploads/complete", {
          uploadSessionId: initialized.uploadSessionId,
          parts: [{ partNumber: 1, etag: "etag-1" }],
        }),
      );
      expect(failed.status).toBe(500);
      expect((await failed.json()).error.code).toBe("INTERNAL_ERROR");

      const rolledBack = await readSql<
        {
          session_status: string;
          asset_status: string;
          ticket_status: string;
          claimed_asset_id: string | null;
          event_count: number;
        }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS ticket_status, h.claimed_asset_id,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${initialized.uploadSessionId}::uuid
      `;
      expect(rolledBack[0]).toEqual({
        session_status: "COMPLETING",
        asset_status: "UPLOADING",
        ticket_status: "CLAIMED",
        claimed_asset_id: initialized.assetId,
        event_count: 0,
      });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_finalizer_outbox_insert ON outbox_events
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_finalizer_outbox_insert()
      `;
    }

    const recovered = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(recovered.status).toBe(200);
    expect((await recovered.json()).status).toBe("TRANSCODING");

    const completed = await readSql<
      {
        session_status: string;
        asset_status: string;
        ticket_status: string;
        event_count: number;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        h.status AS ticket_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(completed[0]).toEqual({
      session_status: "COMPLETED",
      asset_status: "TRANSCODING",
      ticket_status: "CONSUMED",
      event_count: 1,
    });
  });

  it("rolls back upload completion when its claimed Handoff ticket is no longer CLAIMED", async () => {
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
          originalFilename: "handoff-consume-state-conflict.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const providerRows = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const providerUpload = storage.uploads.get(
      providerRows[0]!.provider_upload_id,
    );
    expect(providerUpload).toBeDefined();
    providerUpload!.completed = true;

    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'REVOKED'
      WHERE id = ${handoff.ticketId}::uuid AND status = 'CLAIMED'
    `;
    const failed = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(failed.status).toBe(409);
    expect((await failed.json()).error.code).toBe("CONFLICT");
    const rolledBack = await readSql<
      {
        session_status: string;
        asset_status: string;
        ticket_status: string;
        event_count: number;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        h.status AS ticket_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(rolledBack[0]).toEqual({
      session_status: "COMPLETING",
      asset_status: "UPLOADING",
      ticket_status: "REVOKED",
      event_count: 0,
    });

    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'CLAIMED'
      WHERE id = ${handoff.ticketId}::uuid AND status = 'REVOKED'
    `;
    const recovered = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(recovered.status).toBe(200);
    const completed = await readSql<
      {
        session_status: string;
        asset_status: string;
        ticket_status: string;
        event_count: number;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        h.status AS ticket_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(completed[0]).toEqual({
      session_status: "COMPLETED",
      asset_status: "TRANSCODING",
      ticket_status: "CONSUMED",
      event_count: 1,
    });
  });
  it("consumes a claimed Handoff ticket atomically with upload completion", async () => {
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
          originalFilename: "handoff-consumed.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();

    const completed = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(completed.status).toBe(200);
    expect((await completed.json()).status).toBe("TRANSCODING");

    const persisted = await readSql<
      {
        ticket_status: string;
        session_status: string;
        asset_status: string;
        event_count: number;
      }[]
    >`
        SELECT h.status AS ticket_status, s.status AS session_status,
          a.status AS asset_status,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
        FROM mobile_handoff_tickets h
        JOIN upload_sessions s ON s.asset_id = h.claimed_asset_id
        JOIN media_assets a ON a.id = s.asset_id
        WHERE h.id = ${handoff.ticketId}::uuid
      `;
    expect(persisted[0]).toEqual({
      ticket_status: "CONSUMED",
      session_status: "COMPLETED",
      asset_status: "TRANSCODING",
      event_count: 1,
    });
    const status = await handoffStatus(
      new NextRequest(`http://localhost/api/handoff/${handoff.token}/status`),
    );
    expect(status.status).toBe(200);
    expect((await status.json()).status).toBe("CONSUMED");
  });

  it("validates handoff, claims on upload initialization and revokes on abort", async () => {
    const handoffResponse = await createHandoff(
      post("http://localhost/api/handoff/create", {}),
    );
    expect(handoffResponse.status).toBe(201);
    const handoff = await handoffResponse.json();

    const claimResponse = await claimHandoff(
      new NextRequest(`http://localhost/api/handoff/${handoff.token}/claim`),
    );
    expect(claimResponse.status).toBe(200);
    expect((await claimResponse.json()).valid).toBe(true);

    const clientRequestId = uuidv7();
    const handoffState = await readSql<
      { status: string; claimed_asset_id: string | null }[]
    >`SELECT status, claimed_asset_id FROM mobile_handoff_tickets WHERE id = ${handoff.ticketId}::uuid`;
    expect(handoffState[0]?.status).toBe("ACTIVE");
    expect(handoffState[0]?.claimed_asset_id).toBeNull();

    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "handoff.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    const initializedPayload = await initializedResponse.json();
    expect(initializedResponse.status, JSON.stringify(initializedPayload)).toBe(
      201,
    );
    const initialized = initializedPayload;

    const claimed = await readSql<
      { status: string; token_digest: string }[]
    >`SELECT status, token_digest FROM mobile_handoff_tickets WHERE id = ${handoff.ticketId}::uuid`;
    expect(claimed[0]?.status).toBe("CLAIMED");
    expect(claimed[0]?.token_digest).not.toBe(handoff.token);

    const claimedStatus = await handoffStatus(
      new NextRequest(`http://localhost/api/handoff/${handoff.token}/status`),
    );
    expect(claimedStatus.status).toBe(200);
    const claimedStatusBody = await claimedStatus.json();
    expect(claimedStatusBody.status).toBe("CLAIMED");
    expect(claimedStatusBody.assetId).toBe(initialized.assetId);
    const repeatedClaim = await claimHandoff(
      new NextRequest(`http://localhost/api/handoff/${handoff.token}/claim`),
    );
    expect(repeatedClaim.status).toBe(404);

    const aborted = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(aborted.status).toBe(200);
    expect((await aborted.json()).status).toBe("ABORTED");

    const ticket = await readSql<
      { status: string }[]
    >`SELECT status FROM mobile_handoff_tickets WHERE id = ${handoff.ticketId}::uuid`;
    expect(ticket[0]?.status).toBe("REVOKED");
    const revokedStatus = await handoffStatus(
      new NextRequest(`http://localhost/api/handoff/${handoff.token}/status`),
    );
    expect(revokedStatus.status).toBe(200);
    expect((await revokedStatus.json()).status).toBe("REVOKED");
    const asset = await readSql<
      { status: string }[]
    >`SELECT status FROM media_assets WHERE id = ${initialized.assetId}::uuid`;
    expect(asset[0]?.status).toBe("ABORTED");
  });

  it("returns the persisted job id for repeated complete and rejects inconsistent terminal state", async () => {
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
          originalFilename: "repeated-complete.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();

    const first = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.jobId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );

    const repeated = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(repeated.status).toBe(200);
    expect((await repeated.json()).jobId).toBe(firstBody.jobId);

    await writeSql`
      UPDATE media_assets SET status = 'FAILED'
      WHERE id = ${initialized.assetId}::uuid
    `;
    const retried = await retryAsset(
      post(`http://localhost/api/assets/${initialized.assetId}/retry`, {}),
    );
    expect(retried.status).toBe(200);
    expect((await retried.json()).jobId).not.toBe(firstBody.jobId);

    const repeatedAfterRetry = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(repeatedAfterRetry.status).toBe(200);
    expect((await repeatedAfterRetry.json()).jobId).toBe(firstBody.jobId);

    const persisted = await readSql<
      {
        session_status: string;
        asset_status: string;
        handoff_status: string;
        event_count: number;
        completion_event_count: number;
        job_id: string;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        h.status AS handoff_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER'
           AND created_at = s.completed_at) AS completion_event_count,
        (SELECT payload->>'jobId' FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER'
           AND created_at = s.completed_at) AS job_id
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(persisted[0]).toEqual({
      session_status: "COMPLETED",
      asset_status: "TRANSCODING",
      handoff_status: "CONSUMED",
      event_count: 2,
      completion_event_count: 1,
      job_id: firstBody.jobId,
    });

    await writeSql`
      UPDATE media_assets SET status = 'UPLOADING'
      WHERE id = ${initialized.assetId}::uuid
    `;
    const inconsistentAsset = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(inconsistentAsset.status).toBe(409);
    await writeSql`
      UPDATE media_assets SET status = 'TRANSCODING'
      WHERE id = ${initialized.assetId}::uuid
    `;

    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'REVOKED'
      WHERE id = ${handoff.ticketId}::uuid
    `;
    const inconsistentHandoff = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(inconsistentHandoff.status).toBe(409);
    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'CONSUMED'
      WHERE id = ${handoff.ticketId}::uuid
    `;
  });

  it("validates Asset and Handoff consistency on repeated abort", async () => {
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
          originalFilename: "repeated-abort.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();

    const first = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(first.status).toBe(200);
    expect((await first.json()).status).toBe("ABORTED");

    const repeated = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(repeated.status).toBe(200);
    expect((await repeated.json()).status).toBe("ABORTED");

    const persisted = await readSql<
      { session_status: string; asset_status: string; handoff_status: string }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        h.status AS handoff_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(persisted[0]).toEqual({
      session_status: "ABORTED",
      asset_status: "ABORTED",
      handoff_status: "REVOKED",
    });

    await writeSql`
      UPDATE media_assets SET status = 'UPLOADING'
      WHERE id = ${initialized.assetId}::uuid
    `;
    const inconsistentAsset = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(inconsistentAsset.status).toBe(409);
    await writeSql`
      UPDATE media_assets SET status = 'ABORTED'
      WHERE id = ${initialized.assetId}::uuid
    `;

    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'CLAIMED'
      WHERE id = ${handoff.ticketId}::uuid
    `;
    const inconsistentHandoff = await abortUpload(
      post("http://localhost/api/uploads/abort", {
        uploadSessionId: initialized.uploadSessionId,
      }),
    );
    expect(inconsistentHandoff.status).toBe(409);
    await writeSql`
      UPDATE mobile_handoff_tickets SET status = 'REVOKED'
      WHERE id = ${handoff.ticketId}::uuid
    `;
  });

  it("rolls back each Finalizer affected-row mismatch and recovers", async () => {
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
          originalFilename: "finalizer-affected-row-branches.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const providerRows = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const providerUpload = storage.uploads.get(
      providerRows[0]!.provider_upload_id,
    );
    expect(providerUpload).toBeDefined();
    providerUpload!.completed = true;

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_suppress_finalizer_rows()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF TG_TABLE_NAME = 'upload_sessions'
          AND OLD.status::text = 'COMPLETING' AND NEW.status::text = 'COMPLETED' THEN
          RETURN NULL;
        END IF;
        IF TG_TABLE_NAME = 'media_assets'
          AND OLD.status::text = 'UPLOADING' AND NEW.status::text = 'TRANSCODING' THEN
          RETURN NULL;
        END IF;
        IF TG_TABLE_NAME = 'mobile_handoff_tickets'
          AND OLD.status::text = 'CLAIMED' AND NEW.status::text = 'CONSUMED' THEN
          RETURN NULL;
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_finalizer_session_row
      BEFORE UPDATE OF status ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_finalizer_rows()
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_finalizer_asset_row
      BEFORE UPDATE OF status ON media_assets
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_finalizer_rows()
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_finalizer_handoff_row
      BEFORE UPDATE OF status ON mobile_handoff_tickets
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_finalizer_rows()
    `;

    const assertRolledBack = async () => {
      const state = await readSql<
        {
          session_status: string;
          asset_status: string;
          handoff_status: string;
          event_count: number;
        }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS handoff_status,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${initialized.uploadSessionId}::uuid
      `;
      expect(state[0]).toEqual({
        session_status: "COMPLETING",
        asset_status: "UPLOADING",
        handoff_status: "CLAIMED",
        event_count: 0,
      });
    };

    try {
      const sessionMismatch = await completeUpload(
        post("http://localhost/api/uploads/complete", {
          uploadSessionId: initialized.uploadSessionId,
          parts: [{ partNumber: 1, etag: "etag-1" }],
        }),
      );
      expect(sessionMismatch.status).toBe(409);
      await assertRolledBack();

      await writeSql`
        DROP TRIGGER test_suppress_finalizer_session_row ON upload_sessions
      `;
      const assetMismatch = await completeUpload(
        post("http://localhost/api/uploads/complete", {
          uploadSessionId: initialized.uploadSessionId,
          parts: [{ partNumber: 1, etag: "etag-1" }],
        }),
      );
      expect(assetMismatch.status).toBe(409);
      await assertRolledBack();

      await writeSql`
        DROP TRIGGER test_suppress_finalizer_asset_row ON media_assets
      `;
      const handoffMismatch = await completeUpload(
        post("http://localhost/api/uploads/complete", {
          uploadSessionId: initialized.uploadSessionId,
          parts: [{ partNumber: 1, etag: "etag-1" }],
        }),
      );
      expect(handoffMismatch.status).toBe(409);
      await assertRolledBack();

      await writeSql`
        DROP TRIGGER test_suppress_finalizer_handoff_row ON mobile_handoff_tickets
      `;
      const recovered = await completeUpload(
        post("http://localhost/api/uploads/complete", {
          uploadSessionId: initialized.uploadSessionId,
          parts: [{ partNumber: 1, etag: "etag-1" }],
        }),
      );
      expect(recovered.status).toBe(200);
      expect((await recovered.json()).status).toBe("TRANSCODING");
      const terminal = await readSql<
        {
          session_status: string;
          asset_status: string;
          handoff_status: string;
          event_count: number;
        }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status,
          h.status AS handoff_status,
          (SELECT count(*)::int FROM outbox_events
           WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        JOIN mobile_handoff_tickets h ON h.id = ${handoff.ticketId}::uuid
        WHERE s.id = ${initialized.uploadSessionId}::uuid
      `;
      expect(terminal[0]).toEqual({
        session_status: "COMPLETED",
        asset_status: "TRANSCODING",
        handoff_status: "CONSUMED",
        event_count: 1,
      });
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_finalizer_session_row ON upload_sessions
      `;
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_finalizer_asset_row ON media_assets
      `;
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_finalizer_handoff_row ON mobile_handoff_tickets
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_suppress_finalizer_rows()
      `;
    }
  });

  it("rolls back each Manual Abort affected-row mismatch and recovers", async () => {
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
          originalFilename: "manual-abort-affected-row-branches.mp4",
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
      CREATE OR REPLACE FUNCTION public.test_suppress_manual_abort_rows()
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
      CREATE TRIGGER test_suppress_manual_abort_session_row
      BEFORE UPDATE OF status ON upload_sessions
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_manual_abort_rows()
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_manual_abort_asset_row
      BEFORE UPDATE OF status ON media_assets
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_manual_abort_rows()
    `;
    await writeSql`
      CREATE TRIGGER test_suppress_manual_abort_handoff_row
      BEFORE UPDATE OF status ON mobile_handoff_tickets
      FOR EACH ROW EXECUTE FUNCTION public.test_suppress_manual_abort_rows()
    `;

    const assertRolledBack = async () => {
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

    try {
      const sessionMismatch = await abortUpload(
        post("http://localhost/api/uploads/abort", {
          uploadSessionId: initialized.uploadSessionId,
        }),
      );
      expect(sessionMismatch.status).toBe(409);
      await assertRolledBack();

      await writeSql`
        DROP TRIGGER test_suppress_manual_abort_session_row ON upload_sessions
      `;
      const assetMismatch = await abortUpload(
        post("http://localhost/api/uploads/abort", {
          uploadSessionId: initialized.uploadSessionId,
        }),
      );
      expect(assetMismatch.status).toBe(409);
      await assertRolledBack();

      await writeSql`
        DROP TRIGGER test_suppress_manual_abort_asset_row ON media_assets
      `;
      const handoffMismatch = await abortUpload(
        post("http://localhost/api/uploads/abort", {
          uploadSessionId: initialized.uploadSessionId,
        }),
      );
      expect(handoffMismatch.status).toBe(409);
      await assertRolledBack();

      await writeSql`
        DROP TRIGGER test_suppress_manual_abort_handoff_row ON mobile_handoff_tickets
      `;
      const recovered = await abortUpload(
        post("http://localhost/api/uploads/abort", {
          uploadSessionId: initialized.uploadSessionId,
        }),
      );
      expect(recovered.status).toBe(200);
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
        DROP TRIGGER IF EXISTS test_suppress_manual_abort_session_row ON upload_sessions
      `;
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_manual_abort_asset_row ON media_assets
      `;
      await writeSql`
        DROP TRIGGER IF EXISTS test_suppress_manual_abort_handoff_row ON mobile_handoff_tickets
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_suppress_manual_abort_rows()
      `;
    }
  });

  it("rejects missing or duplicate completion-bound Outbox events", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "completion-outbox-invariant.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const completed = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(completed.status).toBe(200);
    const firstBody = await completed.json();
    const originalEvents = await readSql<
      { id: string; payload: Record<string, unknown>; created_at: Date }[]
    >`
      SELECT id, payload, created_at FROM outbox_events
      WHERE aggregate_id = ${initialized.assetId}::uuid
        AND event_type = 'START_MASTER'
        AND created_at = (
          SELECT completed_at FROM upload_sessions
          WHERE id = ${initialized.uploadSessionId}::uuid
        )
    `;
    expect(originalEvents).toHaveLength(1);
    const originalEvent = originalEvents[0]!;
    await writeSql`
      DELETE FROM outbox_events WHERE id = ${originalEvent.id}::uuid
    `;
    const missingEvent = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(missingEvent.status).toBe(409);

    await writeSql`
      INSERT INTO outbox_events (id, aggregate_id, event_type, payload, created_at)
      VALUES (
        ${originalEvent.id}::uuid,
        ${initialized.assetId}::uuid,
        'START_MASTER',
        ${JSON.stringify(originalEvent.payload)}::jsonb,
        ${originalEvent.created_at}
      )
    `;
    const restoredEvent = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(restoredEvent.status).toBe(200);
    expect((await restoredEvent.json()).jobId).toBe(firstBody.jobId);

    await writeSql`
      INSERT INTO outbox_events (id, aggregate_id, event_type, payload, created_at)
      VALUES (
        ${uuidv7()}::uuid,
        ${initialized.assetId}::uuid,
        'START_MASTER',
        ${JSON.stringify({
          ...originalEvent.payload,
          jobId: uuidv7(),
        })}::jsonb,
        ${originalEvent.created_at}
      )
    `;
    const duplicateEvent = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(duplicateEvent.status).toBe(409);
    const terminal = await readSql<
      { session_status: string; asset_status: string; event_count: number }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER'
           AND created_at = s.completed_at) AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(terminal[0]).toEqual({
      session_status: "COMPLETED",
      asset_status: "TRANSCODING",
      event_count: 2,
    });
  });

  it("rejects completion when multiple Handoff tickets reference the Asset", async () => {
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
          originalFilename: "multiple-handoff-tickets.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
          handoffToken: handoff.token,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const providerRows = await readSql<{ provider_upload_id: string }[]>`
      SELECT provider_upload_id FROM upload_sessions
      WHERE id = ${initialized.uploadSessionId}::uuid
    `;
    const providerUpload = storage.uploads.get(
      providerRows[0]!.provider_upload_id,
    );
    expect(providerUpload).toBeDefined();
    providerUpload!.completed = true;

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
    const rejected = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(rejected.status).toBe(409);
    const state = await readSql<
      {
        session_status: string;
        asset_status: string;
        handoff_count: number;
        claimed_count: number;
        event_count: number;
      }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
        (SELECT count(*)::int FROM mobile_handoff_tickets
         WHERE claimed_asset_id = a.id) AS handoff_count,
        (SELECT count(*)::int FROM mobile_handoff_tickets
         WHERE claimed_asset_id = a.id AND status = 'CLAIMED') AS claimed_count,
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = a.id AND event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${initialized.uploadSessionId}::uuid
    `;
    expect(state[0]).toEqual({
      session_status: "COMPLETING",
      asset_status: "UPLOADING",
      handoff_count: 2,
      claimed_count: 2,
      event_count: 0,
    });
  });

  it("preserves repeated-complete idempotency after Outbox archival", async () => {
    const clientRequestId = uuidv7();
    const initializedResponse = await initializeUpload(
      post(
        "http://localhost/api/uploads/init",
        {
          clientRequestId,
          originalFilename: "archived-completion-event.mp4",
          mimeType: "video/mp4",
          byteSize: 1024,
        },
        { "idempotency-key": clientRequestId },
      ),
    );
    expect(initializedResponse.status).toBe(201);
    const initialized = await initializedResponse.json();
    const completed = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(completed.status).toBe(200);
    const firstBody = await completed.json();
    const events = await readSql<
      { id: string; payload: Record<string, unknown>; created_at: Date }[]
    >`
      SELECT id, payload, created_at FROM outbox_events
      WHERE aggregate_id = ${initialized.assetId}::uuid
        AND event_type = 'START_MASTER'
    `;
    expect(events).toHaveLength(1);
    const originalEvent = events[0]!;

    await writeSql`
      INSERT INTO outbox_history_archive
        (id, aggregate_id, event_type, payload, original_created_at)
      VALUES (
        ${originalEvent.id}::uuid,
        ${initialized.assetId}::uuid,
        'START_MASTER',
        ${JSON.stringify(originalEvent.payload)}::jsonb,
        ${originalEvent.created_at}
      )
    `;
    await writeSql`
      DELETE FROM outbox_events WHERE id = ${originalEvent.id}::uuid
    `;

    const repeatedAfterArchive = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(repeatedAfterArchive.status).toBe(200);
    expect((await repeatedAfterArchive.json()).jobId).toBe(firstBody.jobId);

    await writeSql`
      INSERT INTO outbox_events (id, aggregate_id, event_type, payload, created_at)
      VALUES (
        ${uuidv7()}::uuid,
        ${initialized.assetId}::uuid,
        'START_MASTER',
        ${JSON.stringify({
          ...originalEvent.payload,
          jobId: uuidv7(),
        })}::jsonb,
        ${originalEvent.created_at}
      )
    `;
    const ambiguous = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId: initialized.uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );
    expect(ambiguous.status).toBe(409);
    const persisted = await readSql<
      { active_count: number; archived_count: number }[]
    >`
      SELECT
        (SELECT count(*)::int FROM outbox_events
         WHERE aggregate_id = ${initialized.assetId}::uuid
           AND event_type = 'START_MASTER') AS active_count,
        (SELECT count(*)::int FROM outbox_history_archive
         WHERE aggregate_id = ${initialized.assetId}::uuid
           AND event_type = 'START_MASTER') AS archived_count
    `;
    expect(persisted[0]).toEqual({ active_count: 1, archived_count: 1 });
  });
});
