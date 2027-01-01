import { v7 as uuidv7 } from "uuid";
import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { z } from "zod";
import { safeLogger } from "@video/shared/logger";
import { ApiError, withApiHandler } from "@/server/api";
import { issueOpaqueToken } from "@/server/tokens";

export const dynamic = "force-dynamic";

const requestSchema = z.object({}).strict();

export const POST = withApiHandler(
  async () => {
    const issued = issueOpaqueToken();
    const id = uuidv7();
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    try {
      await writeSql`
      INSERT INTO mobile_handoff_tickets (id, token_digest, status, expires_at)
      VALUES (${id}::uuid, ${issued.digest}, 'ACTIVE', ${expiresAt.toISOString()})
    `;
    } catch (error) {
      safeLogger.error("handoff.create.persistence_failed", {
        error: error instanceof Error ? error : new Error("Unknown error"),
      });
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Unable to create handoff ticket",
      );
    }
    return NextResponse.json(
      {
        ticketId: id,
        token: issued.token,
        expiresAt: expiresAt.toISOString(),
      },
      {
        status: 201,
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      },
    );
  },
  {
    body: requestSchema,
    readOnlyWrite: true,
    rateLimit: { limit: 40, windowMs: 60_000 },
  },
);
