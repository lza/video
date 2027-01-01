import { safeLogger } from "@video/shared/logger";
import {
  claimOutboxBatch,
  completeOutboxEvent,
  failOutboxEvent,
  type ClaimedOutboxEvent,
} from "./outbox";

export interface OutboxDispatchPort {
  isReady(): boolean;
  dispatch(event: ClaimedOutboxEvent): Promise<void>;
}

class UnavailableOutboxDispatchPort implements OutboxDispatchPort {
  isReady(): boolean {
    return false;
  }

  async dispatch(): Promise<void> {
    throw new Error(
      "Worker dispatch adapter is not configured; implemented in WP-07",
    );
  }
}

let dispatchPort: OutboxDispatchPort = new UnavailableOutboxDispatchPort();

export function configureOutboxDispatchPort(port: OutboxDispatchPort): void {
  dispatchPort = port;
}

export interface OutboxDrainResult {
  readonly deferred: boolean;
  readonly claimed: number;
  readonly delivered: number;
  readonly failed: number;
  readonly leaseLost: number;
}

export async function drainOutboxBatch(limit = 20): Promise<OutboxDrainResult> {
  if (!dispatchPort.isReady()) {
    return {
      deferred: true,
      claimed: 0,
      delivered: 0,
      failed: 0,
      leaseLost: 0,
    };
  }

  const events = await claimOutboxBatch(limit);
  let delivered = 0;
  let failed = 0;
  let leaseLost = 0;
  for (const event of events) {
    try {
      await dispatchPort.dispatch(event);
    } catch (error) {
      if (
        await failOutboxEvent(
          event.id,
          event.leaseToken,
          "WORKER_DISPATCH_FAILED",
        )
      ) {
        failed += 1;
      } else {
        leaseLost += 1;
      }
      safeLogger.warn("outbox.dispatch.failed", {
        eventId: event.id,
        eventType: event.eventType,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      continue;
    }

    if (await completeOutboxEvent(event.id, event.leaseToken)) {
      delivered += 1;
    } else {
      leaseLost += 1;
    }
  }
  return {
    deferred: false,
    claimed: events.length,
    delivered,
    failed,
    leaseLost,
  };
}
