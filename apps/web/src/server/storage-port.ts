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
    readonly parts: readonly { readonly partNumber: number; readonly etag: string }[];
  }): Promise<{ readonly etag: string }>;
  abortMultipart(input: {
    readonly bucketPurpose: "SOURCE";
    readonly objectKey: string;
    readonly uploadId: string;
  }): Promise<void>;
  signPrivateRead(input: {
    readonly bucketPurpose: "REVIEW" | "ARCHIVE";
    readonly objectKey: string;
    readonly expiresInSeconds: 30;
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
  async signPrivateRead(): Promise<string> {
    return this.unavailable();
  }
  async health(): Promise<{ healthy: boolean; detail: string }> {
    return { healthy: false, detail: "Storage adapter is not configured" };
  }
}
