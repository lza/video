import { NextResponse } from "next/server";
import { readSql } from "@video/db";
import { safeLogger } from "@video/shared/logger";
import { ApiError, withApiHandler } from "@/server/api";
import { digestOpaqueToken } from "@/server/tokens";

function timestampToIso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function timestampHasPassed(value: Date | string): boolean {
  return (
    (value instanceof Date ? value.getTime() : Date.parse(value)) <= Date.now()
  );
}

export const dynamic = "force-dynamic";

export const GET = withApiHandler(
  async (_request, context) => {
    const token = context.url.pathname.split("/").at(-2);
    if (token === undefined)
      throw new ApiError(400, "VALIDATION_ERROR", "Missing handoff token");
    let digest: string;
    try {
      digest = digestOpaqueToken(token);
    } catch {
      throw new ApiError(404, "NOT_FOUND", "Handoff ticket not found");
    }
    let rows: { status: string; expires_at: Date }[];
    try {
      rows = await readSql<{ status: string; expires_at: Date }[]>`
        SELECT status, expires_at
        FROM mobile_handoff_tickets
        WHERE token_digest = ${digest}
        LIMIT 1
      `;
    } catch (error) {
      safeLogger.error("handoff.claim.persistence_read_failed", {
        error: error instanceof Error ? error : new Error("Unknown error"),
      });
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Unable to validate handoff ticket",
      );
    }
    const ticket = rows[0];
    if (
      ticket === undefined ||
      ticket.status !== "ACTIVE" ||
      timestampHasPassed(ticket.expires_at)
    ) {
      throw new ApiError(404, "NOT_FOUND", "Handoff ticket is unavailable");
    }
    return NextResponse.json(
      {
        valid: true,
        expiresAt: timestampToIso(ticket.expires_at),
      },
      {
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  { rateLimit: { limit: 40, windowMs: 60_000 } },
);
