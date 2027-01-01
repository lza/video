import { describe, expect, it } from "vitest";
import * as shared from "./index";

describe("shared package root exports", () => {
  it("exports only browser-safe contracts and path helpers", () => {
    expect(shared.assetDtoSchema).toBeDefined();
    expect(shared.buildAssetObjectKey).toBeDefined();
    expect("getEnvironment" in shared).toBe(false);
    expect("encryptEnvelope" in shared).toBe(false);
  });
});
