export interface MultipartPart {
  readonly partNumber: number;
  readonly etag: string;
  readonly byteSize: number;
}

export interface CreateMultipartInput {
  readonly bucketPurpose: "SOURCE" | "REVIEW" | "ARCHIVE" | "PUBLIC" | "VISUAL";
  readonly objectKey: string;
  readonly contentType: string;
}

export interface StoragePort {
  createMultipart(input: CreateMultipartInput): Promise<{ uploadId: string }>;
  signUploadPart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
    readonly partNumber: number;
    readonly expectedPartBytes: number;
    readonly contentType: string;
    readonly expiresInSeconds: 300;
  }): Promise<string>;
  listParts(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
  }): Promise<readonly MultipartPart[]>;
  completeMultipart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
    readonly parts: readonly {
      readonly partNumber: number;
      readonly etag: string;
    }[];
  }): Promise<{ readonly etag: string }>;
  /**
   * Idempotent at-least-once cleanup: retries or concurrent callers for the
   * same multipart upload must succeed when the provider upload is already gone.
   */
  abortMultipart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
  }): Promise<void>;
  headObject(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
  }): Promise<{
    readonly exists: boolean;
    readonly byteSize: number | null;
    readonly etag: string | null;
  }>;
  createReviewDirectoryGrant(input: {
    readonly bucketPurpose: "REVIEW";
    readonly assetId: string;
    readonly objectPrefix: string;
    readonly manifestObjectKey: string;
    readonly allowedActions: readonly ["GetObject"];
    readonly expiresInSeconds: 1800;
  }): Promise<{
    readonly accessKeyId: string;
    readonly secretAccessKey: string;
    readonly sessionToken: string;
    readonly manifestUrl: string;
    readonly expiresAt: string;
  }>;
  signArchiveRead(input: {
    readonly objectKey: string;
    readonly expiresInSeconds: 60;
  }): Promise<string>;
  health(): Promise<{ readonly healthy: boolean; readonly detail?: string }>;
}

export class UnavailableStoragePort implements StoragePort {
  private unavailable(): never {
    throw new Error("Storage adapter is not configured; implemented in WP-05");
  }

  async createMultipart(): Promise<{ uploadId: string }> {
    return this.unavailable();
  }
  async signUploadPart(): Promise<string> {
    return this.unavailable();
  }
  async listParts(): Promise<readonly MultipartPart[]> {
    return this.unavailable();
  }
  async completeMultipart(): Promise<{ etag: string }> {
    return this.unavailable();
  }
  async abortMultipart(): Promise<void> {
    return this.unavailable();
  }
  async headObject(): Promise<{
    exists: boolean;
    byteSize: number | null;
    etag: string | null;
  }> {
    return this.unavailable();
  }
  async createReviewDirectoryGrant(): Promise<{
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken: string;
    manifestUrl: string;
    expiresAt: string;
  }> {
    return this.unavailable();
  }
  async signArchiveRead(): Promise<string> {
    return this.unavailable();
  }
  async health(): Promise<{ healthy: boolean; detail: string }> {
    return { healthy: false, detail: "Storage adapter is not configured" };
  }
}
