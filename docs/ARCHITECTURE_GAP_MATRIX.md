# 架构实现差距矩阵

> 基线日期：2026-12-31。状态描述的是当前 Git 仓库中可核验的实现证据，不代表架构设计未定义。初始盘点快照（HEAD `8784708`）的递归 Git tree 有 5 个条目（4 个文件 + docs 目录）；加入本报告和差距矩阵后，当前分支递归 tree 为 7 个条目（6 个文件 + docs 目录）。两个报告均为文档，不包含应用实现，因此没有源码/配置证据的能力仍标记为“未实现证据”，不虚构实现状态。

## 状态定义

- **已决策**：架构文档或用户明确确定了目标方案。
- **未实现证据**：仓库中未发现对应源码、配置、迁移或测试。
- **待核实**：必须在对应工作包中检查实际外部环境或补足设计细节。
- **阻塞**：前置工作包未完成，当前不得实现。

## 差距矩阵

| ID | 架构域 / 目标能力 | 当前仓库证据与差距 | 状态 | 依赖 / 风险 | 后续验收条件 |
|---|---|---|---|---|---|
| GAP-001 | Monorepo 工程根基：TypeScript、pnpm workspace、Next.js、Tailwind、shadcn/ui、共享包 | `pnpm-workspace.yaml`、根锁文件、Node 26.15.0 / pnpm 12.31.0、严格 TS、Next.js、Tailwind/shadcn/ui、Dockerfile 与 Actions CI 已合并 | WP-01 已完成 | 全部工程工作的前置；根配置错误会污染所有包 | 可重复安装；workspace 解析正确；严格类型检查、lint、format、build 门禁可运行；应用与包边界明确 |
| GAP-002 | 数据契约与运行时校验：Zod、drizzle-zod、DTO 与安全投影 | WP-02 已建立 drizzle-zod DB insert/select schemas 与 SAFE_ASSET_COLUMNS；WP-03 增加 Asset/Resource/Track DTO、上传/QoE/Worker Zod contracts 和安全投影回归测试；逐路由 API 契约仍待 WP-04 | 部分完成（WP-02/WP-03） | 依赖数据库模型和共享包边界；字段投影错误可能泄露密钥 | DB schema、输入输出契约与 DTO 派生关系明确；所有外部输入运行时校验；敏感字段不可被 API 投影 |
| GAP-003 | PostgreSQL 16 + Drizzle + PgBouncer 事务连接池；UUIDv7 主键、NUMERIC(19,4) 金额、逻辑外键及高频复合索引 | PR #7 已合并；Drizzle schema、Postgres.js 连接边界、无审计版 17 表 baseline、唯一 migration stream、DB 单测与 PostgreSQL 16 集成测试均有 CI 证据；PgBouncer 代理实测仍归 WP-05 | WP-02 已完成；代理实测待 WP-05 | 影响 API、任务、并发和数据完整性；UUIDv7 并不保证零页分裂，索引成本需实测 | 空库初始化成功；UUIDv7 生成与时钟回拨/并发行为测试；金额精度与字符串序列化测试；逻辑引用并发完整性测试；复合索引 EXPLAIN (ANALYZE, BUFFERS) 与写入压测；事务池约束、超时、锁、读写边界和连接关闭均有测试 |
| GAP-004 | 数据库内核保护：Asset 物理删除防护与必要数据不变量 | `media_assets` 物理删除保护函数/trigger 在 PostgreSQL 16 集成测试通过；无审计表、identity registry、分区或审计 trigger；Outbox 与归档保留 | WP-02 已完成 | 需先确定 schema 与业务状态不变量；触发器错误可能破坏数据 | DDL 可重复部署；Asset 物理删除被拒绝；其他约束通过真实 PostgreSQL 测试；审计功能延期至接入用户系统后设计 |
| GAP-005 | 环境变量、密钥环、加解密、敏感日志脱敏与安全运行时 | WP-03 实现 Fail-Fast env parser、静态 S3 凭证成对可选/IAM Role 默认凭证链规则、最多三个活动版本 AES-256-GCM keyring、safeLogger 脱敏与安全 Object Key builders；正式 PR CI 待全绿 | WP-03 实现已完成；正式 CI 待验收 | 依赖共享包和密钥生命周期；密钥泄露为高风险 | Fail-fast 环境校验；密钥版本/互异性校验；加解密闭环；日志脱敏测试；无默认生产密钥 |
| GAP-006 | REST API 契约、Route Handlers、统一中间件、健康探针、Ticket 与限流 | 无 Next.js app、Route Handlers、API schema 或 API 测试 | 已决策 / 未实现证据 | 依赖 DB、契约、安全底座；23 个 API 必须保持契约一致 | 架构列出的全部 API 有契约与业务结果测试；Liveness/Deep Health 分离；认证、限流、幂等和错误码一致 |
| GAP-007 | 上传前端、Uppy、Web Worker 预检/指纹、队列与断点续传 | 无前端页面、Uppy 依赖、Worker 或浏览器测试 | 已决策 / 未实现证据 | 依赖 API、存储、Asset 状态机；浏览器内存与弱网行为风险高 | Worker 隔离、指纹、防重入、并发退避、断点恢复、跨标签页互斥和失败提示通过浏览器测试 |
| GAP-008 | 对象存储双桶、S3 兼容客户端、CDN、CORS、白名单、生命周期和 IAM | 无 infra、S3 client、bucket setup、IAM policy 或对象存储测试 | 已决策 / 未实现证据 | 依赖资源路径与生命周期规范；错误生命周期可能误删 SOURCE / REVIEW / ARCHIVE / VISUAL | 私有/公开边界、路径白名单、CORS、生命周期、权限、复制和清理规则按资源类别验证；禁止桶匿名公开 |
| GAP-009 | 媒体探测、输入准入、标准化、时间轴映射与音画同步 | 无媒体 Worker、FFmpeg 配置、探测器、标准化实现或媒体样本测试 | 已决策 / 未实现证据 | 依赖存储、任务模型、输入兼容矩阵；时间戳漂移和不兼容输入为核心风险 | 准入矩阵、标准化规则、时间戳映射和 A/V 同步有确定性样本及边界测试 |
| GAP-010 | 分布式转码 Fan-out/Fan-in、分片恢复、编码轨道和资源清理 | 无 Worker、任务编排、分片元数据、恢复脚本或故障注入测试 | 已决策 / 未实现证据 | 依赖 DB、队列/Outbox、存储；重试、并发和阶段化清理风险高 | 四级恢复粒度、分片元数据、幂等重试、最终失败级联终止和阶段化清理通过故障注入 |
| GAP-011 | PackagingPlan、CMAF、HLS/DASH、清单、Shaka 播放和 ClearKey DRM | 无封装器、清单生成、播放器、DRM handler 或互操作测试 | 已决策 / 未实现证据 | 依赖编码轨道、密钥管理、存储发布；清单与媒体时间轴一致性关键 | 多码率/多轨封装正确；HLS/DASH 清单验证；播放器解密、回退与发布资源完整性测试 |
| GAP-012 | REVIEW、P0/P1 发布、发布原子顺序与双桶资源生命周期 | 无审校工作台、发布流程、Ticket 核销、发布状态或清理实现 | 已决策 / 未实现证据 | 依赖 API、DB、存储、Packaging；失败时不可产生部分发布或误删源资源 | 发布前校验、原子状态迁移、失败补偿、公开白名单和逐类清理满足架构不变量 |
| GAP-013 | VISUAL 视觉资源并行生成与独立持久化生命周期 | 无 poster、thumbnail、VTT sprite 生成器或 VISUAL 任务状态 | 已决策 / 未实现证据 | 依赖 Asset/Master 阶段与存储用途隔离；不可混入主转码完成状态 | 视觉任务并行、独立状态、失败隔离和清理边界通过测试 |
| GAP-014 | 字幕轨道、格式转换、时间轴映射、加密、发布和失败级联 | 无 Subtitle 模型、处理器、WebVTT 转换或播放清单集成 | 已决策 / 未实现证据 | 依赖媒体时间轴、封装、发布；字幕不得因局部失败破坏其他资源 | 字幕来源、语言、轨道、默认标记、时间同步、清理与 P1 发布验收均有测试 |
| GAP-015 | Data Analytics Module 与可追溯分析建议 | 无独立分析模块、分析记录、结果 schema 或配置建议流 | 已决策 / 未实现证据 | 依赖媒体处理数据和权限边界；分析不能直接越权改业务配置 | 执行隔离、输入数据来源、分析记录可追溯；建议与正式业务配置写入边界符合架构 |
| GAP-016 | 前端列表、审校工作台、播放器 UX、通知与可访问性 | 无页面、组件、查询状态或浏览器交互测试 | 已决策 / 未实现证据 | 依赖 API、上传、审核发布和播放器能力 | 页面状态、游标分页、取消请求、SSE 校准、通知、半屏适配和错误恢复可验收 |
| GAP-017 | 可观测性：OpenTelemetry、W3C traceparent、指标、日志与脱敏 | WP-03 提供 W3C traceparent 校验、创建与 child-span 传播 primitives；OTLP exporter 生命周期在实际 Web/Worker runtime 接入时验收，Collector/metrics/SLO dashboard 尚未实现 | 部分完成（trace context primitives） | 横跨所有异步边界；需与密钥和个人信息保护一致 | 跨请求/队列/Worker trace 连通；敏感信息脱敏；SLO 指标可计算和告警 |
| GAP-018 | 基础设施：Docker Compose 沙盒、AWS S3/CloudFront、Serverless Worker、腾讯云映射 | 无 Dockerfile、Compose、IAM、部署配置或环境映射 | 已决策 / 待核实 / 未实现证据 | 依赖运行时和服务边界；云账号、区域、配额、密钥未核实 | 本地沙盒可重复启动；首期部署按最小权限运行；二期映射有可验证兼容性，不推断云资源已存在 |
| GAP-019 | 自动化测试：单元、集成、E2E、真实 PostgreSQL、对象存储和故障注入 | WP-02 PostgreSQL migration/DB unit/integration tests 已通过；WP-03 shared/security runtime tests 已通过；WP-04 已实现 23/23 Route Handler 直接 integration 入口，Web API/upload PostgreSQL integration 102/102（11 files；source/test head 88825d9，CI run 53307138820）、Shared contracts 48/48、DB unit 17/17、DB integration 4/4、unit tests 19/19 且当前配置的 statements/branches/functions/lines 均 100%；Asset/UploadSession/Handoff 写入路径已完成源码盘点；新增 Asset × UploadSession × Handoff × Outbox 状态组合矩阵，明确 Handoff 的派生 EXPIRED、UploadSession 的持久 EXPIRED、Outbox lease 约束及 Outbox FAILED → Asset 恢复延期 WP-07；Finalizer、Manual Abort、Sweeper terminal tuples、Outbox completion-event/archive idempotency、affected-row rollback/retry、concurrency 与 EXPIRED recovery 均有 PostgreSQL 证据 | 部分完成（WP-04 23 个 Route Handler 逐分支 source-to-test 对照及剩余 affected-row/条件分支盘点仍开放；WP-07 实际 Worker dispatch/业务失败收敛待实现与验证；真实 S3/COS Lifecycle 属 WP-05，浏览器 E2E 属 WP-06，媒体故障注入属 WP-07） | 每个实现工作包必须有业务结果断言；DB 状态迁移优先使用真实 PostgreSQL；外部存储边界可注入，真实云资源按 WP-05 验收；测试环境不得误连生产 | 23/23 API route 入口；成功/校验/404/状态冲突/依赖失败/并发/幂等路径有可重复证据；剩余 DB branches 全部映射到测试；真实对象存储 Lifecycle、E2E、媒体故障注入在对应工作包验收 |
| GAP-020 | CI/CD、类型检查、Drizzle migration check、依赖审计、许可证、Multi-Arch、Trivy | main Ruleset `30985442` active，required `Quality gates`；完整 CI 使用 GitHub 托管 `ubuntu-24.04`、固定 Node/pnpm、PostgreSQL 16 service；`ubuntu-slim` 仅预留给未来独立轻量 Job；Multi-Arch/Trivy/SBOM 留至生产化 | WP-01/WP-02 已完成；持续执行 | WP-01 必须建立最低质量门禁；生产镜像与部署验证需按架构阶段执行 | PR workflow 可重复运行；typecheck、lint、test、migration check、audit、许可证及镜像扫描按阶段生效 |
| GAP-021 | 工程文档、RUNBOOK、灾备、备份演练、成本熔断与上线准入 | 除架构/治理/台账外，无 README、RUNBOOK、GO_LIVE_CHECKLIST、DR 演练脚本 | 已决策 / 未实现证据 | 依赖实际服务、部署和监控；不能编造运行手册参数 | 文档与真实部署配置一致；备份恢复、灾备演练、成本保护和上线准入有实际证据 |

