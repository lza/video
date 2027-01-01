import { describe, expect, it } from "vitest";
import {
  childTraceParent,
  createTraceParent,
  getTraceParent,
  parseTraceParent,
} from "./telemetry";

describe("W3C trace context helpers", () => {
  it("creates a valid sampled or unsampled traceparent", () => {
    expect(parseTraceParent(createTraceParent())).toMatchObject({
      version: "00",
      traceFlags: "01",
    });
    expect(parseTraceParent(createTraceParent(false))).toMatchObject({
      version: "00",
      traceFlags: "00",
    });
  });

  it("parses valid trace context and normalizes case", () => {
    expect(
      parseTraceParent(
        "00-ABCDEF0123456789ABCDEF0123456789-ABCDEF0123456789-01",
      ),
    ).toEqual({
      version: "00",
      traceId: "abcdef0123456789abcdef0123456789",
      parentId: "abcdef0123456789",
      traceFlags: "01",
    });
  });

  it("rejects malformed and all-zero identifiers", () => {
    expect(parseTraceParent("invalid")).toBeNull();
    expect(
      parseTraceParent(
        "00-00000000000000000000000000000000-0123456789abcdef-01",
      ),
    ).toBeNull();
    expect(
      parseTraceParent(
        "00-0123456789abcdef0123456789abcdef-0000000000000000-01",
      ),
    ).toBeNull();
  });

  it("creates a child span preserving trace id and sampling flags", () => {
    const parent = "00-0123456789abcdef0123456789abcdef-0123456789abcdef-01";
    expect(childTraceParent(parent)).toMatch(
      /^00-0123456789abcdef0123456789abcdef-[0-9a-f]{16}-01$/,
    );
    expect(childTraceParent(parent, false).endsWith("-00")).toBe(true);
    expect(() => childTraceParent("invalid")).toThrow();
  });

  it("extracts valid headers from Headers and plain records", () => {
    const value = "00-0123456789abcdef0123456789abcdef-0123456789abcdef-01";
    expect(getTraceParent(new Headers({ traceparent: value }))).toBe(value);
    expect(getTraceParent({ Traceparent: value })).toBe(value);
    expect(getTraceParent({ traceparent: "invalid" })).toBeNull();
    expect(getTraceParent({})).toBeNull();
  });
});
