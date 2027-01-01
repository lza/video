import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import {
  createMasterKeyRing,
  createMasterKeyRingFromEnvironment,
  decryptEnvelope,
  encryptEnvelope,
  EnvelopeError,
} from "./crypto";

const keyV1 = "1".repeat(64);
const keyV2 = "2".repeat(64);
const keyV3 = "3".repeat(64);

describe("AES-256-GCM key envelope", () => {
  it("round-trips data with the current key version", () => {
    const ring = createMasterKeyRing({
      currentVersion: "v1",
      v1: keyV1,
      v2: keyV2,
    });
    const plaintext = Buffer.from("0123456789abcdef");
    const envelope = encryptEnvelope(plaintext, ring);
    expect(envelope.startsWith("v1:")).toBe(true);
    expect(decryptEnvelope(envelope, ring)).toEqual(plaintext);
  });

  it("uses v2 for new envelopes while retaining v1 decryption", () => {
    const oldRing = createMasterKeyRing({ currentVersion: "v1", v1: keyV1 });
    const oldEnvelope = encryptEnvelope(Buffer.from("old"), oldRing);
    const rotatedRing = createMasterKeyRing({
      currentVersion: "v2",
      v1: keyV1,
      v2: keyV2,
    });
    expect(encryptEnvelope(Buffer.from("new"), rotatedRing).startsWith("v2:")).toBe(true);
    expect(decryptEnvelope(oldEnvelope, rotatedRing).toString()).toBe("old");
    const v3Ring = createMasterKeyRing({
      currentVersion: "v3",
      v1: keyV1,
      v2: keyV2,
      v3: keyV3,
    });
    const v2Envelope = encryptEnvelope(Buffer.from("v2"), rotatedRing);
    const v3Envelope = encryptEnvelope(Buffer.from("v3"), v3Ring);
    expect(v3Envelope.startsWith("v3:")).toBe(true);
    expect(decryptEnvelope(v3Envelope, v3Ring).toString()).toBe("v3");
    expect(decryptEnvelope(oldEnvelope, v3Ring).toString()).toBe("old");
    expect(decryptEnvelope(v2Envelope, v3Ring).toString()).toBe("v2");
  });

  it("rejects malformed and unsupported envelopes", () => {
    const ring = createMasterKeyRing({ currentVersion: "v1", v1: keyV1 });
    expect(() => decryptEnvelope("not-an-envelope", ring)).toThrow(
      EnvelopeError,
    );
    expect(() => decryptEnvelope("x".repeat(8193), ring)).toThrowError(
      expect.objectContaining({ code: "INVALID_ENVELOPE" }),
    );
    expect(() =>
      decryptEnvelope(`v4:${"a".repeat(24)}:${"b".repeat(32)}:aa`, ring),
    ).toThrowError(expect.objectContaining({ code: "UNKNOWN_KEY_VERSION" }));
    expect(() =>
      decryptEnvelope(`v1:${"a".repeat(20)}:${"b".repeat(32)}:aa`, ring),
    ).toThrowError(expect.objectContaining({ code: "INVALID_ENVELOPE" }));
    expect(() =>
      decryptEnvelope("v1::" + "b".repeat(32) + ":aa", ring),
    ).toThrowError(expect.objectContaining({ code: "INVALID_ENVELOPE" }));
    expect(() =>
      decryptEnvelope("v1:" + "a".repeat(24) + "::aa", ring),
    ).toThrowError(expect.objectContaining({ code: "INVALID_ENVELOPE" }));
    expect(() =>
      decryptEnvelope(
        "v1:" + "a".repeat(24) + ":" + "b".repeat(32) + ":zz",
        ring,
      ),
    ).toThrowError(expect.objectContaining({ code: "INVALID_ENVELOPE" }));
  });

  it("rejects missing key versions and authentication failures", () => {
    const ringV1 = createMasterKeyRing({ currentVersion: "v1", v1: keyV1 });
    const ringV2 = createMasterKeyRing({
      currentVersion: "v2",
      v1: keyV1,
      v2: keyV2,
    });
    const envelope = encryptEnvelope(Buffer.from("payload"), ringV2);
    expect(() => decryptEnvelope(envelope, ringV1)).toThrowError(
      expect.objectContaining({ code: "UNKNOWN_KEY_VERSION" }),
    );
    const envelopeParts = envelope.split(":");
    const ciphertext = envelopeParts[3]!;
    const changedFirstHex = ciphertext[0] === "0" ? "1" : "0";
    const tampered = `${envelopeParts[0]}:${envelopeParts[1]}:${envelopeParts[2]}:${changedFirstHex}${ciphertext.slice(1)}`;
    expect(() => decryptEnvelope(tampered, ringV2)).toThrowError(
      expect.objectContaining({ code: "AUTHENTICATION_FAILED" }),
    );
  });

  it("constructs key rings from validated environment values", () => {
    const ring = createMasterKeyRingFromEnvironment({
      MASTER_KEY_CURRENT_VERSION: "v1",
      MASTER_KEY_V1: keyV1,
      MASTER_KEY_V2: keyV2,
      MASTER_KEY_V3: keyV3,
    });
    expect(ring.currentVersion).toBe("v1");
    expect(ring.keys.v2).toBeDefined();
    expect(ring.keys.v3).toBeDefined();
    const v1Only = createMasterKeyRingFromEnvironment({
      MASTER_KEY_CURRENT_VERSION: "v1",
      MASTER_KEY_V1: keyV1,
    });
    expect(v1Only.keys.v2).toBeUndefined();
    expect(v1Only.keys.v3).toBeUndefined();
  });

  it("rejects encryption when the active key is unavailable", () => {
    const invalidRing = {
      currentVersion: "v1" as const,
      keys: {},
    };
    expect(() => encryptEnvelope(Buffer.from("payload"), invalidRing)).toThrow(
      /unavailable/,
    );
  });

  it("rejects invalid or duplicated master keys", () => {
    expect(() =>
      createMasterKeyRing({ currentVersion: "v1", v1: "bad" }),
    ).toThrow(/64 hexadecimal/);
    expect(() =>
      createMasterKeyRing({
        currentVersion: "v1",
        v1: keyV1,
        v2: keyV1,
      }),
    ).toThrow(/different/);
    expect(() =>
      createMasterKeyRing({
        currentVersion: "v1",
        v1: keyV1,
        v2: "",
      }),
    ).toThrow(/64 hexadecimal/);
    expect(() =>
      createMasterKeyRing({ currentVersion: "v2", v1: keyV1 }),
    ).toThrow(/not configured/);
    expect(() =>
      createMasterKeyRing({ currentVersion: "v3", v1: keyV1 }),
    ).toThrow(/v3 is not configured/);
    expect(() =>
      createMasterKeyRing({
        currentVersion: "v1",
        v1: keyV1,
        v2: keyV2,
        v3: keyV2,
      }),
    ).toThrow(/different/);
    expect(() =>
      createMasterKeyRing({
        currentVersion: "v1",
        v1: keyV1,
        v3: keyV1,
      }),
    ).toThrow(/different/);
  });
});