## 依赖顺序建议（WP-00 关闭后执行）

1. **WP-01 — Monorepo 工程基线与质量门禁**：pnpm workspace、TypeScript 严格配置、Next.js 应用骨架、Tailwind/shadcn/ui、共享包边界、脚本与基础 CI。先形成可安装、可检查、可构建的空工程。
2. **WP-02 — PostgreSQL / Drizzle 持久化内核**：PostgreSQL 16、Drizzle、drizzle-zod 接入、UUIDv7 主键生成规范、NUMERIC(19,4) 金额契约、逻辑外键与数据库约束、按真实查询设计联合复合索引、schema、初始迁移、PgBouncer transaction-mode 客户端兼容配置、Asset 物理删除保护触发器、并发/索引性能验证与数据库集成测试。
3. **WP-03 — 共享契约与安全运行时**：Zod API DTO、SAFE_ASSET_COLUMNS、环境校验、密钥环、加解密、日志脱敏、路径与遥测共享能力。
4. **WP-04 — 后端 API 与业务状态控制面**：REST API、Route Handlers、统一中间件、Asset 状态机、Ticket、限流、健康探针、Outbox 和补偿。
5. **WP-05 — 对象存储与基础设施边界**：双桶、S3 客户端、CDN、CORS、生命周期、IAM、Compose 本地依赖及环境验证。
6. **WP-06 — 上传与浏览器准入链路**：Uppy、Worker 预检/指纹、队列、弱网、断点续传与上传 UX。
7. **WP-07 — 媒体处理与分布式转码链路**：探测、准入、标准化、时间轴、编码、Fan-out/Fan-in、恢复和阶段化清理。
8. **WP-08 — 封装、播放器、审校发布、视觉资源与字幕闭环**：PackagingPlan、CMAF/HLS/DASH、DRM、Shaka、P0/P1、VISUAL、Subtitle 和发布原子性。
9. **WP-09 — Data Analytics Module**：独立分析执行、记录、可追溯建议及业务配置使用边界。
10. **WP-10 — 生产化运维与最终验收**：OTel/SLO、供应链、Multi-Arch、部署、DR/备份演练、成本治理、RUNBOOK 和 GO_LIVE_CHECKLIST。

以上顺序是基于当前架构依赖的初步建议；各工作包启动前仍需文档先行细化验收条件。不得在 WP-00 关闭前启动 WP-01。


## WP-01 执行状态更新（2027-01-01）

- GAP-001：Monorepo 工程骨架、Node.js 26.15.0 / pnpm 12.31.0 版本约束、Next.js / Tailwind / shadcn/ui 基础配置纳入 WP-01；必须以 PR CI 通过和冻结锁文件回读作为完成证据。
- GAP-019：WP-01 仅建立 Vitest 单元测试框架及工程工具自身的 100% 覆盖率门禁；业务 API、数据库、E2E 与媒体处理测试尚无被测实现，明确分流到对应工作包。
- GAP-020：PR CI、依赖安全审计、许可证清单、类型检查、lint、格式、单元测试和 Next.js build 纳入 WP-01；PostgreSQL migration check 随 WP-02 引入；多架构镜像、SBOM、Trivy 与部署门禁在生产化阶段启用。
- `main` 当前没有分支保护（GitHub branches API 返回 `protected=false`），rulesets 查询为空；PR required checks 和规则集仍须在 WP-01 验收时核验并配置。未配置前不得声称 main 已受 CI 保护。


## WP-01 最新 CI 实证（2027-01-01）

- PR #4 的正式冻结锁文件 CI run `52997337201` 已成功：Node.js 26.15.0、pnpm 12.31.0、冻结安装、Prettier、ESLint、TypeScript、Vitest 覆盖率、依赖漏洞审计、生产许可证清单及 Next.js production build 全部通过。
- 根级 `pnpm-lock.yaml` 已提交；锁文件由 pnpm 12.31.0 在 GitHub Actions 的 Node.js 26.15.0 容器内生成，不是手工编辑或机器人自动提交。
- Dockerfile 所有阶段和 CI 容器均使用 `node:26.15.0-bookworm-slim`；旧 Node 20.18.1 镜像标签已不再用于构建/运行。
- GAP-019 的业务集成与 E2E 测试仍按各业务工作包分阶段接入；当前 100% 覆盖率只代表已建立的工程工具单元测试。
- GAP-020 的基础 PR CI 已通过；main branch protection 尚未启用（`protected=false`），须在仓库设置中要求 `Quality gates` 检查，完成前不得将门禁治理标记为关闭。


## WP-01 合并后核验（2027-01-01）

- PR #4 已 Squash Merge，main HEAD 为 `90da2f1a6f4fda4d713c1ecbdf71092c13373203`；根级锁文件、Node 26 Dockerfile、npm/pnpm 配置和 Actions PR CI 均已进入 main。
- 最终冻结安装 PR CI run `52997699224` 通过，包含 format、lint、typecheck、unit coverage、dependency audit、license inventory 和 Next build。
- main 当前仍未启用分支保护（`protected=false`），无可见 rulesets；必须要求 `Quality gates` 为 main 的 required check。该治理项完成前，GAP-020/WP-01 不完全关闭。


## WP-01 最终验收（2027-01-01）

- GAP-001：Monorepo 工程骨架、Node.js 26.15.0、pnpm 12.31.0、Next.js/Tailwind/shadcn/ui 基线已合并到 main，PR #4 CI 成功。
- GAP-019：Vitest 工程级单元测试和当前工程工具 100% coverage gate 已通过；业务 API、数据库、对象存储、转码和 E2E 覆盖仍按各业务工作包接入，不在本 GAP 内虚报完成。
- GAP-020：PR Actions 质量门禁已运行通过；冻结锁文件安装、Prettier、ESLint、TypeScript、单元测试、依赖漏洞审计、许可证清单和 Next.js build 均有 CI 证据。
- main Ruleset ID `30985442` 已启用（`active`），匹配默认分支；要求 PR 和 `Quality gates` required status check，禁止删除及 non-fast-forward，bypass actors 为空。branches API 回读 `protected=true`。
- WP-01 所有验收完成，**GAP-001 与 GAP-020 的 WP-01 范围关闭**；GAP-019 仅关闭工程测试框架部分，其余业务测试由对应工作包承接。


