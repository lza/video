export type AssetStatus =
  | "UPLOADING"
  | "ABORTED"
  | "TRANSCODING"
  | "FAILED"
  | "REVIEW_READY"
  | "PUBLISHING"
  | "PUBLISHED";

const transitions: Readonly<Record<AssetStatus, readonly AssetStatus[]>> = {
  UPLOADING: ["ABORTED", "TRANSCODING"],
  ABORTED: [],
  TRANSCODING: ["FAILED", "REVIEW_READY"],
  FAILED: ["TRANSCODING"],
  REVIEW_READY: ["PUBLISHING"],
  PUBLISHING: ["FAILED", "PUBLISHED"],
  PUBLISHED: [],
};

export function canTransitionAsset(
  current: AssetStatus,
  next: AssetStatus,
): boolean {
  return transitions[current].includes(next);
}

export function assertAssetTransition(
  current: AssetStatus,
  next: AssetStatus,
): void {
  if (!canTransitionAsset(current, next)) {
    throw new Error(`Invalid Asset transition: ${current} -> ${next}`);
  }
}

export function isTerminalAssetStatus(status: AssetStatus): boolean {
  return status === "ABORTED" || status === "PUBLISHED";
}
