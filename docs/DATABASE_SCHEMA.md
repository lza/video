# WP-02 数据库模型与迁移规范

## 1. 范围与原则

本文件细化 WP-02 的 PostgreSQL 16 / Drizzle 持久化基线。业务流程、API DTO 和具体 Worker 编排仍由后续工作包实现；此处只建立它们共同依赖的持久化结构与数据库内核约束。

- PostgreSQL 16 是唯一关系型数据库。
- Drizzle ORM 0.45.x 是唯一 ORM；Drizzle Kit 负责 schema migration；Prisma 不参与运行、迁移或新库初始化。
- `drizzle-zod` 0.8.3 + Zod 4 从 Drizzle schema 派生输入/输出契约。
- 所有业务主键由服务端 `uuid@14` 的 UUIDv7 生成器提供；数据库不为业务 ID 设置随机 UUID 或序列回退默认值。
- 不建立业务关系的物理 FOREIGN KEY；所有逻辑引用字段均显式命名并建立必要索引，引用完整性由事务服务和数据库原子约束维护。
- 不在数据库事务内执行 HTTP、对象存储、队列或其他不可事务化 I/O。
- 数据库时间戳使用 `timestamptz`，有效期和票据核销统一由数据库服务端时钟判定。
- 金额字段统一为 `NUMERIC(19,4)`，应用/API 以十进制字符串表达；媒体时间、字节数、帧序号等非货币数量不得误用金额类型。

## 2. 当前逻辑实体

首个空库基线建立以下实体：

| 表 | 职责 / 关键逻辑引用 |
|---|---|
| `media_assets` | Asset 主体、状态、幂等请求 ID、源文件元数据、业务 metadata、进度与失败信息 |
| `source_resources` | 上传源资源身份及源文件元数据；`asset_id` 为逻辑引用 |
| `logical_resources` | 资源稳定身份与资源类型；可选引用 `source_resource_id` |
| `storage_mappings` | 逻辑资源到物理 Object Key 的映射，区分 SOURCE/REVIEW/ARCHIVE/PUBLIC/VISUAL |
| `logical_tracks` | 视频/音频逻辑轨道身份、源流索引和元数据 |
| `segments` | 分片任务、时间范围、状态、尝试次数和失败信息 |
| `segment_tracks` | 分片与逻辑轨道关联、产物 Object Key/大小/SHA-256、校验状态、校验时间和失败信息 |
| `track_artifacts` | 完整轨道合并产物、分片顺序、合并状态、归档 StorageMapping 逻辑引用、校验状态/时间、可复用标记和失败信息 |
| `packaging_plans` / `packaging_executions` | P0/P1 封装输入、输出配置、执行状态和恢复信息 |
| `subtitles` | 独立字幕身份、来源类型、上传 SOURCE ID 或内嵌来源视频 SOURCE ID + 原始流索引/编码、语言、用户默认标记和处理状态 |
| `visual_tasks` | VISUAL 任务状态及结果逻辑资源 ID |
| `playback_tickets` | 一次性播放票据摘要、状态和过期时间 |
| `mobile_handoff_tickets` | 受限扫码投递票据摘要、认领资产和过期时间 |
| `asset_share_links` | 临时分享摘要、过期和撤销状态 |
| `outbox_events` / `outbox_history_archive` | 事务发件箱及完结事件归档 |

此基线只纳入架构明确要求的核心字段和关系标识。后续工作包可在 Expand & Contract 下增加具体业务字段；不得在 WP-02 提前实现 API/Worker 流程。

## 3. 审计功能范围（整体延期）

审计功能整体延期至未来接入用户系统后统一设计操作者身份、审计事件模型、留存和查询策略。当前 WP-02 不创建审计事件表、身份登记表、分区、审计触发器、审计专属索引或审计维护任务；不预建用户表，也不使用匿名操作者或虚构 UUID 填充身份字段。

在没有账号认证的阶段，用户触发的确认发布等操作只能描述为请求持有者触发，不得宣称已经验证具体用户。Outbox 及其历史归档继续保留，用于可靠事务事件投递与归档；Outbox 不是审计日志。W3C Trace Context、运行日志和任务运行状态也不替代业务审计。

## 4. 连接与事务边界

