import { describe, expect, it, vi } from "vitest";
import { readSql, writeSql } from "@video/db";
import { storagePort } from "@/server/storage-runtime";
import { reconcileCompletingUploads } from "../src/server/uploads";

vi.mock("@video/db", () => ({
  readSql: vi.fn().mockResolvedValue([
    {
      id: "01a2d0b3-3c52-72d9-b52b-0efec660f82b",
      asset_id: "01a2d0b3-3c52-72d9-b52b-0efec660f82c",
      object_key: "source/test.mp4",
      expected_byte_size: "1024",
      updated_at: new Date("2027-01-01T00:00:00.000Z"),
    },
  ]),
  writeSql: Object.assign(vi.fn(), {
    begin: vi
      .fn()
      .mockRejectedValue(
        new Error("simulated reconciliation transaction failure"),
      ),
  }),
}));

vi.mock("@/server/storage-runtime", () => ({
  storagePort: {
    headObject: vi.fn().mockResolvedValue({
      exists: true,
      byteSize: 1024,
      etag: "verified-etag",
    }),
  },
}));

describe("COMPLETING upload reconciliation database failures", () => {
  it("counts finalization failure without reporting completion", async () => {
    await expect(reconcileCompletingUploads()).resolves.toEqual({
      completed: 0,
      failed: 1,
    });

    expect(readSql).toHaveBeenCalledTimes(1);
    expect(storagePort.headObject).toHaveBeenCalledTimes(1);
    expect(storagePort.headObject).toHaveBeenCalledWith({
      bucketPurpose: "SOURCE",
      objectKey: "source/test.mp4",
    });
    expect(writeSql.begin).toHaveBeenCalledTimes(1);
  });

  it("propagates candidate-query failure before touching Storage", async () => {
    vi.mocked(readSql).mockClear();
    vi.mocked(readSql).mockRejectedValueOnce(
      new Error("simulated reconciliation candidate query failure"),
    );
    vi.mocked(storagePort.headObject).mockClear();
    vi.mocked(writeSql.begin).mockClear();

    await expect(reconcileCompletingUploads()).rejects.toThrow(
      "simulated reconciliation candidate query failure",
    );

    expect(readSql).toHaveBeenCalledTimes(1);
    expect(storagePort.headObject).not.toHaveBeenCalled();
    expect(writeSql.begin).not.toHaveBeenCalled();
  });
});
