import { v7 as uuidv7 } from "uuid";
import { safeLogger } from "@video/shared/logger";
import { readSql, writeSql } from "@video/db";
import {
  rawSourceObjectKey,
  uploadAbortRequestSchema,
  uploadCompleteRequestSchema,
  uploadInitRequestSchema,
  uploadSignPartsRequestSchema,
} from "@video/shared";
import { ApiError } from "./api";
import { digestOpaqueToken } from "./tokens";
import { storagePort } from "./storage-runtime";

type UploadInitInput = ReturnType<typeof uploadInitRequestSchema.parse>;
type UploadSignInput = ReturnType<typeof uploadSignPartsRequestSchema.parse>;
type UploadCompleteInput = ReturnType<typeof uploadCompleteRequestSchema.parse>;
type UploadAbortInput = ReturnType<typeof uploadAbortRequestSchema.parse>;

type UploadTerminalState = {
  session_status: string;
  asset_status: string;
};

type UploadCompletionEvent = {
  event_count: number;
  job_id: string | null;
};

function timestampToIso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function timestampHasPassed(value: Date | string): boolean {
  return (
    (value instanceof Date ? value.getTime() : Date.parse(value)) <= Date.now()
  );
}

async function storageCall<T>(
  operation: () => Promise<T>,
  message: string,
): Promise<T> {
  try {
    return await operation();
  } catch {
    throw new ApiError(503, "DEPENDENCY_UNAVAILABLE", message);
  }
}

const allowedExtensions = new Set([
  ".mp4",
  ".mov",
  ".mkv",
  ".webm",
  ".m4v",
  ".ts",
]);
const extensionMimeTypes: Readonly<Record<string, readonly string[]>> = {
  ".mp4": ["video/mp4"],
  ".mov": ["video/quicktime"],
  ".mkv": ["video/x-matroska"],
  ".webm": ["video/webm"],
  ".m4v": ["video/mp4"],
  ".ts": ["video/mp2t"],
};

function getExtension(filename: string): string {
  const basename = filename.split(/[\\/]/).at(-1) ?? "";
  const dot = basename.lastIndexOf(".");
  const extension = dot >= 0 ? basename.slice(dot).toLowerCase() : "";
  if (!allowedExtensions.has(extension)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Unsupported video file extension",
    );
  }
  return extension;
}

function choosePartSize(byteSize: number): number {
  if (byteSize < 5 * 1024 * 1024) return byteSize;
  if (byteSize < 500 * 1024 * 1024) return 5 * 1024 * 1024;
  if (byteSize < 5 * 1024 * 1024 * 1024) return 16 * 1024 * 1024;
  return 32 * 1024 * 1024;
}

function normalizeEtag(value: string): string {
  return value.trim().replace(/^"+|"+$/g, "");
}

