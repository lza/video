import { describe, expect, it } from "vitest";
import {
  extractTraceparent,
  injectTraceparent,
  initializeTelemetry,
  normalizeOtlpTraceUrl,
  shutdownTelemetry,
  withSpan,
} from "./telemetry";

describe("OpenTelemetry helpers", () => {
  it("normalizes OTLP endpoints without duplicating the trace path", () => {
    expect(normalizeOtlpTraceUrl("http://localhost:4318")).toBe(
      "http://localhost:4318/v1/traces",
    );
    expect(normalizeOtlpTraceUrl("https://otel.example.test/otlp/")).toBe(
      "https://otel.example.test/otlp/v1/traces",
    );
    expect(normalizeOtlpTraceUrl("https://otel.example.test/v1/traces")).toBe(
      "https://otel.example.test/v1/traces",
    );
    expect(() => normalizeOtlpTraceUrl("ftp://otel.example.test")).toThrow();
    expect(() =>
      normalizeOtlpTraceUrl("https://otel.example.test?token=secret"),
    ).toThrow(/query or fragment/);
    expect(() =>
      normalizeOtlpTraceUrl("https://otel.example.test#fragment"),
    ).toThrow(/query or fragment/);
  });

  it("extracts and injects W3C traceparent context", () => {
    const header = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const extracted = extractTraceparent(header);
    expect(injectTraceparent(extracted)).toBe(header);
    expect(injectTraceparent()).toBeUndefined();
    expect(injectTraceparent(extractTraceparent("invalid"))).toBeUndefined();
    expect(injectTraceparent(extractTraceparent())).toBeUndefined();
  });

  it("supports no-exporter mode and safe shutdown without an SDK", async () => {
    await initializeTelemetry({
      serviceName: "unit-test",
      environment: "test",
    });
    await shutdownTelemetry();
  });

  it("initializes an OTLP SDK once and shuts it down", async () => {
    await initializeTelemetry({
      serviceName: "unit-test",
      environment: "test",
      endpoint: "http://127.0.0.1:4318",
      buildSha: "abcdef0123456",
    });
    await initializeTelemetry({
      serviceName: "duplicate",
      environment: "test",
      endpoint: "http://127.0.0.1:4318",
    });
    await shutdownTelemetry();
    await initializeTelemetry({
      serviceName: "unit-test-no-build",
      environment: "test",
      endpoint: "http://127.0.0.1:4318",
    });
    await shutdownTelemetry();
    await shutdownTelemetry();
  });

  it("runs spans and records failures without swallowing them", async () => {
    await expect(
      withSpan("test.success", { "asset.id": "asset-1" }, () => "ok"),
    ).resolves.toBe("ok");
    await expect(
      withSpan("test.failure", {}, () => {
        throw new Error("expected failure");
      }),
    ).rejects.toThrow("expected failure");
    await expect(
      withSpan("test.unknown", {}, () => {
        throw "unknown failure";
      }),
    ).rejects.toBe("unknown failure");
  });
});
