import { NextResponse } from "next/server";
import { readSql } from "@video/db";
import { ApiError, withApiHandler } from "@/server/api";
import { digestOpaqueToken } from "@/server/tokens";

function timestampToIso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function timestampHasPassed(value: Date | string): boolean {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  return timestamp <= Date.now();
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
    const rows = await readSql<
      {
        status: string;
        claimed_asset_id: string | null;
        expires_at: Date | string;
      }[]
    >`
    SELECT status, claimed_asset_id, expires_at
    FROM mobile_handoff_tickets
    WHERE token_digest = ${digest}
    LIMIT 1
  `;
    const ticket = rows[0];
    if (ticket === undefined)
      throw new ApiError(404, "NOT_FOUND", "Handoff ticket not found");
    return NextResponse.json(
      {
        status:
          timestampHasPassed(ticket.expires_at) && ticket.status === "ACTIVE"
            ? "EXPIRED"
            : ticket.status,
        assetId: ticket.claimed_asset_id,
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
  { rateLimit: { limit: 600, windowMs: 60_000 } },
);
