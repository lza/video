import { describe, expect, it } from "vitest";
import { digestOpaqueToken, issueOpaqueToken } from "./tokens";

describe("opaque ticket tokens", () => {
  it("issues high-entropy tokens and stores only a SHA-256 digest", () => {
    const issued = issueOpaqueToken();
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(issued.digest).not.toContain(issued.token);
    expect(digestOpaqueToken(issued.token)).toBe(issued.digest);
  });

  it("rejects malformed tokens before digest lookup", () => {
    expect(() => digestOpaqueToken("short")).toThrow();
  });
});
