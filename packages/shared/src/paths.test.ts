import { describe, expect, it } from "vitest";
import { buildAssetObjectKey, buildTempObjectKey } from "./paths";

const assetId = "018f47c2-7b3a-7cc0-8c4e-9b7d8f6a1234";

describe("object key builders", () => {
  it.each([
    ["SOURCE", "raw"],
    ["REVIEW", "enc"],
    ["ARCHIVE", "archive"],
    ["PUBLIC", "pub"],
    ["VISUAL", "review-visuals"],
  ] as const)("maps %s to its dedicated prefix", (purpose, prefix) => {
    expect(buildAssetObjectKey(assetId, purpose, "source.mp4")).toBe(
      `assets/${assetId}/${prefix}/source.mp4`,
    );
  });

  it("normalizes Unicode path segments to NFC", () => {
    expect(buildAssetObjectKey(assetId, "SOURCE", "e\u0301.mp4")).toBe(
      `assets/${assetId}/raw/é.mp4`,
    );
  });

  it("builds temporary keys in the lifecycle-managed temp prefix", () => {
    expect(buildTempObjectKey(assetId, "chunks", "chunk_000.mp4")).toBe(
      `temp/${assetId}/chunks/chunk_000.mp4`,
    );
  });

  it("rejects invalid asset identifiers and unknown purposes", () => {
    expect(() => buildAssetObjectKey("not-a-uuid", "SOURCE", "file")).toThrow();
    expect(() => buildTempObjectKey("not-a-uuid", "file")).toThrow();
    expect(() =>
      buildAssetObjectKey(assetId, "UNKNOWN" as never, "file"),
    ).toThrow();
  });

  it.each(["", ".", "..", "../secret", "a/b", "a\\b", " bad", "bad ", "x\u0000y"])(
    "rejects unsafe path segment %s",
    (segment) => {
      expect(() => buildAssetObjectKey(assetId, "SOURCE", segment)).toThrow(
        "Invalid object key segment",
      );
      expect(() => buildTempObjectKey(assetId, segment)).toThrow(
        "Invalid object key segment",
      );
    },
  );

  it("requires at least one object key segment", () => {
    expect(() => buildAssetObjectKey(assetId, "SOURCE")).toThrow(
      "At least one object key segment is required",
    );
    expect(() => buildTempObjectKey(assetId)).toThrow(
      "At least one object key segment is required",
    );
  });
});
