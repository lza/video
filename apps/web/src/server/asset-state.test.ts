import { describe, expect, it } from "vitest";
import {
  assertAssetTransition,
  canTransitionAsset,
  isTerminalAssetStatus,
} from "./asset-state";

describe("Asset state machine", () => {
  it("allows only documented forward transitions", () => {
    expect(canTransitionAsset("UPLOADING", "TRANSCODING")).toBe(true);
    expect(canTransitionAsset("TRANSCODING", "REVIEW_READY")).toBe(true);
    expect(canTransitionAsset("FAILED", "TRANSCODING")).toBe(true);
    expect(canTransitionAsset("REVIEW_READY", "PUBLISHING")).toBe(true);
    expect(canTransitionAsset("PUBLISHING", "PUBLISHED")).toBe(true);
  });

  it("rejects illegal transitions and protects terminal states", () => {
    expect(() => assertAssetTransition("PUBLISHED", "TRANSCODING")).toThrow();
    expect(() => assertAssetTransition("ABORTED", "TRANSCODING")).toThrow();
    expect(canTransitionAsset("UPLOADING", "PUBLISHED")).toBe(false);
    expect(isTerminalAssetStatus("PUBLISHED")).toBe(true);
    expect(isTerminalAssetStatus("ABORTED")).toBe(true);
    expect(isTerminalAssetStatus("FAILED")).toBe(false);
  });
});
