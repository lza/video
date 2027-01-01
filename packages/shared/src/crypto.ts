import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { AppEnvironment } from "./env";

export interface MasterKeyRing {
  readonly currentVersion: string;
  readonly keys: Readonly<Record<string, Uint8Array>>;
}

export function masterKeyRingFromEnvironment(
  environment: Pick<
    AppEnvironment,
    | "MASTER_KEY_CURRENT_VERSION"
    | "MASTER_KEY_V1"
    | "MASTER_KEY_V2"
    | "MASTER_KEY_V3"
  >,
): MasterKeyRing {
  const keys: Record<string, Uint8Array> = {
    v1: Buffer.from(environment.MASTER_KEY_V1, "hex"),
  };
  if (environment.MASTER_KEY_V2 !== undefined) {
    keys["v2"] = Buffer.from(environment.MASTER_KEY_V2, "hex");
  }
  if (environment.MASTER_KEY_V3 !== undefined) {
    keys["v3"] = Buffer.from(environment.MASTER_KEY_V3, "hex");
  }
  const ring: MasterKeyRing = {
    currentVersion: environment.MASTER_KEY_CURRENT_VERSION,
    keys,
  };
  validateKeyRing(ring);
  return ring;
}

export interface EncryptedEnvelope {
  readonly version: string;
  readonly iv: string;
  readonly tag: string;
  readonly ciphertext: string;
}

const versionPattern = /^v[1-9][0-9]*$/;
const envelopePattern =
  /^(v[1-9][0-9]*):([a-f0-9]{24}):([a-f0-9]{32}):((?:[a-f0-9]{2})*)$/i;

function validateKeyRing(ring: MasterKeyRing): void {
  const versions = Object.keys(ring.keys);
  if (versions.length === 0 || versions.length > 3) {
    throw new TypeError(
      "Key ring must contain between one and three active keys",
    );
  }
  if (
    !versionPattern.test(ring.currentVersion) ||
    ring.keys[ring.currentVersion] === undefined
  ) {
    throw new TypeError("Current key version is not present in the key ring");
  }

  const fingerprints = new Set<string>();
  for (const [version, key] of Object.entries(ring.keys)) {
    if (!versionPattern.test(version) || key.byteLength !== 32) {
      throw new TypeError(
        "Each key-ring entry must be a versioned 32-byte key",
      );
    }
    const fingerprint = Buffer.from(key).toString("hex");
    if (fingerprints.has(fingerprint)) {
      throw new TypeError("Active master keys must be distinct");
    }
    fingerprints.add(fingerprint);
  }
}

export function parseEncryptedEnvelope(value: string): EncryptedEnvelope {
  const match = envelopePattern.exec(value);
  if (match === null) {
    throw new TypeError("Encrypted value has an invalid envelope format");
  }
  const version = match[1];
  const iv = match[2];
  const tag = match[3];
  const ciphertext = match[4];
  return {
    version: version!.toLowerCase(),
    iv: iv!.toLowerCase(),
    tag: tag!.toLowerCase(),
    ciphertext: ciphertext!.toLowerCase(),
  };
}

export function encryptSecret(
  plaintext: string | Uint8Array,
  ring: MasterKeyRing,
): string {
  validateKeyRing(ring);
  const key = ring.keys[ring.currentVersion];
  if (key === undefined) {
    throw new TypeError("Current key version is not present in the key ring");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    ring.currentVersion,
    iv.toString("hex"),
    tag.toString("hex"),
    ciphertext.toString("hex"),
  ].join(":");
}

export function decryptSecret(envelope: string, ring: MasterKeyRing): Buffer {
  validateKeyRing(ring);
  const parsed = parseEncryptedEnvelope(envelope);
  const key = ring.keys[parsed.version];
  if (key === undefined) {
    throw new Error("Encrypted value references an unavailable key version");
  }

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(key),
      Buffer.from(parsed.iv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(parsed.tag, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(parsed.ciphertext, "hex")),
      decipher.final(),
    ]);
  } catch {
    throw new Error("Encrypted value authentication failed");
  }
}
