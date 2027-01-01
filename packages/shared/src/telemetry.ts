import { randomBytes } from "node:crypto";

export interface TraceParent {
  readonly version: "00";
  readonly traceId: string;
  readonly parentId: string;
  readonly traceFlags: string;
}

const traceParentPattern = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;
const allZeroTraceId = /^0{32}$/;
const allZeroParentId = /^0{16}$/;

export function parseTraceParent(value: string): TraceParent | null {
  const match = traceParentPattern.exec(value);
  if (match === null) {
    return null;
  }
  const [, traceId, parentId, traceFlags] = match;
  if (
    traceId === undefined ||
    parentId === undefined ||
    traceFlags === undefined ||
    allZeroTraceId.test(traceId) ||
    allZeroParentId.test(parentId)
  ) {
    return null;
  }
  return {
    version: "00",
    traceId: traceId.toLowerCase(),
    parentId: parentId.toLowerCase(),
    traceFlags: traceFlags.toLowerCase(),
  };
}

export function createTraceParent(sampled = true): string {
  const traceId = randomBytes(16).toString("hex");
  const parentId = randomBytes(8).toString("hex");
  const flags = sampled ? "01" : "00";
  return `00-${traceId}-${parentId}-${flags}`;
}

export function childTraceParent(parent: string, sampled?: boolean): string {
  const parsed = parseTraceParent(parent);
  if (parsed === null) {
    throw new TypeError("Parent trace context is invalid");
  }
  const flags =
    sampled === undefined ? parsed.traceFlags : sampled ? "01" : "00";
  return `00-${parsed.traceId}-${randomBytes(8).toString("hex")}-${flags}`;
}

export function getTraceParent(
  headers: Headers | Readonly<Record<string, string | undefined>>,
): string | null {
  const value =
    headers instanceof Headers
      ? headers.get("traceparent")
      : (headers["traceparent"] ?? headers["Traceparent"]);
  return value !== undefined &&
    value !== null &&
    parseTraceParent(value) !== null
    ? value
    : null;
}