- 应用连接使用 Postgres.js 3.4.x + Drizzle PostgreSQL adapter。
- PgBouncer 使用 transaction pooling；应用池每个 client 的 `max: 1`，关闭 prepared statements（`prepare: false`）。
- `DATABASE_POOL_URL` 为写连接；可选 `DATABASE_READ_POOL_URL` 为只读连接，未配置时回退写连接。
- `DATABASE_MIGRATION_URL` 必须指向 PostgreSQL 直连地址，不经过 transaction pool；迁移使用单连接、串行执行。
- WP-02 验证应用客户端的 PgBouncer transaction-mode 兼容设置（`max: 1`、`prepare: false`）及直连迁移边界；PgBouncer 代理进程的认证、连接池容量、饱和与故障恢复测试在 WP-05 基础设施验收中执行。
- `SAFE_ASSET_COLUMNS` 与对应 Zod safe projection 显式包含 `failureStage`，并排除幂等请求 ID、文件指纹、内部失败原因和扩展 metadata；API 不得直接序列化完整 Asset row。
- 数据库事务只包含 PostgreSQL 读写。外部 HTTP / 对象存储副作用必须由事务外工作流执行，并通过 Outbox 保证可靠触发。
- 迁移遵循 Expand & Contract；DDL 锁等待上限 3 秒。失败必须中止，不得无限等待锁或在 CI 中连到生产库。

### 4.1 WP-03 共享 DTO 与安全投影

- `packages/shared/src/contracts.ts` 定义跨 Web/Worker 使用的 Asset、Resource、Track DTO，以及上传、QoE 和 Worker 消息的 Zod contracts；尚未实现的 Route Handler 不提前虚构请求/响应字段。
- `packages/db/src/validation.ts` 继续使用 drizzle-zod 从 Drizzle 表派生数据库 insert/select schemas；`SAFE_ASSET_COLUMNS` 与 `selectSafeAssetSchema` 是数据库查询层的显式最小列投影。
- Asset DTO 与安全投影允许暴露必要的 `failureStage`，但不得暴露 `clientRequestId`、`sourceSha256`、内部失败原因、扩展 metadata、物理 Object Key、bucket、存储凭证或永久签名 URL。
- 完整 API Route Handler 请求/响应 schema 与业务结果测试在 WP-04 随实际接口实现同步落地。

## 5. 索引依据

| 索引 | 支撑查询 | 成本与验证 |
|---|---|---|
| `media_assets(status, created_at, id)` | 状态筛选 + 稳定游标列表 | Asset 写入/状态更新需维护；用 EXPLAIN ANALYZE 验证 |
| `outbox_events(status, next_attempt_at, created_at)` | 到期待处理事件扫描 | Outbox 高频更新成本；后续实测待处理扫描和并发领取 |
| `segments(job_id, status, segment_index)` | 作业状态和分片顺序查询 | 分片完成时更新状态；测量批量状态查询 |
| `storage_mappings(logical_resource_id, storage_purpose)` | 逻辑资源按用途解析物理映射 | 资源创建和清理时维护；测量资源映射读取 |
| 票据 `(status, expires_at)` | 过期清理与核销候选扫描 | 票据短生命周期，验证过期清理批次 |

架构已要求 Asset 列表支持 `pg_trgm` 模糊检索，因此 baseline 安装 `pg_trgm` 扩展；当前 WP-02 尚无实际搜索查询和确定的检索列，不提前猜测并创建 GIN 索引。待 API 查询契约明确后，应结合真实谓词与 `EXPLAIN (ANALYZE, BUFFERS)` 验证并在对应工作包添加所需索引。不为未定义的查询堆叠索引。UUIDv7 的局部性、页分裂、索引膨胀、WAL 和写吞吐必须使用目标 PostgreSQL 16、代表性数据规模和并发负载实测；WP-02 不宣称未经实测的性能收益。

## 6. 测试与迁移验收

- 每个数据库集成测试必须在独立事务中执行并回滚；测试文件串行执行，避免共享单连接池相互干扰。
- CI 使用 PostgreSQL 16 临时 service，从空数据库运行唯一 baseline migration，再运行集成测试；WP-02 CI 不启动 PgBouncer 代理服务，实际代理部署/连接池运行测试归入 WP-05。
- 验证无业务物理外键、关键表/索引存在、审计事件表与身份登记表不存在、Asset 物理删除保护、Outbox 及归档结构、`pg_trgm` 扩展、UUIDv7 / NUMERIC 字符串契约。
- 迁移 SQL 与 Drizzle schema 同步；`drizzle-kit check` 验证 migration snapshot history，PostgreSQL catalog tests 验证 `pg_trgm` 扩展与 Asset 物理删除保护等自定义 DDL。
- 本地数据库不是 CI 前置；不得在本地自动创建或重置用户数据库。只允许用户显式提供测试数据库 URL。
