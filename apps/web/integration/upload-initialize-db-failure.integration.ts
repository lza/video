import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { readSql, writeSql } from "@video/db";
import { POST as initializeUpload } from "../src/app/api/uploads/init/route";
import { storagePort } from "@/server/storage-runtime";

vi.mock("@video/db", () => ({
  readSql: vi.fn().mockResolvedValue([]),
  writeSql: Object.assign(vi.fn(), {
    begin: vi.fn().mockRejectedValue(new Error("database failure")),
  }),
}));

vi.mock("@/server/storage-runtime", () => ({
  storagePort: {
    createMultipart: vi.fn().mockResolvedValue({ uploadId: "provider-upload" }),
    abortMultipart: vi.fn().mockResolvedValue(undefined),
  },
}));

const makeRequest = () => {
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
};

it("compensates provider upload when persistence fails", async () => {
  const compensated = await initializeUpload(makeRequest());

  expect(compensated.status).toBe(409);
  expect((await compensated.json()).error.code).toBe("CONFLICT");
  expect(readSql).toHaveBeenCalledTimes(2);
  expect(writeSql.begin).toHaveBeenCalledTimes(1);
  expect(storagePort.createMultipart).toHaveBeenCalledTimes(1);
  expect(storagePort.abortMultipart).toHaveBeenCalledWith({
    bucketPurpose: "SOURCE",
    objectKey: expect.stringMatching(/^assets\//),
    uploadId: "provider-upload",
  });

  vi.mocked(storagePort.abortMultipart).mockRejectedValueOnce(
    new Error("provider abort failure"),
  );
  const compensationFailed = await initializeUpload(makeRequest());

  expect(compensationFailed.status).toBe(409);
  expect((await compensationFailed.json()).error.code).toBe("CONFLICT");
  expect(writeSql.begin).toHaveBeenCalledTimes(2);
  expect(storagePort.abortMultipart).toHaveBeenCalledTimes(2);
});
