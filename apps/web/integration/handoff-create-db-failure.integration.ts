import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { writeSql } from "@video/db";
import { POST as createHandoff } from "../src/app/api/handoff/create/route";

vi.mock("@video/db", () => ({
  writeSql: vi
    .fn()
    .mockRejectedValue(new Error("simulated database write failure")),
}));

describe("Handoff creation database failures", () => {
  it("maps ticket persistence failures to dependency unavailable", async () => {
    const response = await createHandoff(
      new NextRequest("http://localhost/api/handoff/create", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.203",
        },
        body: "{}",
      }),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: {
        code: "DEPENDENCY_UNAVAILABLE",
        message: "Unable to create handoff ticket",
        requestId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
        ),
      },
    });
    expect(writeSql).toHaveBeenCalledTimes(1);
  });
});
