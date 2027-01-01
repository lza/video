import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { readSql } from "@video/db";
import { POST as createHandoff } from "../src/app/api/handoff/create/route";
import { GET as claimHandoff } from "../src/app/api/handoff/[token]/claim/route";
import { POST as initializeUpload } from "../src/app/api/uploads/init/route";
import { GET as getUploadStatus } from "../src/app/api/uploads/status/route";
import { POST as signUploadParts } from "../src/app/api/uploads/sign-parts/route";
import { POST as completeUpload } from "../src/app/api/uploads/complete/route";
import { POST as abortUpload } from "../src/app/api/uploads/abort/route";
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

  async createMultipart(input: {
    readonly bucketPurpose:
      "SOURCE" | "REVIEW" | "ARCHIVE" | "PUBLIC" | "VISUAL";
    readonly objectKey: string;
    readonly contentType: string;
  }): Promise<{ uploadId: string }> {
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
    const upload = this.uploads.get(input.uploadId);
    if (upload !== undefined) upload.aborted = true;
  }

  async headObject(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
  }) {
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
    headers: { "content-type": "application/json", ...headers },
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
