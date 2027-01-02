import type { NextRequest } from "next/server";
import { readSql } from "@video/db";
import { ApiError, withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

function timestampToIso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

const uuidCursorPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const activeConnections = new Map<string, number>();

export const GET = withApiHandler(
  async (request: NextRequest) => {
    const client =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const current = activeConnections.get(client) ?? 0;
    if (current >= 300)
      throw new ApiError(
        429,
        "RATE_LIMITED",
        "SSE connection limit reached",
      );
    activeConnections.set(client, current + 1);

    const lastEventId = request.headers.get("last-event-id");
    const [lastTimestamp, lastId] = lastEventId?.split("|", 2) ?? [];
    let cursor =
      lastTimestamp === undefined ? new Date(0) : new Date(lastTimestamp);
    let cursorId: string | null = null;
    if (lastId !== undefined && uuidCursorPattern.test(lastId)) {
      cursorId = lastId;
    }
    if (Number.isNaN(cursor.getTime())) {
      cursor = new Date(0);
      cursorId = null;
    }

    let released = false;
    const releaseConnection = () => {
      if (released) return;
      released = true;
      const remaining = Math.max(
        0,
        (activeConnections.get(client) ?? 1) - 1,
      );
      if (remaining === 0) activeConnections.delete(client);
      else activeConnections.set(client, remaining);
    };
    let cancelStream = () => releaseConnection();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        let closed = false;
        let polling = false;
        const close = () => {
          if (closed) return;
          closed = true;
          clearInterval(timer);
          releaseConnection();
          request.signal.removeEventListener("abort", close);
          try {
            controller.close();
          } catch {
            // The client may have disconnected while a poll was in flight.
          }
        };
        const poll = async () => {
          if (closed || polling) return;
          polling = true;
          try {
            const rows = await readSql<
              {
                id: string;
                status: string;
                progress_percent: number;
                updated_at: Date | string;
              }[]
            >`
            SELECT id, status, progress_percent, updated_at
            FROM media_assets
            WHERE updated_at > ${cursor.toISOString()}
               OR (
                 updated_at = ${cursor.toISOString()}
                 AND (${cursorId}::uuid IS NULL OR id > ${cursorId}::uuid)
               )
            ORDER BY updated_at, id
            LIMIT 500
          `;
            if (closed) return;
            for (const row of rows) {
              if (closed) return;
              cursor =
                row.updated_at instanceof Date
                  ? row.updated_at
                  : new Date(row.updated_at);
              cursorId = row.id;
              controller.enqueue(
                encoder.encode(
                  `id: ${timestampToIso(row.updated_at)}|${row.id}\nevent: asset\ndata: ${JSON.stringify(
                    {
                      assetId: row.id,
                      status: row.status,
                      progressPercent: row.progress_percent,
                      updatedAt: timestampToIso(row.updated_at),
                    },
                  )}\n\n`,
                ),
              );
            }
            if (rows.length === 0)
              controller.enqueue(encoder.encode(": keep-alive\n\n"));
          } catch {
            if (!closed) {
              controller.enqueue(
                encoder.encode(
                  'event: error\ndata: {"code":"DEPENDENCY_UNAVAILABLE"}\n\n',
                ),
              );
              close();
            }
          } finally {
            polling = false;
          }
        };
        const timer = setInterval(() => void poll(), 5_000);
        cancelStream = close;
        request.signal.addEventListener("abort", close, { once: true });
        controller.enqueue(encoder.encode(": connected\n\n"));
        void poll();
      },
      cancel() {
        cancelStream();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-store, private",
        connection: "keep-alive",
        "x-accel-buffering": "no",
        "x-content-type-options": "nosniff",
      },
    });
  },
  { rateLimit: { limit: 600, windowMs: 60_000 } },
);