export async function initializeUpload(
  input: UploadInitInput,
  idempotencyKey: string | null,
) {
  if (idempotencyKey !== input.clientRequestId) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Idempotency-Key must match clientRequestId",
    );
  }
  const extension = getExtension(input.originalFilename);
  const mimeType = input.mimeType.toLowerCase();
  if (
    mimeType !== "application/octet-stream" &&
    !extensionMimeTypes[extension]?.includes(mimeType)
  ) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "File extension and MIME type do not match",
    );
  }

  const existing = await readSql<{ id: string; status: string }[]>`
    SELECT id, status FROM media_assets WHERE client_request_id = ${input.clientRequestId}::uuid LIMIT 1
  `;
  if (existing[0] !== undefined) {
    const session = await readSql<
      {
        id: string;
        expires_at: Date;
        part_size_bytes: string;
        expected_part_count: number;
      }[]
    >`
      SELECT id, expires_at, part_size_bytes, expected_part_count
      FROM upload_sessions WHERE asset_id = ${existing[0].id}::uuid AND status = 'ACTIVE'
      ORDER BY created_at DESC LIMIT 1
    `;
    if (existing[0].status !== "UPLOADING" || session[0] === undefined) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Idempotency key is already associated with a non-active upload",
      );
    }
    return {
      assetId: existing[0].id,
      uploadSessionId: session[0].id,
      expiresAt: timestampToIso(session[0].expires_at),
      partSizeBytes: Number(session[0].part_size_bytes),
      expectedPartCount: session[0].expected_part_count,
    };
  }

  const assetId = uuidv7();
  const sourceResourceId = uuidv7();
  const uploadSessionId = uuidv7();
  const objectKey = rawSourceObjectKey(assetId, extension);
  const partSizeBytes = choosePartSize(input.byteSize);
  const expectedPartCount = Math.ceil(input.byteSize / partSizeBytes);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);

  let providerUploadId: string;
  try {
    ({ uploadId: providerUploadId } = await storagePort.createMultipart({
      bucketPurpose: "SOURCE",
      objectKey,
      contentType: input.mimeType,
    }));
  } catch {
    throw new ApiError(
      503,
      "DEPENDENCY_UNAVAILABLE",
      "Object storage is unavailable",
    );
  }

  try {
    await writeSql.begin(async (tx) => {
      if (input.handoffToken !== undefined) {
        const digest = digestOpaqueToken(input.handoffToken);
        const claimed = await tx<{ id: string }[]>`
          UPDATE mobile_handoff_tickets
          SET status = 'CLAIMED', claimed_asset_id = ${assetId}::uuid
          WHERE token_digest = ${digest}
            AND status = 'ACTIVE' AND expires_at > now()
            AND claimed_asset_id IS NULL
          RETURNING id
        `;
        if (claimed.length !== 1) {
          throw new ApiError(
            409,
            "CONFLICT",
            "Handoff ticket is expired or already claimed",
          );
        }
      }

      await tx`
        INSERT INTO media_assets
          (id, client_request_id, status, original_filename, mime_type, byte_size, source_sha256)
        VALUES
          (${assetId}::uuid, ${input.clientRequestId}::uuid, 'UPLOADING',
           ${input.originalFilename.split(/[\\\\/]/).at(-1) ?? input.originalFilename},
           ${input.mimeType}, ${input.byteSize}, ${input.sourceSha256 ?? null})
      `;
      await tx`
        INSERT INTO source_resources
          (id, asset_id, source_kind, object_key, original_filename, mime_type, byte_size, sha256)
        VALUES
          (${sourceResourceId}::uuid, ${assetId}::uuid, 'VIDEO',
           ${objectKey}, ${input.originalFilename}, ${input.mimeType},
           ${input.byteSize}, ${input.sourceSha256 ?? null})
      `;
      await tx`
        INSERT INTO upload_sessions
          (id, asset_id, source_resource_id, object_key, provider_upload_id,
           status, part_size_bytes, expected_byte_size, expected_part_count, expires_at)
        VALUES
          (${uploadSessionId}::uuid, ${assetId}::uuid, ${sourceResourceId}::uuid,
           ${objectKey}, ${providerUploadId}, 'ACTIVE', ${partSizeBytes},
           ${input.byteSize}, ${expectedPartCount}, ${expiresAt.toISOString()})
      `;
    });
  } catch (error) {
    safeLogger.error("upload.initialize.persistence_failed", {
      error: error instanceof Error ? error : new Error("Unknown error"),
    });
    try {
      await storagePort.abortMultipart({
        bucketPurpose: "SOURCE",
        objectKey,
        uploadId: providerUploadId,
      });
    } catch {
      // No UploadSession exists to sweep; the bucket's 24-hour incomplete-multipart
      // lifecycle rule is the fallback for a failed compensation.
    }
    try {
      const raced = await readSql<
        {
          asset_id: string;
          upload_session_id: string;
          expires_at: Date;
          part_size_bytes: string;
          expected_part_count: number;
        }[]
      >`
        SELECT a.id AS asset_id, s.id AS upload_session_id, s.expires_at,
               s.part_size_bytes, s.expected_part_count
        FROM media_assets a
        JOIN upload_sessions s ON s.asset_id = a.id
        WHERE a.client_request_id = ${input.clientRequestId}::uuid
          AND a.status = 'UPLOADING' AND s.status = 'ACTIVE'
        ORDER BY s.created_at DESC
        LIMIT 1
      `;
      if (raced[0] !== undefined) {
        return {
          assetId: raced[0].asset_id,
          uploadSessionId: raced[0].upload_session_id,
          expiresAt: timestampToIso(raced[0].expires_at),
          partSizeBytes: Number(raced[0].part_size_bytes),
          expectedPartCount: raced[0].expected_part_count,
        };
      }
    } catch {
      // Preserve the original persistence failure when the fallback read also fails.
    }
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      409,
      "CONFLICT",
      "Upload initialization could not be committed",
    );
  }

  return {
    assetId,
    uploadSessionId,
    expiresAt: expiresAt.toISOString(),
    partSizeBytes,
    expectedPartCount,
  };
}

