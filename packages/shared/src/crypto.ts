import { Buffer } from "node:buffer";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { AppEnvironment } from "./env";

export type MasterKeyVersion = "v1" | "v2" | "v3";

export interface MasterKeyRing {
  readonly currentVersion: MasterKeyVersion;
  readonly keys: Readonly<Partial<Record<MasterKeyVersion, Buffer>>>;
}

export class EnvelopeError extends Error {
  constructor(
    message: string,
    readonly code:
      | "INVALID_ENVELOPE"
      | "UNKNOWN_KEY_VERSION"
      | "AUTHENTICATION_FAILED",
  ) {
    super(message);
    this.name = "EnvelopeError";
  }
}

function parseKey(value: string, version: MasterKeyVersion): Buffer {
  if (!/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error(`Master key ${version} must be 64 hexadecimal characters`);
  }
  return Buffer.from(value, "hex");
}

export function createMasterKeyRing(input: {
  currentVersion: MasterKeyVersion;
  v1: string;
  v2?: string;
  v3?: string;
}): MasterKeyRing {
  const keyV1 = parseKey(input.v1, "v1");
  const keyV2 = input.v2 === undefined ? undefined : parseKey(input.v2, "v2");
  const keyV3 = input.v3 === undefined ? undefined : parseKey(input.v3, "v3");

  if (
    (keyV2 && keyV1.equals(keyV2)) ||
    (keyV3 &&
      (keyV1.equals(keyV3) || (keyV2 && keyV2.equals(keyV3))))
  ) {
    throw new Error("Master key versions must be different");
  }
  if (input.currentVersion === "v2" && !keyV2) {
    throw new Error("Current master key version v2 is not configured");
  }
  if (input.currentVersion === "v3" && !keyV3) {
    throw new Error("Current master key version v3 is not configured");
  }

  return {
    currentVersion: input.currentVersion,
    keys: {
      v1: keyV1,
      ...(keyV2 ? { v2: keyV2 } : {}),
      ...(keyV3 ? { v3: keyV3 } : {}),
    },
  };
}

export function createMasterKeyRingFromEnvironment(
  environment: Pick<
    AppEnvironment,
    | "MASTER_KEY_CURRENT_VERSION"
    | "MASTER_KEY_V1"
    | "MASTER_KEY_V2"
    | "MASTER_KEY_V3"
  >,
): MasterKeyRing {
  return createMasterKeyRing({
    currentVersion: environment.MASTER_KEY_CURRENT_VERSION,
    v1: environment.MASTER_KEY_V1,
    ...(environment.MASTER_KEY_V2 !== undefined
      ? { v2: environment.MASTER_KEY_V2 }
      : {}),
    ...(environment.MASTER_KEY_V3 !== undefined
      ? { v3: environment.MASTER_KEY_V3 }
      : {}),
  });
}

export function encryptEnvelope(
  plaintext: Uint8Array,
  keyRing: MasterKeyRing,
): string {
  const key = keyRing.keys[keyRing.currentVersion];
  if (!key) {
    throw new Error(`Master key ${keyRing.currentVersion} is unavailable`);
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: 16,
  });
  const ciphertext = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    keyRing.currentVersion,
    iv.toString("hex"),
    tag.toString("hex"),
    ciphertext.toString("hex"),
  ].join(":");
}

export function decryptEnvelope(
  envelope: string,
  keyRing: MasterKeyRing,
): Buffer {
  if (envelope.length > 8192) {
    throw new EnvelopeError("Invalid encrypted envelope", "INVALID_ENVELOPE");
  }
  const parts = envelope.split(":");
  if (parts.length !== 4) {
    throw new EnvelopeError("Invalid encrypted envelope", "INVALID_ENVELOPE");
  }

  const versionValue = parts[0]!;
  const ivHex = parts[1]!;
  const tagHex = parts[2]!;
  const ciphertextHex = parts[3]!;
  if (
    versionValue !== "v1" &&
    versionValue !== "v2" &&
    versionValue !== "v3"
  ) {
    throw new EnvelopeError(
      "Unknown master key version",
      "UNKNOWN_KEY_VERSION",
    );
  }
  if (
    !ivHex ||
    !tagHex ||
    !/^[a-f0-9]{24}$/.test(ivHex) ||
    !/^[a-f0-9]{32}$/.test(tagHex) ||
    !/^(?:[a-f0-9]{2})*$/.test(ciphertextHex)
  ) {
    throw new EnvelopeError("Invalid encrypted envelope", "INVALID_ENVELOPE");
  }

  const key = keyRing.keys[versionValue];
  if (!key) {
    throw new EnvelopeError(
      "Master key version is unavailable",
      "UNKNOWN_KEY_VERSION",
    );
  }

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex"),
      { authTagLength: 16 },
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextHex, "hex")),
      decipher.final(),
    ]);
  } catch {
    throw new EnvelopeError(
      "Encrypted envelope authentication failed",
      "AUTHENTICATION_FAILED",
    );
  }
}
