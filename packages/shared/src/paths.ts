const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const segmentPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const extensionPattern = /^\.[a-z0-9]{1,10}$/i;

function assertUuid(value: string, name: string): string {
  if (!uuidPattern.test(value)) {
    throw new TypeError(`${name} must be a UUID`);
  }
  return value.toLowerCase();
}

function assertSegment(value: string, name: string): string {
  if (!segmentPattern.test(value)) {
    throw new TypeError(`${name} contains an unsafe path segment`);
  }
  return value;
}

export function rawSourceObjectKey(assetId: string, extension: string): string {
  const id = assertUuid(assetId, "assetId");
  if (!extensionPattern.test(extension)) {
    throw new TypeError("extension must be a dot-prefixed file extension");
  }
  return `assets/${id}/raw/source${extension.toLowerCase()}`;
}

export function encryptedReviewRoot(assetId: string): string {
  return `assets/${assertUuid(assetId, "assetId")}/enc`;
}

export function reviewVisualRoot(assetId: string): string {
  return `assets/${assertUuid(assetId, "assetId")}/review-visuals`;
}

export function archiveTrackObjectKey(
  assetId: string,
  kind: "video" | "audio" | "subtitles",
  trackId: string,
  filename: string,
): string {
  const id = assertUuid(assetId, "assetId");
  const track = assertUuid(trackId, "trackId");
  const file = assertSegment(filename, "filename");
  return `assets/${id}/archive/${kind}/${track}/${file}`;
}

export function publicAssetRoot(assetId: string): string {
  return `assets/${assertUuid(assetId, "assetId")}/pub`;
}

export function temporaryAssetRoot(assetId: string): string {
  return `temp/${assertUuid(assetId, "assetId")}`;
}

export function temporaryChunkObjectKey(
  assetId: string,
  filename: string,
): string {
  return `${temporaryAssetRoot(assetId)}/chunks/${assertSegment(filename, "filename")}`;
}

export function publicAssetObjectKey(
  assetId: string,
  relativePath: string,
): string {
  const root = publicAssetRoot(assetId);
  const parts = relativePath.split("/");
  if (
    parts.some((part) => !segmentPattern.test(part))
  ) {
    throw new TypeError("relativePath contains an unsafe path segment");
  }
  return `${root}/${parts.join("/")}`;
}
