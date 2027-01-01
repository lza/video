import { describe, expect, it } from "vitest";
import { drainOutboxBatch } from "./outbox-dispatch";

describe("Outbox dispatch runtime boundary", () => {
  it("does not claim pending events before the worker adapter is available", async () => {
    await expect(drainOutboxBatch()).resolves.toEqual({
      deferred: true,
      claimed: 0,
      delivered: 0,
      failed: 0,
      leaseLost: 0,
    });
  });
});
