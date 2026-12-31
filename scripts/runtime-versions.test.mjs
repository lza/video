import { describe, expect, it } from "vitest";
import {
  EXPECTED_NODE_VERSION,
  EXPECTED_PNPM_VERSION,
  validateRuntime,
} from "./runtime-versions.mjs";

describe("runtime version contract", () => {
  it("accepts the pinned Node.js and pnpm versions", () => {
    expect(
      validateRuntime(EXPECTED_NODE_VERSION, EXPECTED_PNPM_VERSION),
    ).toEqual([]);
  });

  it("rejects an unexpected Node.js version", () => {
    expect(validateRuntime("v20.18.1", EXPECTED_PNPM_VERSION)).toEqual([
      "Node.js must be v26.15.0; received v20.18.1.",
    ]);
  });

  it("rejects an unexpected pnpm version", () => {
    expect(validateRuntime(EXPECTED_NODE_VERSION, "12.30.0")).toEqual([
      "pnpm must be 12.31.0; received 12.30.0.",
    ]);
  });

  it("reports both runtime mismatches", () => {
    expect(validateRuntime("v20.18.1", "12.30.0")).toHaveLength(2);
  });
});
