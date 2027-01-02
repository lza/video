# WP-04 Manifest — 后端 API 与业务状态控制面

**状态：进行中 / 不可合并**
**仓库：** `lza/video`
**分支：** `feat/wp04-control-plane`
**PR：** #17 — Open / Draft
**本次源码验收基线 HEAD：** `88825d975374daaa57965ec7179ccebc36d74cfd`
**文档同步：** 已同步至分支 HEAD `381e1d15cc661549caac2743dca169fd46d28313`
**最新源码 Shared CI：** Run `53307138820`（source/test head `88825d975374daaa57965ec7179ccebc36d74cfd`）全部通过；最新架构/台账文档同步 CI Run `53307683473` 亦全部通过。

## 目标与范围

交付视频系统的后端 REST API、Route Handler、Service、Asset/Ticket/UploadSession 状态控制、PostgreSQL 事务、Outbox、Sweeper、健康探针及其可重复的 API/DB 集成测试。StoragePort 作为注入边界，不在 WP-04 实现真实云存储适配器。

## 明确排除

- 用户 3A 集成。
- API 用户身份认证、授权、角色/权限与业务审计；统一延期到未来 3A 接入。
- 真实 S3/COS adapter、IAM、CORS、双桶配置和对象存储 Lifecycle 实际部署（WP-05）。
- Uppy/浏览器真实上传 E2E（WP-06）。
- 媒体探测、转码、封装等媒体处理故障注入（WP-07）。

## 当前验证证据

| 验证面 | 当前证据 |
|---|---|
| API Route Handler | 23/23 路由均有直接 integration-test 入口 |
| Web API / Upload PostgreSQL integration | 102/102 tests，11 files（Run 53307138820） |
| Shared contracts | 48/48 tests |
| DB unit | 17/17 tests |
| DB integration | 4/4 tests |
| Unit tests / coverage | 19/19 tests；Statements / branches / functions / lines 均 100% |
| Shared CI | Source/test Run `53307138820` success；previous docs-sync Run `53306845165` success |

已覆盖的增量证据包括：Sweeper 过期资源清理与恢复、Outbox lease reclamation / stale-token fencing / dispatch retry、health probe degraded behavior、Handoff 生命周期与 claim、upload initialization DB failure compensation、upload abort finalization DB failure 映射 503、concurrent upload finalizer 复用已持久化 jobId、ACTIVE→COMPLETING 原子 claim 竞争、对象大小/ETag/HEAD 完整性失败与重试。

## 关闭 WP-04 前的验收清单

- [x] 23/23 Route Handler 具备直接 integration 入口。
- [x] Shared CI 的 format、lint、typecheck、migration/baseline、PostgreSQL、security audit、license、coverage 与 Next.js build 门禁通过。
- [x] 已建立 Web API/upload、Shared、DB unit、DB integration 的当前测试基线。
- [ ] 完成源码逐分支核对：每个 API/Service/DB 状态迁移、补偿、并发和恢复分支都映射到明确测试；对真实数据库分支断言最终业务状态。
- [ ] 将 GAP-019 中剩余 WP-04 DB branch gaps 全部关闭，并以同一完整工作包提交、PR Shared CI 验证。
- [ ] 完成最终验收复核后才允许关闭 WP-04、将 PR #17 从 Draft 转为可合并状态；不得提前启动 WP-05。

## 跨工作包依赖

- WP-05 必须在私有对象存储桶上实际配置并验证 24 小时 incomplete multipart Lifecycle 兜底。初始化持久化失败且 AbortMultipart 补偿也失败时，不存在 UploadSession 可供 Sweeper 发现，因此不能把该兜底误称为 Sweeper 行为。
- WP-06 / WP-07 的真实浏览器与媒体故障注入按各自工作包验收，不计入 WP-04 已完成证据。

**GAP-019 当前状态：部分完成，保持开放。PR #17 保持 Open / Draft，不合并。**


## 2027-01-01 — Finalizer / Handoff / Sweeper rollback increment — verified

- Added a real PostgreSQL branch test proving that a COMPLETING UploadSession cannot finalize when its Asset is already outside UPLOADING; the transaction rolls back and emits no START_MASTER event. The finalizer now rejects this inconsistent state instead of accepting TRANSCODING and inserting a second worker event.
- Added a real PostgreSQL Handoff completion test: ACTIVE → CLAIMED at upload initialization → CONSUMED in the same finalization transaction, with COMPLETED UploadSession, TRANSCODING Asset and exactly one START_MASTER event.
- Added a real PostgreSQL Sweeper failure-injection test using a temporary trigger: Provider abort succeeds, the final database transaction is rejected, UploadSession remains ABORTING and Asset remains UPLOADING; after removing the trigger, a later Sweeper run completes cleanup.
- Shared CI run `53133877703` for head `b86aee8827d050c9209b742006f6cdf7b22d4161` passed every quality gate. Web PostgreSQL/API integration: 51/51 tests across 10 files (control-plane 19, uploads 12, review-playback 5, outbox 9, and five isolated DB-failure/SSE suites with one test each); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all at 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, vulnerability audit, license inventory and Next.js build all passed.
- This verifies the listed branch scenarios only; it does not close the full source-to-test reconciliation. GAP-019 remains open; PR #17 remains Open / Draft; WP-05 is not started.


## 2027-01-01 — Handoff claim and Outbox transaction rollback — verified