## WP-02 执行状态（2027-01-01）

| GAP | WP-02 当前证据 | 状态 | WP-02 验收条件 |
|---|---|---|---|
| GAP-002 | PR #7 已合并；DB drizzle-zod / Zod 契约、金额字符串和 UUIDv7 类型检查通过 | WP-02 部分完成 | 所有数据库插入/读取契约由 Drizzle schema 派生；敏感字段使用安全投影；严格类型检查通过 |
| GAP-003 | PR #7 合并后 CI run `53079380198` success；PostgreSQL 16 空库 migration、DB 单测、集成测试和索引查询计划检查通过；客户端 `max: 1` / `prepare: false` | WP-02 已完成 | 空库 migration 成功；UUIDv7 并发唯一性；NUMERIC(19,4) 契约；无物理 FK；PgBouncer 客户端兼容设置通过类型/配置检查；实际代理服务、认证与池容量测试由 WP-05 基础设施验收完成 |
| GAP-004 | Asset 物理删除保护函数/触发器已在 PostgreSQL 16 集成测试中通过；审计表、身份登记、分区和审计触发器整体延期 | WP-02 已完成 | 空库迁移可重复执行；物理删除 `media_assets` 被数据库拒绝；明确验证审计相关表不存在 |
| GAP-019 | PR #7 合并后 CI run `53079380198` 的数据库单测、PostgreSQL 集成测试和 unit coverage 均通过 | WP-02 已完成；业务/E2E 测试继续分流 | CI 从空数据库执行 migration；集成测试验证数据库实际结果；事务测试完成后回滚 |
| GAP-020 | PR #7 合并后 CI run `53079380198` 在 `ubuntu-24.04` hosted runner 上全绿；冻结安装、migration drift、format、lint、typecheck、DB tests、coverage、security audit、license 和 Next build 均通过 | WP-02 已完成；持续执行 | PR Quality gates 全绿，lockfile 冻结安装和 migration snapshot 检查通过 |

WP-02 数据库模型与迁移规范详见 `docs/DATABASE_SCHEMA.md` 及 `ARCHITECTURE.md` 第五章。审计功能整体延期至接入用户系统后统一设计。PR #7 已合并，merge commit `6b2e862dcf1557b47a071446493973360ac1b273`；合并后 CI run `53079380198` success。WP-02 已关闭。


## WP-03 最终验收状态（2027-01-01）

| GAP | WP-03 当前基线与目标 | 状态 | WP-03 验收条件 |
|---|---|---|---|
| GAP-002 | WP-03 共享 Asset/Resource/Track DTO、上传/QoE 与 Worker Zod contracts 及 DB safe projection 回归测试已合并；Route Handler 仍归 WP-04 | PR #9 已合并；Shared CI run `53084097817` success | DTO 不含 Object Key、存储凭证、永久签名 URL、内部 metadata；测试验证投影字段白名单；typecheck 与 schema tests 通过 |
| GAP-005 | `@video/shared` 实现 Fail-Fast env parser、IAM Role 凭证省略规则、最多三个活动版本 AES-256-GCM 密钥环、路径生成、safeLogger 脱敏 | PR #9 已合并；Shared CI run `53084097817` success | 成对静态凭证约束；production/non-production 防串环境；最多 3 个互异 32-byte keys；vN envelope 加解密与错误测试；路径 traversal 防护；敏感日志字段/签名 URL 脱敏 |
| GAP-017 | 提供 W3C traceparent 校验、创建与 child-span 传播 primitives；不在未接入实际服务前宣称 OTLP exporter 已运行 | WP-03 已完成；Exporter/Collector 待 Web/Worker runtime 接入 | 合法/非法 traceparent、zero IDs、sampling flags、header extraction 测试；运行时 exporter 生命周期由后续接入工作包验收 |
| GAP-019 | Shared tests、DB unit tests、PostgreSQL integration 与 100% coverage 已由正式 PR CI 验证通过 | WP-03 已完成；API/E2E/媒体测试按后续工作包推进 | Shared unit coverage statements/branches/functions/lines 100%；DB tests 与全套 CI 成功 |
| GAP-020 | 完整 Quality Gates 使用 `ubuntu-24.04` hosted runner；CI 包含 shared package test gate；`ubuntu-slim` 仅预留给未来独立轻量 Job | PR #9 Shared CI run `53084097817` 全绿；WP-03 已完成 | frozen install、format、lint、typecheck、shared tests、DB tests、integration、coverage、audit、license、Next build 全绿 |

WP-03 已完成并关闭：PR #9 merge commit `ea8f9d4d986eb581eb3f28eb275abcaefbdd0ba9`；验收 HEAD `96fd440b5b538010d1016c7a6f8e3ffd5516a36d` 的 Shared CI run `53084097817` success，且 merge tree 与验收 HEAD tree 一致。当前唯一开放工作包切换为 WP-04，先完成文档先行设计，尚未开始 Route Handler 实现。

## WP-04 启动设计基线（历史快照，2027-01-01）

**当前唯一开放工作包：WP-04 — 后端 API 与业务状态控制面。状态：实现与集成验证进行中，正式交付 PR #17（Draft）。**

| 设计域 | 本工作包范围 | 文档先行验收要求 |
|---|---|---|
| API inventory / DTO | REST API、Route Handler、请求/响应、Zod schema、错误码与响应 envelope | 逐 endpoint 列明业务目的、输入/输出、依赖；不虚构未定义接口；使用 WP-03 共享 DTO |
| Asset / Ticket 状态 | Asset 状态机、Ticket 生命周期、过期/消费/撤销、失败和并发语义 | 状态迁移表、合法/非法迁移、终态与并发策略可审查 |
| Transaction / Outbox | 事务边界、逻辑引用、幂等、Outbox 事件、重试与补偿 | 每个事务标明读写集合、锁策略与事件；禁止事务内外部 HTTP；Outbox 不作为审计日志 |
| Middleware / operations | 统一 middleware、限流、健康探针、request/trace context | 明确中间件顺序、失败映射、限流边界与探针语义 |
| Integration tests | API route 与 DB branch 测试 | 所有已实现 API route 和 DB branch 有集成覆盖；每项同时断言 HTTP status 与数据库业务结果 |

明确边界：用户认证/授权和业务审计不在 WP-04；对象存储/CDN/IAM 属于 WP-05；浏览器上传 UX 属于 WP-06；媒体处理与转码属于 WP-07。WP-04 先完成 endpoint inventory、状态机、事务/Outbox 与测试矩阵的文档审查，再开始代码实现。


## WP-04 文档先行设计补充（2027-01-01）

| GAP | 本轮证据与设计更新 | 当前状态 | 后续验收 |
|---|---|---|---|
| GAP-002 | WP-03 共享 DTO 已接入 23 个 Route Handler；实际实现端点的 body/query/path 均执行 Zod 校验，安全投影与错误 envelope 已落地 | 实现进行中；等待本轮 Shared CI | 每个 Route Handler 的 query/path/body/response 均由 Zod 校验；DTO 不暴露 Object Key、provider uploadId、密钥和永久签名 URL |
| GAP-006 | 架构清单 23 个 endpoint 均已有 Route Handler；3 份 Web PostgreSQL integration suites 直接导入覆盖全部 23 个路由，已覆盖主要成功路径及部分状态冲突/无效输入/依赖失败 | 基本路径 Shared CI 已通过；剩余错误分支/并发边界继续核验 | 全部 23 个 endpoint 有实现与集成测试；HTTP + DB 双重断言；健康探针、错误映射、只读例外和限流通过测试 |
| GAP-012 | 明确 REVIEW 私有、PUBLISHED 前禁止公开分享、分享只读取 PUBLIC、P0 票据与 ClearKey 边界 | WP-04 设计已补齐；实现依赖 WP-04/WP-05/WP-08 | 状态与资源用途共同校验；REVIEW/SOURCE/ARCHIVE 不进入 Public；发布部分失败不泄漏 |
| GAP-019 | uploads、review-playback、control-plane 三组 PostgreSQL Route Handler integration suites 直接覆盖全部 23 个 endpoint；新增状态冲突、invalid input、dependency unavailable 与 Worker callback 分支断言 | 最新 Shared CI run `53110483205` success（Web integration 30 tests）；完整错误分支、并发竞态及 DB branch 100% 仍未验收 | 每个 endpoint/DB branch 有 HTTP + DB 业务断言；PostgreSQL 16 CI 集成测试全绿 |

用户确认的安全边界：API 身份认证、用户授权、角色权限、管理 API 访问控制和业务审计统一延期至后续用户 3A 系统接入；WP-04 仅实现对象存储直传的短效对象级签名约束和审校内容私有/加密/一次性 Ticket 保护。3A 接入前不得宣称 API 可安全暴露至不可信网络。WP-04 仍是唯一开放工作包。


## WP-04 实现与测试状态更新（2027-01-01）

