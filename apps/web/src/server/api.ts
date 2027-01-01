import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z, type ZodType } from "zod";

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
  readonly rateLimit?: { readonly limit: number; readonly windowMs: number };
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
  limit: number,
  windowMs: number,
): void {
  const forwarded = request.headers.get("x-forwarded-for");
  const client = forwarded?.split(",")[0]?.trim() || "unknown";
  const key = `${client}:${limit}:${windowMs}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key) ?? { timestamps: [] };
  const active = bucket.timestamps.filter(
    (timestamp) => now - timestamp < windowMs,
  );
  if (active.length >= limit) {
    throw new ApiError(429, "RATE_LIMITED", "Too many requests");
  }
  active.push(now);
  rateBuckets.set(key, { timestamps: active });
}

async function parseBody<TBody>(
  request: NextRequest,
  schema: ZodType<TBody>,
  maxBodyBytes: number,
): Promise<TBody> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > maxBodyBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }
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

export function withApiHandler<TBody = undefined>(
  handler: ApiHandler<NoInfer<TBody>>,
  options: ApiOptions<TBody> = {},
): (request: NextRequest) => Promise<Response> {
  return async (request) => {
    const requestId =
      request.headers.get("x-request-id")?.slice(0, 128) || randomUUID();
    const traceparent = request.headers.get("traceparent");
    try {
      if (options.rateLimit !== undefined) {
        rateLimit(request, options.rateLimit.limit, options.rateLimit.windowMs);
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
        traceparent,
        body,
        url: new URL(request.url),
      });
      const headers = new Headers(response.headers);
      headers.set("x-request-id", requestId);
      if (traceparent !== null) headers.set("traceparent", traceparent);
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError(500, "INTERNAL_ERROR", "An unexpected error occurred");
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
      response.headers.set("cache-control", "no-store");
      response.headers.set("x-content-type-options", "nosniff");
      response.headers.set("x-request-id", requestId);
      if (traceparent !== null)
        response.headers.set("traceparent", traceparent);
      return response;
    }
  };
}

export const emptyBodySchema = z.object({}).strict();
