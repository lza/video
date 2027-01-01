import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@video/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@video/db")>();
  return {
    ...actual,
    readSql: vi.fn(actual.readSql).mockRejectedValue(
      new Error("simulated PostgreSQL polling failure"),
    ),
  };
});

import { GET as assetStream } from "../src/app/api/assets/stream/route";

describe("Asset SSE dependency failures", () => {
  it(
    "emits a dependency error event when the polling query fails",
    async () => {
      const response = await assetStream(
        new NextRequest("http://localhost/api/assets/stream", {
          headers: { "x-forwarded-for": "198.51.100.201" },
        }),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain(
        "text/event-stream",
      );
      const reader = response.body?.getReader();
      expect(reader).toBeDefined();
      if (reader === undefined) {
        throw new Error("SSE response body is missing");
      }

      const decoder = new TextDecoder();
      const connected = await reader.read();
      expect(decoder.decode(connected.value)).toContain(": connected");

      const failed = await reader.read();
      expect(decoder.decode(failed.value)).toContain(
        'event: error\ndata: {"code":"DEPENDENCY_UNAVAILABLE"}',
      );

      await reader.cancel();
    },
  );
});
