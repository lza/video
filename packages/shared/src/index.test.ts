import { describe, expect, it } from "vitest";
import * as shared from "./index";

describe("browser-safe shared package entry", () => {
  it("exports contracts and path helpers without Node-only runtime modules", () => {
    expect(shared.assetDtoSchema).toBeDefined();
    expect(shared.rawSourceObjectKey).toBeDefined();
    expect("parseEnvironment" in shared).toBe(false);
    expect("encryptSecret" in shared).toBe(false);
    expect("createSafeLogger" in shared).toBe(false);
    expect("parseTraceParent" in shared).toBe(false);
  });
});
