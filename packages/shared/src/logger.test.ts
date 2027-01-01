import { context, ROOT_CONTEXT, trace, TraceFlags } from "@opentelemetry/api";
import { Buffer } from "node:buffer";
import { stderr, stdout } from "node:process";
import { describe, expect, it, vi } from "vitest";
import { createDefaultSafeLogger, createSafeLogger, redactSensitiveData, safeLogger } from "./logger";
import { initializeTelemetry, shutdownTelemetry } from "./telemetry";

describe("safeLogger redaction", () => {
  it("creates default loggers with explicit or unknown environments", () => {
    expect(createDefaultSafeLogger("production")).toBeDefined();
    expect(createDefaultSafeLogger(undefined)).toBeDefined();
  });

  it("redacts sensitive object fields recursively and preserves safe values", () => {
    const value = redactSensitiveData({
      assetId: "asset-1",
      authorization: "Bearer abc.def.ghi",
      encryptedClearKey: "v1:secret",
      databasePoolUrl: "postgresql://user:password@db/video",
      s3AccessKeyId: "AKIAEXAMPLE",
      masterKeyV3: "secret-v3",
      nested: {
        workerWebhookSecret: "super-secret",
        sessionToken: "refresh-token",
        customSecret: "hidden",
        count: 2n,
      },
    });
    expect(value).toEqual({
      assetId: "asset-1",
      authorization: "[REDACTED]",
      encryptedClearKey: "[REDACTED]",
      databasePoolUrl: "[REDACTED]",
      s3AccessKeyId: "[REDACTED]",
      masterKeyV3: "[REDACTED]",
      nested: {
        workerWebhookSecret: "[REDACTED]",
        sessionToken: "[REDACTED]",
        customSecret: "[REDACTED]",
        count: "2",
      },
    });
  });

  it("redacts signed URL query values and authorization text", () => {
    const value = redactSensitiveData(
      "https://s3.example.test/file?X-Amz-Credential=abc&X-Amz-Signature=def&token=xyz Authorization: Bearer secret",
    );
    expect(value).not.toContain("abc");
    expect(value).not.toContain("def");
    expect(value).not.toContain("xyz");
    expect(value).not.toContain("secret");
    expect(value).toContain("[REDACTED]");
  });

  it("sanitizes dates, errors, buffers, arrays, and circular references", () => {
    const circular: Record<string, unknown> = {
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      error: new Error("token=secret"),
      bytes: Buffer.from("secret"),
      values: ["q-signature=abc", 3],
    };
    circular.self = circular;
    const circularArray: unknown[] = [];
    circularArray.push(circularArray);
    const value = redactSensitiveData(circular) as Record<string, unknown>;
    expect(value.createdAt).toBe("2027-01-01T00:00:00.000Z");
    expect(value.error).toEqual({
      name: "Error",
      message: "token=[REDACTED]",
    });
    expect(value.bytes).toBe("[BINARY]");
    expect(value.self).toBe("[Circular]");
    expect(redactSensitiveData(circularArray)).toEqual(["[Circular]"]);
    expect(redactSensitiveData(null)).toBeNull();
    expect(redactSensitiveData(undefined)).toBeUndefined();
    expect(redactSensitiveData(42)).toBe(42);
  });

  it("includes active trace identifiers and uses the default stdout/stderr sinks", async () => {
    const stdoutWrite = vi.spyOn(stdout, "write").mockImplementation(() => true);
    const stderrWrite = vi.spyOn(stderr, "write").mockImplementation(() => true);
    await initializeTelemetry({
      serviceName: "logger-test",
      environment: "test",
      endpoint: "http://127.0.0.1:4318",
    });
    const spanContext = {
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      spanId: "00f067aa0ba902b7",
      traceFlags: TraceFlags.SAMPLED,
    };
    const activeContext = trace.setSpanContext(ROOT_CONTEXT, spanContext);
    context.with(activeContext, () => safeLogger.info("with trace"));
    safeLogger.error("default sink error");
    expect(stdoutWrite).toHaveBeenCalledOnce();
    expect(stderrWrite).toHaveBeenCalledOnce();
    const line = String(stdoutWrite.mock.calls[0]?.[0]);
    expect(line).toContain(spanContext.traceId);
    await shutdownTelemetry();
    stdoutWrite.mockRestore();
    stderrWrite.mockRestore();
  });

  it("writes structured JSON through an injected sink at each level", () => {
    const entries: Array<{ level: string; line: string }> = [];
    const logger = createSafeLogger("worker", "test", (level, line) => {
      entries.push({ level, line });
    });
    logger.debug("debug message");
    logger.info("asset loaded", { assetId: "asset-1", token: "secret" });
    logger.warn("retrying");
    logger.error("failed", { authorization: "Bearer secret" });

    expect(entries.map((entry) => entry.level)).toEqual([
      "debug",
      "info",
      "warn",
      "error",
    ]);
    const info = JSON.parse(entries[1]!.line) as Record<string, unknown>;
    expect(info.service).toBe("worker");
    expect(info.env).toBe("test");
    expect(info.token).toBe("[REDACTED]");
    expect(JSON.parse(entries[3]!.line).authorization).toBe("[REDACTED]");
  });
});
