import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { readSql } from "@video/db";
import { POST as abortUpload } from "../src/app/api/uploads/abort/route";
import { POST as completeUpload } from "../src/app/api/uploads/complete/route";
import { POST as signUploadParts } from "../src/app/api/uploads/sign-parts/route";
import { GET as getUploadStatus } from "../src/app/api/uploads/status/route";
import { storagePort } from "../src/server/storage-runtime";

const mocks = vi.hoisted(() => ({
  readSql: vi.fn(),
  signUploadPart: vi.fn().mockResolvedValue("https://storage.test/part"),
  listParts: vi.fn().mockResolvedValue([]),
  abortMultipart: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@video/db", () => ({
  readSql: mocks.readSql,
  writeSql: Object.assign(vi.fn(), {
    begin: vi.fn(),
  }),
}));

vi.mock("../src/server/storage-runtime", () => ({
  storagePort: {
    signUploadPart: mocks.signUploadPart,
    listParts: mocks.listParts,
    abortMultipart: mocks.abortMultipart,
  },
}));

function post(url: string, body: unknown) {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.211",
    },
    body: JSON.stringify(body),
  });
}

const uploadSessionId = "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a45";

describe("upload read-path database failures", () => {
  it("maps upload status lookup failure to INTERNAL_ERROR", async () => {
    mocks.readSql.mockRejectedValueOnce(new Error("status lookup failed"));
    const response = await getUploadStatus(
      new NextRequest(
        `http://localhost/api/uploads/status?uploadSessionId=${uploadSessionId}`,
        { headers: { "x-forwarded-for": "198.51.100.211" } },
      ),
    );

    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("INTERNAL_ERROR");
    expect(readSql).toHaveBeenCalledTimes(1);
  });

  it("maps upload part-signing session lookup failure without signing", async () => {
    mocks.readSql.mockRejectedValueOnce(new Error("session lookup failed"));
    const response = await signUploadParts(
      post("http://localhost/api/uploads/sign-parts", {
        uploadSessionId,
        partNumbers: [1],
      }),
    );

    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("INTERNAL_ERROR");
    expect(mocks.signUploadPart).not.toHaveBeenCalled();
  });

  it("maps upload completion session lookup failure without provider calls", async () => {
    mocks.readSql.mockRejectedValueOnce(new Error("completion lookup failed"));
    const response = await completeUpload(
      post("http://localhost/api/uploads/complete", {
        uploadSessionId,
        parts: [{ partNumber: 1, etag: "etag-1" }],
      }),
    );

    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("INTERNAL_ERROR");
    expect(mocks.listParts).not.toHaveBeenCalled();
  });

  it("maps upload abort session lookup failure without provider cleanup", async () => {
    mocks.readSql.mockRejectedValueOnce(new Error("abort lookup failed"));
    const response = await abortUpload(
      post("http://localhost/api/uploads/abort", { uploadSessionId }),
    );

    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("INTERNAL_ERROR");
    expect(mocks.abortMultipart).not.toHaveBeenCalled();
  });
});