- Added a real PostgreSQL upload-initialization failure after the Handoff ticket is claimed but before Asset insertion. The transaction rolls back the ticket to ACTIVE with no claimed asset, creates no Asset or UploadSession, and compensates the already-created provider multipart upload.
- Added a real PostgreSQL Outbox claim failure after expired-lease reclamation has begun. A temporary trigger rejects the PENDING → PROCESSING claim update; the transaction rolls back the earlier PROCESSING → PENDING reclaim, preserving the expired lease token, attempt count and original next-attempt timestamp. Removing the trigger allows a later claim to reclaim and process the event.
- Shared CI run `53134702372` for head `6aca3448ab7b75850ecf2e35164bfab0c3b1284c` passed all quality gates. Web PostgreSQL/API integration: 53/53 tests across 10 files (control-plane 19, uploads 13, review-playback 5, outbox 10, plus six one-test failure-boundary suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Format, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build all passed.
- These transaction-boundary scenarios add evidence but do not close GAP-019. PR #17 remains Open / Draft; WP-05 is not started.


## 2027-01-01 — Outbox completion persistence failure — verified

- Refactored `drainOutboxBatch` so the worker dispatch try/catch covers only the external dispatch operation. A successful dispatch followed by a failed `completeOutboxEvent` persistence update now propagates the database failure and leaves the event PROCESSING under its current lease; it is no longer misclassified as a worker dispatch failure or immediately reset to PENDING.
- Added PostgreSQL failure injection proving the external dispatch happened, the COMPLETED update failed, and the row retained PROCESSING / attempts=1 / active lease. After lease expiry, a subsequent claim obtains a new token, increments attempts to 2 and can complete the event.
- Shared CI run `53135046443` for head `9f5101d05de2ea33d39c7541a627a7d67bae145f` passed all quality gates. Web PostgreSQL/API integration: 54/54 tests across 10 files (control-plane 19, uploads 13, outbox 11, review-playback 5, plus six one-test failure-boundary suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Format, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build all passed.
- GAP-019 remains open pending full source-to-test reconciliation; PR #17 remains Open / Draft and WP-05 remains blocked.


## 2027-01-01 — Finalizer Outbox insertion rollback — verified

- Added a real PostgreSQL failure-injection test rejecting the `START_MASTER` Outbox insert after Finalizer has updated UploadSession and Asset inside the same transaction. The request returns the generic internal-error envelope; the transaction rolls back to UploadSession COMPLETING, Asset UPLOADING and Handoff CLAIMED, with zero START_MASTER events.
- After removing the trigger, retry observes the completed source object and finalizes successfully: UploadSession COMPLETED, Asset TRANSCODING, Handoff CONSUMED and exactly one START_MASTER event.
- Shared CI run `53135401531` for head `dc711cd1fbb782ac0229eaea6b5fe9a338b58eb4` passed every quality gate. Web PostgreSQL/API integration: 55/55 tests across 10 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build all passed.
- GAP-019 remains open pending complete source-to-test reconciliation; PR #17 remains Open / Draft; WP-05 remains blocked.


## 2027-01-01 — Sweeper provider-success / DB-rollback / Handoff-revoke boundary — verified

- Strengthened the existing PostgreSQL Sweeper finalization rollback test to create a real claimed Handoff ticket and record provider multipart abort calls. With a trigger rejecting UploadSession ABORTING → ABORTED, the Sweeper successfully aborts the provider multipart upload but its final DB transaction rolls back: UploadSession remains ABORTING, Asset remains UPLOADING, and the Handoff remains CLAIMED with its claimed Asset reference intact. The test explicitly asserts that the provider abort succeeded before the DB failure.
- After removing the trigger and making the ABORTING row eligible for retry, a subsequent Sweeper run finishes the DB state transition atomically: UploadSession ABORTED, Asset ABORTED, Handoff REVOKED, and claimed_asset_id retained for the terminal ticket record.
- Shared CI run 53136331965 for head 34dba92f6a0908bae1c3034338ec5985d45cf031 passed all quality gates, including PostgreSQL integration and Web API/upload integration. The Web API/upload suite remains 55/55 across 10 files; control-plane remains 19 tests because this strengthens an existing scenario rather than adding a new test case. GAP-019 remains open pending full source-to-test branch reconciliation. PR #17 remains Open / Draft; WP-05 is not started.


## 2027-01-01 — Manual abort provider-success / DB-rollback / retry — verified

- Added a PostgreSQL failure-injection test for the user-triggered upload abort path. The provider multipart abort succeeds, then a trigger rejects the final UploadSession ABORTING → ABORTED update. The endpoint returns 503 and the transaction rollback preserves UploadSession ABORTING, Asset UPLOADING, and Handoff CLAIMED with its claimed Asset reference.
- After removing the trigger, retrying the same abort succeeds. Final DB assertions verify UploadSession ABORTED, Asset ABORTED and Handoff REVOKED; provider abort remains idempotently successful.
- Shared CI run 53137591222 for head d901025bb3d38d62fa8545854993d8f0b81c13b7 passed every quality gate. Web PostgreSQL/API integration is now 56/56 across 10 files (control-plane 19, uploads 15, outbox 11, review/playback 5, plus six isolated one-test failure-boundary suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build passed.
- GAP-019 remains open pending full source-to-test branch reconciliation; PR #17 remains Open / Draft; WP-05 remains blocked.


## 2027-01-01 — Upload initialization late-write rollback — verified

- Strengthened the Handoff claim rollback integration test: failure injection now rejects the UploadSession INSERT, after the transaction has already claimed the Handoff ticket and inserted the Asset and SourceResource. The real PostgreSQL assertions verify that the transaction removes the Asset, SourceResource and UploadSession rows and restores the Handoff ticket to ACTIVE with no claimed Asset.
- The test also verifies provider multipart compensation succeeds after the database transaction rolls back. This now proves rollback across the full initialization write sequence rather than failing before the Asset insert.
- CI run 53138267420 for head e2a8dbf6e5540c28baef3176da6b1613f61d240d passed all quality gates. Web API/upload integration remains 56/56 across 10 files; the existing test was strengthened without increasing the test count. GAP-019 remains open for complete source-to-test branch reconciliation; PR #17 remains Open / Draft; WP-05 remains blocked.


## 2027-01-01 — Failed initialization compensation / Lifecycle fallback — verified

- Added a PostgreSQL failure-injection case where UploadSession persistence fails after Handoff claim, Asset insert and SourceResource insert, and the external provider multipart abort also fails. The API returns the expected conflict; the DB transaction still rolls back completely (Handoff ACTIVE, no Asset/SourceResource/UploadSession rows), while the provider multipart upload remains incomplete and un-aborted.
- This verifies the code's compensation-failure branch and proves no database orphan remains. It does not verify a real bucket Lifecycle rule; the required 24-hour incomplete-multipart cleanup remains WP-05 infrastructure acceptance.
- CI run 53138853702 for head 82643bee9f1913d9e7b5461f67ea11cf3175a157 passed all quality gates. Web API/upload PostgreSQL integration is now 57/57 across 10 files; uploads.integration.ts is 16/16. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with all four coverage dimensions at 100%. Format, lint, typecheck, Drizzle checks, empty PostgreSQL migration, security audit, license inventory and Next.js build passed.
- GAP-019 remains open pending full source-to-test reconciliation; PR #17 remains Open / Draft; WP-05 remains blocked.


## 2027-01-01 — Outbox failure-state persistence failure — verified

- Added a real PostgreSQL trigger failure after the worker dispatch adapter throws, rejecting the subsequent `PROCESSING → PENDING` retry-state write. The integration test asserts `drainOutboxBatch()` propagates the persistence failure and leaves the row `PROCESSING` with attempts unchanged at 1 and its original live lease token/expiry retained. After removing the trigger and expiring the lease, a later claim reclaims the event with attempt 2 and completes it successfully.
- This complements the existing claim-transaction rollback and successful-dispatch completion-persistence failure tests. It proves the retry-state persistence error does not falsely clear or overwrite the lease; lease expiry remains the recovery path.
- CI run 53141077787 for head 24754d269487a5609e7ec32783a18394f8c2d7fb passed all quality gates. Web API/upload PostgreSQL integration is now 58/58 across 10 files; Outbox integration is 12/12. GAP-019 remains open for full source-to-test DB branch reconciliation; PR #17 remains Open / Draft; WP-05 remains blocked.


## 2027-01-01 — Sweeper maintenance transaction rollback — verified

- Added a real PostgreSQL failure-injection test that rejects insertion into `outbox_history_archive` after the Sweeper maintenance transaction has already attempted expired playback-ticket deletion. The transaction also contains expired Handoff deletion and expired-upload selection/ABORTING transition.
- Before retry, assertions verify complete rollback: the expired playback ticket and Handoff remain, the aged Outbox event remains `COMPLETED` with no archive row, and the expired upload remains `ACTIVE` while its Asset remains `UPLOADING`. After removing the trigger, the next Sweeper run archives the event, deletes expired tickets, and completes the upload abort path (`UploadSession` and Asset both `ABORTED`).
- CI run 53141985505 for head 56d0f4e528f63e9be853111d580fc38ca7c979bc passed all quality gates. Web API/upload PostgreSQL integration is now 59/59 across 10 files; control-plane integration is 20/20 and Outbox integration 12/12. GAP-019 remains open pending exhaustive DB-state branch reconciliation; PR #17 remains Open / Draft; WP-05 remains blocked.


## 2027-01-01 — Handoff read dependency failure mapping — verified

- Handoff `status` and `claim` now catch database read failures, log them without exposing the underlying exception, and return `503 DEPENDENCY_UNAVAILABLE`, matching the dependency semantics already used by Handoff creation.
- Added isolated Route Handler tests with a rejected `readSql` boundary for both endpoints. These tests verify the HTTP status and stable error envelope; they are mocked dependency-failure tests, not claims of real PostgreSQL outage simulation.
- Shared CI run `53142996617` for head `67dab4b7c62a1eeba478c74cf0997197c459d6f0` passed all quality gates. Web PostgreSQL/API integration: 61/61 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Sweeper per-item cleanup failure isolation — verified

- Strengthened the expired-upload Sweeper integration case to select two uploads in one run while injecting an abort failure for only one provider upload ID. The failed item remains `ABORTING`; the sibling is still cleaned successfully to `ABORTED`, proving one provider cleanup failure does not stop later items in the selected batch.
- After removing the item-specific failure and making the failed row eligible for retry, a subsequent Sweeper run moves it to `ABORTED`. This is a strengthened existing test, so the Web integration count remains 61/61 across 11 files.
- Shared CI run `53144498096` for head `98524f6c66061e756404f000c6f876838c8bc755` passed all quality gates, including format, lint, typecheck, Drizzle baseline/history, empty PostgreSQL migration, DB unit/integration, Web API/upload integration, coverage, security audit, license inventory and Next.js build.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — COMPLETING reconciliation batch failure isolation — verified

- Extended the Sweeper reconciliation integration scenario with two stale `COMPLETING` uploads in the same batch. A targeted StoragePort HEAD failure leaves one UploadSession `COMPLETING`; the sibling is still finalized to `COMPLETED`, its Asset becomes `TRANSCODING`, and exactly one START_MASTER event is persisted.
- After removing the targeted HEAD failure and making the failed row eligible again, a later Sweeper run completes it. This strengthens the existing reconciliation test without increasing the Web integration test count.
- Shared CI run `53145764452` for head `4004576e518ca32daec20a50dc279a9c1280c54b` passed all quality gates. Web API/upload PostgreSQL integration: 61/61 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Outbox mid-batch completion persistence failure recovery — verified

- Strengthened the existing successful-dispatch completion persistence test to claim a two-event batch ordered by creation time, then inject a PostgreSQL trigger failure when persisting the first event as `COMPLETED`.
- The first event's external dispatch has occurred, but completion persistence throws; the drain exits before dispatching the second event. Both rows remain `PROCESSING` with attempts=1 and valid leases, proving the unprocessed tail of the claimed batch is not silently returned to `PENDING` or lost.
- After removing the trigger and expiring both leases, the next drain reclaims both events, dispatches them, and persists both as `COMPLETED` with attempts=2. This is a strengthened existing Outbox integration case; test count is unchanged (Outbox 12/12, Web API/upload integration 61/61 across 11 files).
- Shared CI run `53146804122` for head `cc1ccb65664a5e0e56eb003a5aab2d70ec918545` passed all quality gates. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Finalizer stale-session and missing-Outbox defensive branches — verified

- Added a PostgreSQL-backed route integration test for two defensive branches inside `finalizeCompletedUpload()`.
- First case: after the request observes a `COMPLETING` session and storage HEAD succeeds, a concurrent state change moves the row to `ABORTING`. The finalizer's conditional session update affects zero rows; the route returns 409, Asset remains `UPLOADING`, and no START_MASTER event is written.
- Second case: after the request observes `COMPLETING`, a concurrent writer moves the session to `COMPLETED` without its required Outbox event. The finalizer detects the missing persisted job event and returns 409 rather than fabricating a job ID or reporting success; the test confirms no START_MASTER event exists.
- Shared CI run `53147433257` for head `7f09bd30ad64c06481f2adb1fb646c0e8b0c039f` passed all quality gates. Web API/upload PostgreSQL integration is now 62/62 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Manual Abort and Sweeper atomic Asset-state finalization — verified

- Source audit found that manual Abort and Sweeper finalization previously updated UploadSession and Asset without checking either UPDATE row count. If the Asset had moved out of `UPLOADING`, the UploadSession could be committed as `ABORTED` while the Asset remained in another state.
- Both paths now require exactly one `ABORTING → ABORTED` UploadSession update and exactly one `UPLOADING → ABORTED` Asset update inside the same PostgreSQL transaction. A mismatch throws and rolls back the entire transaction. Manual Abort preserves the 409 conflict for state mismatch; Sweeper records an item-level cleanup failure and leaves the row retryable in `ABORTING`.
- Added real PostgreSQL integration tests for both paths. Manual Abort returns 409 and preserves `ABORTING` + the changed Asset state; after restoring the Asset precondition, retry reaches `ABORTED` atomically. Sweeper similarly retains `ABORTING` when Asset finalization cannot commit and succeeds on a later retry.
- Shared CI run `53148814696` for head `a2fdef639ddf53938c6573a5270c831898cc1c16` passed all quality gates. Web API/upload PostgreSQL integration is 64/64 across 11 files; uploads 18/18, control-plane 21/21, Outbox 12/12; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Handoff consumption state guard in Finalizer — verified

- Source audit found the Finalizer previously issued `UPDATE mobile_handoff_tickets ... WHERE status = 'CLAIMED'` without checking whether an associated claimed ticket existed in the expected state. If the associated ticket had concurrently moved to `REVOKED`, upload finalization could still commit UploadSession COMPLETED, Asset TRANSCODING and START_MASTER while leaving the Handoff terminal state inconsistent.
- Finalizer now locks all Handoff tickets associated with the Asset using `FOR UPDATE`, permits either no associated Handoff (ordinary upload) or exactly one ticket in CLAIMED, and rejects multiple or non-CLAIMED associated tickets with 409. The CLAIMED → CONSUMED update uses `RETURNING` and must affect exactly one row; failure rolls back the entire finalization transaction.
- Added PostgreSQL integration coverage: force a claimed ticket to REVOKED before completion, assert 409 and full rollback (session remains COMPLETING, Asset UPLOADING, no START_MASTER); restore CLAIMED and retry, then assert COMPLETED / TRANSCODING / CONSUMED and exactly one START_MASTER.
- Shared CI run `53150261177` for head `7120be0772d18cbd9e5f0bc0f1332fab8e6c3cfa` passed all quality gates. Web API/upload PostgreSQL integration is 65/65 across 11 files; uploads 19/19; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Handoff revocation guards in Manual Abort and Sweeper — verified

- Source audit found both Manual Abort and Sweeper changed an associated Handoff ticket from CLAIMED to REVOKED without locking or checking its state. If the ticket had already moved to another terminal state, the UploadSession and Asset could still be committed ABORTED while the ticket remained inconsistent.
- Both cleanup transactions now lock Handoff rows associated with the Asset using `FOR UPDATE`, permit no Handoff for ordinary uploads or exactly one CLAIMED ticket, and reject multiple or non-CLAIMED rows. The CLAIMED → REVOKED update uses `RETURNING` and must affect exactly one row when a ticket is associated; otherwise the whole DB finalization transaction rolls back.
- Added PostgreSQL integration coverage for Manual Abort and Sweeper. In both cases, a REVOKED ticket leaves UploadSession ABORTING and Asset UPLOADING; Manual Abort returns 409, while Sweeper counts an item-level cleanup failure. After restoring CLAIMED, retries atomically reach UploadSession ABORTED, Asset ABORTED and Handoff REVOKED.
- Shared CI run `53151529584` for head `05e202cc219e01a5fe9707bec68919f26c553c50` passed all quality gates. Web API/upload PostgreSQL integration is 67/67 across 11 files; uploads 20/20; control-plane 22/22; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Concurrent Manual Abort idempotency — verified

- Source-to-test concurrency audit identified a valid interleaving: request A reads ACTIVE, moves the session to ABORTING and pauses during provider abort; request B reads ABORTING, successfully aborts and commits UploadSession/Asset as ABORTED; request A then resumes. Previously request A's final conditional update returned zero rows and incorrectly surfaced 409 although the requested terminal state was already committed.
- Manual Abort now recognizes an already committed ABORTED/ABORTED pair (and, when present, its REVOKED Handoff ticket) as idempotent success both before state validation and after a lost conditional-update race. Inconsistent terminal combinations still fail closed.
- Added a deterministic PostgreSQL integration race test using a one-shot StoragePort barrier: first abort pauses after ABORTING, second abort completes, first resumes; both HTTP requests return 200 and persisted UploadSession/Asset remain ABORTED.
- Shared CI run `53153556093` for head `9bf48cee387fe5a851814d04a8d14cf7ff8a08c8` passed all quality gates. Web API/upload PostgreSQL integration is 68/68 across 11 files; uploads 21/21; control-plane 22/22; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Concurrent Manual Abort race and deterministic crypto test — verified

- Manual Abort now recognizes an already committed ABORTED/ABORTED state (and, when associated, a REVOKED Handoff ticket) as idempotent success when concurrent requests interleave. A barrier-controlled PostgreSQL integration test proves the first request can pause after ACTIVE → ABORTING, the second can finalize, and both requests then return 200 with persisted UploadSession/Asset ABORTED.
- CI also exposed a pre-existing probabilistic crypto test: replacing the final ciphertext byte with `00` did not always tamper with the ciphertext when that byte was already `00`. The test now deterministically changes the first ciphertext byte to a different value, preserving the authentication-failure assertion without random false negatives.
- Shared CI run `53154081074` for head `ebad5b1ac6313b1d61614732710aeb8acd5065aa` passed all quality gates. Web API/upload PostgreSQL integration is 68/68 across 11 files; uploads 21/21; control-plane 22/22; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Concurrent upload initialization idempotency — verified

- Source-to-test audit found that two identical initialization requests could both pass the initial idempotency lookup and create separate provider multipart uploads. The first transaction committed; the second hit the unique `media_assets.client_request_id` constraint, compensated its provider upload, but returned 409 despite a usable session already existing.
- After provider compensation, initialization now performs a narrow fallback lookup for the active UPLOADING Asset + ACTIVE UploadSession for the same `clientRequestId`. If the competing request committed, the loser returns the winner's exact Asset/session response. If no matching active session exists, or the fallback read fails, the original error semantics are preserved.
- Added a deterministic PostgreSQL integration race test with a StoragePort barrier ensuring both requests pass the initial lookup before multipart creation. Both HTTP requests return 201 with identical response bodies; the database contains exactly one Asset and one UploadSession; the losing provider multipart upload is aborted and the winning upload remains active.
- Shared CI run `53156687819` for head `b3bb7ceb5703c9831f6d798fb9f499f6af72a0c6` passed all quality gates. Web API/upload PostgreSQL integration is 69/69 across 11 files; uploads 22/22; control-plane 22/22; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Completion versus Manual Abort race — verified

- Added a deterministic PostgreSQL integration race at the boundary after the completion request has successfully listed provider parts but before it claims ACTIVE → COMPLETING. Manual Abort is allowed to win ACTIVE → ABORTING, abort the provider multipart upload and commit UploadSession/Asset as ABORTED.
- After the barrier releases, the stale completion request must fail its conditional ACTIVE → COMPLETING update with 409; it must not call multipart completion, create START_MASTER, or overwrite the ABORTED terminal state. The test asserts the HTTP outcomes, both persisted DB states and zero Outbox events.
- This closes only the tested completion/abort interleaving if the current-head Shared CI passes. GAP-019 remains open pending the complete source-to-test branch reconciliation; WP-05 remains blocked.


- Shared CI run `53157274855` for the first completion-versus-abort race commit stopped at `Check formatting`; all later gates were skipped. The test assertion was reformatted to the repository's Prettier rules. The test remains pending a fresh current-head CI run.


- Test hardening: the race assertion now checks the exact provider multipart upload associated with the tested UploadSession, avoiding contamination from completed uploads created by earlier cases in the shared in-memory StoragePort fixture.


## 2027-01-01 — Sweeper expired CONSUMED Handoff retention gap — verified

- Source-to-test reconciliation found that the Sweeper deleted expired `ACTIVE` and `REVOKED` Handoff tickets while intentionally preserving `CLAIMED`, but omitted expired `CONSUMED` tickets. A consumed ticket is already terminal and no longer participates in upload coordination, so retaining it indefinitely was an unbounded database-retention gap.
- Expanded the expired-ticket deletion predicate to include `CONSUMED`. Extended the PostgreSQL Sweeper integration case to assert expired ACTIVE/REVOKED/CONSUMED rows are deleted while an expired CLAIMED row remains. This is a static/CI DB test; it does not assert real runtime scheduling or cloud Lifecycle behavior.
- Current implementation and test changes are pending the Shared CI run for this commit. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.

- Shared CI run `53157879342` for head `586bdb5ece1ca517cf632fbddd0c945729f5abc7` passed all quality gates, verifying the exact-provider-upload abort assertion. The subsequent Handoff retention correction is independently verified by run `53158452459` below.
- Shared CI run `53158452459` for head `05de1c8e557060028f9abec745f98f15d03068a8` passed all quality gates. Web API/upload PostgreSQL integration: 70/70 across 11 files; the updated Sweeper lifecycle test passed with expired ACTIVE/REVOKED/CONSUMED deleted and expired CLAIMED retained. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.


## 2027-01-01 — Control-plane Outbox persistence rollback branches — verified

- Source-to-test reconciliation found the transactional Outbox-insert failure branches for FAILED Asset retry, REVIEW_READY publication and final Worker chunk completion were not directly covered.
- Added one PostgreSQL failure-injection integration case that rejects `START_MASTER`, `START_PUBLISHER` and `START_PACKAGER` inserts. It asserts each enclosing transaction rolls back its preceding Asset/Segment state update and emits no event; after removing the trigger, all three operations retry successfully and persist exactly one event.
- GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
- Shared CI run `53159375197` passed on head `885d5cf79e96c103b7e95dd4e3a7125478546b23`. Web API/upload PostgreSQL integration: 71/71 across 11 files (uploads 23/23, control-plane 23/23, Outbox 12/12, Review playback 5/5, and six focused failure suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. The new retry/publish/Worker Outbox rollback and recovery assertions passed.


## 2027-01-01 — ShareLink view-consumption rollback on PlaybackTicket failure — verified

- Added a PostgreSQL failure-injection test for the ShareLink play transaction. When PlaybackTicket insertion fails after the view counter update, the transaction must roll back `view_count` to zero and leave no PlaybackTicket. After removing the trigger, retry must succeed with `view_count = 1` and exactly one PlaybackTicket.
- Current-head CI is pending. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
- Shared CI run `53159784159` passed on head `af30a25544dd3ac4eef72d6c2c7d850ee380cd10`. Web API/upload PostgreSQL integration: 72/72 across 11 files; control-plane 24/24. The injected PlaybackTicket insert failure rolled back view_count and ticket persistence; retry committed exactly one view and one ticket. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.


## 2027-01-01 — Worker callback Asset-reference and state guard — verified

- Source audit found the Worker chunk callback trusted the Segment row without validating its logical Asset reference or current Asset lifecycle state. With no physical foreign keys, an orphan Segment could otherwise complete and emit `START_PACKAGER`; a callback could also advance a Segment after its Asset had left `TRANSCODING`.
- The callback now locks and verifies the Asset row first (`FOR SHARE`), returns 404 for a missing Asset, preserves successful Segment duplicate idempotency, and rejects non-duplicate callbacks unless the Asset is `TRANSCODING`. Added PostgreSQL coverage for orphan Segment and FAILED Asset, asserting Segment remains PENDING and no START_PACKAGER is written.
- Current-head CI is pending. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
- Shared CI run `53160347293` passed on head `ddbc768a0d8842036a1c7cba30ffe913a80641cf`, verifying both the ShareLink PlaybackTicket rollback and Worker Asset-reference/state guard. Web API/upload PostgreSQL integration: 73/73 across 11 files; control-plane 25/25. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.


## 2027-01-01 — Review playback Asset-state TOCTOU guard — verified

- Source audit found review playback checked `REVIEW_READY` before issuing an external storage grant, then inserted a PlaybackTicket without rechecking the Asset state. An Asset could leave REVIEW_READY while the external grant was being created.
- PlaybackTicket persistence now runs in a short DB transaction that re-locks the Asset `FOR SHARE` and requires it still be REVIEW_READY. The external storage call remains outside the DB transaction. A deterministic PostgreSQL integration hook changes the Asset to FAILED during grant creation and asserts the route returns 409 with no PlaybackTicket.
- Current-head CI is pending. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
- Shared CI run `53160811687` passed on head `a05f6ec87905084f0b0e4f4033e9691bb0727fb5`, verifying the post-grant Asset-state recheck and no-ticket rollback. Web API/upload PostgreSQL integration: 74/74 across 11 files; control-plane 26/26. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.


## 2027-01-01 — Archive URL Asset-state TOCTOU guard — verified

- Source audit found archive-url validated Asset state before external URL signing, then returned the signed URL without rechecking whether the Asset had become PUBLISHED during signing.
- After signing, the route now re-locks the Asset `FOR SHARE`, rejects PUBLISHED state, and verifies the same validated ARCHIVE mapping is still present under row locks before returning the URL. The external signing call remains outside the DB transaction. A deterministic test changes the Asset to PUBLISHED during signing and asserts 409 without returning the URL.
- Current-head CI is pending. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
- Shared CI run `53161223435` passed on head `8187566e4f3d7e7b9505d2f29f0c72f6865552b0`, verifying both post-external-operation Asset/mapping rechecks. Web API/upload PostgreSQL integration: 74/74 across 11 files; control-plane 26/26. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.


## 2027-01-02 — Review manifest mapping TOCTOU guard — verified

- Source audit found review playback rechecked Asset status after external grant creation but did not revalidate the exact REVIEW manifest mapping used to create the grant. A mapping could become INVALID or disappear while the external call was in flight.
- PlaybackTicket persistence now re-locks the logical resource and storage mapping, requiring the same manifest object key to remain a VALID REVIEW VIDEO_MANIFEST for the Asset. The external grant remains outside the DB transaction. A deterministic PostgreSQL integration hook invalidates the mapping during grant creation and asserts 404 with no PlaybackTicket.
- Current-head CI is pending. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
- Shared CI run `53272413038` passed on head `cf5dfe940424e56dc0fb3cbc2032da832791f23b`, verifying the post-grant REVIEW manifest mapping recheck and no-ticket rejection. Web API/upload PostgreSQL integration: 75/75 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.


## 2027-01-02 — COMPLETING reconciliation inconclusive-object branches — verified

- Source-to-test review found the stale COMPLETING reconciler's negative evidence branches were not covered: provider object absent and provider object present with the wrong byte size. Both are intentionally non-terminal/inconclusive: reconciliation must not mark the Asset as failed/aborted, emit START_MASTER, or mutate the session; the row remains COMPLETING for later retry/operational investigation. This avoids treating an absent object observation or integrity mismatch as proof that an external completion can safely be compensated.
- Added a PostgreSQL integration test that exercises both branches in one run and asserts session/Asset/outbox database outcomes. CI run `53273344815` passed; test fixture cleanup prevents contamination of subsequent Sweeper tests. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
- Shared CI run `53273344815` passed on head `7d0cf78585981f6b5d8ba8634a4e11ebfbb47952`: Web API/upload PostgreSQL integration 76/76 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%.


## 2027-01-02 — Upload Part signing post-I/O state recheck — verified

- Source audit found signUploadParts validated ACTIVE before external URL signing but did not recheck state after signing. A concurrent Manual Abort could win while signing was in flight, after which the request still returned unusable part URLs.
- After all external signing calls complete, the route reuses loadActiveSession to read and revalidate ACTIVE/unexpired state before returning URLs. External signing remains outside the DB transaction. PostgreSQL integration pauses the signer, lets Manual Abort commit ABORTED, then verifies signing returns 409 and Asset/UploadSession remain ABORTED.
- Shared CI run 53275391922 passed on head 8cb12a3f3c36aef8f062e96f2894dc464cd44468; Web API/upload PostgreSQL integration 77/77 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — COMPLETING reconciliation storage dependency failure — verified

- Added a PostgreSQL integration test for the stale COMPLETING reconciler when provider HEAD lookup fails. The reconciler reports `completed: 0, failed: 1`; UploadSession remains COMPLETING, Asset remains UPLOADING, and no START_MASTER event is inserted. The test restores the session fixture after assertions.
- Shared CI run `53276139110` passed on source baseline `af81ba1c4a6d8f0a00cc6de1f5266f4201bdd470`; Web API/upload PostgreSQL integration 78/78 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. This adds test evidence only; no production state transition was changed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — Concurrent Sweeper UploadSession claim — verified

- Added a deterministic PostgreSQL integration test that pauses the first Sweeper after it has claimed an expired ACTIVE UploadSession and entered the external multipart-abort call, then invokes a second Sweeper before releasing the first. The second invocation finds zero eligible expired uploads and performs no duplicate provider abort; the first completes with UploadSession=ABORTED and Asset=ABORTED.
- The source claim remains a short DB transaction using `FOR UPDATE SKIP LOCKED`; it changes ACTIVE to ABORTING and refreshes `updated_at` before releasing the row lock. A subsequent Sweeper therefore cannot reclaim the fresh ABORTING row during the retry fence window. Provider I/O remains outside DB transactions.
- Source/test commit `3945e30d1b55505bc5d2925c8ab2167fcb828a55`; Shared CI run `53276927832` passed. Web API/upload PostgreSQL integration: 79/79 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Format, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — Manual Abort wins concurrent Sweeper finalization — verified

- Source audit found that Manual Abort can observe an UploadSession already claimed as ABORTING by Sweeper, complete the provider abort, and atomically commit UploadSession=ABORTED, Asset=ABORTED and Handoff=REVOKED before Sweeper reaches its own finalization transaction. Previously Sweeper treated the already-committed terminal state as a cleanup failure because its conditional ABORTING update affected zero rows.
- Sweeper finalization now re-reads the UploadSession/Asset pair and associated locked Handoff rows. The exact consistent terminal combination (ABORTED/ABORTED with no Handoff or one REVOKED Handoff) is accepted as idempotent success; inconsistent combinations still fail closed. StoragePort now explicitly requires abortMultipart to support at-least-once retries/concurrent duplicate calls where the provider upload may already be absent.
- A deterministic PostgreSQL integration test pauses Sweeper after its claim and during provider abort, lets Manual Abort finish all three state transitions, then releases Sweeper. Both paths converge to ABORTED/ABORTED/REVOKED; Sweeper reports uploadsAborted=1 and cleanupFailed=0. Provider abort is deliberately exercised twice to verify the idempotent StoragePort contract.
- Source/test commit `de57bcc2af85ceaab991fcf76c341a9d01a6d807`; Shared CI run `53277576483` passed. Web API/upload PostgreSQL integration: 80/80 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Format, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — UploadSession EXPIRED state reconciliation — CI verified

- Reconciled a schema/architecture/source mismatch: the documented timeout state EXPIRED had existed in the PostgreSQL enum but the Sweeper skipped it, transitioning expired ACTIVE sessions directly to ABORTING. The Sweeper now commits ACTIVE→EXPIRED as a standalone statement before its separate SKIP LOCKED claim transaction transitions EXPIRED→ABORTING. A failed claim therefore leaves a durable EXPIRED row for a later Sweeper or Manual Abort to resume.
- Manual Abort now explicitly claims ACTIVE or EXPIRED as ABORTING, resumes ABORTING, and rejects all other nonterminal states before provider I/O. UploadSession FAILED had no defined transition or writer and duplicated Asset failure semantics, so it was removed from the Drizzle enum, baseline SQL and 0001 snapshot; Asset.FAILED remains the media-processing failure state.
- Added deterministic PostgreSQL tests for a claim-transaction failure preserving EXPIRED and a Manual Abort completing an EXPIRED session. Updated the archive-rollback test to distinguish the separately committed EXPIRED marker from the rolled-back maintenance transaction.
- Source/schema/tests commit `ef35783fadc6788614e93b403f342e3c582be2a5`; Shared CI run `53280241190` passed. Web API/upload PostgreSQL integration 82/82 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines coverage all 100%. Drizzle generation reported no schema changes, migration history check passed, and the baseline applied successfully to empty PostgreSQL. Format, lint, typecheck, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — Bounded EXPIRED marking — CI verified

- Follow-up hardening keeps timeout marking bounded: each Sweeper selects at most 100 expired ACTIVE rows with `FOR UPDATE SKIP LOCKED`, transitions them to EXPIRED in a short transaction, and checks the exact affected-row count. A separate transaction then claims EXPIRED rows as ABORTING. This avoids an unbounded update/lock footprint while preserving the durable EXPIRED recovery boundary.
- Shared CI run `53280612010` passed on `99087f367521ac02b1870ef495cae9d88ff98b0e`; Drizzle generation/check and empty-PostgreSQL migration passed; Web API/upload integration 82/82 across 11 files; coverage remains 100% for statements, branches, functions and lines. GAP-019 remains open.

## 2027-01-02 — COMPLETED / ABORTED terminal cross-table idempotency — verified

- Repeated complete previously short-circuited on UploadSession=COMPLETED without checking Asset, Handoff or Outbox and did not return the persisted worker jobId. Finalizer's concurrent-winner path also lacked a full terminal-tuple check. It now requires Asset=TRANSCODING, Handoff absent or CONSUMED, and exactly one upload-completion START_MASTER event correlated by Outbox.created_at = UploadSession.completed_at, returning the original jobId even if later Asset retries create additional START_MASTER events.
- Repeated abort previously short-circuited on UploadSession=ABORTED without validating Asset/Handoff. It now accepts only Asset=ABORTED and Handoff absent or REVOKED.
- PostgreSQL integration tests cover stable repeated-complete jobId, later Asset retry without changing that jobId, and fail-closed Asset/Handoff mismatches for both complete and abort. Shared CI run `53282994225` passed on head `19b484b60984c0c7a832d441437f1415add4e7e5`: Web API/upload integration 84/84 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with all four coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.

- The upload-completion event is correlated by the shared transaction timestamp (Outbox.created_at = UploadSession.completed_at), so later legitimate Asset retry events do not make repeated complete ambiguous. PostgreSQL integration now verifies stable original jobId after a FAILED→TRANSCODING retry creates a second START_MASTER event.

## 2027-01-02 — Finalizer / Manual Abort / Sweeper affected-row branches — verified

- PostgreSQL failure-injection tests now force zero-row results for each Finalizer terminal write (UploadSession, Asset, Handoff), each Manual Abort terminal write (UploadSession, Asset, Handoff), and each Sweeper terminal write (UploadSession, Asset, Handoff). Every partial transaction rolls back and can be retried to the exact terminal tuple.
- Sweeper's EXPIRED→ABORTING claim now checks the exact affected-row count. Tests also suppress ACTIVE→EXPIRED marking and EXPIRED→ABORTING claim updates, prove the prior durable state survives, then verify recovery.
- The competing-finalizer test now includes the winner having already consumed the associated Handoff ticket; the duplicate finalizer validates the terminal tuple and returns the original persisted jobId.
- Shared CI run `53283818258` passed on code/test head `2dad8e565936be48bf0ae1248876e6fb43c34137`: Web API/upload integration 88/88 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with all four coverage metrics at 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E and production deployment acceptance remain deferred.

## 2027-01-02 — completion Outbox uniqueness and Handoff cardinality — verified

- Repeated complete now has PostgreSQL evidence for missing completion-bound Outbox event rejection, restoration of the unique original event and jobId, and rejection of duplicate completion-bound events. A later legitimate Asset retry remains distinct because its event timestamp does not match UploadSession.completed_at.
- Finalizer rejects multiple Handoff tickets associated with one Asset before committing any terminal state or Outbox event; test asserts UploadSession remains COMPLETING, Asset remains UPLOADING, both tickets remain CLAIMED and no START_MASTER event exists.
- Shared CI run `53284237892` passed on code/test head `d82aa700665247ffb4faf729ca1b3ea9d10cbac0`: Web API/upload integration 90/90 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with all four coverage metrics at 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.

## 2027-01-02 — Outbox archive lifecycle and locked terminal rechecks — verified

- Completion idempotency resolves the original START_MASTER from either live Outbox or outbox_history_archive using the UploadSession.completed_at transaction timestamp. Repeated complete remains stable after archival; duplicate copies across active/archive stores fail closed.
- Manual Abort and Sweeper zero-row branches lock UploadSession + Asset before re-reading and accepting an already-aborted tuple.
- Shared CI run `53284722238` passed on source/test head `331f1d989ab52bfbcdce9e296177b651c5a90213`: Web API/upload integration 91/91 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with all four coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.

## 2027-01-02 — Manual Abort / Sweeper terminal race serialization — CI verified

- Manual Abort and Sweeper terminal transactions now use a consistent Handoff → UploadSession/Asset row-lock order and recheck the full terminal tuple when the UploadSession conditional update affects zero rows. Only ABORTED / ABORTED / (Handoff absent or REVOKED) is accepted as a concurrent winner.
- CI run `53284722238` passed on `331f1d989ab52bfbcdce9e296177b651c5a90213`, including Web API/upload integration 91/91, formatting, lint, typecheck, DB checks, unit coverage 100% and Next.js build. This does not close GAP-019 or satisfy real S3/COS, browser E2E or production deployment acceptance.

## 2027-01-02 — Cross-table status matrix and source-to-test mapping — in progress

### Persisted status domains

| Aggregate | Persisted statuses | Notes |
|---|---|---|
| `media_assets` | `UPLOADING`, `ABORTED`, `TRANSCODING`, `FAILED`, `REVIEW_READY`, `PUBLISHING`, `PUBLISHED` | `FAILED` is media-processing failure; retry is `FAILED → TRANSCODING`. `ABORTED` and `PUBLISHED` are terminal in the WP-04 Asset transition helper. |
| `upload_sessions` | `ACTIVE`, `COMPLETING`, `COMPLETED`, `ABORTING`, `ABORTED`, `EXPIRED` | `EXPIRED` is durable timeout intent; Sweeper separately claims it as `ABORTING`. `FAILED` is intentionally absent: upload cleanup failure is retryable `ABORTING`, while media processing failure belongs to Asset. |
| `mobile_handoff_tickets` | `ACTIVE`, `CLAIMED`, `CONSUMED`, `REVOKED` | There is no persisted `EXPIRED` status. Status API projects `EXPIRED` for an elapsed `ACTIVE` ticket; Sweeper deletes expired `ACTIVE`, `REVOKED`, and `CONSUMED` tickets, but retains `CLAIMED` tickets until their associated upload lifecycle resolves. |
| `outbox_events` | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` | `PROCESSING` requires lease token + expiry; all non-PROCESSING states require both lease fields null. `COMPLETED` means event delivery persistence, not media-job completion. |

### Allowed and rejected cross-table combinations

| Operation / observed state | Required persisted result | Rejected / recovery behavior | PostgreSQL evidence |
|---|---|---|---|
| Upload initialize without Handoff | Asset `UPLOADING`; UploadSession `ACTIVE`; no completion event | Idempotent request replays the winning session; competing request cannot create a second active session | `uploads.integration.ts`: idempotent initialize; concurrent identical initialization; initialization persistence failure |
| Upload initialize with Handoff | Asset `UPLOADING`; UploadSession `ACTIVE`; exactly one associated Handoff `CLAIMED` | Claim is serialized; initialization DB failure rolls Handoff claim back; multiple associated tickets are rejected by Finalizer | `uploads.integration.ts`: concurrent Handoff claims; Handoff claim rollback; multiple-ticket rejection |
| Complete upload | Asset `TRANSCODING`; UploadSession `COMPLETED`; exactly one completion-bound `START_MASTER`; optional Handoff `CONSUMED` | Any missing/duplicate completion event, non-UPLOADING Asset, changed session or non-CLAIMED Handoff rejects and rolls back | `uploads.integration.ts`: initial completion; changed session/missing event; Asset mismatch; Handoff mismatch; Outbox insertion rollback; completion-bound event cardinality |
| Repeat complete / concurrent Finalizer winner | Same `TRANSCODING` / `COMPLETED` / optional `CONSUMED` tuple; original jobId resolved from exactly one live or archived completion event whose original transaction timestamp equals `completed_at` | Inconsistent Asset/Handoff, missing/duplicate event, or ambiguous live/archive duplicate fails closed; later retry START_MASTER does not replace the original upload jobId | `uploads.integration.ts`: concurrent winner; stable repeated complete; later retry; missing/duplicate event; multiple Handoff; archived Outbox idempotency |
| Manual Abort | Asset `ABORTED`; UploadSession `ABORTED`; optional Handoff `REVOKED` | Only `ACTIVE`, `EXPIRED`, or resumable `ABORTING` may proceed; `COMPLETING`/`COMPLETED` reject; Asset/Handoff mismatch or zero-row transition rolls back and remains retryable | `uploads.integration.ts`: expired active rejection; Manual Abort from EXPIRED; provider failure; Handoff mismatch; idempotent repeat abort; affected-row injection |
| Sweeper timeout | `ACTIVE → EXPIRED` in bounded durable transaction, then `EXPIRED → ABORTING` claim, then final `ABORTED` / `ABORTED` / optional `REVOKED` tuple | Failed marker/claim preserves prior durable state; provider cleanup failure retains `ABORTING`; concurrent Sweeper uses `SKIP LOCKED`; Manual Abort winner is accepted only for exact terminal tuple | `control-plane.integration.ts`: durable EXPIRED recovery; zero-row marking/claim; concurrent Sweeper; Manual Abort race; provider cleanup retry; finalization affected-row injection |
| Stale `COMPLETING` reconciliation | If provider object exists with exact expected size: same atomic completion tuple as Finalizer | Missing object, wrong size, or HEAD dependency failure leaves session `COMPLETING`, Asset `UPLOADING`, and no `START_MASTER`; not inferred as failure/abort | `uploads.integration.ts`: inconclusive absent/wrong-size object; provider HEAD failure; retryable completion cases |
| Retry failed media processing | Asset `FAILED → TRANSCODING`; new `START_MASTER`; UploadSession/Handoff history unchanged | Missing Asset or missing source returns 409 without Outbox event; missing source preserves `FAILED`; Outbox persistence failure rolls back Asset update | `control-plane.integration.ts`: retry with source; missing Asset + zero event; missing source; retry/publish/Worker Outbox rollback |
| Publish request | Asset `REVIEW_READY → PUBLISHING`; `START_PUBLISHER` in same transaction | Non-REVIEW_READY or missing Asset returns 409; missing Asset creates no Outbox event; Outbox persistence failure rolls back state | `control-plane.integration.ts`: publish atomicity; rollback; repeat publish conflict; missing Asset + zero event |
| ShareLink create / playback | Creation requires an existing `PUBLISHED` Asset and persists a token digest with `view_count = 0`; playback atomically increments one view and inserts one PlaybackTicket | Missing Asset on create returns 404 with no ShareLink row; missing/orphan Asset on playback, non-PUBLISHED Asset, invalid/expired/revoked/exhausted link, missing PUBLIC manifest, zero-row view increment, or ticket insert failure rejects without partial view/ticket persistence | `control-plane.integration.ts`: missing Asset + no ShareLink row; published-only creation; max-view exhaustion and concurrent consumption; missing manifest + no view/ticket; orphan logical Asset reference + no view/ticket; zero-row increment trigger + no ticket; non-PUBLISHED Asset + unchanged counters; ticket-insert rollback and retry |
| Archive URL issuance | Requires a matching track artifact and VALID ARCHIVE mapping while Asset is not PUBLISHED; signs outside the DB transaction, then re-locks Asset and the same mapping before returning the URL | Invalid query/missing track or mapping returns 400/404; PUBLISHED Asset returns 409; provider signing failure returns 503; post-sign mapping invalidation returns 404 and post-sign Asset transition to PUBLISHED returns 409 without returning the URL | `control-plane.integration.ts`: valid mapping; invalid query; provider failure; mapping invalidated during signing with persisted INVALID state; Asset changed to PUBLISHED during signing; already-PUBLISHED Asset; missing track |
| Worker chunk completion | Asset remains `TRANSCODING`; Segment becomes `SUCCEEDED`; when all expected chunks succeed, `START_PACKAGER` is inserted | Missing Asset/Segment, failed Segment, non-TRANSCODING Asset reject; duplicate SUCCEEDED callback is idempotent; Outbox failure rolls Segment back; distinct final-chunk callbacks serialize on Asset `FOR UPDATE` | `control-plane.integration.ts`: duplicate chunk completion; missing/non-TRANSCODING; Outbox rollback; deterministic concurrent distinct-final-chunk test asserts one completion result and exactly one START_PACKAGER |
| Outbox lease lifecycle | `PENDING → PROCESSING → COMPLETED`, or `PROCESSING → PENDING` with backoff, or `PROCESSING → FAILED` at max attempts | Stale lease token cannot complete/fail/renew; expired lease is reclaimed; transaction failure rolls claim/reclamation back; dispatch adapter unconfigured means no claims | `outbox.integration.ts`: lease fencing; reclaim; backoff; due-time; advisory lock; dispatch success/failure; stale lease; rollback; max attempts |

### Explicit boundary: Outbox terminal state is not Asset terminal state

- WP-04 `drainOutboxBatch` returns deferred without claiming events while the Worker dispatch adapter is unconfigured. The Outbox lease lifecycle itself is implemented and integration-tested, including terminal Outbox `FAILED` after eight attempts.
- If a future configured adapter exhausts retries, current WP-04 changes only the Outbox row to `FAILED`; it does not transition the related Asset or media operation. This is intentionally not claimed as a closed cross-table invariant. WP-07 must define the event-type-specific dispatch-exhaustion recovery policy and test its atomicity before enabling the real Worker adapter.
- `START_MASTER`, `START_PUBLISHER`, and `START_PACKAGER` are dispatch intents. `Outbox.COMPLETED` does not mean Asset became `REVIEW_READY`, `PUBLISHED`, or otherwise reached a business terminal state.

### Remaining WP-04 reconciliation work

- Complete an explicit branch inventory for every SQL writer and each affected-row/conditional branch, including read-only endpoints that project expiry or state conflicts.
- Cross-check all 23 Route Handler direct integration entry points against route-level response assertions and persistent DB outcome assertions; do not treat aggregate test counts or global unit coverage as proof that every business branch is covered.
- Preserve GAP-019 as open until the above mapping is reconciled and any uncovered WP-04 branch is either tested or explicitly documented as a deferred boundary. Real S3/COS Lifecycle, browser E2E, production deployment, and WP-07 Worker business-failure convergence remain outside WP-04 acceptance.

### Route Handler integration-entry inventory (23/23)

Every `apps/web/src/app/api/**/route.ts` file in the current WP-04 API tree is directly imported by at least one PostgreSQL integration test file. This establishes route-entry presence only; per-branch response and persisted-outcome assertions remain a separate GAP-019 check.

| Route Handler | Direct integration file(s) |
|---|---|
| `assets/[id]/archive-url` | `control-plane.integration.ts` |
| `assets/[id]/play-session` | `control-plane.integration.ts`, `review-playback.integration.ts` |
| `assets/[id]/publish` | `control-plane.integration.ts` |
| `assets/[id]/retry` | `control-plane.integration.ts`, `uploads.integration.ts` |
| `assets/[id]/share` | `control-plane.integration.ts` |
| `assets/counts` | `control-plane.integration.ts` |
| `assets` | `control-plane.integration.ts` |
| `assets/stream` | `assets-stream-failure.integration.ts`, `control-plane.integration.ts` |
| `cron/sweeper` | `control-plane.integration.ts` |
| `drm/clearkey` | `review-playback.integration.ts` |
| `handoff/[token]/claim` | `control-plane.integration.ts`, `handoff-read-db-failure.integration.ts`, `uploads.integration.ts` |
| `handoff/[token]/status` | `control-plane.integration.ts`, `handoff-read-db-failure.integration.ts`, `uploads.integration.ts` |
| `handoff/create` | `control-plane.integration.ts`, `handoff-create-db-failure.integration.ts`, `uploads.integration.ts` |
| `health/ping` | `control-plane.integration.ts` |
| `share/[token]/play` | `control-plane.integration.ts` |
| `system/health` | `control-plane.integration.ts`, `system-health-db-failure.integration.ts` |
| `telemetry/qoe` | `control-plane.integration.ts` |
| `uploads/abort` | `control-plane.integration.ts`, `upload-abort-db-failure.integration.ts`, `uploads.integration.ts` |
| `uploads/complete` | `uploads.integration.ts` |
| `uploads/init` | `control-plane.integration.ts`, `upload-initialize-db-failure.integration.ts`, `uploads.integration.ts` |
| `uploads/sign-parts` | `uploads.integration.ts` |
| `uploads/status` | `uploads.integration.ts` |
| `worker/chunk-complete` | `control-plane.integration.ts` |



### Worker distinct-final-chunk concurrency fence — CI verified

- Source review identified a READ COMMITTED race: two callbacks for different final Segments could both hold the Asset row with `FOR SHARE`, update separate Segment rows, then each count the other transaction's Segment as not yet committed. Both could return `completed: false`, leaving every Segment `SUCCEEDED` but no `START_PACKAGER`.
- Worker chunk completion now locks the Asset row with `FOR UPDATE` before locking/updating the Segment. This serializes callbacks for one Asset so the later callback observes prior committed Segment state and atomically inserts the one packaging intent.
- Added a PostgreSQL integration test with a sequence-backed trigger rendezvous to force the old interleaving. It asserts both HTTP responses are 200, exactly one response has `completed: true`, both Segment rows are `SUCCEEDED`, and exactly one `START_PACKAGER` row exists.
- Shared CI run `53290143423` passed on head `0da1ddd7b5c598fd58ce8af7bdc892ff7e6a8cc2`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes the identified Worker final-chunk interleaving only. GAP-019 remains open for the remaining exhaustive route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### ShareLink logical-reference and affected-row branches — CI verified

- Extended the ShareLink play PostgreSQL integration test to assert persistent outcomes as well as HTTP responses for a missing PUBLIC manifest (404, view_count remains zero, no PlaybackTicket), a ShareLink whose Asset logical reference is orphaned (409, no view or ticket), and an Asset that is no longer PUBLISHED (409, no additional view or ticket).
- Added a database trigger that suppresses the conditional `view_count + 1` update for a dedicated link. The route must return 409 from the zero-row affected-row branch, leave that link at view_count zero, and insert no PlaybackTicket. The trigger is removed in `finally`.
- The orphan reference is created directly in `asset_share_links`; no Asset is physically deleted. This preserves the repository's `prevent_media_asset_delete()` protection and tests the no-physical-FK logical-reference boundary.
- CI run `53290646616` initially failed because the test attempted a prohibited physical Asset delete (`SECURITY_VIOLATION`); the fixture was corrected to insert an orphan logical reference. Final Shared CI run `53290821438` passed on head `3b370f8012dc361ae1effa7b6cf1a75d6cc58a4e`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes only the identified ShareLink branches. GAP-019 remains open pending the remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Archive URL post-sign logical-mapping revalidation — CI verified

- Added a deterministic PostgreSQL integration hook that invalidates the exact ARCHIVE storage mapping while the external signing call is in progress. The route returns 404 after its post-sign row-lock recheck, and the test asserts the mapping remains persisted as INVALID; the signed URL is not returned.
- Existing coverage also changes the Asset to PUBLISHED during signing and verifies 409, then verifies the already-PUBLISHED and missing-track branches. Provider signing failure returns 503 and invalid query returns 400.
- The post-sign `currentAsset[0] === undefined` guard is retained as fail-closed defense, but a normal application path cannot physically delete an Asset: the database `prevent_media_asset_delete()` trigger rejects that operation. No test bypasses this invariant to simulate deletion.
- Shared CI run `53291276904` passed on head `7cc6ebb1b09ab7945248d5f22daa9f0d1e8b77de`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes the post-sign mapping invalidation branch only. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Publish / Retry missing-Asset logical-reference branches — CI verified

- Added PostgreSQL integration assertions for valid-but-absent Asset IDs on both publish and retry. Each route returns 409; the database still has zero Asset rows for the ID and zero Outbox events for the aggregate.
- Existing coverage continues to verify non-eligible existing Asset states, successful state transitions, missing retry source, repeated requests, and Outbox failure rollback.
- Shared CI run `53291532463` passed on head `c4e2dc61ff5f031f795a40ca2b7662754deaf93`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes the missing-Asset branch for publish/retry only. GAP-019 remains open pending remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### ShareLink creation with a missing Asset — CI verified

- Added a PostgreSQL integration case for a valid UUID with no `media_assets` row. ShareLink creation returns 404 and the database contains zero `asset_share_links` rows for that Asset ID.
- Shared CI run `53291778406` passed on head `d6ddbc8ca92b242e86bb1f557e16ebed17315bec`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes the missing-Asset branch for ShareLink creation only. GAP-019 remains open pending remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Handoff claim missing-token branches — CI verified

- The Handoff `claim` GET handler is read-only: malformed opaque tokens fail during digest validation with 404; well-formed tokens whose digest has no persisted ticket return 404 after the lookup; expired ACTIVE tickets return 404; non-ACTIVE tickets return 404. No claim state is changed by this endpoint. Actual state claiming occurs transactionally in upload initialization.
- Added PostgreSQL integration assertions for both malformed token and well-formed-but-absent token. The latter additionally asserts that no `mobile_handoff_tickets` row exists for its digest.
- Existing coverage verifies ACTIVE claim validation returns 200 without mutation, expired claim returns 404, repeated claim after upload initialization returns 404, DB read failures for both claim and status return 503, and status projections for ACTIVE/EXPIRED/CLAIMED/CONSUMED/REVOKED. Upload lifecycle tests assert the corresponding persisted CLAIMED/CONSUMED/REVOKED states, including rollback and concurrency cases.
- Shared CI run `53292299866` passed on source/test head `b487054f391e8c21a02f51b959ca71e0b302004f`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes the two missing-token claim branches only. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Handoff and Upload initialization / missing-session branches — CI verified

- Handoff `claim` now has PostgreSQL assertions for malformed opaque token and well-formed-but-absent token (both 404); the absent digest is verified to have no persisted ticket row. Existing tests cover ACTIVE read-only validation, expired and repeated/non-ACTIVE claims, read failures (503), and status projections for ACTIVE/EXPIRED/CLAIMED/CONSUMED/REVOKED.
- Upload initialization now asserts mismatched Idempotency-Key and extension/MIME mismatch each return 400 before provider multipart creation or DB persistence; provider `createMultipart` failure returns 503 with no Asset or UploadSession rows. Existing-key replay now asserts 409 when the Asset is no longer UPLOADING or when no ACTIVE UploadSession remains, with prior DB state and cardinality unchanged.
- Unknown UploadSession IDs are tested across status, sign-parts, complete and abort: all return 404, no UploadSession row exists, and no provider multipart upload is created.
- A first CI attempt exposed a test-isolation assumption (`storage.uploads.size` was hard-coded to 1 despite earlier tests sharing the storage fixture); the assertion now compares against the per-test starting count. A formatting-only CI failure was also corrected. These were test issues, not product-code failures.
- Shared CI run `53293263275` passed on source/test head `6986cc37b77ed1ad6fc8929b804a6e5182fac99d`: Web API/upload PostgreSQL integration 95/95 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes only the enumerated Handoff and Upload branches. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Manual Abort multiple-Handoff logical-reference guard — CI verified

- Added a PostgreSQL integration case with two `CLAIMED` Handoff tickets referencing one Upload Asset. Manual Abort returns 409 after entering retryable `ABORTING`; the test verifies Asset remains `UPLOADING`, both tickets remain `CLAIMED`, and no partial terminal tuple is committed.
- After removing the duplicate logical reference, retry succeeds and the test verifies UploadSession `ABORTED`, Asset `ABORTED`, and the original Handoff `REVOKED`.
- Shared CI run `53293525539` passed on source/test head `e2e1e76aa8b42419bc7c72ffa46afca409fa96c4`: Web API/upload PostgreSQL integration 96/96 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes only the multiple-Handoff Manual Abort branch. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Sweeper multiple-Handoff logical-reference guard — CI verified

- Added a PostgreSQL integration case with two CLAIMED Handoff tickets referencing one expired Upload Asset. Sweeper reports one cleanup failure and zero completed aborts; the persisted tuple remains UploadSession `ABORTING`, Asset `UPLOADING`, and both Handoff tickets `CLAIMED`.
- After removing the duplicate logical reference and making the ABORTING row eligible for retry, the next Sweeper run completes the exact terminal tuple: UploadSession `ABORTED`, Asset `ABORTED`, original Handoff `REVOKED`.
- The initial CI attempt failed only the formatting check for the newly added test; formatting was corrected. Shared CI run `53293937316` passed on source/test head `ffd207e34cb40c3b4cbba03ce829128aed4b3dbf`: Web API/upload PostgreSQL integration 97/97 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes only the multiple-Handoff Sweeper branch. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Review playback / ClearKey one-time ticket consumption outcomes — CI verified

- Added persistent DB assertions that every syntactically valid ClearKey ticket is consumed before later business/decryption checks: the ticket row is absent after success, after Asset leaves `REVIEW_READY` (403), and after missing packaging plan, missing master-key configuration, invalid ciphertext or wrong-length clear key (503). A replay remains 404.
- Review-session creation failures now also assert no PlaybackTicket row is created for storage-grant failure, non-REVIEW_READY Asset and missing review manifest. The existing post-grant Asset/mapping race cases continue to assert zero ticket rows.
- This records an important distinction: ClearKey ticket consumption is intentionally one-shot and irreversible even when later validation/decryption fails; review-session ticket insertion happens only after grant creation and post-grant Asset/manifest revalidation.
- Shared CI run `53294225068` passed on source/test head `f7ae304dc23ae1356ff3b411e39f597ac161968e`: Web API/upload PostgreSQL integration 97/97 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes the ticket-consumption outcome assertions for these ClearKey branches only. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### ShareLink absent-token and CDN dependency failure outcomes — CI verified

- Added a well-formed opaque token with no ShareLink row: playback returns 404 and PostgreSQL confirms no row exists for its digest. This distinguishes absent-ticket lookup from malformed-token digest validation.
- Strengthened the missing `PUBLIC_CDN_DOMAIN` branch: playback returns 503 before entering the consumption transaction, with `view_count` still zero and no PlaybackTicket created.
- Existing tests continue to cover malformed/expired/revoked/exhausted links, Asset missing/non-PUBLISHED, missing PUBLIC manifest, zero-row view increment, concurrent max-view consumption and PlaybackTicket insertion rollback, with persistent view/ticket assertions on the relevant branches.
- Shared CI run `53294517531` passed on source/test head `b3b05120c33d91410c0ea1e25c0936d98db444fe`: Web API/upload PostgreSQL integration 97/97 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes only the absent-token and CDN dependency outcome branches. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Asset list cursor validation, stable pagination and grouped counts — CI verified

- Added 400-response coverage for malformed cursor payload, invalid cursor UUID, invalid cursor timestamp, `limit=0`, and unsupported Asset status. The existing malformed base64/JSON cursor case remains covered.
- Pagination fixtures now use identical `created_at` values for two rows, forcing the `(created_at, id)` tie-breaker to be exercised across page boundaries; both rows appear exactly once and the second page has no next cursor.
- Asset counts now assert the complete seven-status response key set, in addition to positive counts for populated states.
- Shared CI run `53295578022` passed on source/test head `d2a69a9c3ea3dcb3f4a2025e10b73a7fa1cca759`: Web API/upload PostgreSQL integration 97/97 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This closes the listed Asset list/count validation and pagination branches only. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### System Health DB failure fixture and Archive URL post-sign disappearing references — CI verified

- System Health's DB-failure integration now mocks `readSql`, matching the read-only probe implementation; it verifies the cached degraded 503 response.
- Archive URL PostgreSQL integration now removes the referenced ARCHIVE mapping, logical Track, and TrackArtifact during the external signing call in separate cases. The final locked recheck returns 404 for each missing logical reference.
- The defensive final-transaction missing-Asset branch is covered by a route test with a mocked transaction result. The test does not disable or bypass `prevent_media_asset_delete()`; the database physical-delete guard remains enabled.
- Root Vitest resolves the web `@/` alias to execute this route-level defensive test in the standard unit suite.
- Shared CI run `53306314810` passed on source/test head `1fed7a8ab86d909d051ff72a32f27f65828abc1f`: Web API/upload PostgreSQL integration 101/101 across 11 files; unit 19/19; statements/branches/functions/lines 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only the enumerated Health and Archive URL cases. GAP-019 remains open for remaining route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Worker chunk completion affected-row / Outbox rollback — CI verified

- Segment completion now uses `WHERE id = ... AND status = prior_status RETURNING id`; a zero-row result returns 409 and cannot be reported as accepted.
- PostgreSQL integration injects a trigger-suppressed Segment update and asserts 409 with Segment still PENDING. A separate Outbox trigger rejects START_PACKAGER insertion; the route returns 500 and the transaction rolls back the Segment update, leaving no event.
- Existing Worker coverage verifies duplicate callback idempotency, FAILED/missing Segment, missing/non-TRANSCODING Asset, same-chunk concurrency and distinct-final-chunk serialization with one START_PACKAGER event.
- Shared CI run `53307138820` passed on source/test head `88825d975374daaa57965ec7179ccebc36d74cfd`: Web API/upload integration 102/102 across 11 files; unit 19/19; statements/branches/functions/lines 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only the listed Worker branches. GAP-019 remains open; API authentication/authorization remains deferred to unified user 3A; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Share playback CDN URL transaction boundary — CI verified

- Final manifest URL construction now occurs inside the transaction before the ShareLink view increment and PlaybackTicket insert. A malformed CDN base fails before durable side effects.
- PostgreSQL integration injects a malformed CDN base and asserts 500 with `view_count=0` and no PlaybackTicket. Existing valid/missing-CDN, concurrency, max-view and ticket rollback assertions remain.
- Shared CI run `53308731001` passed on `8809498a4f52c7f8f04d81a1438d77c3152b0d64`: Web API/upload integration 102/102 across 11 files; unit 19/19; all four coverage metrics 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed. This verifies only the malformed-CDN atomicity branch; GAP-019 remains open.


### ClearKey concurrent one-time ticket consumption — CI verified

- PostgreSQL integration now submits two simultaneous requests with the same Playback Ticket and asserts one 200, one 404, the expected returned key, and no remaining ticket row.
- This is evidence for atomic one-time consumption under concurrent requests. CI run `53310961956` passed on `04e80be6ebfb08ea4e862be765603e349a818d78`: Web API/upload integration 103/103 across 11 files; review-playback integration 7/7; unit 19/19; all four coverage metrics 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next build passed. This verifies only the concurrent ClearKey consumption branch; GAP-019 remains open.


### Review play-session grant / PlaybackTicket persistence failure — CI verified

- Added PostgreSQL failure injection after successful review Storage Grant creation: reject the PlaybackTicket INSERT, require HTTP 500, assert no PlaybackTicket row, and assert the response contains neither `directoryGrant` nor `playbackTicket`.
- The external grant has a configured 1,800-second expiry; the PlaybackTicket expires after 30 seconds. The current StoragePort has no grant-revocation operation, so a grant created before ticket persistence fails is not actively revoked; since its credentials are never returned, the unused grant is bounded by provider expiry. This is not proof of real provider revocation or S3/COS runtime behavior.
- External grant creation remains outside the DB transaction. Existing post-grant Asset-state and exact REVIEW manifest mapping rechecks remain covered.
- Shared CI run `53312130268` passed on source/test head `25bfb2c9b8863fd9e84272538b75dd810e4bad70`: Web API/upload PostgreSQL integration 104/104 across 11 files; review-playback integration 8/8; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 and statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next build passed.
- This closes only the listed review-session persistence-failure branch. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked. Real Storage provider acceptance remains deferred to final integration.


### QoE Telemetry validation, optional Asset association and DB failure — CI verified

- Expanded shared Zod contract coverage across numeric/string/UUID boundaries, including negative and over-limit values, fractional rebuffer count, malformed Asset UUID, and empty payload.
- PostgreSQL route integration now verifies valid Asset-associated telemetry (202, unchanged Asset status, no Outbox row), valid telemetry without assetId (202), missing Asset (404), and empty body (400). Injected Asset lookup DB failure maps to 500 INTERNAL_ERROR.
- The route performs only optional Asset existence SELECT and structured logging; no QoE persistence, Asset mutation or Outbox write occurs. Authentication/authorization remains deferred to unified user 3A.
- Shared CI run 53312905909 passed on source/test head 45e316c893bf2ab5d9a9d0dbb5b8eda0da77ea57: Web API/upload integration 105/105 across 11 files; control-plane 39/39; review-playback 8/8; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 and all coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next build passed.
- This closes only the listed QoE branches. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Asset List / Counts database failure outcomes — CI verified

- Added PostgreSQL integration coverage injecting a failure into the Asset list read and the grouped-count read separately. Each request must return HTTP 500 / `INTERNAL_ERROR`; the test restores the spy in `finally`.
- No route business logic changed. This verifies only the two database-failure outcomes, not all Asset route branches or real-environment behavior.
- Shared CI run `53313731421` passed on source/test head `82904d920ff79bfc9edd8e07656f07a79e01389e`. Formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, Shared/security runtime tests, DB unit/integration, Web API/upload integration, unit coverage, dependency/license audits and Next.js build all passed.
- GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked. Real storage, browser E2E and production deployment acceptance remain deferred.


### Asset SSE abort / connection-slot release — CI verified

- Strengthened the AbortSignal test: after opening an SSE stream under a stable client key, abort must make the reader complete, and a new connection from that same client must be accepted. This verifies abort releases the per-client slot.
- Existing SSE tests cover the 300-connection cap and 429 overflow, cancellation/reconnect, DB poll failure event + close + reconnect, invalid Last-Event-ID fallback, and composite cursor continuation.
- Shared CI run `53314361085` passed on source/test head `32e3713c5d060c79378882deb020b6573412b3f9`: Web API/upload integration 106/106 across 11 files; control-plane 40/40; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all four coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- GAP-019 remains open; this does not establish real-environment acceptance. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Upload read-path database failure outcomes — CI verified

- Added four failure-injection tests for the initial DB lookup in Upload Status, Sign Parts, Complete and Abort. Each route returns 500 / `INTERNAL_ERROR`.
- The Sign Parts, Complete and Abort tests assert that failed lookups produce no StoragePort signing/list/completion/abort side effect. Existing tests continue to cover provider errors, initialization compensation, abort finalization failures, concurrency/idempotency, transaction rollback and affected-row mismatches.
- Shared CI run `53315016640` passed on `0e81e1c9481d1b95995d8b3417930f6923127c31`: Web API/upload integration 110/110 across 12 files; control-plane 40/40; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 and all four coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only these four read-path failure outcomes. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked. Real storage and final deployment acceptance remain deferred.


### ShareLink creation transaction rollback — CI verified

- Added a PostgreSQL failure-injection test rejecting the ShareLink insert for a specific published Asset. The API returns 500; the Asset remains `PUBLISHED`; no ShareLink row is persisted; test trigger/function are removed in `finally`.
- Existing tests cover ShareLink play view consumption and PlaybackTicket insertion atomically, max-view concurrency, revoked/expired/exhausted links, non-published Asset, malformed CDN, zero-row increment, and rollback/recovery on PlaybackTicket persistence failure. Worker callback tests cover duplicate delivery, terminal/missing states, final-chunk concurrency, one START_PACKAGER event, affected-row mismatch, and Outbox rollback. Handoff create/read DB failures and token/expiry cases are also covered.
- Source/test CI run `53316042891` passed on `6985990192d394d7f19894b532fd1e4d6fa88104`: Web API/upload integration 111/111 across 12 files; control-plane 41/41; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all four coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- GAP-019 remains open; this is CI evidence only, not real-environment acceptance. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Publish / Retry concurrent transition fencing — CI verified

- Added concurrent duplicate-request tests for Publish (`REVIEW_READY`) and Retry (`FAILED`). Each pair returns exactly one 200 and one 409; final Asset state and Outbox assertions confirm one transition and one event only.
- Source/test CI run `53316491838` passed on `6f5c249e21eff7be430f8ad68e3dc4985e0b9deb`: Web API/upload integration 112/112 across 12 files; control-plane 42/42; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all four coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only the concurrent Publish/Retry transition branch. GAP-019 remains open; real-environment acceptance remains deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


### Archive URL database failure outcomes — CI verified

- Added initial-lookup and post-sign transactional-recheck failure cases. Initial lookup failure maps to 500 / `INTERNAL_ERROR` and prevents Storage signing; a recheck failure after signing maps to 500 / `INTERNAL_ERROR` without returning the signed URL to the caller.
- The route implementation was not changed. The existing 60-second URL TTL bounds the external signed artifact; no additional revoke/cleanup contract was introduced.
- Source/test CI run `53317485055` passed on `784712a58c3c524f12a6a0cd9b19c0805c16f893`: Web API/upload integration 114/114 across 13 files; control-plane 42/42; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all four coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This verifies only these Archive URL DB-failure outcomes. GAP-019 remains open; real-environment acceptance remains deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Upload Reconciliation candidate-query failure — CI verified

- Added an integration failure-injection case for the initial candidate SELECT inside `reconcileCompletingUploads()`. When `readSql` rejects, the original error propagates; Storage `headObject` is not called and the finalization write transaction is not started.
- This complements the existing finalization-transaction failure coverage. It verifies the pre-processing read-failure boundary only; it does not claim all reconciliation branches or real Storage behavior are accepted.
- Source/test CI run `53319174973` passed on head `423faf4c4670192513aafc1e2ced50d070837378`, including formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, shared/security tests, DB unit/integration, Web API/upload integration, unit coverage, dependency/license audits and Next.js production build.
- GAP-019 remains open for exhaustive source-to-test route/branch/affected-row reconciliation. Real Storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Worker callback persisted chunk-total consistency — CI verified

- Source review found that Worker callbacks could supply a `totalChunks` value inconsistent with the persisted Segment count. The old path could commit a Segment as `SUCCEEDED` while never reaching the Packager completion condition, leaving the job unable to complete (particularly when the declared total was smaller than the persisted plan).
- The callback now rejects a persisted-count mismatch with HTTP 409 / `CONFLICT` inside the same transaction. Because the error is raised after the conditional Segment update but before transaction commit, the Segment transition rolls back and no `START_PACKAGER` event is emitted.
- Added PostgreSQL integration cases for both smaller and larger declared totals against a two-Segment job. Both return 409; all four Segment rows remain `PENDING`; no Packager Outbox event is created. Existing duplicate callback, distinct-final-chunk concurrency, zero-row update and Outbox rollback cases remain in place.
- Source/test CI run `53320318391` passed on head `992914935c7d7cf717a7a126dc18a07d03f137fa`: Web API/upload PostgreSQL integration 116/116 across 13 files; control-plane integration 43/43; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js production build all passed.
- This closes the identified persisted-count mismatch branch only. GAP-019 remains open for exhaustive source-to-test route/branch/affected-row reconciliation. Real Storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Outbox failed-dispatch lease-loss branch — CI verified

- Added a PostgreSQL integration test for the Outbox dispatch catch branch where the worker adapter throws after the event's lease has already been lost. The guarded `failOutboxEvent()` update returns zero rows; the drain result must report `failed: 0` and `leaseLost: 1`, without overwriting the newer `PENDING` state or writing a stale error code.
- The test asserts the row remains `PENDING`, with null lease token and null `last_error_code`. Existing tests continue to cover dispatch success with lost completion lease, dispatch failure with successful backoff, failure-persistence exception retaining the lease, completion-persistence exception retaining the claimed batch, expired lease reclamation, and terminal max-attempt failure.
- Source/test CI run `53321393751` passed on head `2e19066337a4febb123dcffc00974baa3454e0f1`: formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, shared/security tests, DB unit/integration, Web API/upload integration, unit coverage, dependency/license audits and Next.js production build all passed.
- This closes the identified Outbox failed-dispatch/lease-loss branch only. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation. Real Storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.