async function loadActiveSession(uploadSessionId: string) {
  const rows = await readSql<
    {
      id: string;
      asset_id: string;
      source_resource_id: string;
      object_key: string;
      provider_upload_id: string;
      status: string;
      part_size_bytes: string;
      expected_byte_size: string;
      expected_part_count: number;
      expires_at: Date;
      source_mime_type: string;
    }[]
  >`
    SELECT s.id, s.asset_id, s.source_resource_id, s.object_key, s.provider_upload_id,
           s.status, s.part_size_bytes, s.expected_byte_size, s.expected_part_count,
           s.expires_at, sr.mime_type AS source_mime_type
    FROM upload_sessions s
    JOIN source_resources sr ON sr.id = s.source_resource_id
    WHERE s.id = ${uploadSessionId}::uuid LIMIT 1
  `;
  const session = rows[0];
  if (session === undefined)
    throw new ApiError(404, "NOT_FOUND", "Upload session not found");
  if (session.status !== "ACTIVE" || timestampHasPassed(session.expires_at)) {
    throw new ApiError(409, "CONFLICT", "Upload session is no longer active");
  }
  return session;
}

export async function getUploadStatus(uploadSessionId: string) {
  const rows = await readSql<
    {
      id: string;
      asset_id: string;
      status: string;
      part_size_bytes: string;
      expected_byte_size: string;
      expected_part_count: number;
      expires_at: Date;
      asset_status: string;
      progress_percent: number;
    }[]
  >`
    SELECT s.id, s.asset_id, s.status, s.part_size_bytes, s.expected_byte_size,
           s.expected_part_count, s.expires_at, a.status AS asset_status,
           a.progress_percent
    FROM upload_sessions s
    JOIN media_assets a ON a.id = s.asset_id
    WHERE s.id = ${uploadSessionId}::uuid LIMIT 1
  `;
  const session = rows[0];
  if (session === undefined)
    throw new ApiError(404, "NOT_FOUND", "Upload session not found");
  return {
    uploadSessionId: session.id,
    assetId: session.asset_id,
    status: session.status,
    assetStatus: session.asset_status,
    partSizeBytes: Number(session.part_size_bytes),
    expectedByteSize: Number(session.expected_byte_size),
    expectedPartCount: session.expected_part_count,
    progressPercent: session.progress_percent,
    expiresAt: timestampToIso(session.expires_at),
  };
}

export async function signUploadParts(input: UploadSignInput) {
  const session = await loadActiveSession(input.uploadSessionId);
  if (input.partNumbers.some((part) => part > session.expected_part_count)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Part number exceeds upload session bounds",
    );
  }
  const expiresAt = new Date(Date.now() + 5 * 60_000);
  const parts = await Promise.all(
    input.partNumbers.map(async (partNumber) => ({
      partNumber,
      url: await storageCall(
        () =>
          storagePort.signUploadPart({
            bucketPurpose: "SOURCE",
            objectKey: session.object_key,
            uploadId: session.provider_upload_id,
            partNumber,
            expectedPartBytes:
              partNumber < session.expected_part_count
                ? Number(session.part_size_bytes)
                : Number(session.expected_byte_size) -
                  Number(session.part_size_bytes) *
                    (session.expected_part_count - 1),
            contentType: session.source_mime_type,
            expiresInSeconds: 300,
          }),
        "Upload part signing is unavailable",
      ),
      expectedByteSize:
        partNumber < session.expected_part_count
          ? Number(session.part_size_bytes)
          : Number(session.expected_byte_size) -
            Number(session.part_size_bytes) * (session.expected_part_count - 1),
      expiresAt: expiresAt.toISOString(),
    })),
  );
  await loadActiveSession(session.id);
  return { uploadSessionId: session.id, parts };
}

