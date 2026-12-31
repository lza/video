import { execFileSync } from "node:child_process";
import process from "node:process";
import {
  EXPECTED_NODE_VERSION,
  EXPECTED_PNPM_VERSION,
  validateRuntime,
} from "./runtime-versions.mjs";

const pnpmVersion = execFileSync("pnpm", ["--version"], {
  encoding: "utf8",
}).trim();

const failures = validateRuntime(process.version, pnpmVersion);

if (failures.length > 0) {
  for (const failure of failures) {
    process.stderr.write(`ERROR: ${failure}\n`);
  }

  process.exitCode = 1;
} else {
  process.stdout.write(
    `Runtime verified: Node.js ${EXPECTED_NODE_VERSION}, pnpm ${EXPECTED_PNPM_VERSION}.\n`,
  );
}
