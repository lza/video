import { afterAll, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { readSql, writeSql } from "@video/db";
import {
  claimOutboxBatch,
  completeOutboxEvent,
  failOutboxEvent,
  renewOutboxLease,
} from "../src/server/outbox";

if (process.env["DATABASE_POOL_URL"] === undefined) {
  throw new Error("DATABASE_POOL_URL is required for Outbox integration tests");
}

const createdIds: string[] = [];

async function insertPendingEvent() {
  const id = uuidv7();
  const aggregateId = uuidv7();
  await writeSql`
    INSERT INTO outbox_events (id, aggregate_id, event_type, payload)
    VALUES (${id}::uuid, ${aggregateId}::uuid, 'TEST_EVENT', '{"test":true}'::jsonb)
  `;
  createdIds.push(id);
  return id;
}

describe("WP-04 Outbox lease integration", () => {
  it("claims events with a lease and enforces fencing on completion", async () => {
    const id = await insertPendingEvent();
    const events = await claimOutboxBatch(100);
    const event = events.find((candidate) => candidate.id === id);
    expect(event).toBeDefined();
    expect(event?.attempts).toBe(1);
    expect(await completeOutboxEvent(id, uuidv7())).toBe(false);
    expect(await renewOutboxLease(id, event!.leaseToken)).toBe(true);
    expect(await completeOutboxEvent(id, event!.leaseToken)).toBe(true);
    expect(await completeOutboxEvent(id, event!.leaseToken)).toBe(false);

    const rows = await readSql<{ status: string }[]>`
      SELECT status FROM outbox_events WHERE id = ${id}::uuid
    `;
    expect(rows[0]?.status).toBe("COMPLETED");
  });

  it("releases a failed event with a backoff and records a safe error code", async () => {
    const id = await insertPendingEvent();
    const events = await claimOutboxBatch(100);
    const event = events.find((candidate) => candidate.id === id);
    expect(event).toBeDefined();
    expect(await failOutboxEvent(id, uuidv7(), "TEST_FAILURE")).toBe(false);
    expect(await failOutboxEvent(id, event!.leaseToken, "TEST_FAILURE")).toBe(
      true,
    );

    const rows = await readSql<
      {
        status: string;
        attempts: number;
        last_error_code: string | null;
        next_attempt_at: Date | string;
      }[]
    >`
      SELECT status, attempts, last_error_code, next_attempt_at
      FROM outbox_events WHERE id = ${id}::uuid
    `;
    expect(rows[0]?.status).toBe("PENDING");
    expect(rows[0]?.attempts).toBe(1);
    expect(rows[0]?.last_error_code).toBe("TEST_FAILURE");
    expect(new Date(rows[0]!.next_attempt_at).getTime()).toBeGreaterThan(
      Date.now(),
    );
  });

  it("moves an exhausted event to terminal FAILED state", async () => {
    const id = uuidv7();
    const aggregateId = uuidv7();
    const leaseToken = uuidv7();
    await writeSql`
      INSERT INTO outbox_events
        (id, aggregate_id, event_type, payload, status, attempts, lease_token, lease_expires_at)
      VALUES
        (${id}::uuid, ${aggregateId}::uuid, 'TEST_EVENT', '{"test":true}'::jsonb,
         'PROCESSING', 8, ${leaseToken}::uuid, now() + interval '1 minute')
    `;
    createdIds.push(id);
    expect(await failOutboxEvent(id, leaseToken, "MAX_ATTEMPTS")).toBe(true);
    const rows = await readSql<
      { status: string; lease_token: string | null }[]
    >`
      SELECT status, lease_token FROM outbox_events WHERE id = ${id}::uuid
    `;
    expect(rows[0]?.status).toBe("FAILED");
    expect(rows[0]?.lease_token).toBeNull();
  });
});

afterAll(async () => {
  if (createdIds.length > 0) {
    await writeSql`DELETE FROM outbox_events WHERE id = ANY(${createdIds}::uuid[])`;
  }
});