async function finalizeCompletedUpload(session: {
  id: string;
  asset_id: string;
  object_key: string;
  expected_byte_size: string;
}): Promise<{
  assetId: string;
  status: "TRANSCODING";
  jobId: string;
  alreadyCompleted?: true;
}> {
  const jobId = uuidv7();
  const finalized = await writeSql.begin(async (tx) => {
    const handoffTickets = await tx<{ id: string; status: string }[]>`
      SELECT id, status FROM mobile_handoff_tickets
      WHERE claimed_asset_id = ${session.asset_id}::uuid
      FOR UPDATE
    `;
    if (handoffTickets.length > 1) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Upload has multiple associated Handoff tickets",
      );
    }

    const current = await tx<UploadTerminalState[]>`
      SELECT s.status AS session_status, a.status AS asset_status
      FROM upload_sessions s
      JOIN media_assets a ON a.id = s.asset_id
      WHERE s.id = ${session.id}::uuid
          FOR UPDATE OF s, a
    `;
    const state = current[0];
    if (state === undefined) {
      throw new ApiError(409, "CONFLICT", "Upload state is unavailable");
    }

    if (state.session_status === "COMPLETED") {
      if (
        state.asset_status !== "TRANSCODING" ||
        handoffTickets.some((ticket) => ticket.status !== "CONSUMED")
      ) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Completed upload has inconsistent Asset or Handoff state",
        );
      }
      const events = await tx<UploadCompletionEvent[]>`
        SELECT count(*)::int AS event_count,
               min(payload->>'jobId') AS job_id
        FROM (
          SELECT payload
          FROM outbox_events
          WHERE aggregate_id = ${session.asset_id}::uuid
            AND event_type = 'START_MASTER'
            AND created_at = (
              SELECT completed_at FROM upload_sessions
              WHERE id = ${session.id}::uuid
            )
          UNION ALL
          SELECT payload
          FROM outbox_history_archive
          WHERE aggregate_id = ${session.asset_id}::uuid
            AND event_type = 'START_MASTER'
            AND original_created_at = (
              SELECT completed_at FROM upload_sessions
              WHERE id = ${session.id}::uuid
            )
        ) AS completion_events
      `;
      const persistedEvent = events[0];
      if (
        persistedEvent === undefined ||
        persistedEvent.event_count !== 1 ||
        persistedEvent.job_id === null ||
        persistedEvent.job_id.length === 0
      ) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Completed upload has no unique persisted worker event",
        );
      }
      return { jobId: persistedEvent.job_id, alreadyCompleted: true };
    }

    if (
      state.session_status !== "COMPLETING" ||
      state.asset_status !== "UPLOADING" ||
      handoffTickets.some((ticket) => ticket.status !== "CLAIMED")
    ) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Upload, Asset or Handoff state changed during completion",
      );
    }

    const completed = await tx<{ id: string }[]>`
      UPDATE upload_sessions
      SET status = 'COMPLETED', completed_at = now(), updated_at = now()
      WHERE id = ${session.id}::uuid AND status = 'COMPLETING'
      RETURNING id
    `;
    if (completed.length !== 1) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Upload session state changed during completion",
      );
    }

    const changed = await tx<{ id: string }[]>`
      UPDATE media_assets SET status = 'TRANSCODING', progress_percent = 0, updated_at = now()
      WHERE id = ${session.asset_id}::uuid AND status = 'UPLOADING'
      RETURNING id
    `;
    if (changed.length !== 1) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Asset state changed during upload completion",
      );
    }

    await tx`
      INSERT INTO outbox_events (id, aggregate_id, event_type, payload)
      VALUES (${uuidv7()}::uuid, ${session.asset_id}::uuid, 'START_MASTER',
        ${JSON.stringify({
          assetId: session.asset_id,
          jobId,
          rawKey: session.object_key,
          rawExtension: session.object_key.slice(
            session.object_key.lastIndexOf("."),
          ),
          rawFileSize: Number(session.expected_byte_size),
        })}::jsonb)
    `;
    if (handoffTickets.length === 1) {
      const consumed = await tx<{ id: string }[]>`
        UPDATE mobile_handoff_tickets SET status = 'CONSUMED'
        WHERE id = ${handoffTickets[0]!.id}::uuid AND status = 'CLAIMED'
        RETURNING id
      `;
      if (consumed.length !== 1) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Handoff ticket state changed during upload completion",
        );
      }
    }
    return { jobId, alreadyCompleted: false };
  });
  return {
    assetId: session.asset_id,
    status: "TRANSCODING",
    jobId: finalized.jobId,
    ...(finalized.alreadyCompleted ? { alreadyCompleted: true } : {}),
  };
}

