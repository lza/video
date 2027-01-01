# @video/shared

Cross-workspace contracts and security/runtime primitives shared by the Next.js application and transcoder worker.

## Public modules

- `env`: strict Zod parsing for the documented process configuration. Static S3 credentials are optional as a pair; omitting both allows the AWS SDK default credential provider chain to resolve workload identity (for example, an attached IAM role). Parsing is local and never makes cloud calls.
- `contracts`: stable API DTO, upload, QoE, and worker-message schemas. DTOs intentionally exclude storage object keys, storage credentials, permanent signed URLs, and encrypted ClearKey material.
- `paths`: validated object-key builders for SOURCE, REVIEW, ARCHIVE, PUBLIC, VISUAL, and temporary resources.
- `crypto`: versioned AES-256-GCM envelopes using `vN:ivHex:tagHex:ciphertextHex`; up to three distinct 32-byte keys may be active concurrently.
- `logger`: structured JSON logging with recursive sensitive-field and signed-URL redaction.
- `telemetry`: W3C traceparent validation, creation, and child-span propagation helpers.

## Security invariants

- Never log raw key material, authorization credentials, tickets, ClearKey values, or signed URL signatures.
- The crypto module receives key bytes explicitly; it does not persist keys or read process environment at import time.
- Environment parsing is an explicit function call. Importing the package does not fail before an application chooses to parse its runtime environment.
- S3 static credentials must be both present or both absent. When absent, the storage adapter must use the AWS SDK default credential provider chain. The shared package does not assert that a cloud role exists or has permissions.
- API DTO resource URLs are request-scoped output values; object keys remain server-side storage identifiers.
- Object-key builders reject path traversal and unsafe segments.

## Verification

`pnpm --filter @video/shared test` runs the shared package unit tests with 100% statement, branch, function, and line coverage thresholds. The root CI invokes this gate independently from database and application tests.


## Import boundaries

The package root `@video/shared` exports only browser-safe contracts and object-key helpers. Node-only runtime modules must be imported through their explicit subpaths: `@video/shared/env`, `@video/shared/crypto`, `@video/shared/logger`, and `@video/shared/telemetry`. Do not import these subpaths from client components.
