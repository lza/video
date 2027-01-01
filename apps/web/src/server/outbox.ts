import { v7 as uuidv7 } from "uuid";
import { writeSql } from "@video/db";

export interface ClaimedOutboxEvent {
  readonly id: string;
  readonly aggregateId: string;
  readonly eventType: string;
  readonly payload: Record<string, unknown>;
  readonly leaseToken: string;
  readonly attempts: number;
}

const MAX_ATTEMPTS = 8;
const LEASE_MS = 120_000;

export async function claimOutboxBatch(
  limit = 20,
): Promise<readonly ClaimedOutboxEvent[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const leaseToken = uuidv7();
  return writeSql.begin(async (tx) => {
    const lock = await tx<
      { acquired: boolean }[]
    >`SELECT pg_try_advisory_xact_lock(900001) AS acquired`;
    if (lock[0]?.acquired !== true) return [];

    await tx`UPDATE outbox_events
      SET status = 'PENDING', lease_token = NULL, lease_expires_at = NULL,
          next_attempt_at = now()
      WHERE status = 'PROCESSING' AND lease_expires_at <= now()`;

    const selected = await tx<
      {
        id: string;
        aggregate_id: string;
        event_type: string;
        payload: Record<string, unknown>;
        attempts: number;
      }[]
    >`
      SELECT id, aggregate_id, event_type, payload, attempts
      FROM outbox_events
      WHERE status = 'PENDING' AND next_attempt_at <= now()
      ORDER BY next_attempt_at, created_at
      LIMIT ${safeLimit}
      FOR UPDATE SKIP LOCKED
    `;
    if (selected.length === 0) return [];

    const ids = selected.map((event) => event.id);
    await tx`UPDATE outbox_events
      SET status = 'PROCESSING',
          attempts = attempts + 1,
          lease_token = ${leaseToken}::uuid,
          lease_expires_at = now() + (${LEASE_MS}::text || ' milliseconds')::interval
      WHERE id = ANY(${ids}::uuid[])`;

    return selected.map((event) => ({
      id: event.id,
      aggregateId: event.aggregate_id,
      eventType: event.event_type,
      payload: event.payload,
      leaseToken,
      attempts: event.attempts + 1,
    }));
  });
}

export async function completeOutboxEvent(
  eventId: string,
  leaseToken: string,
): Promise<boolean> {
  const rows = await writeSql`UPDATE outbox_events
    SET status = 'COMPLETED', processed_at = now(),
        lease_token = NULL, lease_expires_at = NULL
    WHERE id = ${eventId}::uuid AND status = 'PROCESSING'
      AND lease_token = ${leaseToken}::uuid
    RETURNING id`;
  return rows.length === 1;
}

export async function failOutboxEvent(
  eventId: string,
  leaseToken: string,
  errorCode: string,
): Promise<boolean> {
  const rows = await writeSql`UPDATE outbox_events
    SET status = CASE WHEN attempts >= ${MAX_ATTEMPTS} THEN 'FAILED'::outbox_status ELSE 'PENDING'::outbox_status END,
        next_attempt_at = CASE WHEN attempts >= ${MAX_ATTEMPTS} THEN next_attempt_at ELSE
          now() + ((LEAST(900000, 5000 * power(2, GREATEST(0, attempts - 1))) *
            (0.8 + random() * 0.4))::text || ' milliseconds')::interval END,
        last_error_code = ${errorCode.slice(0, 128)},
        last_error_at = now(),
        lease_token = NULL, lease_expires_at = NULL
    WHERE id = ${eventId}::uuid AND status = 'PROCESSING'
      AND lease_token = ${leaseToken}::uuid
    RETURNING id`;
  return rows.length === 1;
}


export async function renewOutboxLease(
  eventId: string,
  leaseToken: string,
): Promise<boolean> {
  const rows = await writeSql`UPDATE outbox_events
    SET lease_expires_at = now() + (${LEASE_MS}::text || ' milliseconds')::interval
    WHERE id = ${eventId}::uuid AND status = 'PROCESSING'
      AND lease_token = ${leaseToken}::uuid
    RETURNING id`;
  return rows.length === 1;
}
