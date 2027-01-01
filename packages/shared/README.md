# @video/shared

Cross-workspace contracts and runtime primitives shared by the web application and transcoder workers.

## Import boundaries

- `@video/shared/contracts` — browser-safe Zod DTOs, enum values, worker payload schemas, UUIDv7 and decimal contracts.
- `@video/shared/paths` — browser-safe, traversal-resistant S3 object-key builders.
- `@video/shared/server/env` — server-side fail-fast environment validation.
- `@video/shared/server/crypto` — AES-256-GCM envelope encryption with up to three active master-key versions (`v1` / `v2` / `v3`).
- `@video/shared/server/logger` — structured JSON logging with credential and signed-URL redaction.
- `@video/shared/server/telemetry` — OpenTelemetry OTLP/HTTP initialization and W3C traceparent propagation.

The package root exports only browser-safe contracts and path helpers. Server modules are intentionally exposed through explicit `server/*` subpaths and must never be imported into browser components.

Operational logging and distributed tracing are not business audit records. Business audit functionality remains deferred until user-system integration.
