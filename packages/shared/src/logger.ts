import { Buffer } from "node:buffer";
import process, { stderr, stdout } from "node:process";
import { context, trace } from "@opentelemetry/api";

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, unknown>>;
export type LoggerSink = (level: LogLevel, line: string) => void;

export interface SafeLogger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

const REDACTED = "[REDACTED]";
const sensitiveKeys = new Set([
  "authorization",
  "cookie",
  "setcookie",
  "xamzcredential",
  "xamzsignature",
  "xamzsecuritytoken",
  "qsignature",
  "token",
  "ticket",
  "encryptedclearkey",
  "clearkey",
  "secret",
  "secretaccesskey",
  "s3secretaccesskey",
  "accesskeyid",
  "s3accesskeyid",
  "databasepoolurl",
  "databasereadpoolurl",
  "databasemigrationurl",
  "connectionstring",
  "clientsecret",
  "privatekey",
  "masterkey",
  "masterkeyv1",
  "masterkeyv2",
  "masterkeyv3",
  "workerwebhooksecret",
  "password",
  "signature",
]);

const querySecretPattern =
  /([?&](?:x-amz-credential|x-amz-signature|x-amz-security-token|q-signature|token|ticket|encryptedClearKey|clearKey|secret)=)[^&#\s"'`]*/gi;
const authorizationPattern = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  return (
    sensitiveKeys.has(normalized) ||
    normalized.endsWith("secret") ||
    normalized.endsWith("token")
  );
}

function redactText(value: string): string {
  return value
    .replace(querySecretPattern, `$1${REDACTED}`)
    .replace(authorizationPattern, REDACTED);
}

function sanitizeValue(
  value: unknown,
  seen: WeakSet<object>,
  key?: string,
): unknown {
  if (key && isSensitiveKey(key)) {
    return REDACTED;
  }
  if (typeof value === "string") {
    return redactText(value);
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value instanceof Error) {
    return {
      name: redactText(value.name),
      message: redactText(value.message),
    };
  }
  if (Buffer.isBuffer(value)) {
    return "[BINARY]";
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    const result = value.map((item) => sanitizeValue(item, seen));
    seen.delete(value);
    return result;
  }
  if (typeof value === "object" && value !== null) {
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    const result = Object.fromEntries(
      Object.entries(value).map(([childKey, childValue]) => [
        childKey,
        sanitizeValue(childValue, seen, childKey),
      ]),
    );
    seen.delete(value);
    return result;
  }
  return value;
}

export function redactSensitiveData<T>(value: T): T {
  return sanitizeValue(value, new WeakSet<object>()) as T;
}

const defaultSink: LoggerSink = (level, line) => {
  const output = level === "warn" || level === "error" ? stderr : stdout;
  output.write(`${line}\n`);
};

export function createSafeLogger(
  service: string,
  environment: string,
  sink: LoggerSink = defaultSink,
): SafeLogger {
  function emit(level: LogLevel, message: string, fields: LogFields = {}): void {
    const spanContext = trace.getSpan(context.active())?.spanContext();
    const event = redactSensitiveData({
      ...fields,
      timestamp: new Date().toISOString(),
      level,
      service,
      env: environment,
      ...(spanContext ? { traceId: spanContext.traceId } : {}),
      message,
    });
    sink(level, JSON.stringify(event));
  }

  return {
    debug: (message, fields) => emit("debug", message, fields),
    info: (message, fields) => emit("info", message, fields),
    warn: (message, fields) => emit("warn", message, fields),
    error: (message, fields) => emit("error", message, fields),
  };
}

export function createDefaultSafeLogger(
  environment = process.env["APP_ENV"],
): SafeLogger {
  return createSafeLogger("video", environment ?? "unknown");
}

export const safeLogger = createDefaultSafeLogger();
