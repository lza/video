export const EXPECTED_NODE_VERSION = "v26.15.0";
export const EXPECTED_PNPM_VERSION = "12.31.0";

export function validateRuntime(nodeVersion, pnpmVersion) {
  const failures = [];

  if (nodeVersion !== EXPECTED_NODE_VERSION) {
    failures.push(
      `Node.js must be ${EXPECTED_NODE_VERSION}; received ${nodeVersion}.`,
    );
  }

  if (pnpmVersion !== EXPECTED_PNPM_VERSION) {
    failures.push(
      `pnpm must be ${EXPECTED_PNPM_VERSION}; received ${pnpmVersion}.`,
    );
  }

  return failures;
}
