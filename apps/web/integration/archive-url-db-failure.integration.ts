import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSql, writeSql } from "@video/db";
import { storagePort } from "@/server/storage-runtime";
import { POST as archiveUrl } from "../src/app/api/assets/[id]/archive-url/route";

vi.mock("@video/db", () => ({
  readSql: vi.fn(),
  writeSql: Object.assign(vi.fn(), {
    begin: vi.fn(),
  }),
}));

vi.mock("@/server/storage-runtime", () => ({
  storagePort: {
    signArchiveRead: vi.fn(),
  },
}));

const assetId = "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a45";
const trackId = "01941f7c-9b2d-7c12-9a3b-8c0d1e2f3a46";

function request() {
  return new NextRequest(
    `http://localhost/api/assets/${assetId}/archive-url?trackId=${trackId}`,
    { method: "POST", headers: { "x-forwarded-for": "198.51.100.240" } },
  );
}

describe("Archive URL database failures", () => {
  beforeEach(() => {
    vi.mocked(readSql).mockReset();
    vi.mocked(writeSql.begin).mockReset();
    vi.mocked(storagePort.signArchiveRead).mockReset();
  });

  it("does not sign an Archive URL when the initial lookup fails", async () => {
    vi.mocked(readSql).mockRejectedValueOnce(
      new Error("simulated Archive lookup failure"),
    );

    const response = await archiveUrl(request());

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { code: "INTERNAL_ERROR" },
    });
    expect(storagePort.signArchiveRead).not.toHaveBeenCalled();
  });

  it("does not return a signed URL when the post-sign database recheck fails", async () => {
    vi.mocked(readSql).mockResolvedValueOnce([
      {
        object_key: `assets/${assetId}/archive/manifest.m3u8`,
        status: "REVIEW_READY",
      },
    ]);
    vi.mocked(storagePort.signArchiveRead).mockResolvedValueOnce(
      "https://archive.test/signed",
    );
    vi.mocked(writeSql.begin).mockRejectedValueOnce(
      new Error("simulated Archive recheck failure"),
    );

    const response = await archiveUrl(request());

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toMatchObject({ error: { code: "INTERNAL_ERROR" } });
    expect(body).not.toHaveProperty("url");
    expect(storagePort.signArchiveRead).toHaveBeenCalledWith({
      objectKey: `assets/${assetId}/archive/manifest.m3u8`,
      expiresInSeconds: 60,
    });
  });
});
