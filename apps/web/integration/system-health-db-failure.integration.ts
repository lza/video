import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@video/db", () => ({
  writeSql: vi.fn().mockRejectedValue(new Error("simulated database failure")),
}));

vi.mock("@/server/storage-runtime", () => ({
  storagePort: {
    health: vi.fn().mockResolvedValue({ healthy: true }),
  },
}));

import { writeSql } from "@video/db";
import { GET as systemHealth } from "../src/app/api/system/health/route";

describe("System health database dependency failures", () => {
  it("returns cached degraded status when the database probe fails", async () => {
    const request = new NextRequest("http://localhost/api/system/health", {
      headers: { "x-forwarded-for": "198.51.100.202" },
    });

    const response = await systemHealth(request);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "degraded",
      dependencies: {
        database: "unavailable",
        storage: "ok",
      },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");

    const cached = await systemHealth(request);
    expect(cached.status).toBe(503);
    expect(await cached.json()).toEqual({
      status: "degraded",
      dependencies: {
        database: "unavailable",
        storage: "ok",
      },
    });
    expect(writeSql).toHaveBeenCalledTimes(1);
  });
});