- 正式工作分支：`feat/wp04-control-plane`；PR #17，当前 Open / Draft。格式化清理提交 `e0bb180dc7603448ca13c3a19b7023bf0d3d9462` 的 Shared CI run `53101778462` 已 success。
- 当前代码已实现架构定义的 23 个 REST endpoint。集成测试分为 `uploads.integration.ts`、`review-playback.integration.ts` 和新增 `control-plane.integration.ts`，按路由直接导入覆盖 23 个 endpoint；本轮源码与测试修正对应的 Shared CI run `53108243097` 已全部通过。
- 源码审查发现并修正 share-play 的 storage mapping SQL 列名不匹配；同时修正 Asset list、SSE 和 Handoff status 对 PostgreSQL timestamp 字符串返回值的处理。
- **不得将 23 个路由均有集成测试入口等同于完整验收。** 仍需逐项完成错误响应、状态冲突、依赖失败、READ_ONLY_MODE 例外、幂等/并发与数据库分支的业务结果断言，并更新最终证据。API 身份认证/授权/审计仍延期至未来 3A 系统接入；WP-05 不提前启动。


### WP-04 集成测试分支加固（2027-01-01）

- 基线 CI run `53103045181`：head `87bbc75731cb66ff407b5a00834e67fc136e6564`，结论 success。该 run 的 format、lint、typecheck、Drizzle history、空 PostgreSQL baseline、shared tests、DB unit/integration、Web API/upload integration、unit coverage、audit、license 和 Next build 全部通过。
- 在此基线上继续补充 archive-url storage dependency failure / invalid query / published-state conflict、publish READ_ONLY_MODE、retry missing source rollback、share invalid body / non-published / CDN unavailable / Asset state conflict、Handoff missing token、deep health degraded、QoE invalid body、Worker missing/failed segment 等数据库业务分支测试。
- Archive URL 签名和 REVIEW directory grant 的 StoragePort 异常现已映射为 503 DEPENDENCY_UNAVAILABLE。当前分支最新 Shared CI run `53108243097` 已全部通过；不得将其外推为完整错误分支及 DB branch 100% 已验收。


- 历史验证：Shared CI run `53104139157` success；Web integration 22 tests 全部通过。新增 REVIEW StoragePort grant failure → 503 DEPENDENCY_UNAVAILABLE 的 Route Handler 集成断言。


- 新增 Sweeper 过期 UploadSession 清理与 cleanup retry 业务结果断言，以及 Review playback 的 Asset missing / status conflict / manifest missing 分支断言；本轮扩展提交对应 Shared CI run `53104986772` 已全部通过。


- 最新验证：Shared CI run `53104986772` success；Web PostgreSQL integration 23 tests 全部通过。Sweeper 过期 UploadSession abort 成功、abort 失败保留 ABORTING 并在 fencing 窗口后重试成功；Review playback 的 missing Asset / 非 REVIEW_READY / missing manifest 均有 DB-backed HTTP 断言。


- Upload StoragePort provider failures（sign/list/head/complete/abort）与 ClearKey ticket/keyring/ciphertext/clear-key-length failure branches 已加入集成测试；对应 Shared CI run `53110256031` 已全部通过。


- 最新验证：Shared CI run `53105850979` success；Web PostgreSQL integration 26 tests 全部通过。上传 StoragePort provider failure 均按 503 映射，UploadSession 保留可恢复状态；ClearKey 的 ticket/keyring/ciphertext/key-size 失败分支有数据库断言。


- 新增 DB concurrency assertions：ShareLink maxViews 原子消费、Worker chunk callback 幂等并发、Handoff token 单次 claim。SSE 300 connection ceiling、overflow 429、consumer abort/cancel release 与 reconnect 已验收；本轮 Shared CI run `53106954704` 已全部通过。


- 并发验证结果：ShareLink maxViews=1 两个并发播放仅一个成功；同一 Worker chunk 的并发 callback 仅一个首次接受、另一个 duplicate；同一 Handoff token 的并发 Upload 初始化仅一个成功 claim。Shared CI run `53106954704` success。SSE connection ceiling 与并发 abort release 仍未关闭。


- SSE consumer cancel cleanup 已修正并加入 reconnect integration test；timer 清理、abort listener 移除与 connection counter release 统一走幂等 close。300 concurrent connections ceiling 压力测试已通过；本轮 Shared CI run `53110483205` 已全部通过。


- 历史验证：Shared CI run `53107364497` success；Web PostgreSQL integration 28 tests 全部通过。SSE consumer cancel 清理与同 IP reconnect 已有测试。


- SSE 并发上限压力测试已加入：300 个同 IP stream 应成功，第 301 个返回 429，全部 cancel 后同 IP 可重新连接；对应 Shared CI run `53107798643` 已全部通过。


- 最新 SSE ceiling 验收：300 个同 IP stream 返回 200，第 301 个返回 429；取消 300 个 stream 后同 IP reconnect 成功。Shared CI run `53108243097` success，Web PostgreSQL integration 29 tests 全部通过。


- 新增 DB-backed 边界测试：Assets cursor 分页第二页、Handoff ticket EXPIRED、ShareLink expired 与 missing PUBLIC manifest、SSE 从 invalid Last-Event-ID fallback 后实际推送 Asset event；本轮 Shared CI run `53109414586` 已全部通过。


- 新增精度与流事件分支：Assets pagination cursor 使用 PostgreSQL 原始微秒 timestamp，测试同一毫秒内分页无遗漏；SSE Date cursor 显式 ISO 序列化，测试 invalid Last-Event-ID fallback 后收到 Asset event。对应 Shared CI run `53109414586` 已全部通过。


- 最新验证：Shared CI run `53109414586` success；Web PostgreSQL integration 30 tests 全部通过。Asset cursor microsecond precision 和 SSE actual event delivery 分支均通过 PostgreSQL 集成测试。


- 新增 malformed Handoff/Share token、revoked ShareLink、Upload status invalid query / unknown session 的错误分支测试；本轮 Shared CI run `53110256031` 已全部通过。


- 最新验证：Shared CI run `53110256031` success；Web PostgreSQL integration 30 tests 全部通过。Malformed token、revoked share、upload status invalid query / missing session 的错误分支已验证。


- 最新完整 Shared CI run `53110483205` success；Web PostgreSQL integration 30 tests 全部通过。23/23 API Route Handler 均有直接 integration import。完整 DB branch 100% 仍未声称完成，剩余未覆盖分支与证据要求继续按 GAP-019 跟踪。


- 当前分支最终核对：Shared CI run `53110712003` success；PR #17 仍 Open / Draft。23 个 API Route Handler 与 23 个直接集成测试入口一一对应；Web PostgreSQL integration 30 tests 全部通过。完整 DB branch 100% 尚未声称完成。

 
### WP-04 上传生命周期分支审计增量（2027-01-01）

- 在原有 PostgreSQL 上传集成套件中补充三类边界验证：过期 ACTIVE Session 的签名/完成请求均返回 409 且数据库仍保持 ACTIVE/UPLOADING，随后显式 Abort 完成清理；ABORTED Session 的重复 Abort 保持幂等，已终止幂等键重放返回 409；COMPLETING Session 在对象已存在且大小正确时通过 HEAD-object 恢复分支完成数据库状态与 START_MASTER Outbox 事件。
- 这些用例扩展了 upload-session 状态机的 DB-backed HTTP + 状态断言；它们不构成整个 WP-04 所有数据库分支 100% 覆盖的证明。完整分支覆盖仍需以源码逐分支盘点及最终 CI 证据确认。


### WP-04 健康探针异常分支审计（2027-01-01）

- 健康检查补充正常、缓存命中、缓存过期后 StoragePort 显式不可用，以及 StoragePort.health() 抛错的 Route Handler 断言；Storage health 检查异常统一降级为 503/degraded，而不向调用方泄漏为未处理的 500。


### WP-04 Sweeper 与 Outbox 恢复分支验收（2027-01-01）

- stale `COMPLETING` Session 的 Sweeper 分支已由 Shared CI run `53118736558` 验证：对象不存在时保持 COMPLETING 且不计失败；HEAD 依赖异常计入失败并保留状态；对象存在但大小不匹配不完成；对象存在且大小匹配时完成 Session、Asset 并创建唯一 START_MASTER 事件。
- 同一 run 的 Web PostgreSQL integration 31 tests 全部通过（control-plane 17、uploads 6、review-playback 5、outbox 3）。健康探针异常降级及 30 秒缓存分支由 run `53118011274` 验证。下一批补充 Outbox 过期 PROCESSING lease 回收与旧 lease token fencing，当前提交待 CI。


### WP-04 Outbox dispatcher 分支审计增量（2027-01-01）

- Shared CI run `53120341623` 已通过 SSE polling DB failure 测试，Web integration 共 33 tests / 5 files；SSE stream 在 read query reject 时发送 `DEPENDENCY_UNAVAILABLE` 并完成 cancel cleanup。
- 当前新增 Outbox dispatcher ready/success、worker dispatch failure/backoff、安全错误码，以及 dispatch 期间 lease 被替换后的 `leaseLost` 计数与 DB 状态断言。过期 PROCESSING lease 回收和旧 token fencing 已随本提交一并等待 CI 验证。


### WP-04 Outbox dispatcher 与数据库健康探针增量（2027-01-01）

