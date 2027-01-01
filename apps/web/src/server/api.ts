import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z, type ZodType } from "zod";
import { safeLogger } from "@video/shared/logger";
import { uuidSchema } from "@video/shared";
import {
  childTraceParent,
  createTraceParent,
  getTraceParent,
} from "@video/shared/telemetry";

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "READ_ONLY"
  | "PAYLOAD_TOO_LARGE"
  | "DEPENDENCY_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiContext<TBody> {
  readonly requestId: string;
  readonly traceparent: string | null;
  readonly body: TBody;
  readonly url: URL;
}

export interface ApiOptions<TBody> {
  readonly body?: ZodType<TBody>;
  readonly maxBodyBytes?: number;
  readonly rateLimit?: {
    readonly limit: number;
    readonly windowMs: number;
    readonly burst?: { readonly limit: number; readonly windowMs: number };
  };
  readonly readOnlyWrite?: boolean;
}

type ApiHandler<TBody> = (
  request: NextRequest,
  context: ApiContext<TBody>,
) => Promise<Response> | Response;

interface RateBucket {
  readonly timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();

function rateLimit(
  request: NextRequest,
  config: NonNullable<ApiOptions<unknown>["rateLimit"]>,
): void {
  const forwarded = request.headers.get("x-forwarded-for");
  const client = forwarded?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const windows = [
    { limit: config.limit, windowMs: config.windowMs },
    ...(config.burst === undefined ? [] : [config.burst]),
  ];
  const candidates = windows.map((window) => {
    const key = `${client}:${window.limit}:${window.windowMs}`;
    const bucket = rateBuckets.get(key) ?? { timestamps: [] };
    const active = bucket.timestamps.filter(
      (timestamp) => now - timestamp < window.windowMs,
    );
    const retryAfterSeconds =
      active.length >= window.limit
        ? Math.max(
            1,
            Math.ceil(
              ((active[0] ?? now) + window.windowMs - now) / 1000,
            ),
          )
        : null;
    return { key, window, active, retryAfterSeconds };
  });
  const blocked = candidates.find(
    (candidate) => candidate.retryAfterSeconds !== null,
  );
  if (blocked !== undefined) {
    throw new ApiError(
      429,
      "RATE_LIMITED",
      "Too many requests",
      undefined,
      blocked.retryAfterSeconds ?? 1,
    );
  }
  for (const candidate of candidates) {
    candidate.active.push(now);
    rateBuckets.set(candidate.key, { timestamps: candidate.active });
  }
  if (rateBuckets.size > 10_000) {
    for (const [key, bucket] of rateBuckets) {
      if (bucket.timestamps.every((timestamp) => now - timestamp >= 60_000)) {
        rateBuckets.delete(key);
      }
    }
  }
}

async function readLimitedBody(
  request: NextRequest,
  maxBodyBytes: number,
): Promise<string> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }
  if (request.body === null) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBodyBytes) {
        await reader.cancel();
        throw new ApiError(
          413,
          "PAYLOAD_TOO_LARGE",
          "Request body is too large",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

async function parseBody<TBody>(
  request: NextRequest,
  schema: ZodType<TBody>,
  maxBodyBytes: number,
): Promise<TBody> {
  const raw = await readLimitedBody(request, maxBodyBytes);
  let parsed: unknown;
  try {
    parsed = raw.trim().length === 0 ? {} : JSON.parse(raw);
  } catch {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Request body must be valid JSON",
    );
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed", {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        code: issue.code,
      })),
    });
  }
  return result.data;
}

function validRequestId(value: string | null): string {
  return value !== null && /^[A-Za-z0-9._-]{1,128}$/.test(value)
    ? value
    : randomUUID();
}

function responseHeaders(
  source: Headers,
  requestId: string,
  traceparent: string,
): Headers {
  const headers = new Headers(source);
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-request-id", requestId);
  headers.set(
    "x-app-version",
    process.env["NEXT_PUBLIC_BUILD_SHA"] ?? "unknown",
  );
  headers.set("traceparent", traceparent);
  return headers;
}

export function withApiHandler<TBody = undefined>(
  handler: ApiHandler<NoInfer<TBody>>,
  options: ApiOptions<TBody> = {},
): (request: NextRequest) => Promise<Response> {
  return async (request) => {
    const requestId = validRequestId(request.headers.get("x-request-id"));
    const parentTraceparent = getTraceParent(request.headers);
    const responseTraceparent =
      parentTraceparent === null
        ? createTraceParent()
        : childTraceParent(parentTraceparent);
    try {
      if (options.rateLimit !== undefined) {
        rateLimit(request, options.rateLimit);
      }
      if (
        options.readOnlyWrite === true &&
        process.env["READ_ONLY_MODE"] === "true"
      ) {
        throw new ApiError(503, "READ_ONLY", "Writes are temporarily disabled");
      }
      let body: TBody;
      if (options.body !== undefined) {
        body = await parseBody(
          request,
          options.body,
          options.maxBodyBytes ?? 64 * 1024,
        );
      } else {
        body = undefined as TBody;
      }
      const response = await handler(request, {
        requestId,
        traceparent: parentTraceparent,
        body,
        url: new URL(request.url),
      });
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders(
          response.headers,
          requestId,
          responseTraceparent,
        ),
      });
    } catch (error) {
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError(
              500,
              "INTERNAL_ERROR",
              "An unexpected error occurred",
            );
      if (!(error instanceof ApiError)) {
        safeLogger.error("api.unhandled", {
          requestId,
          error: error instanceof Error ? error : new Error("Unknown error"),
        });
      }
      const response = NextResponse.json(
        {
          error: {
            code: apiError.code,
            message: apiError.message,
            requestId,
            ...(apiError.details === undefined
              ? {}
              : { details: apiError.details }),
          },
        },
        { status: apiError.status },
      );
      const headers = responseHeaders(
        response.headers,
        requestId,
        responseTraceparent,
      );
      if (apiError.retryAfterSeconds !== undefined) {
        headers.set("retry-after", String(apiError.retryAfterSeconds));
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
  };
}

export function parseUuidPath(value: string | undefined, field = "id"): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new ApiError(400, "VALIDATION_ERROR", `Invalid ${field}`);
  }
  return parsed.data;
}

export const emptyBodySchema = z.object({}).strict();