export async function completeUpload(input: UploadCompleteInput) {
  const rows = await readSql<
    {
      id: string;
      asset_id: string;
      object_key: string;
      provider_upload_id: string;
      status: string;
      expected_byte_size: string;
      part_size_bytes: string;
      expected_part_count: number;
      expires_at: Date;
    }[]
  >`
    SELECT id, asset_id, object_key, provider_upload_id, status,
           expected_byte_size, part_size_bytes, expected_part_count, expires_at
    FROM upload_sessions WHERE id = ${input.uploadSessionId}::uuid LIMIT 1
  `;
  const session = rows[0];
  if (session === undefined)
    throw new ApiError(404, "NOT_FOUND", "Upload session not found");
  if (session.status === "COMPLETED") {
    return finalizeCompletedUpload(session);
  }
  if (session.status !== "ACTIVE" && session.status !== "COMPLETING") {
    throw new ApiError(
      409,
      "CONFLICT",
      "Upload session is no longer completable",
    );
  }
  if (timestampHasPassed(session.expires_at) && session.status === "ACTIVE") {
    throw new ApiError(409, "CONFLICT", "Upload session has expired");
  }

  if (session.status === "COMPLETING") {
    const existingObject = await storageCall(
      () =>
        storagePort.headObject({
          bucketPurpose: "SOURCE",
          objectKey: session.object_key,
        }),
      "Object storage is unavailable",
    );
    if (existingObject.exists) {
      if (existingObject.byteSize !== Number(session.expected_byte_size)) {
        throw new ApiError(
          503,
          "DEPENDENCY_UNAVAILABLE",
          "Completed source object failed integrity verification",
        );
      }
      return finalizeCompletedUpload(session);
    }
  }

  const submitted = [...input.parts].sort(
    (a, b) => a.partNumber - b.partNumber,
  );
  const actualParts = await storageCall(
    () =>
      storagePort.listParts({
        bucketPurpose: "SOURCE",
        objectKey: session.object_key,
        uploadId: session.provider_upload_id,
      }),
    "Object storage is unavailable",
  );
  const actual = [...actualParts].sort((a, b) => a.partNumber - b.partNumber);
  const actualBytes = actual.reduce((sum, part) => sum + part.byteSize, 0);
  const partSize = Number(session.part_size_bytes);
  const partSizesValid = actual.every(
    (part, index) =>
      part.byteSize > 0 &&
      (index === actual.length - 1
        ? part.byteSize <= partSize
        : part.byteSize === partSize),
  );
  const partNumbersValid = actual.every(
    (part, index) => part.partNumber === index + 1,
  );
  const valid =
    actual.length === session.expected_part_count &&
    partSizesValid &&
    partNumbersValid &&
    actualBytes === Number(session.expected_byte_size) &&
    submitted.length === actual.length &&
    submitted.every(
      (part, index) =>
        part.partNumber === actual[index]?.partNumber &&
        normalizeEtag(part.etag) === normalizeEtag(actual[index]?.etag ?? ""),
    );
  if (!valid) {
    throw new ApiError(
      409,
      "CONFLICT",
      "Uploaded parts do not match the expected object",
    );
  }

  if (session.status === "ACTIVE") {
    const claimed = await writeSql`
      UPDATE upload_sessions SET status = 'COMPLETING', updated_at = now()
      WHERE id = ${session.id}::uuid AND status = 'ACTIVE'
      RETURNING id
    `;
    if (claimed.length !== 1) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Upload session is being completed or aborted",
      );
    }
  }

  let head = await storageCall(
    () =>
      storagePort.headObject({
        bucketPurpose: "SOURCE",
        objectKey: session.object_key,
      }),
    "Object storage is unavailable",
  );
  if (!head.exists) {
    const completed = await storageCall(
      () =>
        storagePort.completeMultipart({
          bucketPurpose: "SOURCE",
          objectKey: session.object_key,
          uploadId: session.provider_upload_id,
          parts: actual.map((part) => ({
            partNumber: part.partNumber,
            etag: normalizeEtag(part.etag),
          })),
        }),
      "Object storage is unavailable",
    );
    if (completed.etag.trim().length === 0) {
      throw new ApiError(
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Object storage returned an invalid completion result",
      );
    }
    head = await storageCall(
      () =>
        storagePort.headObject({
          bucketPurpose: "SOURCE",
          objectKey: session.object_key,
        }),
      "Object storage is unavailable",
    );
  }
  if (!head.exists || head.byteSize !== Number(session.expected_byte_size)) {
    throw new ApiError(
      503,
      "DEPENDENCY_UNAVAILABLE",
      "Completed source object failed integrity verification",
    );
  }

  return finalizeCompletedUpload(session);
}

