import { NextResponse } from "next/server";
import { readSql } from "@video/db";
import { ApiError, withApiHandler } from "@/server/api";
import { digestOpaqueToken } from "@/server/tokens";

export const dynamic = "force-dynamic";

export const GET = withApiHandler(async (_request, context) => {
  const token = context.url.pathname.split("/").at(-2);
  if (token === undefined)
    throw new ApiError(400, "VALIDATION_ERROR", "Missing handoff token");
  let digest: string;
  try {
    digest = digestOpaqueToken(token);
  } catch {
    throw new ApiError(404, "NOT_FOUND", "Handoff ticket not found");
  }
  const rows = await readSql<{ status: string; expires_at: Date }[]>`
    SELECT status, expires_at
    FROM mobile_handoff_tickets
    WHERE token_digest = ${digest}
    LIMIT 1
  `;
  const ticket = rows[0];
  if (
    ticket === undefined ||
    ticket.status !== "ACTIVE" ||
    ticket.expires_at <= new Date()
  ) {
    throw new ApiError(404, "NOT_FOUND", "Handoff ticket is unavailable");
  }
  return NextResponse.json(
    {
      valid: true,
      expiresAt: ticket.expires_at.toISOString(),
    },
    {
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    },
  );
}, { rateLimit: { limit: 40, windowMs: 60_000 } });
