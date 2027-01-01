import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/**/*.test.ts", "scripts/**/*.test.mjs", "packages/shared/src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["apps/web/src/lib/utils.ts", "scripts/runtime-versions.mjs", "packages/shared/src/**/*.ts"],
      exclude: ["**/*.test.ts"],
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        statements: 100,
      },
    },
  },
});
