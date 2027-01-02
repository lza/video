import { afterAll, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { readSql, writeSql } from "@video/db";
import {
  configureOutboxDispatchPort,
  drainOutboxBatch,
} from "../src/server/outbox-dispatch";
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
  it("claims with a lease and fences completion", async () => {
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

  it("reclaims expired leases and fences old tokens", async () => {
    const id = uuidv7();
    const aggregateId = uuidv7();
    const expiredLeaseToken = uuidv7();
    await writeSql`
      INSERT INTO outbox_events
        (id, aggregate_id, event_type, payload, status, attempts, lease_token, lease_expires_at, next_attempt_at)
      VALUES
        (${id}::uuid, ${aggregateId}::uuid, 'TEST_EVENT', '{}'::jsonb,
         'PROCESSING', 2, ${expiredLeaseToken}::uuid,
         now() - interval '1 second', now() + interval '1 day')
    `;
    createdIds.push(id);

    const claimed = await claimOutboxBatch(1);
    const event = claimed.find((candidate) => candidate.id === id);
    expect(event).toBeDefined();
    expect(event?.attempts).toBe(3);
    expect(event?.leaseToken).not.toBe(expiredLeaseToken);

    const processing = await readSql<
      {
        status: string;
        attempts: number;
        lease_token: string | null;
        lease_expires_at: Date | string;
      }[]
    >`
      SELECT status, attempts, lease_token, lease_expires_at
      FROM outbox_events WHERE id = ${id}::uuid
    `;
    expect(processing[0]?.status).toBe("PROCESSING");
    expect(processing[0]?.attempts).toBe(3);
    expect(processing[0]?.lease_token).toBe(event?.leaseToken);
    expect(new Date(processing[0]!.lease_expires_at).getTime()).toBeGreaterThan(
      Date.now(),
    );
    expect(await completeOutboxEvent(id, expiredLeaseToken)).toBe(false);
    expect(await renewOutboxLease(id, expiredLeaseToken)).toBe(false);
    expect(await failOutboxEvent(id, expiredLeaseToken, "STALE_LEASE")).toBe(
      false,
    );
    expect(await completeOutboxEvent(id, event!.leaseToken)).toBe(true);

    const completed = await readSql<
      { status: string; lease_token: string | null }[]
    >`
      SELECT status, lease_token FROM outbox_events WHERE id = ${id}::uuid
    `;
    expect(completed[0]).toEqual({ status: "COMPLETED", lease_token: null });
  });

  it("backs off failed events and records safe error codes", async () => {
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

  it("returns no claims when pending work is not yet due", async () => {
    const id = await insertPendingEvent();
    await writeSql`
      UPDATE outbox_events
      SET next_attempt_at = now() + interval '1 day'
      WHERE id = ${id}::uuid
    `;

    const claimed = await claimOutboxBatch(1);
    expect(claimed).toEqual([]);
    const rows = await readSql<{ status: string; attempts: number }[]>`
      SELECT status, attempts FROM outbox_events WHERE id = ${id}::uuid
    `;
    expect(rows[0]).toEqual({ status: "PENDING", attempts: 0 });
  });

  it("skips claiming when the advisory lock is held", async () => {
    const id = await insertPendingEvent();
    await readSql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(900001)`;
      expect(await claimOutboxBatch(1)).toEqual([]);
    });

    const claimed = await claimOutboxBatch(1);
    const event = claimed.find((candidate) => candidate.id === id);
    expect(event).toBeDefined();
    expect(event?.attempts).toBe(1);
    expect(await completeOutboxEvent(id, event!.leaseToken)).toBe(true);
  });

  it("dispatches ready events and marks them completed", async () => {
    const id = await insertPendingEvent();
    const dispatched: string[] = [];
    configureOutboxDispatchPort({
      isReady: () => true,
      async dispatch(event) {
        dispatched.push(event.id);
      },
    });
    try {
      const result = await drainOutboxBatch(1);
      expect(result).toEqual({
        deferred: false,
        claimed: 1,
        delivered: 1,
        failed: 0,
        leaseLost: 0,
      });
      expect(dispatched).toEqual([id]);
      const rows = await readSql<{ status: string }[]>`
        SELECT status FROM outbox_events WHERE id = ${id}::uuid
      `;
      expect(rows[0]?.status).toBe("COMPLETED");
    } finally {
      configureOutboxDispatchPort({
        isReady: () => false,
        async dispatch() {
          throw new Error("Dispatch is unavailable");
        },
      });
    }
  });

  it("releases failed dispatches with a safe code", async () => {
    const id = await insertPendingEvent();
    configureOutboxDispatchPort({
      isReady: () => true,
      async dispatch() {
        throw new Error("Worker dispatch failed");
      },
    });
    try {
      const result = await drainOutboxBatch(1);
      expect(result).toEqual({
        deferred: false,
        claimed: 1,
        delivered: 0,
        failed: 1,
        leaseLost: 0,
      });
      const rows = await readSql<
        { status: string; last_error_code: string | null }[]
      >`
        SELECT status, last_error_code
        FROM outbox_events WHERE id = ${id}::uuid
      `;
      expect(rows[0]).toEqual({
        status: "PENDING",
        last_error_code: "WORKER_DISPATCH_FAILED",
      });
    } finally {
      configureOutboxDispatchPort({
        isReady: () => false,
        async dispatch() {
          throw new Error("Dispatch is unavailable");
        },
      });
    }
  });

  it("counts dispatches that lose their lease", async () => {
    const id = await insertPendingEvent();
    configureOutboxDispatchPort({
      isReady: () => true,
      async dispatch(event) {
        await writeSql`
          UPDATE outbox_events
          SET status = 'PENDING', lease_token = NULL, lease_expires_at = NULL
          WHERE id = ${event.id}::uuid
        `;
      },
    });
    try {
      const result = await drainOutboxBatch(1);
      expect(result).toEqual({
        deferred: false,
        claimed: 1,
        delivered: 0,
        failed: 0,
        leaseLost: 1,
      });
      const rows = await readSql<
        { status: string; lease_token: string | null }[]
      >`
        SELECT status, lease_token
        FROM outbox_events WHERE id = ${id}::uuid
      `;
      expect(rows[0]).toEqual({ status: "PENDING", lease_token: null });
    } finally {
      configureOutboxDispatchPort({
        isReady: () => false,
        async dispatch() {
          throw new Error("Dispatch is unavailable");
        },
      });
    }
  });

  it("counts failed dispatches that lose their lease", async () => {
    const id = await insertPendingEvent();
    configureOutboxDispatchPort({
      isReady: () => true,
      async dispatch(event) {
        await writeSql`
          UPDATE outbox_events
          SET status = 'PENDING', lease_token = NULL, lease_expires_at = NULL
          WHERE id = ${event.id}::uuid
        `;
        throw new Error("dispatch failed after lease was lost");
      },
    });
    try {
      const result = await drainOutboxBatch(1);
      expect(result).toEqual({
        deferred: false,
        claimed: 1,
        delivered: 0,
        failed: 0,
        leaseLost: 1,
      });
      const rows = await readSql<
        {
          status: string;
          lease_token: string | null;
          last_error_code: string | null;
        }[]
      >`
        SELECT status, lease_token, last_error_code
        FROM outbox_events WHERE id = ${id}::uuid
      `;
      expect(rows[0]).toEqual({
        status: "PENDING",
        lease_token: null,
        last_error_code: null,
      });
    } finally {
      configureOutboxDispatchPort({
        isReady: () => false,
        async dispatch() {
          throw new Error("Dispatch is unavailable");
        },
      });
    }
  });

  it("rolls back expired-lease reclamation when the claim transaction fails", async () => {
    const id = uuidv7();
    const aggregateId = uuidv7();
    const expiredLeaseToken = uuidv7();
    await writeSql`
      INSERT INTO outbox_events
        (id, aggregate_id, event_type, payload, status, attempts, lease_token,
         lease_expires_at, next_attempt_at)
      VALUES
        (${id}::uuid, ${aggregateId}::uuid, 'TEST_OUTBOX_ROLLBACK', '{}'::jsonb,
         'PROCESSING', 2, ${expiredLeaseToken}::uuid,
         now() - interval '1 second', now() + interval '1 day')
    `;
    createdIds.push(id);

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_outbox_claim()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.status = 'PENDING' AND NEW.status = 'PROCESSING'
          AND OLD.event_type = 'TEST_OUTBOX_ROLLBACK' THEN
          RAISE EXCEPTION 'injected Outbox claim failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_outbox_claim
      BEFORE UPDATE OF status ON outbox_events
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_outbox_claim()
    `;
    try {
      await expect(claimOutboxBatch(100)).rejects.toThrow();
      const rolledBack = await readSql<
        {
          status: string;
          attempts: number;
          lease_token: string | null;
          lease_expires_at: Date | string;
          next_attempt_at: Date | string;
        }[]
      >`
        SELECT status, attempts, lease_token, lease_expires_at, next_attempt_at
        FROM outbox_events WHERE id = ${id}::uuid
      `;
      expect(rolledBack[0]?.status).toBe("PROCESSING");
      expect(rolledBack[0]?.attempts).toBe(2);
      expect(rolledBack[0]?.lease_token).toBe(expiredLeaseToken);
      expect(new Date(rolledBack[0]!.lease_expires_at).getTime()).toBeLessThan(
        Date.now(),
      );
      expect(
        new Date(rolledBack[0]!.next_attempt_at).getTime(),
      ).toBeGreaterThan(Date.now());
    } finally {
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_outbox_claim ON outbox_events
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_outbox_claim()
      `;
    }

    const recovered = await claimOutboxBatch(100);
    const event = recovered.find((candidate) => candidate.id === id);
    expect(event).toBeDefined();
    expect(event?.attempts).toBe(3);
    expect(event?.leaseToken).not.toBe(expiredLeaseToken);
    expect(await completeOutboxEvent(id, event!.leaseToken)).toBe(true);
  });

  it("reclaims the entire claimed batch after completion persistence fails mid-batch", async () => {
    const id = uuidv7();
    const aggregateId = uuidv7();
    const laterId = uuidv7();
    const laterAggregateId = uuidv7();
    await writeSql`
      INSERT INTO outbox_events
        (id, aggregate_id, event_type, payload, created_at)
      VALUES (
        ${id}::uuid,
        ${aggregateId}::uuid,
        'TEST_OUTBOX_COMPLETION_PERSISTENCE',
        '{}'::jsonb,
        now() - interval '1 second'
      )
    `;
    await writeSql`
      INSERT INTO outbox_events
        (id, aggregate_id, event_type, payload)
      VALUES (
        ${laterId}::uuid,
        ${laterAggregateId}::uuid,
        'TEST_OUTBOX_BATCH_REMAINDER',
        '{}'::jsonb
      )
    `;
    createdIds.push(id, laterId);

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_outbox_completion()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.event_type = 'TEST_OUTBOX_COMPLETION_PERSISTENCE'
          AND NEW.status = 'COMPLETED' THEN
          RAISE EXCEPTION 'injected Outbox completion persistence failure';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_outbox_completion
      BEFORE UPDATE OF status ON outbox_events
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_outbox_completion()
    `;

    const dispatched: string[] = [];
    configureOutboxDispatchPort({
      isReady: () => true,
      async dispatch(event) {
        dispatched.push(event.id);
      },
    });
    try {
      await expect(drainOutboxBatch(2)).rejects.toThrow();
      expect(dispatched).toEqual([id]);
      const retained = await readSql<
        {
          id: string;
          status: string;
          attempts: number;
          lease_token: string | null;
          lease_expires_at: Date | string;
        }[]
      >`
        SELECT id, status, attempts, lease_token, lease_expires_at
        FROM outbox_events
        WHERE id IN (${id}::uuid, ${laterId}::uuid)
        ORDER BY created_at
      `;
      expect(retained).toHaveLength(2);
      for (const row of retained) {
        expect(row.status).toBe("PROCESSING");
        expect(row.attempts).toBe(1);
        expect(row.lease_token).not.toBeNull();
        expect(new Date(row.lease_expires_at).getTime()).toBeGreaterThan(
          Date.now(),
        );
      }
      expect(retained[0]?.id).toBe(id);
      expect(retained[1]?.id).toBe(laterId);
    } finally {
      configureOutboxDispatchPort({
        isReady: () => false,
        async dispatch() {
          throw new Error("Dispatch is unavailable");
        },
      });
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_outbox_completion ON outbox_events
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_outbox_completion()
      `;
    }

    await writeSql`
      UPDATE outbox_events
      SET lease_expires_at = now() - interval '1 second'
      WHERE id IN (${id}::uuid, ${laterId}::uuid)
    `;
    const recoveredDispatches: string[] = [];
    configureOutboxDispatchPort({
      isReady: () => true,
      async dispatch(event) {
        recoveredDispatches.push(event.id);
      },
    });
    try {
      const recovered = await drainOutboxBatch(2);
      expect(recovered).toMatchObject({
        deferred: false,
        claimed: 2,
        delivered: 2,
        failed: 0,
        leaseLost: 0,
      });
      expect(recoveredDispatches).toEqual([id, laterId]);
    } finally {
      configureOutboxDispatchPort({
        isReady: () => false,
        async dispatch() {
          throw new Error("Dispatch is unavailable");
        },
      });
    }

    const completed = await readSql<
      { id: string; status: string; attempts: number }[]
    >`
      SELECT id, status, attempts FROM outbox_events
      WHERE id IN (${id}::uuid, ${laterId}::uuid)
      ORDER BY created_at
    `;
    expect(completed).toEqual([
      { id, status: "COMPLETED", attempts: 2 },
      { id: laterId, status: "COMPLETED", attempts: 2 },
    ]);
  });

  it("retains the lease when failed dispatch persistence cannot be recorded", async () => {
    const id = uuidv7();
    const aggregateId = uuidv7();
    await writeSql`
      INSERT INTO outbox_events (id, aggregate_id, event_type, payload)
      VALUES (
        ${id}::uuid,
        ${aggregateId}::uuid,
        'TEST_OUTBOX_FAILURE_PERSISTENCE',
        '{}'::jsonb
      )
    `;
    createdIds.push(id);

    await writeSql`
      CREATE OR REPLACE FUNCTION public.test_reject_outbox_failure_persistence()
      RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN
        IF OLD.event_type = 'TEST_OUTBOX_FAILURE_PERSISTENCE'
          AND NEW.status = 'PENDING' THEN
          RAISE EXCEPTION 'injected Outbox failure persistence error';
        END IF;
        RETURN NEW;
      END;
      $test$
    `;
    await writeSql`
      CREATE TRIGGER test_reject_outbox_failure_persistence
      BEFORE UPDATE OF status ON outbox_events
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_outbox_failure_persistence()
    `;

    configureOutboxDispatchPort({
      isReady: () => true,
      async dispatch(event) {
        if (event.id === id) {
          throw new Error("injected worker dispatch failure");
        }
      },
    });
    try {
      await expect(drainOutboxBatch(100)).rejects.toThrow();
      const retained = await readSql<
        {
          status: string;
          attempts: number;
          lease_token: string | null;
          lease_expires_at: Date | string;
        }[]
      >`
        SELECT status, attempts, lease_token, lease_expires_at
        FROM outbox_events WHERE id = ${id}::uuid
      `;
      expect(retained[0]?.status).toBe("PROCESSING");
      expect(retained[0]?.attempts).toBe(1);
      expect(retained[0]?.lease_token).not.toBeNull();
      expect(new Date(retained[0]!.lease_expires_at).getTime()).toBeGreaterThan(
        Date.now(),
      );
    } finally {
      configureOutboxDispatchPort({
        isReady: () => false,
        async dispatch() {
          throw new Error("Dispatch is unavailable");
        },
      });
      await writeSql`
        DROP TRIGGER IF EXISTS test_reject_outbox_failure_persistence
        ON outbox_events
      `;
      await writeSql`
        DROP FUNCTION IF EXISTS public.test_reject_outbox_failure_persistence()
      `;
    }

    await writeSql`
      UPDATE outbox_events
      SET lease_expires_at = now() - interval '1 second'
      WHERE id = ${id}::uuid
    `;
    const recovered = await claimOutboxBatch(100);
    const event = recovered.find((candidate) => candidate.id === id);
    expect(event).toBeDefined();
    expect(event?.attempts).toBe(2);
    expect(await completeOutboxEvent(id, event!.leaseToken)).toBe(true);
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
    await writeSql`
      DELETE FROM outbox_events WHERE id = ANY(${createdIds}::uuid[])
    `;
  }
});
