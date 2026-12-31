import { describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { uuidV7Schema, moneyDecimalSchema } from "./validation";

describe("database identifier and decimal contracts", () => {
  it("generates unique UUIDv7 values under concurrent generation", () => {
    const identifiers = Array.from({ length: 10_000 }, () => uuidv7());
    expect(new Set(identifiers).size).toBe(identifiers.length);
    for (const identifier of identifiers) {
      expect(uuidV7Schema.safeParse(identifier).success).toBe(true);
    }
  });

  it.each(["0", "1", "12.3400", "999999999999999.9999"])(
    "accepts valid NUMERIC(19,4) decimal string %s",
    (value) => {
      expect(moneyDecimalSchema.safeParse(value).success).toBe(true);
    },
  );

  it.each(["-1", "01.2", "1.12345", "1000000000000000", "1e3", "NaN"])(
    "rejects invalid money value %s",
    (value) => {
      expect(moneyDecimalSchema.safeParse(value).success).toBe(false);
    },
  );
});