- Outbox lease/dispatcher 扩展由 Shared CI run `53120888589` 全绿验证：Web integration 36 tests（control-plane 17、uploads 6、review-playback 5、outbox 7、SSE failure 1）。包含过期 lease reclaim、attempts 递增、旧 token fencing、dispatch success/failure/backoff/leaseLost。
- 本轮新增独立隔离的 system health 数据库探针失败测试：writeSql 失败时数据库标记 unavailable、storage 保持 ok、返回 503/degraded，并验证缓存命中避免重复探针。该用例待当前提交 CI 验证。


### WP-04 Sweeper ticket 与 Outbox archive 生命周期（2027-01-01）

- Outbox advisory-lock contention 与 empty-claim 分支已由 Shared CI run `53121994795` 全绿验证，Web integration 39 tests 全部通过。
- 本轮增加 Sweeper 历史生命周期集成断言：删除过期 PlaybackTicket；删除过期 ACTIVE/REVOKED HandoffTicket 但保留 CLAIMED；归档超过 7 天的 COMPLETED Outbox event，覆盖 archive 新增与 `ON CONFLICT` 更新两条路径，同时保留未达到保留期限的事件。该组测试待当前提交 CI。


### WP-04 Sweeper retention 与 Handoff 状态分支（2027-01-01）

- Sweeper ticket/Outbox archive 生命周期由 Shared CI run `53122989371` 全绿验证：Web integration 40 tests；PlaybackTicket 过期删除、HandoffTicket 过期 ACTIVE/REVOKED 删除而保留 CLAIMED、Outbox 7 天归档新增与 ON CONFLICT 更新，以及近期事件保留均有 DB 状态断言。
- 本轮扩展 Handoff API 状态分支：ACTIVE 过期时 status 返回 EXPIRED 且 claim 返回 404；上传初始化 claim 后 status 返回 CLAIMED/assetId，重复 claim 返回 404；Abort 后 status 返回 REVOKED。该提交待 CI。


- Upload reconciliation transaction failure test passed Shared CI run `53124021588`: verified a successful object HEAD followed by DB transaction rejection increments failure without claiming completion, with exactly one HEAD/read attempt.
- Shared CI confirms 41 Web PostgreSQL/API integration tests across 7 files; the DB failure path is isolated by mocking only the DB boundary, without changing the shared test database.

### WP-04 Handoff 状态转换与创建持久化失败（2027-01-01）

- Handoff ACTIVE/EXPIRED/CLAIMED/REVOKED 状态与 claim 约束由 Shared CI run `53124021588` 全绿验证；Sweeper retention 也通过，Web integration 41 tests / 7 files。
- 本轮新增 Handoff 创建持久化失败隔离测试，验证数据库写入异常映射为 503 / DEPENDENCY_UNAVAILABLE，且不泄漏底层异常。该测试待 CI。


### WP-04 Finalizer / Handoff / Sweeper rollback branch increment（2027-01-01）

- 新增 PostgreSQL 真实数据库分支：UploadSession 处于 COMPLETING、Asset 已不再处于 UPLOADING 时，Finalizer 返回 409，事务回滚，Session 保持 COMPLETING，且不产生 START_MASTER；源码同时收紧为 Asset 更新必须恰好命中一行，避免不一致状态下重复发出 worker event。
- 新增 Handoff CLAIMED → CONSUMED 与 UploadSession COMPLETED、Asset TRANSCODING、唯一 START_MASTER 的同事务数据库断言。
- 新增 Sweeper Provider abort 成功但最终数据库事务失败的故障注入：通过临时 PostgreSQL trigger 拒绝 ABORTING → ABORTED，验证事务回滚后 Session 仍 ABORTING、Asset 仍 UPLOADING；移除 trigger 后下一轮 Sweeper 成功恢复。
- Shared CI run `53133877703` for head `b86aee8827d050c9209b742006f6cdf7b22d4161` passed all quality gates. Web PostgreSQL/API integration: 51/51 tests across 10 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 and statement/branch/function/line coverage all 100%. The three added PostgreSQL scenarios pass, including rollback and subsequent Sweeper recovery. GAP-019 remains open pending full source-to-test reconciliation.


### WP-04 Upload completion / Manual Abort 并发竞态（2027-01-01，待 CI）

- 在 completion 已取得 provider parts、尚未执行 ACTIVE → COMPLETING 条件更新的窗口暂停请求；Manual Abort 抢先提交 ABORTED 后，completion 必须返回 409，且不得执行 multipart completion 或产生 START_MASTER。
- PostgreSQL 集成测试同时断言 UploadSession=ABORTED、Asset=ABORTED、Outbox START_MASTER=0。该用例当前仅为源码/测试增量，必须由当前提交 CI 通过后才可记为验收证据；GAP-019 仍开放。


### WP-04 Handoff terminal-ticket retention reconciliation — pending CI

- Source audit identified expired `CONSUMED` Handoff tickets were excluded from Sweeper deletion despite being terminal. The Sweeper predicate and PostgreSQL integration test now cover deletion of expired ACTIVE/REVOKED/CONSUMED tickets and preservation of expired CLAIMED tickets.
- Pending current-head CI. This closes only the identified retention branch if CI passes; GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Sweeper CONSUMED Handoff retention — CI verified

- Expired `CONSUMED` Handoff tickets are now deleted by Sweeper; expired `CLAIMED` tickets remain retained. The PostgreSQL integration test asserts ACTIVE/REVOKED/CONSUMED deletion and CLAIMED preservation.
- Shared CI run `53158452459` passed on head `05de1c8e557060028f9abec745f98f15d03068a8`; Web API/upload PostgreSQL integration 70/70 across 11 files. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Control-plane Outbox write rollback — pending CI

- Added a PostgreSQL-backed failure-injection test for `START_MASTER` retry, `START_PUBLISHER` publish and `START_PACKAGER` final Worker callback. Each failure must roll back the preceding Asset/Segment transition and emit no event; retry after removing the trigger must succeed.
- Pending current-head CI. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Control-plane Outbox rollback branches — CI verified

- PostgreSQL integration injects failure for retry `START_MASTER`, publish `START_PUBLISHER` and final Worker callback `START_PACKAGER`. All three preceding Asset/Segment state changes roll back with zero event rows; each operation succeeds after removing the trigger.
- Shared CI run `53159375197` passed on head `885d5cf79e96c103b7e95dd4e3a7125478546b23`; Web API/upload PostgreSQL integration 71/71 across 11 files, control-plane 23/23. GAP-019 remains open pending exhaustive source-to-test reconciliation.


### WP-04 ShareLink view-consumption rollback — pending CI

- PlaybackTicket insert failure must roll back the preceding ShareLink view_count increment. PostgreSQL integration now asserts zero consumed views/tickets on failure and exactly one of each after retry.
- Shared CI run `53272413038` passed on head `cf5dfe940424e56dc0fb3cbc2032da832791f23b`; Web API/upload PostgreSQL integration 75/75 across 11 files. The test invalidates the REVIEW mapping during grant creation and verifies 404 with no PlaybackTicket. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 ShareLink PlaybackTicket rollback — CI verified

- PlaybackTicket insert failure after view_count update rolls back both writes; after removing the injected failure, retry consumes one view and persists one ticket.
- Shared CI run `53159784159` passed on head `af30a25544dd3ac4eef72d6c2c7d850ee380cd10`; Web API/upload PostgreSQL integration 72/72 across 11 files, control-plane 24/24. GAP-019 remains open pending exhaustive source-to-test reconciliation.


### WP-04 Worker callback Asset-reference/state validation — pending CI

- Added application-layer logical reference validation for Worker chunk completion: Asset must exist and non-duplicate Segment completion requires TRANSCODING status. PostgreSQL tests cover missing Asset and FAILED Asset, asserting no Segment transition or START_PACKAGER event.
- Pending current-head CI. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 ShareLink and Worker logical-reference branches — CI verified

- ShareLink PlaybackTicket insert failure rolls back view_count; retry consumes one view and persists one ticket. Worker chunk callback validates the logical Asset reference and requires TRANSCODING for non-duplicate completion; missing Asset returns 404 and non-TRANSCODING returns 409 without changing Segment or emitting START_PACKAGER.
- Shared CI run `53160347293` passed on head `ddbc768a0d8842036a1c7cba30ffe913a80641cf`; Web API/upload PostgreSQL integration 73/73 across 11 files, control-plane 25/25. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Review playback Asset-state TOCTOU — pending CI

- Review playback rechecks Asset status under `FOR SHARE` immediately before ticket persistence, closing the gap between the initial status read and external grant creation. PostgreSQL test proves an Asset changed to FAILED during grant creation receives no PlaybackTicket.
- Pending current-head CI. GAP-019 remains open.


### WP-04 Review playback Asset-state recheck — CI verified

- After external storage grant creation, the route re-locks the Asset FOR SHARE and revalidates REVIEW_READY before persisting PlaybackTicket. A deterministic test changes Asset to FAILED during grant creation and asserts 409 with no ticket row.
- Shared CI run `53160811687` passed on head `a05f6ec87905084f0b0e4f4033e9691bb0727fb5`; Web API/upload PostgreSQL integration 74/74 across 11 files, control-plane 26/26. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Archive URL state/mapping recheck — pending CI

- Archive URL issuance now revalidates Asset lifecycle and the same validated ARCHIVE mapping after external signing, under short row locks. A deterministic test changes the Asset to PUBLISHED during signing and asserts no signed URL is returned.
- Pending current-head CI. GAP-019 remains open.


