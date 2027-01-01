import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, emptyBodySchema, withApiHandler } from "./api";

describe("API handler boundary", () => {
  it("validates JSON input and returns a request-correlated response", async () => {
    const bodySchema = z.object({ value: z.number().int().positive() });
    const handler = withApiHandler<z.infer<typeof bodySchema>>(
      async (_request, context) =>
        Response.json({ value: context.body.value }),
      { body: bodySchema },
    );
    const response = await handler(
      new NextRequest("http://localhost/api/test", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": "req-test-01",
        },
        body: JSON.stringify({ value: 7 }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("req-test-01");
    expect(await response.json()).toEqual({ value: 7 });
  });

  it("returns the common error envelope for invalid JSON and invalid schemas", async () => {
    const handler = withApiHandler<z.infer<typeof emptyBodySchema>>(
      async () => Response.json({ accepted: true }),
      { body: emptyBodySchema },
    );
    const invalidJson = await handler(
      new NextRequest("http://localhost/api/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
    );
    expect(invalidJson.status).toBe(400);
    expect((await invalidJson.json()).error.code).toBe("VALIDATION_ERROR");

    const invalidShape = await handler(
      new NextRequest("http://localhost/api/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ unexpected: true }),
      }),
    );
    expect(invalidShape.status).toBe(400);
    expect((await invalidShape.json()).error.code).toBe("VALIDATION_ERROR");
  });

  it("accepts an empty body for strict no-input actions", async () => {
    const handler = withApiHandler<z.infer<typeof emptyBodySchema>>(
      async () => Response.json({ accepted: true }),
      { body: emptyBodySchema },
    );
    const response = await handler(
      new NextRequest("http://localhost/api/test", { method: "POST" }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accepted: true });
  });

  it("rejects oversized bodies before invoking the route", async () => {
    const handler = withApiHandler<z.infer<typeof emptyBodySchema>>(
      async () => Response.json({ accepted: true }),
      { body: emptyBodySchema, maxBodyBytes: 4 },
    );
    const response = await handler(
      new NextRequest("http://localhost/api/test", {
        method: "POST",
        headers: { "content-length": "100" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("honors read-only mode for explicitly classified writes", async () => {
    const previous = process.env["READ_ONLY_MODE"];
    process.env["READ_ONLY_MODE"] = "true";
    try {
      const handler = withApiHandler(
        async () => Response.json({ accepted: true }),
        { readOnlyWrite: true },
      );
      const response = await handler(
        new NextRequest("http://localhost/api/test", { method: "POST" }),
      );
      expect(response.status).toBe(503);
      expect((await response.json()).error.code).toBe("READ_ONLY");
    } finally {
      if (previous === undefined) delete process.env["READ_ONLY_MODE"];
      else process.env["READ_ONLY_MODE"] = previous;
    }
  });

  it("applies process-local rate limits", async () => {
    const handler = withApiHandler(
      async () => Response.json({ accepted: true }),
      { rateLimit: { limit: 1, windowMs: 60_000 } },
    );
    const makeRequest = () =>
      new NextRequest("http://localhost/api/test", {
        headers: { "x-forwarded-for": "198.51.100.77" },
      });
    expect((await handler(makeRequest())).status).toBe(200);
    expect((await handler(makeRequest())).status).toBe(429);
  });

  it("maps explicit business errors without leaking unexpected exception details", async () => {
    const conflict = withApiHandler(async () => {
      throw new ApiError(409, "CONFLICT", "State conflict");
    });
    const conflictResponse = await conflict(
      new NextRequest("http://localhost/api/test"),
    );
    expect(conflictResponse.status).toBe(409);
    expect((await conflictResponse.json()).error.message).toBe("State conflict");

    const unexpected = withApiHandler(async () => {
      throw new Error("private database detail");
    });
    const unexpectedResponse = await unexpected(
      new NextRequest("http://localhost/api/test"),
    );
    expect(unexpectedResponse.status).toBe(500);
    expect((await unexpectedResponse.json()).error.message).toBe(
      "An unexpected error occurred",
    );
    expect(vi.isMockFunction(() => undefined)).toBe(false);
  });
});
