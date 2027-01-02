import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@video/db", () => ({
  readSql: vi.fn(),
  writeSql: Object.assign(vi.fn(), { begin: vi.fn() }),
}));

vi.mock("@/server/storage-runtime", () => ({
  storagePort: {
    signArchiveRead: vi.fn().mockResolvedValue("https://archive.test/signed"),
  },
}));

import { readSql, writeSql } from "@video/db";
import { storagePort } from "@/server/storage-runtime";
import { POST as archiveUrl } from "./route";

describe("Archive URL defensive transaction branches", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 when the Asset is absent during the final transaction recheck", async () => {
    const readSqlMock = readSql as unknown as {
      mockResolvedValueOnce(value: unknown): void;
    };
    readSqlMock.mockResolvedValueOnce([
      { object_key: "assets/archive/manifest.m3u8", status: "REVIEW_READY" },
    ]);
    const transactionQuery = vi.fn().mockResolvedValue([]);
    const beginMock = writeSql.begin as unknown as {
      mockImplementationOnce(
        implementation: (
          callback: (transaction: never) => Promise<unknown>,
        ) => Promise<unknown>,
      ): void;
    };
    beginMock.mockImplementationOnce(async (callback) =>
      callback(transactionQuery as never),
    );

    const response = await archiveUrl(
      new NextRequest(
        "http://localhost/api/assets/018f0f4e-7b2c-7abc-8def-0123456789ab/archive-url?trackId=018f0f4e-7b2c-7abc-8def-0123456789ac",
        { method: "POST" },
      ),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: { code: "NOT_FOUND", message: "Asset not found" },
    });
    expect(storagePort.signArchiveRead).toHaveBeenCalledOnce();
    expect(transactionQuery).toHaveBeenCalledOnce();
  });
});