### WP-04 Review playback and Archive URL post-I/O rechecks — CI verified

- Review playback re-locks and revalidates REVIEW_READY after external grant creation; deterministic test changes the Asset to FAILED during grant creation and confirms no PlaybackTicket. Archive URL re-locks the Asset and the same validated ARCHIVE mapping after signing; deterministic test changes the Asset to PUBLISHED during signing and confirms no signed URL is returned.
- Shared CI run `53161223435` passed on head `8187566e4f3d7e7b9505d2f29f0c72f6865552b0`; Web API/upload PostgreSQL integration 74/74 across 11 files, control-plane 26/26. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Review manifest mapping TOCTOU — CI verified

- Post-grant review playback checks that the same manifest object key still belongs to a VALID REVIEW VIDEO_MANIFEST mapping for the Asset, using short row locks. A deterministic PostgreSQL test invalidates the mapping during grant creation and verifies no PlaybackTicket is written.
- Pending current-head CI. GAP-019 remains open.


### WP-04 COMPLETING reconciliation negative evidence — CI verified

- PostgreSQL integration now exercises missing provider object and wrong-size provider object for stale COMPLETING sessions. It asserts unchanged COMPLETING/UPLOADING states and zero START_MASTER events; both remain retryable/investigation-required rather than being guessed as failed or aborted.
- Shared CI run `53273344815` passed on head `7d0cf78585981f6b5d8ba8634a4e11ebfbb47952`; Web API/upload PostgreSQL integration 76/76 across 11 files. The test restores fixture state so later Sweeper tests remain isolated. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Upload Part signing TOCTOU — pending CI

- PostgreSQL integration forces Manual Abort to win while external part signing is paused. The post-sign state recheck returns 409 and does not expose signed URLs; Session and Asset remain ABORTED. The route reuses loadActiveSession after the external signing call; no external call is made inside a DB transaction.
- Shared CI run `53275391922` passed on head `8cb12a3f3c36aef8f062e96f2894dc464cd44468`; Web API/upload PostgreSQL integration 77/77 across 11 files. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 COMPLETING reconciliation provider HEAD failure — CI verified

- PostgreSQL integration injects a provider HEAD dependency failure for a stale COMPLETING upload. Reconciliation counts the item as failed and preserves COMPLETING/UPLOADING with zero START_MASTER events; fixture state is restored after assertions.
- Shared CI run `53276139110` passed on source baseline `af81ba1c4a6d8f0a00cc6de1f5266f4201bdd470`; Web API/upload PostgreSQL integration 78/78 across 11 files. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Concurrent Sweeper UploadSession claim — CI verified

- A deterministic PostgreSQL integration test pauses one Sweeper in the external abort call after its transactional claim, invokes a second Sweeper, and verifies the second finds zero eligible uploads and does not issue another provider abort. The first then commits the terminal UploadSession=ABORTED and Asset=ABORTED state.
- The claim path uses `FOR UPDATE SKIP LOCKED` and transitions ACTIVE→ABORTING with a refreshed `updated_at` before the transaction ends; provider I/O remains outside the transaction. This closes only the concurrent-Sweeper claim test gap, not the exhaustive WP-04 state reconciliation.
- Shared CI run `53276927832` passed on source/test commit `3945e30d1b55505bc5d2925c8ab2167fcb828a55`; Web API/upload PostgreSQL integration 79/79 across 11 files. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 Manual Abort / Sweeper finalization race — CI verified

- A deterministic PostgreSQL test pauses Sweeper in provider abort after its ABORTING claim, lets Manual Abort commit UploadSession=ABORTED, Asset=ABORTED and Handoff=REVOKED, then resumes Sweeper. Sweeper now recognizes this exact terminal state as idempotent success, reporting uploadsAborted=1 and cleanupFailed=0 rather than a false failure.
- The StoragePort abortMultipart contract explicitly requires at-least-once idempotency for retry/concurrent calls after provider-side multipart removal. Inconsistent session/Asset/Handoff combinations still fail closed; provider I/O remains outside database transactions.
- Shared CI run `53277576483` passed on source/test commit `de57bcc2af85ceaab991fcf76c341a9d01a6d807`; Web API/upload PostgreSQL integration 80/80 across 11 files. GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation.


### WP-04 UploadSession EXPIRED state reconciliation — CI verified

- Closed the enum/architecture/source mismatch for timeout handling. Sweeper commits ACTIVE→EXPIRED independently, then claims EXPIRED→ABORTING under `FOR UPDATE SKIP LOCKED`; a failed claim preserves EXPIRED for retry. Manual Abort can also resume EXPIRED; provider I/O remains outside DB transactions.
- Removed UploadSession.FAILED from Drizzle schema, initial migration SQL and snapshot because no writer or transition existed; processing failures remain Asset.FAILED. Added PostgreSQL tests for durable EXPIRED after injected claim failure and Manual Abort from EXPIRED.
- Shared CI run `53280241190` passed on `ef35783fadc6788614e93b403f342e3c582be2a5`: Web API/upload integration 82/82 across 11 files, Shared contracts 48/48, DB unit 17/17, DB integration 4/4, unit 18/18, all four coverage metrics 100%, Drizzle generation clean, empty-PostgreSQL migration passed, Next build passed. This closes the specific EXPIRED mismatch only; GAP-019 remains open pending exhaustive source-to-test DB state reconciliation.


### WP-04 Bounded EXPIRED marking — CI verified

- Timeout marking is bounded to 100 rows per invocation, selected with `FOR UPDATE SKIP LOCKED`; the ACTIVE→EXPIRED update checks affected rows and commits independently from EXPIRED→ABORTING cleanup claim. This closes the unbounded marking concern while retaining the durable EXPIRED recovery path.
- Shared CI run `53280612010` passed on `99087f367521ac02b1870ef495cae9d88ff98b0e`; Web API/upload integration 82/82 across 11 files and all four coverage metrics 100%. GAP-019 remains open pending exhaustive source-to-test state reconciliation.

### WP-04 COMPLETED / ABORTED terminal cross-table idempotency — verified

- Source audit found that repeated complete returned success from UploadSession=COMPLETED without checking Asset, Handoff or the persisted START_MASTER job; the transactional finalizer's recovery branch also did not validate the complete terminal tuple. Repeated abort similarly returned success from UploadSession=ABORTED without validating Asset/Handoff.
- Finalizer now locks and validates UploadSession + Asset + associated Handoff. A COMPLETED retry is accepted only for Asset=TRANSCODING, no Handoff or one CONSUMED Handoff, and exactly one upload-completion START_MASTER event correlated by Outbox.created_at = UploadSession.completed_at; it returns that original jobId even when later Asset retries create additional START_MASTER events. The normal COMPLETING path requires Asset=UPLOADING and no Handoff or one CLAIMED Handoff before the atomic COMPLETED/TRANSCODING/Outbox/CONSUMED commit.
- Manual Abort's already-ABORTED branch now validates the exact terminal tuple: UploadSession=ABORTED, Asset=ABORTED, and no Handoff or one REVOKED Handoff. Inconsistent terminal tuples fail closed.
- Added PostgreSQL integration assertions for repeated complete returning the original jobId, preserving it across a later Asset retry, and rejecting inconsistent Asset/Handoff states; repeated abort also rejects inconsistent Asset/Handoff states. Shared CI run `53282994225` passed on head `19b484b60984c0c7a832d441437f1415add4e7e5`: Web API/upload PostgreSQL integration 84/84 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements/branches/functions/lines all 100%; format, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open.

- Idempotency identifies the unique upload-completion START_MASTER by matching Outbox.created_at to UploadSession.completed_at (both are transaction timestamps), rather than requiring only one START_MASTER for the Asset. This preserves the original completion jobId after a later FAILED→TRANSCODING retry legitimately creates another START_MASTER event.

### WP-04 affected-row and concurrent terminal branches — verified

- Finalizer now has PostgreSQL failure-injection coverage for zero-row UploadSession COMPLETING→COMPLETED, Asset UPLOADING→TRANSCODING and Handoff CLAIMED→CONSUMED updates. Each mismatch rolls back the entire terminal transaction; after trigger removal, retry converges to COMPLETED/TRANSCODING/CONSUMED with one completion-bound Outbox event.
- Manual Abort now has equivalent zero-row coverage for UploadSession ABORTING→ABORTED, Asset UPLOADING→ABORTED and Handoff CLAIMED→REVOKED. Every partial transition rolls back and remains retryable.
- Sweeper now checks the exact affected-row count for EXPIRED→ABORTING cleanup claims. Integration tests suppress both ACTIVE→EXPIRED marking and EXPIRED→ABORTING claim updates, prove the durable state is preserved, then recover. Additional tests suppress each Sweeper terminal update (UploadSession, Asset, Handoff), verify rollback and retry to ABORTED/ABORTED/REVOKED.
- Extended the concurrent-finalizer-wins test to include a claimed Handoff that the winning finalizer already changed to CONSUMED. The losing finalizer accepts only the consistent terminal tuple and returns the persisted jobId.
- Shared CI run `53283818258` passed on code/test head `2dad8e565936be48bf0ae1248876e6fb43c34137`: Web API/upload PostgreSQL integration 88/88 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open pending remaining source-to-test mapping.

### WP-04 Outbox/Handoff cardinality and completion-event integrity — verified

