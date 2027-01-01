import { describe, expect, it } from "vitest";
import {
  createSafeLogger,
  redactString,
  redactValue,
  serializeSafeLog,
} from "./logger";

describe("safe structured logging", () => {
  it("redacts sensitive object keys recursively", () => {
    expect(
      redactValue({
        authorization: "***",
        nested: { encryptedClearKey: "cipher", safe: "visible" },
        token: "query-token",
        apiKey: "api-secret",
      }),
    ).toEqual({
      authorization: "[REDACTED]",
      nested: { encryptedClearKey: "[REDACTED]", safe: "visible" },
      token: "[REDACTED]",
      apiKey: "[REDACTED]",
    });
  });

  it("redacts signed query parameters and bearer credentials in strings", () => {
    const result = redactString(
      "https://s3.test/a?X-Amz-Signature=abc&token=def ***",
    );
    expect(result).not.toContain("=abc");
    expect(result).not.toContain("=def");
    expect(result).toContain("[REDACTED]");
  });

  it("handles arrays, primitives, errors and circular objects", () => {
    const circular: Record<string, unknown> = { label: "ok" };
    circular["self"] = circular;
    const circularArray: unknown[] = [];
    circularArray.push(circularArray);
    expect(redactValue(["plain", 3, null])).toEqual(["plain", 3, null]);
    expect(redactValue(circular)).toEqual({ label: "ok", self: "[Circular]" });
    expect(redactValue(circularArray)).toEqual(["[Circular]"]);
    expect(redactValue(new Error("token=abc"))).toEqual({
      name: "Error",
      message: "token=[REDACTED]",
    });
    expect(redactValue(42)).toBe(42);
    expect(redactValue(null)).toBeNull();
  });

  it("serializes canonical fields after caller fields", () => {
    const parsed = JSON.parse(
      serializeSafeLog("info", "started", {
        level: "debug",
        message: "overridden",
        timestamp: "invalid",
        service: "worker",
      }),
    ) as Record<string, unknown>;
    expect(parsed["level"]).toBe("info");
    expect(parsed["message"]).toBe("started");
    expect(parsed["timestamp"]).not.toBe("invalid");
    expect(parsed["service"]).toBe("worker");
  });

  it("writes one safe JSON line through the configured sink", () => {
    const lines: string[] = [];
    const logger = createSafeLogger((line) => lines.push(line));
    logger.debug("debug");
    logger.info("info");
    logger.warn("warning");
    logger.error("failed", { secret: "hidden" });
    expect(lines).toHaveLength(4);
    expect(lines[3]).toContain('"secret":"[REDACTED]"');
    expect(serializeSafeLog("info", "no fields")).toContain(
      '"message":"no fields"',
    );
  });
});
