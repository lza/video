export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, unknown>>;
export type LogSink = (line: string) => void;

const sensitiveKeyPattern =
  /^(authorization|proxy-authorization|cookie|set-cookie|secret|.*secret.*|password|passwd|api.?key|.*api.?key.*|token|.*token.*|ticket|.*ticket.*|clear.?key|encrypted.?clear.?key|access.?key.?id|session.?key|private.?key)$/i;
const signedQueryPattern =
  /(^|[?&\\s])((?:X-Amz-Credential|X-Amz-Signature|X-Amz-Security-Token|q-signature|token|signature)=)[^&#\\s]*/gi;
const credentialAssignmentPattern =
  /\b((?:token|secret|password|api[_-]?key|access[_-]?key(?:[_-]?id)?|signature)=)[^&#\s]*/gi;
const bearerPattern = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;

export function redactString(value: string): string {
  return value
    .replace(signedQueryPattern, "$1$2[REDACTED]")
    .replace(credentialAssignmentPattern, "$1[REDACTED]")
    .replace(bearerPattern, "[REDACTED]");
}

export function redactValue(
  value: unknown,
  key = "",
  seen = new WeakSet<object>(),
): unknown {
  if (sensitiveKeyPattern.test(key)) {
    return "[REDACTED]";
  }
  if (typeof value === "string") {
    return redactString(value);
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    const output = value.map((item) => redactValue(item, "", seen));
    seen.delete(value);
    return output;
  }
  if (typeof value === "object" && value !== null) {
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    const output: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value)) {
      output[childKey] = redactValue(childValue, childKey, seen);
    }
    seen.delete(value);
    return output;
  }
  return value;
}

export function serializeSafeLog(
  level: LogLevel,
  message: string,
  fields: LogFields = {},
): string {
  const safeFields = redactValue(fields) as Record<string, unknown>;
  return JSON.stringify({
    ...safeFields,
    timestamp: new Date().toISOString(),
    level,
    message: redactString(message),
  });
}

export function createSafeLogger(
  sink: LogSink = (line) => process.stdout.write(`${line}\n`),
) {
  const write = (
    level: LogLevel,
    message: string,
    fields?: LogFields,
  ): void => {
    sink(serializeSafeLog(level, message, fields));
  };
  return {
    debug: (message: string, fields?: LogFields) =>
      write("debug", message, fields),
    info: (message: string, fields?: LogFields) =>
      write("info", message, fields),
    warn: (message: string, fields?: LogFields) =>
      write("warn", message, fields),
    error: (message: string, fields?: LogFields) =>
      write("error", message, fields),
  };
}

export const safeLogger = createSafeLogger();
