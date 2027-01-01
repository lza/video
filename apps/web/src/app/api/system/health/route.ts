import { NextResponse } from "next/server";
import { writeSql } from "@video/db";
import { withApiHandler } from "@/server/api";
import { storagePort } from "@/server/storage-runtime";

export const dynamic = "force-dynamic";

let cached:
  | { readonly expiresAt: number; readonly payload: Record<string, unknown> }
  | undefined;

export const GET = withApiHandler(
  async () => {
    const now = Date.now();
    if (cached !== undefined && cached.expiresAt > now) {
      return NextResponse.json(cached.payload, {
        status: cached.payload["status"] === "ok" ? 200 : 503,
        headers: { "cache-control": "no-store" },
      });
    }

    let databaseHealthy: boolean;
    try {
      await writeSql`SELECT 1`;
      databaseHealthy = true;
    } catch {
      databaseHealthy = false;
    }
    let storageHealthy: boolean;
    try {
      storageHealthy = (await storagePort.health()).healthy;
    } catch {
      storageHealthy = false;
    }
    const healthy = databaseHealthy && storageHealthy;
    const payload = {
      status: healthy ? "ok" : "degraded",
      dependencies: {
        database: databaseHealthy ? "ok" : "unavailable",
        storage: storageHealthy ? "ok" : "unavailable",
      },
    };
    cached = { expiresAt: now + 30_000, payload };
    return NextResponse.json(payload, {
      status: healthy ? 200 : 503,
      headers: { "cache-control": "no-store" },
    });
  },
  { rateLimit: { limit: 40, windowMs: 60_000 } },
);
