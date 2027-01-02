import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@video/db", () => ({
  readSql: vi
    .fn()
    .mockRejectedValue(new Error("simulated database read failure")),
}));

import { readSql } from "@video/db";
import { GET as claimHandoff } from "../src/app/api/handoff/[token]/claim/route";
import { GET as handoffStatus } from "../src/app/api/handoff/[token]/status/route";
import { issueOpaqueToken } from "../src/server/tokens";

describe("Handoff read database failures", () => {
  it("maps status lookup failures to dependency unavailable", async () => {
    const issued = issueOpaqueToken();
    const response = await handoffStatus(
      new NextRequest(`http://localhost/api/handoff/${issued.token}/status`, {
        headers: { "x-forwarded-for": "198.51.100.231" },
      }),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: {
        code: "DEPENDENCY_UNAVAILABLE",
        message: "Unable to read handoff ticket",
      },
    });
    expect(readSql).toHaveBeenCalledTimes(1);
  });

  it("maps claim validation lookup failures to dependency unavailable", async () => {
    vi.mocked(readSql).mockClear();
    const issued = issueOpaqueToken();
    const response = await claimHandoff(
      new NextRequest(`http://localhost/api/handoff/${issued.token}/claim`, {
        headers: { "x-forwarded-for": "198.51.100.232" },
      }),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: {
        code: "DEPENDENCY_UNAVAILABLE",
        message: "Unable to validate handoff ticket",
      },
    });
    expect(readSql).toHaveBeenCalledTimes(1);
  });
});
