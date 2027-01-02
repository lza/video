import { createHash, randomBytes } from "node:crypto";

export interface IssuedToken {
  readonly token: string;
  readonly digest: string;
}

export function issueOpaqueToken(): IssuedToken {
  const token = randomBytes(32).toString("base64url");
  return { token, digest: digestOpaqueToken(token) };
}

export function digestOpaqueToken(token: string): string {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new TypeError("Token format is invalid");
  }
  return createHash("sha256").update(token, "utf8").digest("hex");
}
