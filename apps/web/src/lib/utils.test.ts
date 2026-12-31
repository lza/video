import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("merges conflicting Tailwind utility classes", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("preserves unrelated classes", () => {
    expect(cn("text-sm", "font-medium")).toBe("text-sm font-medium");
  });
});