export async function reconcileCompletingUploads(): Promise<{
  completed: number;
  failed: number;
}> {
  const sessions = await readSql<
    {
      id: string;
      asset_id: string;
      object_key: string;
      expected_byte_size: string;
      updated_at: Date;
    }[]
  >`
    SELECT id, asset_id, object_key, expected_byte_size, updated_at
    FROM upload_sessions
    WHERE status = 'COMPLETING' AND updated_at <= now() - interval '2 minutes'
    ORDER BY updated_at
    LIMIT 100
  `;
  let completed = 0;
  let failed = 0;
  for (const session of sessions) {
    try {
      const head = await storagePort.headObject({
        bucketPurpose: "SOURCE",
        objectKey: session.object_key,
      });
      if (head.exists && head.byteSize === Number(session.expected_byte_size)) {
        await finalizeCompletedUpload(session);
        completed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  return { completed, failed };
}

export async function abortUpload(input: UploadAbortInput) {
  const rows = await readSql<
    {
      id: string;
      asset_id: string;
      object_key: string;
      provider_upload_id: string;
      status: string;
    }[]
  >`
    SELECT id, asset_id, object_key, provider_upload_id, status
    FROM upload_sessions WHERE id = ${input.uploadSessionId}::uuid LIMIT 1
  `;
  const session = rows[0];
  if (session === undefined)
    throw new ApiError(404, "NOT_FOUND", "Upload session not found");
  if (session.status === "ABORTED") {
    const consistent = await writeSql.begin(async (tx) => {
      const handoffTickets = await tx<{ id: string; status: string }[]>`
        SELECT id, status FROM mobile_handoff_tickets
        WHERE claimed_asset_id = ${session.asset_id}::uuid
        FOR UPDATE
      `;
      const current = await tx<UploadTerminalState[]>`
        SELECT s.status AS session_status, a.status AS asset_status
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        WHERE s.id = ${session.id}::uuid
          FOR UPDATE OF s, a
      `;
      return (
        current[0]?.session_status === "ABORTED" &&
        current[0]?.asset_status === "ABORTED" &&
        (handoffTickets.length === 0 ||
          (handoffTickets.length === 1 &&
            handoffTickets[0]?.status === "REVOKED"))
      );
    });
    if (!consistent) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Aborted upload has inconsistent Asset or Handoff state",
      );
    }
    return { uploadSessionId: session.id, status: "ABORTED" as const };
  }
  if (session.status === "COMPLETED" || session.status === "COMPLETING") {
    throw new ApiError(
      409,
      "CONFLICT",
      "Completed or completing uploads cannot be aborted",
    );
  }

  switch (session.status) {
    case "ACTIVE":
    case "EXPIRED": {
      const claimed = await writeSql`
        UPDATE upload_sessions SET status = 'ABORTING', updated_at = now()
        WHERE id = ${session.id}::uuid AND status = ${session.status}
        RETURNING id
      `;
      if (claimed.length !== 1) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Upload session state changed before abort",
        );
      }
      break;
    }
    case "ABORTING":
      break;
    default:
      throw new ApiError(409, "CONFLICT", "Upload session is not abortable");
  }

  try {
    await storagePort.abortMultipart({
      bucketPurpose: "SOURCE",
      objectKey: session.object_key,
      uploadId: session.provider_upload_id,
    });
  } catch {
    throw new ApiError(
      503,
      "DEPENDENCY_UNAVAILABLE",
      "Upload cleanup is pending",
    );
  }
  try {
    await writeSql.begin(async (tx) => {
      const handoffTickets = await tx<{ id: string; status: string }[]>`
        SELECT id, status FROM mobile_handoff_tickets
        WHERE claimed_asset_id = ${session.asset_id}::uuid
        FOR UPDATE
      `;
      const current = await tx<
        { session_status: string; asset_status: string }[]
      >`
        SELECT s.status AS session_status, a.status AS asset_status
        FROM upload_sessions s
        JOIN media_assets a ON a.id = s.asset_id
        WHERE s.id = ${session.id}::uuid
          FOR UPDATE OF s, a
      `;
      if (
        current[0]?.session_status === "ABORTED" &&
        current[0]?.asset_status === "ABORTED" &&
        (handoffTickets.length === 0 ||
          (handoffTickets.length === 1 &&
            handoffTickets[0]?.status === "REVOKED"))
      ) {
        return;
      }
      if (
        handoffTickets.length > 1 ||
        handoffTickets.some((ticket) => ticket.status !== "CLAIMED")
      ) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Handoff ticket state changed during upload abort",
        );
      }
      const finalizedSession = await tx<{ id: string }[]>`
        UPDATE upload_sessions
        SET status = 'ABORTED', aborted_at = now(), updated_at = now()
        WHERE id = ${session.id}::uuid AND status = 'ABORTING'
        RETURNING id
      `;
      if (finalizedSession.length !== 1) {
        const current = await tx<
          { session_status: string; asset_status: string }[]
        >`
          SELECT s.status AS session_status, a.status AS asset_status
          FROM upload_sessions s
          JOIN media_assets a ON a.id = s.asset_id
          WHERE s.id = ${session.id}::uuid
          FOR UPDATE OF s, a
        `;
        if (
          current[0]?.session_status === "ABORTED" &&
          current[0]?.asset_status === "ABORTED" &&
          (handoffTickets.length === 0 ||
            (handoffTickets.length === 1 &&
              handoffTickets[0]?.status === "REVOKED"))
        ) {
          return;
        }
        throw new ApiError(
          409,
          "CONFLICT",
          "Upload session state changed during abort",
        );
      }
      const finalizedAsset = await tx<{ id: string }[]>`
        UPDATE media_assets SET status = 'ABORTED', updated_at = now()
        WHERE id = ${session.asset_id}::uuid AND status = 'UPLOADING'
        RETURNING id
      `;
      if (finalizedAsset.length !== 1) {
        throw new ApiError(
          409,
          "CONFLICT",
          "Asset state changed during upload abort",
        );
      }
      if (handoffTickets.length === 1) {
        const revoked = await tx<{ id: string }[]>`
          UPDATE mobile_handoff_tickets SET status = 'REVOKED'
          WHERE id = ${handoffTickets[0]!.id}::uuid AND status = 'CLAIMED'
          RETURNING id
        `;
        if (revoked.length !== 1) {
          throw new ApiError(
            409,
            "CONFLICT",
            "Handoff ticket state changed during upload abort",
          );
        }
      }
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    safeLogger.error("upload.abort.persistence_failed", {
      error: error instanceof Error ? error : new Error("Unknown error"),
    });
    throw new ApiError(
      503,
      "DEPENDENCY_UNAVAILABLE",
      "Upload cleanup is pending",
    );
  }
  return { uploadSessionId: session.id, status: "ABORTED" as const };
}
