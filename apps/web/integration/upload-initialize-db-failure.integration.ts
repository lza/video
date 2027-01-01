import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSql, writeSql } from "@video/db";
import { POST as initializeUpload } from "../src/app/api/uploads/init/route";
import { storagePort } from "../src/server/storage-runtime";

vi.mock("@video/db", () => ({
  readSql: vi.fn().mockResolvedValue([]),
  writeSql: Object.assign(vi.fn(), {
    begin: vi
      .fn()
      .mockRejectedValue(
        new Error("simulated upload persistence failure"),
      ),
  }),
}));

vi.mock("../src/server/storage-runtime", () => ({
  storagePort: {
    createMultipart: vi.fn().mockResolvedValue({
      uploadId: "provider-upload-123",
    }),
    abortMultipart: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("Upload initialization persistence compensation failures", () => {
  beforeEach(() => {
    vi.mocked(readSql).mockResolvedValue([]);
    vi.mocked(writeSql.begin).mockRejectedValue(
      new Error("simulated upload persistence failure"),
    );
    vi.mocked(storagePort.createMultipart).mockResolvedValue({
      uploadId: "provider-upload-123",
    });
    vi.mocked(storagePort.abortMultipart).mockResolvedValue(undefined);
  });

  function request() {
    const clientRequestId = "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a45";
    return new NextRequest("http://localhost/api/uploads/init", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": clientRequestId,
        "x-forwarded-for": "198.51.100.204",
      },
      body: JSON.stringify({
        clientRequestId,
        originalFilename: "persistence-failure.mp4",
        mimeType: "video/mp4",
        byteSize: 1024,
      }),
    });
  }

  it("aborts the provider upload when session persistence fails", async () => {
    const response = await initializeUpload(request());

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("CONFLICT");
    expect(writeSql.begin).toHaveBeenCalledTimes(1);
    expect(storagePort.createMultipart).toHaveBeenCalledTimes(1);
    expect(storagePort.abortMultipart).toHaveBeenCalledWith({
      bucketPurpose: "SOURCE",
      objectKey: expect.stringMatching(/^assets\//),
      uploadId: "provider-upload-123",
    });
  });

  it(
    "preserves the persistence failure response when provider compensation also fails",
    async () => {
      vi.mocked(storagePort.abortMultipart).mockRejectedValueOnce(
        new Error("simulated provider abort failure"),
      );

      const response = await initializeUpload(request());

      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe("CONFLICT");
      expect(writeSql.begin).toHaveBeenCalledTimes(1);
      expect(storagePort.abortMultipart).toHaveBeenCalledTimes(1);
    },
  );
});
