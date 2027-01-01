import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { readSql, writeSql } from "@video/db";
import { POST as createHandoff } from "../src/app/api/handoff/create/route";
import { GET as claimHandoff } from "../src/app/api/handoff/[token]/claim/route";
import { POST as initializeUpload } from "../src/app/api/uploads/init/route";
import { GET as getUploadStatus } from "../src/app/api/uploads/status/route";
import { POST as signUploadParts } from "../src/app/api/uploads/sign-parts/route";
import { POST as completeUpload } from "../src/app/api/uploads/complete/route";
import { POST as abortUpload } from "../src/app/api/uploads/abort/route";
import { POST as runSweeper } from "../src/app/api/cron/sweeper/route";
import {
  UnavailableStoragePort,
  type StoragePort,
} from "../src/server/storage-port";
import { configureStoragePort } from "../src/server/storage-runtime";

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
  failSignUploadPart = false;
  failListParts = false;
  failCompleteMultipart = false;
  failHeadObject = false;
  failAbortMultipart = false;

  async createMultipart(input: {
    readonly bucketPurpose:
      "SOURCE" | "REVIEW" | "ARCHIVE" | "PUBLIC" | "VISUAL";
    readonly objectKey: string;
    readonly contentType: string;
  }): Promise<{ uploadId: string }> {
    if (this.failCreateMultipart) throw new Error("Create multipart failed");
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
    const upload = this.uploads.get(input.uploadId);
    if (upload === undefined || upload.aborted) throw new Error("NoSuchUpload");
    return [{ partNumber: 1, etag: "etag-1", byteSize: 1024 }];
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
    return { etag: "completed-etag" };
  }

  async abortMultipart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
  }): Promise<void> {
    if (this.failAbortMultipart) throw new Error("Abort multipart failed");
    const upload = this.uploads.get(input.uploadId);
    if (upload !== undefined) upload.aborted = true;
  }

  async headObject(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
  }) {
    if (this.failHeadObject) throw new Error("Head object failed");
    const upload = [...this.uploads.values()].find(
      (candidate) => candidate.objectKey === input.objectKey,
    );
    return {
      exists: upload?.completed ?? false,
      byteSize: upload?.completed === true ? 1024 : null,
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

  it("initializes idempotently, signs bounded parts, completes and persists the worker event", async () => {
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
    expect(storage.uploads.size).toBe(1);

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

  it("reconciles stale COMPLETING sessions for present, absent and failed objects", async () => {
    async function createStaleCompletingUpload(filename: string) {
      const clientRequestId = uuidv7();
      const response = await initializeUpload(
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
      expect(response.status).toBe(201);
      const initialized = await response.json();
      const records = await readSql<{ provider_upload_id: string }[]>`
        SELECT provider_upload_id FROM upload_sessions
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      await writeSql`
        UPDATE upload_sessions
        SET status = 'COMPLETING', updated_at = now() - interval '3 minutes'
        WHERE id = ${initialized.uploadSessionId}::uuid
      `;
      return { ...initialized, providerUploadId: records[0]!.provider_upload_id };
    }

    const present = await createStaleCompletingUpload("reconcile-present.mp4");
    const presentUpload = storage.uploads.get(present.providerUploadId);
    if (presentUpload === undefined) {
      throw new Error("Expected the present multipart upload to exist");
    }
    presentUpload.completed = true;
    const recovered = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const recoveredBody = await recovered.json();
    expect(recoveredBody.completingUploadsReconciled).toBe(1);
    expect(recoveredBody.completingUploadFailures).toBe(0);
    const recoveredState = await readSql<
      { session_status: string; asset_status: string; event_count: number }[]
    >`
      SELECT s.status AS session_status, a.status AS asset_status,
             (SELECT count(*)::int FROM outbox_events e
              WHERE e.aggregate_id = a.id AND e.event_type = 'START_MASTER') AS event_count
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${present.uploadSessionId}::uuid
    `;
    expect(recoveredState[0]).toEqual({
      session_status: "COMPLETED",
      asset_status: "TRANSCODING",
      event_count: 1,
    });

    const absent = await createStaleCompletingUpload("reconcile-absent.mp4");
    const notFound = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    const notFoundBody = await notFound.json();
    expect(notFoundBody.completingUploadsReconciled).toBe(0);
    expect(notFoundBody.completingUploadFailures).toBe(0);
    const absentState = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${absent.uploadSessionId}::uuid
    `;
    expect(absentState[0]?.status).toBe("COMPLETING");
    await writeSql`
      UPDATE upload_sessions SET updated_at = now()
      WHERE id = ${absent.uploadSessionId}::uuid
    `;

    const failed = await createStaleCompletingUpload("reconcile-failed.mp4");
    storage.failHeadObject = true;
    const failedResult = await runSweeper(
      post("http://localhost/api/cron/sweeper"),
    );
    storage.failHeadObject = false;
    const failedBody = await failedResult.json();
    expect(failedBody.completingUploadsReconciled).toBe(0);
    expect(failedBody.completingUploadFailures).toBe(1);
    const failedState = await readSql<{ status: string }[]>`
      SELECT status FROM upload_sessions WHERE id = ${failed.uploadSessionId}::uuid
    `;
    expect(failedState[0]?.status).toBe("COMPLETING");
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
    const asset = await readSql<
      { status: string }[]
    >`SELECT status FROM media_assets WHERE id = ${initialized.assetId}::uuid`;
    expect(asset[0]?.status).toBe("ABORTED");
  });
});