- Added PostgreSQL coverage for a COMPLETED/TRANSCODING tuple with its completion-bound START_MASTER event missing (repeat complete fails closed), then restored the original event and verified the original jobId is returned. A second event with the same completion transaction timestamp is also rejected as ambiguous.
- Added PostgreSQL coverage for multiple Handoff tickets associated with one Asset. Finalizer rejects the cardinality mismatch before changing Asset, consuming either ticket or inserting START_MASTER; UploadSession remains COMPLETING for investigation/recovery.
- Shared CI run `53284237892` passed on code/test head `d82aa700665247ffb4faf729ca1b3ea9d10cbac0`: Web API/upload PostgreSQL integration 90/90 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open pending the remaining source-to-test DB state mapping.

### WP-04 archived Outbox and locked terminal rechecks — verified

- Completion idempotency now searches both live Outbox and Outbox history archive, correlating live Outbox.created_at or archived original_created_at to UploadSession.completed_at. A completed upload remains idempotent after the seven-day Outbox archival lifecycle; a duplicate completion event across live/archive sources is rejected.
- Manual Abort and Sweeper zero-row recovery branches re-read UploadSession + Asset under row locks before accepting an already-ABORTED terminal tuple, and still require no Handoff or one REVOKED Handoff.
- Shared CI run `53284722238` passed on current source/test head `331f1d989ab52bfbcdce9e296177b651c5a90213`: Web API/upload PostgreSQL integration 91/91 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open pending remaining state-matrix reconciliation.

### WP-04 abort terminal race rechecks — CI verified

- Manual Abort and Sweeper lock Handoff first, then UploadSession and Asset, and recheck the full terminal tuple in zero-row winner branches. A concurrent winner is accepted only for ABORTED / ABORTED / (no Handoff or REVOKED); an inconsistent Handoff cannot be hidden by matching Session and Asset statuses.
- Existing integration coverage exercises Manual Abort vs Sweeper, concurrent Sweeper claims, and zero-row branches for Finalizer, Manual Abort and Sweeper with rollback/retry assertions. CI run `53284722238` passed on `331f1d989ab52bfbcdce9e296177b651c5a90213`; Web API/upload integration 91/91 and all unit coverage metrics 100%. GAP-019 remains open; real S3/COS, browser E2E and production deployment acceptance remain deferred.


## 2027-01-02 — WP-04 Worker distinct-final-chunk concurrency — CI verified

- Closed one concrete Worker callback concurrency gap: two different final Segment callbacks could both hold an Asset `FOR SHARE` lock and count while the other transaction's Segment update was still uncommitted, leaving all Segments `SUCCEEDED` without a `START_PACKAGER` event.
- The route now locks Asset `FOR UPDATE` before Segment `FOR UPDATE`, serializing same-Asset chunk completion. A deterministic PostgreSQL test forces the previous interleaving and verifies one callback reports completion, all Segment rows are `SUCCEEDED`, and exactly one packaging event is persisted.
- Shared CI run `53290143423` passed on `0da1ddd7b5c598fd58ce8af7bdc892ff7e6a8cc2`: Web API/upload integration 92/92; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the identified distinct-final-chunk interleaving. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 ShareLink logical-reference and affected-row branches — CI verified

- ShareLink playback now has PostgreSQL response + persisted-state assertions for a missing PUBLIC manifest (404; no view consumption or PlaybackTicket), orphan ShareLink→Asset reference (409; no view/ticket), and Asset no longer PUBLISHED (409; counters unchanged).
- A trigger-suppressed conditional `view_count + 1` update covers the zero-row affected-row branch: the route returns 409, the counter remains zero and no PlaybackTicket is inserted. Trigger/function cleanup is in `finally`.
- The orphan logical reference is seeded directly into `asset_share_links`; no physical Asset deletion is attempted, preserving the `prevent_media_asset_delete()` guard.
- Final Shared CI run `53290821438` passed on `3b370f8012dc361ae1effa7b6cf1a75d6cc58a4e`: Web API/upload integration 92/92; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the identified ShareLink branches. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Archive URL post-sign mapping revalidation — CI verified

- PostgreSQL integration now invalidates the exact ARCHIVE mapping during external signing and asserts the post-sign route returns 404 while the mapping remains INVALID. No signed URL is returned.
- Existing branches verify valid mapping, invalid query, provider failure, missing track, already-PUBLISHED Asset, and Asset transitioning to PUBLISHED during signing.
- The post-sign missing-Asset check remains defensive; `prevent_media_asset_delete()` prohibits physical Asset deletion, and tests do not bypass the no-physical-delete invariant.
- Shared CI run `53291276904` passed on `7cc6ebb1b09ab7945248d5f22daa9f0d1e8b77de`: Web API/upload integration 92/92; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the post-sign mapping invalidation branch. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Publish / Retry missing-Asset branches — CI verified

- Publish and retry now have PostgreSQL response + persisted-state assertions for valid-but-absent Asset IDs. Both return 409, with no Asset row and no Outbox event for the missing aggregate.
- Existing tests cover non-eligible Asset states, successful transitions, missing retry source, repeat requests and Outbox failure rollback.
- Shared CI run `53291532463` passed on `c4e2dc61ff5f031f795a40ca2b7662754deaf93`: Web API/upload integration 92/92; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the missing-Asset branches for publish/retry. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 ShareLink create missing-Asset branch — CI verified

- ShareLink creation now has a PostgreSQL assertion for a valid but absent Asset ID: response 404 and no ShareLink row persisted.
- Shared CI run `53291778406` passed on `d6ddbc8ca92b242e86bb1f557e16ebed17315bec`: Web API/upload integration 92/92; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the missing-Asset branch for ShareLink creation. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Handoff claim missing-token branches — CI verified

- `claim` is a read-only validation endpoint; the state-changing CLAIMED transition belongs to upload initialization. PostgreSQL integration now asserts 404 for malformed opaque tokens and for well-formed tokens whose digest has no ticket row; the absent-digest case verifies zero matching rows.
- Existing coverage verifies ACTIVE validation (200, still ACTIVE), expired/repeated/non-ACTIVE claim (404), claim/status DB read failures (503), and status projections for ACTIVE/EXPIRED/CLAIMED/CONSUMED/REVOKED. Upload lifecycle tests verify persisted CLAIMED/CONSUMED/REVOKED transitions, rollback and concurrency.
- Shared CI run `53292299866` passed on `b487054f391e8c21a02f51b959ca71e0b302004f`: Web API/upload integration 92/92; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the two missing-token claim branches. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Handoff / Upload initialization / missing-session branches — CI verified

- Handoff claim malformed and valid-but-absent opaque tokens both return 404; the absent digest has no persisted ticket row. Existing tests cover ACTIVE read-only validation, expiry, repeated/non-ACTIVE state, DB failures and all five status projections.
- Upload initialization validates Idempotency-Key and extension/MIME before side effects; provider multipart create failure leaves no Asset/UploadSession rows; replay rejects non-UPLOADING Asset and no-ACTIVE-session states without creating duplicates.
- Unknown session IDs return 404 for status, sign-parts, complete and abort; no UploadSession row or provider multipart side effect exists.
- Shared CI run `53293263275` passed on `6986cc37b77ed1ad6fc8929b804a6e5182fac99d`: Web API/upload integration 95/95; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only these identified branches. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Manual Abort multiple-Handoff guard — CI verified

- Manual Abort now has an explicit PostgreSQL integration assertion for two CLAIMED Handoff logical references on one Asset. It returns 409 and retains UploadSession ABORTING / Asset UPLOADING / both Handoffs CLAIMED; after removal of the duplicate reference, retry commits ABORTED / ABORTED / REVOKED.
- Shared CI run `53293525539` passed on `e2e1e76aa8b42419bc7c72ffa46afca409fa96c4`: Web API/upload integration 96/96; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the multiple-Handoff Manual Abort branch. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Sweeper multiple-Handoff guard — CI verified

- Sweeper now has explicit PostgreSQL evidence for multiple CLAIMED Handoff logical references on one Asset: first run records cleanup failure and retains UploadSession ABORTING / Asset UPLOADING / both Handoffs CLAIMED; after removal of the duplicate and retry eligibility, it commits ABORTED / ABORTED / REVOKED.
- Shared CI run `53293937316` passed on `ffd207e34cb40c3b4cbba03ce829128aed4b3dbf`: Web API/upload integration 97/97; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the multiple-Handoff Sweeper branch. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Review playback / ClearKey ticket-consumption outcomes — CI verified

- ClearKey tests now assert the one-time PlaybackTicket row is absent after successful consumption and after later 403/503 outcomes (Asset state conflict, missing plan, missing key-ring configuration, invalid ciphertext, invalid key length). Replay returns 404.
- Review-session creation tests assert no ticket row on storage-grant failure, non-REVIEW_READY Asset, missing manifest, and post-grant Asset/mapping invalidation. The route only inserts the ticket after successful grant and post-grant revalidation.
- Shared CI run `53294225068` passed on `f7ae304dc23ae1356ff3b411e39f597ac161968e`: Web API/upload integration 97/97; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only these review-playback/ClearKey persisted-outcome assertions. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 ShareLink absent-token / CDN dependency outcomes — CI verified

