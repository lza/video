import {
  storagePurposeSchema,
  uuidV7Schema,
  type StoragePurpose,
} from "./contracts";

declare const objectKeyBrand: unique symbol;

export type ObjectKey = string & { readonly [objectKeyBrand]: true };

const PURPOSE_PREFIX: Record<StoragePurpose, string> = {
  SOURCE: "raw",
  REVIEW: "enc",
  ARCHIVE: "archive",
  PUBLIC: "pub",
  VISUAL: "review-visuals",
};

function validateSegment(segment: string): string {
  const normalized = segment.normalize("NFC");
  if (
    normalized.length === 0 ||
    normalized === "." ||
    normalized === ".." ||
    segment.trim() !== segment ||
    /[\/\\\u0000-\u001f\u007f%?#]/u.test(normalized)
  ) {
    throw new Error("Invalid object key segment");
  }
  return normalized;
}

function joinSegments(segments: readonly string[]): string {
  if (segments.length === 0) {
    throw new Error("At least one object key segment is required");
  }
  return segments.map(validateSegment).join("/");
}

export function buildAssetObjectKey(
  assetId: string,
  purpose: StoragePurpose,
  ...segments: string[]
): ObjectKey {
  const id = uuidV7Schema.parse(assetId);
  const safePurpose = storagePurposeSchema.parse(purpose);
  const prefix = PURPOSE_PREFIX[safePurpose];
  return `assets/${id}/${prefix}/${joinSegments(segments)}` as ObjectKey;
}

export function buildTempObjectKey(
  assetId: string,
  ...segments: string[]
): ObjectKey {
  const id = uuidV7Schema.parse(assetId);
  return `temp/${id}/${joinSegments(segments)}` as ObjectKey;
}
