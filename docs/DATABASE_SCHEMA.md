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
| `segment_tracks` | 单分片与逻辑轨道的处理结果 |
| `track_artifacts` | 完整轨道合并产物、分片顺序、合并状态、归档 StorageMapping 逻辑引用、校验状态/时间、可复用标记和失败信息 |
| `packaging_plans` / `packaging_executions` | P0/P1 封装输入、输出配置、执行状态和恢复信息 |
| `subtitles` | 独立字幕身份、来源类型、上传 SOURCE ID 或内嵌来源视频 SOURCE ID + 原始流索引/编码、语言、用户默认标记和处理状态 |
| `visual_tasks` | VISUAL 任务状态及结果逻辑资源 ID |
| `playback_tickets` | 一次性播放票据摘要、状态和过期时间 |
| `mobile_handoff_tickets` | 受限扫码投递票据摘要、认领资产和过期时间 |
| `asset_share_links` | 临时分享摘要、过期和撤销状态 |
| `asset_audit_logs` | 永久追加式审计事件，按 created_at 季度分区 |
| `asset_audit_log_identity` | 审计 ID 全局唯一登记表，非分区 |
| `outbox_events` / `outbox_history_archive` | 事务发件箱及完结事件归档 |

此基线只纳入架构明确要求的核心字段和关系标识。后续工作包可在 Expand & Contract 下增加具体业务字段；不得在 WP-02 提前实现 API/Worker 流程。

## 3. 审计分区与全局 ID 决策（用户已确认方案 B）

PostgreSQL 16 要求分区父表上的 PRIMARY KEY / UNIQUE 约束包含分区键。因此季度分区的 `asset_audit_logs` 不能单独以 `id` 建立全局主键。

- `asset_audit_logs` 按 `created_at` 使用季度 RANGE 分区，主键为 `(id, created_at)`。
- 非分区表 `asset_audit_log_identity` 以 `id` 为 PRIMARY KEY，负责跨所有季度的全局唯一性。
- `BEFORE INSERT` 触发器在写入审计分区行前，将 `NEW.id` 登记至 identity 表。
- identity 登记与审计行插入处于同一 PostgreSQL 事务；唯一冲突、分区约束或后续写入失败时两者整体回滚。
- identity 表禁止 UPDATE / DELETE，避免释放已使用 ID 后再次复用；审计行禁止 UPDATE / DELETE。
- 不创建 identity 与审计分区表之间的物理外键。

初始化创建当前季度、后续两个季度以及 DEFAULT 兜底分区。数据库函数 `ensure_asset_audit_log_partitions(now(), 3)` 以 UTC 季度边界创建当前季度及未来两个季度，使用事务咨询锁 `900002` 保证并发调用幂等；nightly-audit 应每日调用。DEFAULT 分区保证未来分区未按时创建时写入不会因缺失分区而失败；若 DEFAULT 已含目标季度的数据，函数会拒绝挂载并报错，必须先完成数据迁移/核对。Drizzle schema 描述字段与复合主键；分区和触发器属于 SQL migration 扩展，必须由 PostgreSQL catalog integration tests 验证。

## 4. 连接与事务边界

- 应用连接使用 Postgres.js 3.4.x + Drizzle PostgreSQL adapter。
- PgBouncer 使用 transaction pooling；应用池每个 client 的 `max: 1`，关闭 prepared statements（`prepare: false`）。
- `DATABASE_POOL_URL` 为写连接；可选 `DATABASE_READ_POOL_URL` 为只读连接，未配置时回退写连接。
- `DATABASE_MIGRATION_URL` 必须指向 PostgreSQL 直连地址，不经过 transaction pool；迁移使用单连接、串行执行。
- `SAFE_ASSET_COLUMNS` 与对应 Zod safe projection 显式排除幂等请求 ID、文件指纹、内部失败阶段/原因和扩展 metadata；API 不得直接序列化完整 Asset row。
- 数据库事务只包含 PostgreSQL 读写。外部 HTTP / 对象存储副作用必须由事务外工作流执行，并通过 Outbox 保证可靠触发。
- 迁移遵循 Expand & Contract；DDL 锁等待上限 3 秒。失败必须中止，不得无限等待锁或在 CI 中连到生产库。

## 5. 索引依据

| 索引 | 支撑查询 | 成本与验证 |
|---|---|---|
| `media_assets(status, created_at, id)` | 状态筛选 + 稳定游标列表 | Asset 写入/状态更新需维护；用 EXPLAIN ANALYZE 验证 |
| `outbox_events(status, next_attempt_at, created_at)` | 到期待处理事件扫描 | Outbox 高频更新成本；后续实测待处理扫描和并发领取 |
| `segments(job_id, status, segment_index)` | 作业状态和分片顺序查询 | 分片完成时更新状态；测量批量状态查询 |
| `storage_mappings(logical_resource_id, storage_purpose)` | 逻辑资源按用途解析物理映射 | 资源创建和清理时维护；测量资源映射读取 |
| 票据 `(status, expires_at)` | 过期清理与核销候选扫描 | 票据短生命周期，验证过期清理批次 |
| `asset_audit_logs(asset_id, created_at)` | 单 Asset 审计时间线 | 每季度分区索引；验证分区裁剪和时间范围查询 |

不为未定义的查询堆叠索引。UUIDv7 的局部性、页分裂、索引膨胀、WAL 和写吞吐必须使用目标 PostgreSQL 16、代表性数据规模和并发负载实测；WP-02 不宣称未经实测的性能收益。

## 6. 测试与迁移验收

- 每个数据库集成测试必须在独立事务中执行并回滚；测试文件串行执行，避免共享单连接池相互干扰。
- CI 使用 PostgreSQL 16 临时 service，从空数据库运行唯一 baseline migration，再运行集成测试。
- 验证无业务物理外键、关键表/索引存在、季度与 DEFAULT 分区路由、审计 ID 跨分区全局唯一、审计不可变、Asset 物理删除保护和 UUIDv7 / NUMERIC 字符串契约。
- 迁移 SQL 与 Drizzle schema 同步；`drizzle-kit check` 验证 migration snapshot history，PostgreSQL catalog tests 验证自定义 DDL。
- 本地数据库不是 CI 前置；不得在本地自动创建或重置用户数据库。只允许用户显式提供测试数据库 URL。
