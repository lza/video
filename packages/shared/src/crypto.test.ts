import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  parseEncryptedEnvelope,
  masterKeyRingFromEnvironment,
  type MasterKeyRing,
} from "./crypto";

const key1 = Buffer.alloc(32, 1);
const key2 = Buffer.alloc(32, 2);
const ring: MasterKeyRing = {
  currentVersion: "v2",
  keys: { v1: key1, v2: key2 },
};

describe("versioned AES-256-GCM envelope", () => {
  it("encrypts and decrypts UTF-8 data with the current key version", () => {
    const encrypted = encryptSecret("secret payload", ring);
    expect(encrypted.startsWith("v2:")).toBe(true);
    expect(decryptSecret(encrypted, ring).toString("utf8")).toBe(
      "secret payload",
    );
  });

  it("decrypts an envelope created by a retired but still configured key", () => {
    const oldEnvelope = encryptSecret("legacy", {
      currentVersion: "v1",
      keys: { v1: key1 },
    });
    expect(decryptSecret(oldEnvelope, ring).toString("utf8")).toBe("legacy");
  });

  it("accepts binary plaintext and empty plaintext", () => {
    expect(
      decryptSecret(encryptSecret(Buffer.from([0, 1, 255]), ring), ring),
    ).toEqual(Buffer.from([0, 1, 255]));
    expect(decryptSecret(encryptSecret("", ring), ring)).toEqual(
      Buffer.alloc(0),
    );
  });

  it("parses a valid envelope", () => {
    const encrypted = encryptSecret("payload", ring);
    const parsed = parseEncryptedEnvelope(encrypted);
    expect(parsed.version).toBe("v2");
    expect(parsed.iv).toHaveLength(24);
    expect(parsed.tag).toHaveLength(32);
  });

  it("rejects malformed envelope syntax", () => {
    expect(() => parseEncryptedEnvelope("not-an-envelope")).toThrow(TypeError);
    expect(() => parseEncryptedEnvelope("v1:00:00:00")).toThrow(TypeError);
  });

  it("rejects tampered ciphertext and authentication tags", () => {
    const encrypted = encryptSecret("payload", ring);
    const parts = encrypted.split(":");
    const ciphertext = parts[3] ?? "";
    const tamperedCiphertext =
      ciphertext.slice(0, 2) === "00"
        ? `01${ciphertext.slice(2)}`
        : `00${ciphertext.slice(2)}`;
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${tamperedCiphertext}`;
    expect(() => decryptSecret(tampered, ring)).toThrow(
      "authentication failed",
    );
    const badTag = `${parts[0]}:${parts[1]}:${"00".repeat(16)}:${parts[3]}`;
    expect(() => decryptSecret(badTag, ring)).toThrow("authentication failed");
  });

  it("rejects an envelope referencing an unavailable version", () => {
    expect(() =>
      decryptSecret(
        "v3:000000000000000000000000:00000000000000000000000000000000:",
        ring,
      ),
    ).toThrow("unavailable key version");
  });

  it("rejects empty, oversized, missing-current, invalid-version and short-key rings", () => {
    expect(() =>
      encryptSecret("x", { currentVersion: "v1", keys: {} }),
    ).toThrow();
    expect(() =>
      encryptSecret("x", {
        currentVersion: "v1",
        keys: {
          v1: key1,
          v2: key2,
          v3: Buffer.alloc(32, 3),
          v4: Buffer.alloc(32, 4),
        },
      }),
    ).toThrow();
    expect(() =>
      encryptSecret("x", { currentVersion: "v2", keys: { v1: key1 } }),
    ).toThrow();
    expect(() =>
      encryptSecret("x", {
        currentVersion: "invalid",
        keys: { invalid: key1 },
      }),
    ).toThrow();
    expect(() =>
      encryptSecret("x", {
        currentVersion: "v1",
        keys: { v1: Buffer.alloc(16) },
      }),
    ).toThrow();
  });

  it("constructs a validated key ring from parsed environment values", () => {
    const environment = {
      MASTER_KEY_CURRENT_VERSION: "v2",
      MASTER_KEY_V1: key1.toString("hex"),
      MASTER_KEY_V2: key2.toString("hex"),
    };
    const parsed = masterKeyRingFromEnvironment(environment);
    expect(parsed.currentVersion).toBe("v2");
    expect(
      decryptSecret(encryptSecret("from env", parsed), parsed).toString(),
    ).toBe("from env");
    const threeVersion = masterKeyRingFromEnvironment({
      MASTER_KEY_CURRENT_VERSION: "v3",
      MASTER_KEY_V1: key1.toString("hex"),
      MASTER_KEY_V2: key2.toString("hex"),
      MASTER_KEY_V3: Buffer.alloc(32, 3).toString("hex"),
    });
    expect(Object.keys(threeVersion.keys)).toEqual(["v1", "v2", "v3"]);
    const singleVersion = masterKeyRingFromEnvironment({
      MASTER_KEY_CURRENT_VERSION: "v1",
      MASTER_KEY_V1: key1.toString("hex"),
    });
    expect(Object.keys(singleVersion.keys)).toEqual(["v1"]);
  });

  it("rejects duplicate key material", () => {
    expect(() =>
      encryptSecret("x", {
        currentVersion: "v2",
        keys: { v1: key1, v2: key1 },
      }),
    ).toThrow("must be distinct");
  });
});