- Share playback now tests a valid-but-absent opaque token (404, zero digest rows) and missing CDN configuration (503, no view increment, no PlaybackTicket).
- Existing tests cover malformed/expired/revoked/exhausted links, Asset missing/non-PUBLISHED, missing PUBLIC manifest, zero-row view increment, concurrent max-view consumption and PlaybackTicket insertion rollback.
- Shared CI run `53294517531` passed on `b3b05120c33d91410c0ea1e25c0936d98db444fe`: Web API/upload integration 97/97; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only these ShareLink branches. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Asset list cursor / grouped count branches — CI verified

- Asset list tests now cover malformed cursor payload, invalid UUID, invalid timestamp, invalid limit and unsupported status (400). Pagination fixtures share the same created_at to verify `(created_at, id)` tie-breaker without duplicate/missing rows. Counts assert all seven supported states.
- Shared CI run `53295578022` passed on `d2a69a9c3ea3dcb3f4a2025e10b73a7fa1cca759`: Web API/upload integration 97/97; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the listed Asset list/count branches. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Health DB failure and Archive URL post-sign logical-reference disappearance — CI verified

- Health DB-failure integration now mocks the read-only `readSql` probe and verifies the cached degraded 503 response.
- Archive URL integration verifies that disappearance of `storage_mappings`, `logical_tracks`, or `track_artifacts` during external signing is rejected by the final transaction recheck (404; no URL returned).
- The defensive `currentAsset`-missing branch is separately tested at the route transaction boundary with a mock result. The test preserves the `prevent_media_asset_delete()` invariant and does not disable the trigger.
- Shared CI run `53306314810` passed on `1fed7a8ab86d909d051ff72a32f27f65828abc1f`: Web API/upload integration 101/101; unit 19/19; all configured coverage metrics 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only the enumerated cases. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real object-storage, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Worker chunk completion affected-row and Outbox rollback — CI verified

- Worker callback Segment update now includes the observed prior status and `RETURNING id`; zero rows returns 409. PostgreSQL integration injects a trigger-suppressed update and confirms Segment remains PENDING.
- PostgreSQL integration also injects START_PACKAGER Outbox insert failure and verifies the transaction rolls back the Segment update, leaving PENDING and no Outbox event.
- Shared CI run `53307138820` passed on `88825d975374daaa57965ec7179ccebc36d74cfd`: Web API/upload integration 102/102; unit 19/19; all configured coverage metrics 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; format, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- This closes only these Worker branches. GAP-019 remains open for exhaustive source-to-test route/branch/affected-row reconciliation; Worker API identity/authentication remains deferred to unified user 3A.


## 2027-01-02 — WP-04 Share playback malformed CDN URL atomicity — CI verified

- URL construction is moved into the share-play PostgreSQL transaction and precedes the view counter increment and PlaybackTicket insert.
- A malformed CDN base is covered by a PostgreSQL integration case asserting a 500 response with no persisted view increment or ticket. Shared CI run `53308731001` passed on `8809498a4f52c7f8f04d81a1438d77c3152b0d64`: Web API/upload integration 102/102; unit 19/19; all configured coverage metrics 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next build passed. This does not close GAP-019.


## 2027-01-02 — WP-04 ClearKey concurrent ticket consumption — CI verified

- Added a same-ticket concurrent request test for the atomic `DELETE ... RETURNING` consume path. Expected outcomes: exactly one 200 with the key, one 404 replay, and zero remaining ticket rows.
- CI run `53310961956` passed on `04e80be6ebfb08ea4e862be765603e349a818d78`: Web API/upload integration 103/103; review-playback integration 7/7; unit 19/19; all configured coverage metrics 100%; Shared 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next build passed. GAP-019 remains open.


## 2027-01-02 — WP-04 review play-session PlaybackTicket persistence failure — CI verified

- Added a PostgreSQL integration failure injection after successful Storage Grant creation, rejecting PlaybackTicket INSERT. Assertions verify HTTP 500, no persisted ticket, and no grant credentials or ticket in the response.
- Grant expiry is configured at 1,800 seconds; ticket expiry is 30 seconds. No StoragePort revocation operation currently exists, so the already-created but unreturned grant is left to expire. This does not establish real provider revocation or S3/COS behavior.
- Shared CI run `53312130268` passed on source/test head `25bfb2c9b8863fd9e84272538b75dd810e4bad70`: Web API/upload integration 104/104 across 11 files; review-playback 8/8; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all configured coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next build passed.
- This closes only this review-session failure outcome; GAP-019 remains open for exhaustive source-to-test reconciliation. Real Storage provider acceptance remains deferred.


## 2027-01-02 — WP-04 QoE Telemetry schema and route outcome coverage — CI verified

- Added shared contract boundary tests for QoE numeric limits, integer count, string lengths, selectedHeight and Asset UUID; empty payload remains invalid.
- Added route-level PostgreSQL coverage for optional/no Asset association, existing and missing Asset association, empty payload, unchanged Asset status, zero Outbox mutation, and injected Asset lookup DB failure (500 INTERNAL_ERROR).
- Shared CI run 53312905909 passed on 45e316c893bf2ab5d9a9d0dbb5b8eda0da77ea57: Web API/upload integration 105/105; control-plane 39/39; review-playback 8/8; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 and all configured coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next build passed.
- This closes only these QoE branches. GAP-019 remains open for exhaustive source-to-test reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Asset List / Counts DB failure branches — CI verified

- Added PostgreSQL integration failure injection for both Asset list and grouped-count read paths. Each handler returns HTTP 500 with `INTERNAL_ERROR`; no route implementation change was required.
- Shared CI run `53313731421` passed on source/test head `82904d920ff79bfc9edd8e07656f07a79e01389e`, including formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, Shared/security runtime tests, DB unit/integration, Web API/upload integration, unit coverage, dependency/license audits and Next.js build.
- This closes only these two DB-failure outcomes. GAP-019 remains open for exhaustive source-to-test route/branch/affected-row reconciliation. Real object-storage, browser E2E and production deployment acceptance remain deferred; PR #17 remains Open / Draft / not merged and WP-05 remains blocked.


## 2027-01-02 — WP-04 Asset SSE abort cleanup and reconnect — CI verified

- The SSE AbortSignal integration now asserts stream completion and successful reconnect using the same client key, proving that abort releases the process-local per-client connection slot.
- Existing tests cover the 300-connection cap/429 overflow, cancellation cleanup, DB poll failure event and close, reconnect after failure, invalid Last-Event-ID fallback, and composite cursor resume.
- Shared CI run `53314361085` passed on `32e3713c5d060c79378882deb020b6573412b3f9`: Web API/upload integration 106/106 (11 files); control-plane 40/40; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all configured coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This verifies the identified SSE lifecycle branches under CI only. GAP-019 remains open; real storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Upload read-path DB failures — CI verified

- Added four integration cases for DB lookup failures in Upload Status, Sign Parts, Complete and Abort. Each maps to HTTP 500 / `INTERNAL_ERROR`; Sign Parts, Complete and Abort assert no provider side effect occurs after the failed lookup.
- Shared CI run `53315016640` passed on source/test head `0e81e1c9481d1b95995d8b3417930f6923127c31`: Web API/upload integration 110/110 across 12 files; control-plane 40/40; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all configured coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only the four listed Upload read-path DB-failure outcomes. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 ShareLink creation rollback — CI verified

- Added PostgreSQL failure injection for the ShareLink insert path. The route returns 500, the published Asset remains unchanged, and the ShareLink row count remains zero; test trigger/function cleanup is guaranteed.
- Reviewed existing ShareLink playback branches (atomic view + ticket, concurrent max-view consumption, invalid/revoked/expired/exhausted links, missing manifest, unpublish race, zero-row view increment, ticket insert rollback/recovery) and Worker callback branches (duplicate idempotency, failed/missing states, concurrent final chunks, exactly-once START_PACKAGER, zero-row segment completion, Outbox rollback). Handoff create/read failure and token/expiry branches are also represented.
- Source/test CI run `53316042891` passed on `6985990192d394d7f19894b532fd1e4d6fa88104`: Web API/upload integration 111/111 (12 files); control-plane 41/41; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all configured coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This verifies the listed CI branches only. GAP-019 remains open for exhaustive source-to-test route/branch/affected-row reconciliation; real storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Publish / Retry concurrent transition outcomes — CI verified

- Added concurrent duplicate Publish and Retry requests against the same Asset. Each operation must produce one success and one conflict, preserve the expected terminal transition state, and enqueue exactly one Outbox event.
- Source/test CI run `53316491838` passed on `6f5c249e21eff7be430f8ad68e3dc4985e0b9deb`: Web API/upload integration 112/112 (12 files); control-plane 42/42; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all configured coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This verifies the new concurrent transition cases under CI only. GAP-019 remains open for exhaustive source-to-test route/branch/affected-row reconciliation; real storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Archive URL DB failure branches — CI verified

- Added two integration tests: initial Archive mapping lookup DB failure returns 500 / `INTERNAL_ERROR` without invoking Storage signing; final transactional recheck DB failure after signing returns 500 / `INTERNAL_ERROR` without returning a URL.
- Source/test CI run `53317485055` passed on head `784712a58c3c524f12a6a0cd9b19c0805c16f893`: Web API/upload integration 114/114 (13 files); control-plane 42/42; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with all configured coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This verifies the two named failure outcomes only. GAP-019 remains open for exhaustive source-to-test route/branch/affected-row reconciliation; real storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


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
