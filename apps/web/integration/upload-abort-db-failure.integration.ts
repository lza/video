import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { readSql, writeSql } from "@video/db";
import { POST as abortUpload } from "../src/app/api/uploads/abort/route";
import { storagePort } from "@/server/storage-runtime";

const mocks = vi.hoisted(() => ({
  readSql: vi.fn().mockResolvedValue([
    {
      id: "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a45",
      asset_id: "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a46",
      object_key: "assets/source.mp4",
      provider_upload_id: "provider-upload",
      status: "ACTIVE",
    },
  ]),
  writeSql: vi
    .fn()
    .mockResolvedValue([{ id: "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a45" }]),
  begin: vi.fn().mockRejectedValue(new Error("db failure")),
  abortMultipart: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@video/db", () => ({
  readSql: mocks.readSql,
  writeSql: Object.assign(mocks.writeSql, { begin: mocks.begin }),
}));

vi.mock("@/server/storage-runtime", () => ({
  storagePort: { abortMultipart: mocks.abortMultipart },
}));

it("maps abort transaction failure to 503", async () => {
  const response = await abortUpload(
    new NextRequest("http://localhost/api/uploads/abort", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.205",
      },
      body: JSON.stringify({
        uploadSessionId: "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a45",
      }),
    }),
  );

  expect(response.status).toBe(503);
  expect((await response.json()).error.code).toBe("DEPENDENCY_UNAVAILABLE");
  expect(readSql).toHaveBeenCalledTimes(1);
  expect(writeSql).toHaveBeenCalledTimes(1);
  expect(writeSql.begin).toHaveBeenCalledTimes(1);
  expect(storagePort.abortMultipart).toHaveBeenCalledWith({
    bucketPurpose: "SOURCE",
    objectKey: "assets/source.mp4",
    uploadId: "provider-upload",
  });
});
