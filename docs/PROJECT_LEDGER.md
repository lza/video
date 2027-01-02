# 视频系统项目工作台账

> 本台账是本仓库唯一的项目进度与工作包状态记录。任何对话上下文切换后，必须先读取本文件、`docs/ENGINEERING_GOVERNANCE.md` 与现行架构文档，再继续工作。台账状态必须由仓库证据支持，不得以对话中的口头进度替代。

## 项目基线

- 仓库：`https://github.com/lza/video`
- 默认分支：`main`
- 当前文档基线：`ARCHITECTURE.md`（由本轮已审阅的修订版迁入）
- 架构文档是产品边界、资源生命周期、媒体处理、编码、封装、发布、安全、字幕、Analytics 与验收规则的唯一规范来源。
- 技术栈已明确：TypeScript 全栈、pnpm Workspace Monorepo、Next.js、Zod、Drizzle ORM、drizzle-zod、PostgreSQL 16、Tailwind CSS、shadcn/ui；具体版本与包边界按 WP-01 文档先行确认。

## 当前阶段与唯一开放工作包

### 当前状态（2027-01-02）

**WP-00、WP-01、WP-02、WP-03 均已完成并关闭；当前唯一开放工作包为 WP-04 — 后端 API 与业务状态控制面（实现与集成验证进行中，正式 PR #17 保持 Draft）。** WP-03 正式 PR #9 已合并，merge commit `ea8f9d4d986eb581eb3f28eb275abcaefbdd0ba9`；正式 Shared CI run `53084097817` 在 PR HEAD `96fd440b5b538010d1016c7a6f8e3ffd5516a36d` 上全绿，且合并树与已验证 PR HEAD tree 完全一致。

CI Runner 决策：完整 Quality Gates 固定使用 GitHub 托管 `ubuntu-24.04`，不使用 Node Job Container；Runner 预装 Git 与 CA certificates，Node.js / pnpm 仍显式固定版本，PostgreSQL 16 使用独立 service container。`ubuntu-slim` 仅预留给未来真正独立的轻量检查；当前没有适合拆分的轻量 Job，因此不为使用 slim 而人为拆分质量门禁。

### WP-00 — 仓库基线建立与现状盘点

**状态：已完成并关闭（2026-12-31；PR #1 与 PR #2 均已合并）**

目标：把现行架构规范和工程治理规则纳入仓库，建立可跨对话持续恢复的执行台账；确认仓库实际代码、依赖、CI、部署和测试现状；识别架构文档与实际仓库之间的差距。用户已明确技术栈：TypeScript 全栈 + pnpm Monorepo + Next.js + Zod + Drizzle + drizzle-zod + PostgreSQL + Tailwind CSS + shadcn/ui。

范围：
1. 将已审阅的架构修订版存入仓库根目录 `ARCHITECTURE.md`。
2. 建立本台账及工程治理规则。
3. 盘点仓库文件、历史提交、分支、PR、Actions、项目配置、测试、部署及安全边界。
4. 对架构要求逐项记录“已有证据 / 缺失 / 冲突 / 待决策”，形成可追溯的实现差距清单。
5. 按共同目标、边界和验收依赖聚合后续完整工作包；WP-00 已关闭；WP-01 是唯一下一工作包，但尚未启动，须先完成其文档先行设计与验收条件。

验收条件：
- [x] 架构文档完整入库，内容与本轮上传的修订版逐字符一致（64918 字符 / 912 行）。
- [x] 本台账和工程治理规则已入库并回读核对。
- [x] 仓库现状盘点已形成 `docs/BASELINE_INVENTORY.md`，包含递归 tree、分支、提交、PR、分支保护与 CI 证据。
- [x] 架构要求差距清单已形成 `docs/ARCHITECTURE_GAP_MATRIX.md`，覆盖架构域、仓库证据、状态、依赖、风险和验收条件。
- [x] 已基于差距矩阵提出 WP-01 至 WP-10 的依赖顺序；当前仍只有 WP-00 一个开放工作包。
- [x] 文档内部一致性检查完成；技术栈与架构第六节一致，初始盘点快照与当前文件数量已区分（递归 tree 条目与实际 blob 文件数分别说明），未核实外部环境仍保留为待核实。

交付物：
- `ARCHITECTURE.md`
- `docs/PROJECT_LEDGER.md`
- `docs/ENGINEERING_GOVERNANCE.md`
- WP-00 盘点报告（在仓库内选定路径并登记）

### 后续阶段

已根据仓库证据和差距矩阵提出 WP-01 至 WP-10 的依赖顺序，详见 `docs/ARCHITECTURE_GAP_MATRIX.md`。WP-00 至 WP-03 已完成并关闭；WP-04 是当前唯一开放工作包，先完成文档先行设计与验收条件，再开始实现。

## 统一状态定义

- **未开始**：没有开始执行。
- **进行中**：有明确当前工作包和正在处理的事项。
- **阻塞**：存在必须先解决的依赖或决策；记录具体阻塞和解除条件。
- **待验收**：实现和自检已完成，等待规定的 CI/审查/验收证据。
- **已完成**：验收条件全部有可核验的仓库证据。
- **已分流**：从当前工作包移出，并已登记到明确的后续工作包；不代表完成。

## 当前进度快照

| 项目 | 状态 | 证据 / 说明 |
|---|---|---|
| 仓库创建与默认分支 | 已完成 | GitHub 仓库 `lza/video`，默认分支 `main` |
| 初始仓库内容盘点 | 已完成 | `docs/BASELINE_INVENTORY.md`；main 递归 tree 仅 `.gitignore`；初始盘点快照递归 tree 为 5 个条目（4 个文件 + docs 目录）；当前分支递归 tree 为 7 个条目（6 个文件 + docs 目录）；PR #1 与 PR #2 均已合并；当前无 workflow、无状态检查；main 未启用分支保护 |
| 架构文档迁入 | 已完成 | `ARCHITECTURE.md`；提交 `7b33be9c807cf5c79584f2367d724890c95aa70a`；远端回读与本地源文件逐字符一致（64918 字符 / 912 行；blob `968eeb2d44d9bbaa6f862a40926a8d58b481106c`） |
| 项目台账 | 已完成 | 本文件已持续更新，记录技术栈、WP-00 证据和后续依赖顺序 |
| 工程治理规则 | 已完成 | `docs/ENGINEERING_GOVERNANCE.md` 已入库并回读核对 |
| 架构差距与证据矩阵 | 已完成（基线盘点） | `docs/ARCHITECTURE_GAP_MATRIX.md`；21 个架构域条目均列明证据、依赖、风险与验收条件 |
| 代码实现 | WP-04 文档先行 | WP-01 工程基线、WP-02 数据库基线、WP-03 共享契约与安全运行时均已合并；WP-04 先完成 API/状态控制面设计，尚未写入业务代码 |

## 工作包交付记录

| 工作包 | 文档先行 | 代码 / 配置 | 验证证据 | Git 提交 / PR | 状态 |
|---|---|---|---|---|---|
| WP-00 | 架构基线、台账、治理规则、仓库盘点和差距矩阵已入库 | 无应用代码变更 | PR #1、PR #2 合并后文档回读；无 CI workflow/status/runs，未声称 CI 通过；PR #1 与 PR #2 的纯文档例外均单独记录 | PR #1 Squash Merge：`82a2b651e348f010c79018038a7f3003e52a17d2`；PR #2 Merge Commit：`2a9769b734c38bb403540c7539c98316096fb06d` | 已完成并关闭（WP-01 建立正式 CI 门禁） |
| WP-01 | Monorepo、Node/pnpm、Next.js、严格 TS、基础质量门禁 | 工程骨架、Dockerfile、Actions CI | PR #4/#5/#6 对应 CI 成功；main Ruleset `30985442` active，required `Quality gates` | PR #4/#5/#6 已合并 | 已完成并关闭 |
| WP-02 | PostgreSQL 16 / Drizzle / drizzle-zod、无审计版 17 表 baseline | schema、validation、连接池、唯一 baseline migration、DB tests | PR #7 Shared CI `53079380198` success；空 PostgreSQL 16 migration 与 DB unit/integration 通过 | PR #7 merge commit `6b2e862dcf1557b47a071446493973360ac1b273` | 已完成并关闭 |
| WP-03 | 共享契约、环境校验、密钥环、加解密、日志脱敏、路径与 W3C trace context | `packages/shared`、DB safe projection 回归、共享 DTO/Worker contracts | PR #9 Shared CI `53084097817` success；shared 100% coverage、PostgreSQL 16 migration/integration、Next build 全绿 | PR #9 merge commit `ea8f9d4d986eb581eb3f28eb275abcaefbdd0ba9` | 已完成并关闭 |
| WP-04 | 23 个 REST API、业务状态控制面、Drizzle 事务/Outbox 与 PostgreSQL 集成测试 | 23/23 Route Handler 有直接 integration 入口；Web API/upload PostgreSQL integration 61/61（11 files），Shared contracts 48/48，DB unit 17/17，DB integration 4/4，unit coverage 100%；剩余 DB branch reconciliation 继续按 GAP-019 收敛 | 最新 Shared CI run `53145764452`（head `4004576e518ca32daec20a50dc279a9c1280c54b`）success；Web API/upload integration 61/61（11 files） | PR #17 Open / Draft，分支 `feat/wp04-control-plane` | 进行中（实现与集成验收） |

## 继续工作时的恢复协议

1. 读取本文件，确认唯一当前开放工作包、状态、验收条件和下一步。
2. 读取 `docs/ENGINEERING_GOVERNANCE.md` 与 `ARCHITECTURE.md`；必要时核对其 Git 历史。
3. 检查远端分支、未合并 PR、最近提交和相关 GitHub Actions 状态，避免覆盖他人或既有工作。
4. 只推进当前工作包；如发现范围外事项，登记为风险/依赖或明确分流，不擅自开启第二个工作包。
5. 任何代码或配置变更之前，先在同一工作包内更新对应设计文档、验收条件和追踪记录。
6. 完成工作包后集中更新本台账、相关设计文档和差距矩阵，完成核对后形成一个完整提交。
7. CI 通过后才能将工作包标为已完成并开始下一包；CI 失败先修复当前包。


## 技术栈基线（用户确认）

- TypeScript 全栈
- pnpm Workspace + Monorepo
- Next.js
- Zod + drizzle-zod
- Drizzle ORM
- PostgreSQL 16（架构矩阵同时规定 PgBouncer Transaction 模式）
- Tailwind CSS
- shadcn/ui（架构文档第六节正式名称；用户输入“shadui”与该名称对应）

以上为已确认的选型，不代表代码、依赖、云资源或运行环境已建立。版本锁定与包边界在 WP-01 文档设计中确定。

## 数据库设计决策（用户确认，纳入 WP-02）

- **默认主键：UUIDv7**，PostgreSQL `uuid` 类型，由应用/服务端受控生成；不以雪花 ID 或自增整数作为默认方案。需验证同毫秒并发、时钟回拨、B-Tree 局部性、页分裂和索引膨胀，不能承诺绝对无页分裂。
- **精确金额：`NUMERIC(19,4)`**，仅用于金额/费用/计费等货币值；TypeScript/API 使用十进制字符串，禁止通过 JavaScript `number` 做精确金额运算；同时明确币种和舍入规则。
- **逻辑外键：** 业务实体关系不建立物理 FOREIGN KEY；应用层、事务和必要数据库机制维护引用完整性。仍必须使用 PK、UNIQUE、NOT NULL、CHECK 等适用约束。
- **联合复合索引：** 从真实高频查询的过滤、排序、游标、逻辑关联和写入成本出发设计；候选索引与验证要求见 ARCHITECTURE.md 第五章及差距矩阵 GAP-003。
- 以上属于已确认的设计决策，已由 WP-02 按本台账后续执行记录实现；PostgreSQL 16 空库迁移、集成测试和执行计划检查已由正式 PR #7 CI 验证。

## WP-00 盘点结论与 CI 限制（最终合并关闭记录）

- 初始盘点快照递归 tree 有 5 个条目（4 个文件 + docs 目录）；加入盘点报告和差距矩阵后，盘点分支递归 tree 有 7 个条目（6 个文件 + docs 目录）。当前 main 已包含 PR #1、PR #2 的全部文档。
- 当前没有 `.github/workflows/**`；PR #1、PR #2 均已合并；main 当前没有 commit status checks 或 workflow runs。
- 分支保护：main 未启用分支保护（`protected=false`）；其他分支状态应按执行时查询结果记录。
- 因仓库尚无 CI workflow，本次文档盘点提交没有可运行的 CI；用户明确批准对纯文档 WP-00 采用一次性 CI 例外，PR #1 据此合并。此例外不构成 CI 通过。后续纯文档收尾 PR 在无可运行 CI 时，可按用户授权采用并明确记录 CI 例外；不得将例外用于代码/配置实现 PR。WP-01 必须建立基础 CI 质量门禁。
- 本次未执行本地构建、测试或数据库验证；没有应用源码与工程配置可供执行。


## WP-00 最终合并核验（2026-12-31）

- PR #1：已合并，Squash Merge，提交 `82a2b651e348f010c79018038a7f3003e52a17d2`。
- PR #2：已合并，Merge Commit，提交 `2a9769b734c38bb403540c7539c98316096fb06d`；`main` HEAD 已核实指向该提交。
- PR #1 与 PR #2 均为纯文档 WP-00 收尾变更，分别依据用户明确授权采用 CI 例外；仓库当时没有 workflow、status checks 或 workflow runs，**两次均不构成 CI 通过证据**。
- WP-00 的交付与合并已完成并关闭。WP-01 是下一工作包，但尚未启动；必须先完成 WP-01 文档先行设计，且建立正式 CI 门禁。不得把 WP-00 的纯文档例外扩展到代码/配置实现 PR。


## WP-01 — Monorepo 工程基线与 CI 质量门禁（历史执行记录）

**历史状态快照：实现已合并，治理验收当时待完成。** 当时 WP-01 是唯一开放工作包；后续“WP-01 最终治理验收与关闭”记录已将其关闭。

### 已确认的运行时版本

- Node.js：`26.15.0`。
- pnpm：`12.31.0`。
- 所有 Docker 构建/运行阶段：`node:26.15.0-bookworm-slim`；禁止保留 `node:20.18.1-bookworm-slim`。
- 单一根级 `pnpm-lock.yaml`；禁止子包锁文件。

### 工作包范围

1. 建立 pnpm workspace 与 TypeScript 严格配置，初始化 `apps/web`、`packages/shared`、`packages/db`、`workers/transcoder` 边界。
2. 初始化 Next.js + Tailwind CSS + shadcn/ui 配置；只提供工程占位页，不实现业务流程。
3. 建立 Vitest 单元测试与覆盖率门禁、ESLint、Prettier、类型检查和 Next build。
4. 建立 GitHub Actions PR 质量门禁：精确 Node/pnpm 版本、冻结锁文件安装、format、lint、typecheck、unit coverage、dependency audit、license inventory、Next build。
5. 建立 Node 26.15.0 Bookworm slim 多阶段 Dockerfile；普通 PR CI 不构建/发布 OCI 镜像。
6. 更新本台账、架构、治理规则、基线盘点和差距矩阵，明确后续测试能力按实现工作包接入。

### WP-01 验收条件

- [x] 根级 `pnpm-lock.yaml` 已由 pnpm 12.31.0 生成并提交；CI 使用 `pnpm install --frozen-lockfile --strict-peer-dependencies`。
- [x] 工程运行时、Actions `setup-node` 与 Dockerfile 精确使用 Node.js 26.15.0；Dockerfile 无 Node 20 镜像标签。CI Runner 选择于 WP-02 更新为 `ubuntu-24.04` hosted runner，不再使用 Node Job Container。
- [x] pnpm workspace 可解析；严格 TypeScript、ESLint、Prettier 和 Vitest 已在 Actions 运行通过。
- [x] 工程级单元测试覆盖率门禁通过；该 100% 仅覆盖当前工程工具函数，不代表业务测试层已完成。
- [x] Next.js production build 已在 Node.js 26.15.0 容器内通过。
- [x] 依赖漏洞审计通过；生产依赖许可证清单成功生成，待许可政策定稿后转为明确 allow/deny gate。
- [x] GitHub Actions PR workflow 已多次真实运行；最终冻结锁文件门禁成功。
- [ ] GitHub main required checks / branch protection 状态经 API 核实；若当前连接无权设置，记录用户需完成的最小设置动作。
- [x] Dockerfile 的基础镜像和运行时版本静态核对通过；OCI 构建/扫描仍按生产化阶段门禁执行。
- [x] 本工作包的实现交付 PR #4 已合并（Squash Merge）；main HEAD 已回读确认。

### 当前证据与下一步

- WP-01 启动复核：`main` HEAD `2b56aa19051503bf1ab8fc899c159db0206573cb`；开放 PR 为 0；Actions runs/artifacts 均为 0；main `protected=false`，rulesets 查询为空。该条是启动时快照。
- 当前执行环境无 pnpm 且无法访问 npm registry；不能在本地伪造锁文件或声称安装/测试通过。锁文件必须由 Node.js 26.15.0 + pnpm 12.31.0 的真实 GitHub Actions 运行生成，再作为受控维护提交纳入最终交付。
- 曾创建未合并的临时分支 `bootstrap/wp01-lockfile` 试验 Actions push 触发；该分支后来产生过一次成功的锁文件生成运行，但其产物未用于最终交付。该分支仅为临时试验，不属于最终 PR，尚待清理。
- 最新交付：PR #4（`feat/wp01-monorepo-ci`），当前 head `965f4b2792b216739c91d0c5e378c1c42f83ced9`；pnpm 12.31.0 生成的 `pnpm-lock.yaml` 已提交，Git blob SHA `282d8bcc65180533d4fe3b6ff7272ec4272080fe`，文件 94,824 bytes。


## WP-01 PR #4 早期验收记录（2027-01-01）

- PR：[#4 feat(wp01): establish Node 26 monorepo and CI baseline](https://github.com/lza/video/pull/4)，状态 Open，未合并。
- 当前 head：`965f4b2792b216739c91d0c5e378c1c42f83ced9`。
- 最新正式 CI：run `52997337201`，结论 `success`；检查项全部通过：Node/pnpm 精确版本、冻结锁文件安装、runtime contract、Prettier、ESLint、TypeScript、Vitest + 100% 当前工程工具覆盖率、pnpm audit high、生产依赖许可证清单、Next.js production build。
- 冻结安装命令：`pnpm install --frozen-lockfile --strict-peer-dependencies`。本次 run 使用 Node.js `26.15.0` 容器和 pnpm `12.31.0`；精确版本断言通过。
- Dockerfile 三阶段（base/deps/builder/runner）均使用 `node:26.15.0-bookworm-slim`；CI job container 同样使用该标签。Dockerfile 与 CI workflow 均无 `node:20.18.1-bookworm-slim` 残留。
- 业务数据库、API、对象存储、转码与 Playwright E2E 测试未在 WP-01 提前实现；按 WP-02/WP-04/WP-05/WP-07/WP-08 接入。
- main 分支仍为 `protected=false`，可见 rulesets 为 0；当前 GitHub 连接没有 branch-protection/ruleset 写入工具。需要仓库管理员在 Settings → Branches / Rulesets 为 `main` 设置 PR-only 保护，并要求 `Quality gates` 检查通过。该设置未完成前，不能声称 main 有强制 CI 门禁。
- WP-01 尚未关闭：仍需完成 PR 合并、main 回读核验、branch protection 用户动作/证据和最终台账更新。


## WP-01 合并后状态核验（2027-01-01）

- PR #4 已于 2027-01-01 Squash Merge，合并提交：`90da2f1a6f4fda4d713c1ecbdf71092c13373203`。
- GitHub main branch API 回读：HEAD 为 `90da2f1a6f4fda4d713c1ecbdf71092c13373203`，PR #4 状态 closed/merged；主分支树中存在 `pnpm-lock.yaml`、`Dockerfile`、`.npmrc`、`.github/workflows/ci.yml`。
- PR #4 最终冻结安装 CI：run `52997699224`，结论 success。该 run 对应 PR head `fcb0c69cb8cabb672810a64f96038618535e372e`；其后只进行了 squash merge，未改动代码内容。
- main 仍为 `protected=false`，rulesets 查询为空。当前 GitHub 连接仅提供规则读取能力，没有 branch protection/ruleset 写入动作。管理员需在 GitHub Settings → Branches / Rulesets 中保护 `main`，要求 PR 合并并要求 `Quality gates` 检查通过；完成前 WP-01 保持“实现已合并、治理验收待完成”，不得启动 WP-02。
- 临时分支 `bootstrap/wp01-lockfile` 未合并，仅用于早期锁文件工作流触发验证。当前连接没有删除分支动作，后续可由仓库管理员在 GitHub Branches 页面清理。


## WP-01 最终治理验收与关闭（2027-01-01）

- 用户已完成 GitHub `main` Ruleset 配置；通过 GitHub API 实际回读验证，而非仅凭用户口头确认。
- Ruleset：ID `30985442`，名称 `main`，target `branch`，enforcement `active`，条件为默认分支（`~DEFAULT_BRANCH`）。
- 规则包括：禁止删除、禁止 non-fast-forward/强制改写历史、必须通过 Pull Request、必须通过 required status check `Quality gates`。绕过角色列表为空。
- GitHub branches API 回读 `main.protected=true`；专用 branch-protection REST endpoint 因当前 GitHub App 权限返回 403，但 Rulesets API 已返回完整且 active 的规则内容。
- Required status check 的 strict/up-to-date 参数当前为 `false`：要求该检查成功，但未强制分支必须先同步到最新 main。此项不影响当前 CI required check 的有效性；如未来希望强制最新基线，可单独调整。
- PR #4 实现已合并（Squash Merge）；PR #5 文档收尾已合并（Squash Merge）。PR #5 的 CI run `52998044345` 为 success。main HEAD 经回读为 `1e4b9b14be753e06eb78d50adbd8292448b2c105`。
- WP-01 所有验收条件现已完成：工程骨架、Node/pnpm 固定版本、Node 26 Bookworm slim Dockerfile、冻结锁文件、PR Actions 质量门禁、测试/安全检查、文档台账及 main 保护规则均有仓库或 GitHub 实证。
- **WP-01 状态：完成并关闭。** 下一工作包为 WP-02：PostgreSQL 数据模型、Drizzle ORM / drizzle-zod 基线与迁移体系。WP-02 启动前仍须按文档先行流程审查 ARCHITECTURE 对应章节、源码基线和验收范围。
- 临时分支 `bootstrap/wp01-lockfile` 是未合并的早期验证分支；不影响 WP-01 验收，后续可由仓库管理员清理。


## WP-02 历史执行记录（2027-01-01）

**历史状态快照：当时 WP-02 是唯一开放工作包。** WP-02 后续已由 PR #7 合并并关闭；当前工作包状态以本文件末尾的“WP-02 / WP-03 / WP-04 状态纠偏”和最终验收记录为准。

### 已确认的数据库决策

- PostgreSQL 16；Drizzle ORM 0.45.4 + Drizzle Kit 0.31.11；drizzle-zod 0.8.3 + Zod 4.6.7；Postgres.js 3.4.12；UUID 14.0.3（UUIDv7）。依赖版本按 2027-01-01 npm registry 检索结果精确锁定，最终以 CI 冻结安装为准。
- 业务实体 UUIDv7 由服务端生成；金额契约为 NUMERIC(19,4) 十进制字符串；业务关系不建立物理 FOREIGN KEY。
- PgBouncer transaction pooling 客户端 max:1 / prepare:false；迁移使用 DATABASE_MIGRATION_URL 直连 PostgreSQL。
- 审计功能整体延期至未来接入用户系统后统一设计操作者身份、审计事件、留存与查询；当前 WP-02 不创建审计表、身份登记表、分区、审计触发器、专属索引或维护任务，不预建用户表，也不使用匿名操作者/虚构 UUID。Outbox 与历史归档保留，但不作为审计日志。

### WP-02 已完成的工作

- 已复核 main HEAD：`22466fb40253b0f68ab938e2fe6ea746af8c5881`；WP-01 完成状态和 main ruleset 与最近台账一致。
- 已审查架构第五章数据库实体、UUIDv7、金额、逻辑引用、候选索引；审查第十章触发器/分区 DDL；审查当前 packages/db、根 CI、TypeScript 和测试配置。
- 正式 WP-02 PR #7：`https://github.com/lza/video/pull/7` 已完成集中实现提交；最新 head `acd784172e631910a3016402d05728eb7415ee08` 的正式 Shared CI run `53079123456` 已成功，PR 当前待 squash merge。
- 已建立 Drizzle schema、drizzle-zod 校验、连接池边界、无审计版 17 表 baseline、PostgreSQL 集成测试和数据库设计文档。临时验证 PR #8 的 CI run `53077212669` 与正式 PR #7 的 CI run `53079123456` 均完整通过；正式验收以 PR #7 run 为准。
- 已发现并修正架构技术栈表中遗留的 Node 20 容器标签，统一至 Node 26.15.0 Bookworm slim。

### 当前阻塞与下一步

- 无审计版根锁文件、Drizzle snapshot、journal 与 baseline SQL 已由 Node.js `26.15.0` / pnpm `12.31.0` 的真实 CI 生成，并通过冻结安装与 PostgreSQL 16 空库迁移验证。
- 所有实现、迁移产物、测试、审计延期文档和 `ubuntu-24.04` Runner 变更已集中提交至 PR #7；正式 Shared CI run `53079123456` 已通过。当前下一步为 squash merge PR #7；合并前不启动 WP-03。


### WP-02 首轮 CI 反馈（run 53000851592）

- Node 26.15.0 / pnpm 12.31.0 版本检查通过，PostgreSQL 16.16 CI service 正常启动。
- 首轮依赖安装失败：pnpm 12 已移除旧的 `onlyBuiltDependencies` 配置，必须改用 `allowBuilds` 显式授权构建脚本；失败对象仅为 esbuild（多个版本）。
- 已确认现有工作区只允许 esbuild 构建，因此将旧列表迁移为 `allowBuilds: esbuild: true`，不扩大第三方构建脚本的信任范围。
- 失败步骤仍成功上传了 CI 解析出的 `pnpm-lock.yaml` artifact（Artifact ID `18344526755`）；Drizzle generation 因安装步骤失败未执行。后续 CI 在修复 build approval 后继续生成 baseline snapshot。

- 第二轮 CI run `53001226964`：pnpm 12 build approval 已修复，依赖安装通过；Drizzle Kit schema evaluation 发现 schema 中实际使用了 `index()` 但 import 被误删。已定位为源码导入错误，修复后重跑 migration generation。

- 第三轮 CI run `53001438726`：Node/pnpm 依赖安装、Drizzle schema snapshot 生成及 baseline 自定义 SQL patch 均通过；当前失败点是受控的 artifact-drift gate，因为 lockfile 与 migration/snapshot 尚未提交。Artifact ID `18343973950` 已包含 lockfile、baseline SQL、snapshot 和 journal。
- 复核生成的 SQL 后发现两个辅助时间列复用了 `created_at` helper，分别应为 `registered_at` 与 `archived_at`；已修正 Drizzle schema，并补充列名回归测试后重新生成 snapshot。

- 进一步逐项对照架构第五章后，补齐 SegmentTrack 的产物校验状态/时间/失败原因、TrackArtifact 的归档映射/可复用校验信息、Subtitle 的内嵌来源视频 SOURCE ID，以及 Asset metadata 与 SAFE_ASSET_COLUMNS 安全投影；数据库设计文档同步记录。
- 此前设计的审计季度分区、identity registry、不可变审计触发器和 `ensure_asset_audit_log_partitions` 维护任务，已由用户后续决定整体延期；上述历史方案不再属于当前 WP-02 实现或验收要求。


### WP-02 Runner 与无审计 baseline 验证更新（2027-01-01）

- 用户确认完整 Quality Gates 改用 GitHub 托管 `ubuntu-24.04` Runner；移除 Node Job Container 和显式 Git 安装，使用固定 SHA 的 `actions/setup-node` 安装 Node.js `26.15.0`，pnpm 固定 `12.31.0`。PostgreSQL 16 保持独立 service container，Runner 通过 `localhost:5432` 连接；通用 CI 不安装 FFmpeg。
- 临时验证 PR #8 已关闭且未合并；其最新 CI run `53077212669`（head `6f0677e49a834ef8d2782b9c10699a72c2556498`）结论为 success。完整门禁通过：冻结安装、runtime、format、lint、typecheck、Drizzle history、PostgreSQL 16 空库 migration、DB unit/integration tests、unit coverage、dependency audit、license inventory 和 Next.js build。
- Artifact `18375884260` 生成的 baseline 包含 17 张业务表；不含审计表/身份登记表；保留 Outbox 与历史归档、`pg_trgm` 扩展和 `media_assets` 物理删除保护。该 artifact 已完成结构核对，且 CI 已在空 PostgreSQL 16 数据库真实执行成功。
- 正式交付仍以 PR #7 为唯一载体；PR #8 仅为临时验证通道，已关闭且未合并。PR #7 head `acd784172e631910a3016402d05728eb7415ee08` 的正式 Shared CI run `53079123456` 结论为 success，全部 Quality gates 通过；PR #7 已具备合并条件。WP-02 在 PR #7 合并前保持开放，WP-03 不得提前启动。


## WP-02 / WP-03 / WP-04 状态纠偏（2027-01-01；本节优先于上述历史快照）

- WP-02 已于 PR #7 合并并关闭，merge commit：`6b2e862dcf1557b47a071446493973360ac1b273`。正式 CI run `53079380198` 全部 Quality Gates 成功。此前 WP-02 小节中“待合并”“不得启动 WP-03”等历史快照均已过期，不再代表当前状态。
- WP-03 已完成并关闭；当前唯一开放工作包：**WP-04 — 后端 API 与业务状态控制面（文档先行）**。WP-04 当前仅进行文档/验收设计，尚未进入代码实现。
- 用户批准 S3 静态凭证成对可选：`S3_ACCESS_KEY_ID` 与 `S3_SECRET_ACCESS_KEY` 必须同时提供或同时省略；省略时由后续对象存储适配器使用 AWS SDK 默认凭证提供链解析 IAM Role / workload identity。env parser 不执行云端探测或权限验证。
- CI Runner：完整 Quality Gates 使用 GitHub 托管 `ubuntu-24.04`，不使用 Node Job Container；Git/CA certificates 由 Runner 预装，Node.js/pnpm 版本仍精确固定，PostgreSQL 16 使用独立 service container。`ubuntu-slim` 仅预留给未来确实独立的轻量 Job；当前不人为拆分主质量门禁。
- WP-03 交付范围：共享 Zod DTO / 上传与 Worker 消息契约；复核并测试 DB `SAFE_ASSET_COLUMNS` 最小投影；Fail-Fast 环境配置解析与环境隔离；最多三个版本的 AES-256-GCM 密钥环；安全对象 Key 生成器；结构化日志脱敏；W3C traceparent 工具；完整单元测试和文档同步。
- REST Handler 尚未实现的接口不在 WP-03 臆造字段；完整端点请求/响应 schema 随 WP-04 Route Handler 实现同步落地。OTLP exporter 的初始化与关闭由实际 Web/Worker runtime 接入时验收，WP-03 仅提供 W3C traceparent 上下文 primitives。
- `@video/shared` 根入口仅导出浏览器安全的 contracts/paths；`env`、`crypto`、`logger`、`telemetry` 通过 package exports 显式子路径导入，禁止客户端组件引用 Node-only 模块。
- WP-03 正式交付 PR #9（`https://github.com/lza/video/pull/9`）已合并，merge commit `ea8f9d4d986eb581eb3f28eb275abcaefbdd0ba9`；验收 HEAD `96fd440b5b538010d1016c7a6f8e3ffd5516a36d` 的正式 Shared CI run `53084097817` 全绿。PR HEAD tree 与 merge commit tree 均为 `6356624189050c4ee61d52f79a124cb2ef90852b`，因此 CI 验证的正是合并后的代码树。临时 PR #8/#10/#11/#12/#13 均已关闭且未合并。
- WP-03 验收门禁全部通过：冻结安装、format、lint、typecheck、共享模块 100% statements/branches/functions/lines、DB unit tests、PostgreSQL 16 integration、Next build、security audit 和 license inventory。审计仍延期至接入用户系统后统一设计。


## WP-03 最终验收记录（2027-01-01）

- **状态：已完成并关闭；PR #9 已合并，正式 CI 全部通过。**
- 正式交付 PR：`https://github.com/lza/video/pull/9`。
- 验收 HEAD：`96fd440b5b538010d1016c7a6f8e3ffd5516a36d`。
- 正式 Shared CI：run `53084097817`，结论 `success`；合并 commit `ea8f9d4d986eb581eb3f28eb275abcaefbdd0ba9` 的 Git tree 与该 HEAD 完全一致。
- 全部门禁通过：冻结依赖安装、Node/pnpm runtime、Drizzle artifact drift、Prettier、ESLint、TypeScript、Drizzle history、PostgreSQL 16 空库 baseline migration、shared unit tests（statements/branches/functions/lines 均 100%）、DB unit tests、PostgreSQL integration tests、unit coverage、依赖漏洞审计、生产依赖许可证清单、Next.js build。
- 额外验证：browser-safe `@video/shared` 根入口只导出 contracts 与 object-key helpers；Node-only env/crypto/logger/telemetry 仅通过显式子路径导入。临时验证 PR #8/#10/#11/#12/#13 均已关闭且未合并。
- 用户批准的 S3 规则已落地：静态 access/secret 必须成对提供或成对省略；省略时由后续 AWS SDK storage adapter 使用默认凭证链解析 IAM Role；env parser 不访问云端做权限探测。
- WP-03 不实现 API Route Handler、用户系统、对象存储适配器或 OTLP exporter runtime；未实现端点的完整 request/response DTO 在 WP-04 随 Route Handler 同步验收。审计功能仍延期。
- PR #9 已合并并关闭 WP-03；WP-04 已成为当前唯一开放工作包，先进行文档先行设计，尚未开始实现。

## WP-04 — 后端 API 与业务状态控制面（当前唯一开放工作包）

**状态：进行中（文档先行）；尚未开始 Route Handler 或业务代码实现。**

### 工作包范围

1. 按 `ARCHITECTURE.md` 建立 REST endpoint inventory 与 Route Handler 边界，不虚构架构未定义的接口。
2. 定义统一请求解析、Zod 校验、错误映射、响应 envelope、request/trace context 与共享中间件边界。
3. 设计并实现 Asset 状态机与允许的状态迁移、失败分类和终态行为。
4. 设计 Ticket 生命周期、过期/消费/撤销语义及对应业务事务。
5. 设计 Outbox 事件产生、事务写入、投递状态、重试与补偿边界；Outbox 不作为审计日志。
6. 定义限流、健康探针、幂等键、并发冲突与业务错误语义。
7. 为每条已实现 API 建立 integration tests，断言 HTTP 状态与数据库业务结果；按治理目标覆盖所有 API routes 与 DB branches。

### 明确边界

- 使用 WP-03 已合并的共享 DTO、上传/QoE/Worker message contracts 与安全运行时；只有实际实现的 endpoint 才补充精确 request/response schema。
- 不引入用户认证/授权系统，不伪造已验证操作者身份；业务审计整体延期至未来接入用户系统后统一设计。
- 不在数据库事务中调用外部 HTTP；保持 PostgreSQL 无物理外键，以应用层逻辑引用和完整性检查维护关系。
- 对象存储适配器、CDN、IAM 和双桶生命周期属于 WP-05；浏览器上传 UX 属于 WP-06；媒体处理与转码属于 WP-07。
- 不把 Analytics 人工确认扩展成审批或审计流程。

### 文档先行验收条件

- [ ] 从架构文档和现有 schema 建立完整 endpoint inventory，标记每个 endpoint 的业务目的、输入/输出、依赖和所属后续工作包。
- [ ] 建立 Asset/Ticket 状态机图、状态迁移表、并发与失败语义。
- [ ] 为每类 Route Handler 明确 Zod schema、错误码、响应 envelope、middleware 顺序和 request/trace context。
- [ ] 为每个 DB transaction 明确读写集合、锁/并发策略、幂等边界与 Outbox 事件；证明没有外部 HTTP 位于事务内。
- [ ] 定义限流、健康探针、Ticket expiry、Outbox retry/compensation 与终态处理验收。
- [ ] 建立逐 endpoint integration test matrix，要求 HTTP status 与数据库业务结果双重断言；明确 100% API route / DB branch 覆盖目标。
- [ ] 同步 `ARCHITECTURE.md`、本台账和 `docs/ARCHITECTURE_GAP_MATRIX.md`，完成文档内部一致性审查后，才开始 Route Handler 实现。

### 当前下一步

先完成 endpoint inventory、Asset/Ticket 状态机、事务/Outbox 与测试矩阵的文档审查；在该设计工作包内部完成全部相关源码证据审查和文档更新后，再进入实现，不另开并行工作包。


## WP-04 文档先行设计基线补充（2027-01-01）

本次源码核对基线为 main c41539175a4b6c5fc255bde14fb97c68e675f2f5，核对时开放 PR 为 0。本次仅完成文档先行设计，不代表 Route Handler 或业务代码已实现。

### 用户确认的安全边界

- 当前不建设 API 身份认证、用户授权、角色权限、管理 API 访问控制和业务审计；统一延期至后续用户 3A 系统接入。
- 当前只落实前端直连对象存储安全和审校期间视频资源内容安全。
- 不引入临时 API Capability、VPN allowlist 或伪造操作者身份。对象存储短效预签名 URL 仅代表限定对象操作的临时能力，不是用户身份。
- REVIEW/SOURCE/ARCHIVE/VISUAL 保持私有；审校资源不进入 Public CDN。PUBLISHED 前不创建公开分享链接；分享播放只访问 PUBLIC 映射。
- 3A 接入前 API 无身份认证保护，不得宣称可以安全暴露到不可信互联网。

### 源码证据审查结果

- ARCHITECTURE.md 现有 REST API 表列出 23 个不同 endpoint，标题误写 24，本次纠正。
- packages/shared/src/contracts.ts 已有 Asset DTO、列表/计数、Upload init/sign/complete/abort、QoE、Worker contracts 和统一错误 envelope；Handoff、播放、分享、发布、重试和 Sweeper 的具体路由 schema 随实现补充。
- packages/db/src/schema.ts 已有 Asset、Source/LogicalResource、Ticket、ShareLink、Outbox；缺少 UploadSession；ShareLink 缺少 maxViews/viewCount；PlaybackTicket 的 status/consumedAt 与架构 DELETE ... RETURNING 核销语义冲突。
- Outbox 缺少 lease token/expiry 和失败元数据；必须增加租约 fencing，防止过期 Worker 覆盖新领取者结果。
- 当前没有 Next.js Route Handler、API Service 或 API integration tests；WP-04 是第一批 API 实现。

### 文档先行验收

- [x] 23 个 endpoint inventory 与主要请求/响应契约已整理。
- [x] 用户 3A 延期边界、对象存储直传安全和审校内容安全已写入架构。
- [x] Asset 状态迁移、READ_ONLY_MODE 例外和 Ticket 生命周期已明确。
- [x] UploadSession、ShareLink 计数、PlaybackTicket 核销和 Outbox lease schema 差距已明确。
- [x] Outbox 至少一次投递、租约 fencing、重试与补偿策略已明确。
- [x] 逐路由组 integration matrix 与 HTTP + DB 双重断言要求已明确。
- [ ] Route Handler、Service、Drizzle migration 与 integration tests 尚未实现。

### 下一步

进入 WP-04 代码实现：同一工作包内补齐 schema/migration 与 shared route contracts，再实现 Service、Route Handler、Outbox、状态迁移和测试；StoragePort 仅定义/注入边界，真实 S3/COS adapter 留 WP-05。完成源码与文档后统一一个完整提交、正式 PR 和 Shared CI；CI 通过后才关闭 WP-04。


## WP-04 实现阶段执行记录（2027-01-01）

- 当前唯一开放事项仍为 WP-04；PR #17（`feat/wp04-control-plane` → `main`）保持 Open / Draft。未启动 WP-05。
- 已完成正式格式化提交：`e0bb180dc7603448ca13c3a19b7023bf0d3d9462`（`chore(wp04): apply repository formatting`），一次提交纳入 20 个文件。对应 Shared CI run `53101778462` 全部成功，包括 format、lint、typecheck、Drizzle migration、空 PostgreSQL baseline、DB unit/integration、Web API/upload integration、coverage、audit、license 和 Next.js build。
- 23 个 Route Handler 已有直接集成测试入口。当前继续补充剩余路由的 PostgreSQL 业务结果断言，并修复源码审查发现的 share-play storage mapping 列名错误及 timestamp string 兼容问题。
- 本轮源码/测试/文档提交完成后，以该提交对应 Shared CI 为验收依据；只有完整 CI 成功且所有错误分支/并发/DB branch 验收项完成，才可关闭 WP-04。API 用户认证、授权、角色权限及业务审计仍延期至未来 3A 接入。


## WP-04 Shared CI 与分支测试加固记录（2027-01-01）

- 正式 PR #17 仍为 Open / Draft；当前唯一开放工作包 WP-04。基线提交 `87bbc75731cb66ff407b5a00834e67fc136e6564` 对应 Shared CI run `53103045181` 已 success。
- 该基线验证覆盖格式、Lint、TypeScript、Drizzle migration drift、空 PostgreSQL baseline、Shared contracts/security、DB unit、PostgreSQL integration、Web API/upload integration、unit coverage、dependency audit、license inventory 与 Next.js build。
- 23 个 REST endpoint 均已存在 Route Handler，并在三组 PostgreSQL integration suites 中有直接导入测试入口。当前继续补齐无效输入、状态冲突、依赖不可用、READ_ONLY_MODE 和 Worker 回调失败分支；不将 route import 覆盖误记为 100% DB branch 覆盖。
- StoragePort 签发 Archive URL 与 REVIEW directory grant 的失败已明确映射为 503 DEPENDENCY_UNAVAILABLE；Asset list、SSE、Handoff status 及分页游标统一兼容 PostgreSQL timestamp 返回 Date 或字符串。
- 最新 Shared CI run `53104986772`（head `ced2dcb4`）全部通过，Web PostgreSQL integration 23 tests 全部通过。完整错误分支、并发竞态及 DB branch 100% 仍需按矩阵完成；只有剩余验收矩阵完成后，才进入 WP-04 最终关闭评审；PR #17 保持 Draft，WP-05 不启动。


- 历史补充验证：`review-playback.integration.ts` 新增 REVIEW StoragePort grant failure 断言，确认异常被映射为 503 `DEPENDENCY_UNAVAILABLE`；对应 Shared CI run `53104139157` 已全部通过。


- 后续扩展：Sweeper 过期上传清理成功/失败重试，以及 Review playback missing Asset / invalid state / missing manifest 的 PostgreSQL 断言已加入；本轮代码提交的 Shared CI run `53104986772` 已全部通过。


- 最新分支验收记录：Shared CI run `53104986772`，head `ced2dcb49932aee938cfe69edbb15082e130e696`，结论 success。Web PostgreSQL integration 23 tests 全部通过；23/23 API Route Handler 均有直接集成测试入口。
- 当前仍未宣称 WP-04 完成：需继续核验尚未覆盖的 ClearKey 密钥/票据异常分支、上传 multipart provider failure、SSE 并发限制及所有 DB branch 的完整矩阵；PR #17 继续保持 Draft。


- 上传依赖错误语义加固：StoragePort signUploadPart、listParts、headObject、completeMultipart 异常映射为 503 `DEPENDENCY_UNAVAILABLE`；PostgreSQL 状态仍保留可恢复的 COMPLETING/ABORTING，以便后续幂等重试。
- 新增 upload provider failure + retry、ClearKey invalid ticket / missing plan / missing keyring / invalid ciphertext / invalid key-size 的 DB-backed integration assertions。最新 Shared CI run `53106082616`（head `594f1f0b`）已 success；Web PostgreSQL integration 26 tests 全部通过。


- 最新分支验收记录：Shared CI run `53105850979`，head `3f024c11a072975bc8cd01def03c2197ccfcaee0`，结论 success。Web PostgreSQL integration 26 tests 全部通过。
- 上传 StoragePort 的 sign/list/head/complete provider 异常均映射为 503 `DEPENDENCY_UNAVAILABLE`；测试验证失败时状态保留为可恢复 COMPLETING/ABORTING，重试后完成或清理。
- ClearKey 集成测试覆盖 malformed/unknown ticket、missing P0 plan、missing Master Key Ring version、invalid ciphertext、非 16-byte clear key。尚未完成的工作仍包括 SSE 并发限制、上传更多 provider/并发竞态和所有 DB branch 100% 验收；PR #17 保持 Draft。


- 文档状态更新：最新 Shared CI run `53106082616`（head `594f1f0b90d01ee058faab8d14700e29bd43d6b5`）全部通过。上传 StoragePort 依赖失败及 ClearKey 密钥/票据异常分支测试均已进入该 run；Web PostgreSQL integration 26 tests 全部通过。


- 基线 Shared CI run `53106289006`（head `6cc50184`）success。新增 share view counter、Worker chunk duplicate callback、Handoff token 单次 claim 的并发 PostgreSQL 断言；本轮并发扩展提交对应 Shared CI run `53106954704` success。SSE 连接上限与释放并发仍为剩余验收项。


- 最新并发验收：Shared CI run `53106954704` success，Web PostgreSQL integration 27 tests 全部通过。ShareLink view cap、Worker chunk duplicate callback、Handoff single-use claim 的并发事务结果均已验证。剩余并发事项集中为 SSE connection ceiling / disconnect cleanup；WP-04 仍开放，PR #17 仍 Draft。


- SSE 生命周期修复：consumer cancel 不再仅递减 connection counter，而是执行完整 close，清除 poll interval、移除 request abort listener、阻止关闭后的 poll enqueue。新增同 IP cancel/reconnect 集成断言；300 并发连接上限压力测试已由 Shared CI run `53107798643` 验收通过。


- 历史 SSE 生命周期验收：Shared CI run `53107364497` success，Web PostgreSQL integration 28 tests 全部通过。consumer cancel 会清除轮询 interval、移除 abort listener 并幂等释放连接；同 IP 随后可重新建立 stream。


- 基线 Shared CI run `53107590437`（head `d63bb071`）success，Web PostgreSQL integration 28 tests。新增 SSE 300 concurrent connection ceiling、overflow 429、cancel 后 slot reuse 压力测试；扩展提交对应 Shared CI run `53107798643` success。


- SSE connection ceiling 最终压力验证：300 个同 IP stream 全部成功，第 301 个返回 429；全部 cancel 后 slot 正确释放，同 IP reconnect 成功。对应 Shared CI run `53108243097` success，Web PostgreSQL integration 29 tests 全部通过。


- 最新 WP-04 Shared CI：run `53108243097`，head `d0d3ff00a4c58edb9facb7cca8d06880a296f43f`，结论 success。Web PostgreSQL integration 29 tests 全部通过；SSE 300 connection ceiling、overflow rejection、cancel/reconnect 已验证。


- 基线 Shared CI run `53108243097`（head `d0d3ff00`）success。继续补齐 Assets cursor pagination success、Handoff EXPIRED、ShareLink expired / manifest missing、SSE Asset event stream 分支；当前测试扩展提交 Shared CI run `53109414586` 已全部通过。


- 发现并修复 Asset pagination cursor 经 JS Date 转换丢失 PostgreSQL 微秒精度的问题：游标使用 `created_at::text` 原值编码并用于下一页 tuple comparison；SSE poll 的 cursor 参数显式转 ISO string。新增 microsecond same-millisecond pagination 与 SSE event-stream DB assertions；本轮 Shared CI run `53109414586` success；基线 run `53108243097` success。


- 最新 WP-04 Shared CI：run `53109414586`，head `1e39edcf40828ab505da05aa754c94c4b6b534d1`，结论 success。Web PostgreSQL integration 30 tests 全部通过；Asset pagination cursor 保留微秒精度，SSE poll 的 Date 参数显式序列化，分页连续性与 SSE event delivery 已验证。


- 基线 Shared CI run `53109609341` success。补充 malformed token、revoked share、upload status 400/404 分支的 PostgreSQL integration assertions；当前扩展提交 CI run `53110256031` 已全部通过。


- 最新 WP-04 Shared CI：run `53110483205`，head `50c9f8f1a833a77adcfcfb08d286be144d153d5d`，结论 success。Web PostgreSQL integration 30 tests 全部通过；malformed Handoff/Share token、revoked ShareLink、Upload status invalid/missing session 均有 HTTP + DB assertions。format、lint、typecheck、Drizzle baseline/migrations、所有测试、coverage、security audit、license 与 Next build 全部通过。


- 最新治理文档提交 Shared CI run `53110483205` success；Web PostgreSQL integration 30 tests 全部通过。23 个 API Route Handler 均有直接集成测试入口，但完整 DB branch 100% 仍未验收，不将 endpoint import coverage 等同于 branch coverage。


- 最终核对：Shared CI run `53110712003` success；分支 head `972f493749a724ad7da15b1d9b54b9b00a2bf28d`。PR #17 Open / Draft；23/23 API Route Handler 有直接 integration import，Web PostgreSQL integration 30 tests 全部通过。尚未宣称全部 DB branch 100% 完成。

 
## WP-04 上传生命周期分支审计增量（2027-01-01）

- 本轮在 `apps/web/integration/uploads.integration.ts` 增加过期 ACTIVE Session、ABORTED 幂等重放、终止幂等键重放及 COMPLETING 对象已存在恢复路径的 PostgreSQL 集成断言。
- 过期签名/完成请求要求 HTTP 409 且 Session/Asset 状态保持不变；重复 Abort 要求稳定返回 ABORTED；COMPLETING 恢复要求走已存在对象的 HEAD 校验路径并完成状态/Outbox 持久化。
- 本轮代码与文档变更作为一个完整提交交付；对应 Shared CI 结果待提交后核验。GAP-019 仍开放，不宣称 DB branch 100%。


## WP-04 CI 与健康探针分支审计（2027-01-01）

- 上传生命周期补充测试和文档提交 d1c40f809c98654079ec701010a1d528b4dcd448 的 Shared CI run 53117459888 全部通过：格式、lint、typecheck、Drizzle migration、空 PostgreSQL baseline、shared/DB tests、PostgreSQL integration、Web API/upload integration（31 tests）、coverage、audit、license 和 Next build。
- 随后发现 system health 对 StoragePort.health() 的异常没有降级处理；本轮修复为将该依赖异常视为 storage unavailable，并补充健康状态、30 秒缓存命中/过期及 provider health throw 的集成验证。该变更随当前提交进入 CI，尚待验证。
- GAP-019 仍开放；本轮新增证据不代表所有 WP-04 数据库分支已达到 100%。


## WP-04 健康探针与 COMPLETING 恢复分支（2027-01-01）

- 健康探针异常降级及健康/缓存测试提交 `daa95613d261af348e16fad198da7050ef2b7328` 的 Shared CI run `53118011274` success；格式、lint、typecheck、migration、PostgreSQL integration、Web integration、coverage、audit、license 和 Next build 全部通过。
- 当前继续补充 Sweeper 的 stale COMPLETING 恢复分支：对象存在并通过大小校验、对象缺失保持待恢复、HEAD 依赖异常计数但不破坏 COMPLETING 状态。此组测试及相关文档随本提交进入 CI，尚待验证。
- GAP-019 仍开放，完整 DB branch 100% 尚未声称完成。


## WP-04 Sweeper COMPLETING reconciliation — 2027-01-01

- PR #17 的 Web PostgreSQL integration suite 增补 stale `COMPLETING` upload reconciliation 分支：对象存储 HEAD 异常计入 failure 且保持会话状态；对象大小不匹配不错误完成；对象存在且大小匹配时完成会话并推进 Asset 至 `TRANSCODING`。
- 测试以数据库最终状态断言验证。此项是 GAP-019 的增量证据，不代表全部数据库分支达到 100%；PR #17 继续保持 Draft，WP-04 仍开放。


## WP-04 Sweeper COMPLETING 与 Outbox lease 分支（2027-01-01）

- stale `COMPLETING` UploadSession 的对象缺失、HEAD 依赖失败、对象大小不匹配、对象存在且完整四种路径已在 Shared CI run `53118736558` 通过；完成路径断言 Session=`COMPLETED`、Asset=`TRANSCODING` 且 START_MASTER Outbox event 数量为 1。该 run Web PostgreSQL integration 31 tests 全绿，control-plane 17 / uploads 6 / review-playback 5 / outbox 3。
- 健康探针正常/缓存/降级/StoragePort health throw 由 Shared CI run `53118011274` 全绿验证。
- 本轮继续补充 Outbox 过期 PROCESSING lease 回收、attempts 递增、新 lease token 与旧 token fencing 的数据库集成断言；本提交的 CI 尚待核验。GAP-019 仍开放，不能据此宣称全部 DB branch 100%。


## WP-04 CI and SSE query-failure branch — 2027-01-01

- Sweeper stale `COMPLETING` reconciliation now covers object absent (no completion and no failure), HEAD dependency exception (failure counter increments while state remains `COMPLETING`), size mismatch (no false completion), and matching object (session completes and Asset advances to `TRANSCODING`). The absent-object case was added in commit `1f85e86`.
- Shared CI run `53118913912` for head `6e3d12183d24920290d86f3a11b187f31943d298` passed all quality gates, including format, lint, typecheck, Drizzle baseline/migration checks, PostgreSQL integration, Web integration (31 tests: control-plane 17, uploads 6, review-playback 5, outbox 3), unit coverage, security audit, license inventory, and Next build.
- Next source-audit item: exercise the SSE polling query failure path. Because intentionally breaking the shared PostgreSQL service or mutating shared table permissions would create cross-test interference, this failure is isolated with a per-file mocked database read boundary while asserting the emitted SSE dependency error event and stream cleanup.
- GAP-019 remains open; the route and branch inventory is incremental evidence only and does not claim complete DB-branch 100% coverage. PR #17 remains Open / Draft.


## WP-04 SSE database-failure evidence — 2027-01-01

- Added a dedicated SSE route integration test with an isolated mocked PostgreSQL read boundary. When the Asset polling query rejects, the established stream emits the documented `DEPENDENCY_UNAVAILABLE` event and the test cancels the stream to exercise lifecycle cleanup. No shared PostgreSQL service, table permissions, or other integration tests are disrupted.
- Shared CI run `53120341623` for head `4307728f38f222f4669b4ad5954d23571d87141d` passed all quality gates. Web API/upload integration: 33 tests across 5 files (control-plane 17, uploads 6, review-playback 5, outbox 4, SSE failure 1). Format, lint, typecheck, Drizzle checks, PostgreSQL integration, unit coverage, vulnerability audit, license inventory, and Next build all passed.
- The current Web API inventory remains 23/23 direct route-handler integration entry points; 33 integration assertions are not a claim of exhaustive DB branch coverage. GAP-019 remains open. PR #17 remains Open / Draft and is not ready to merge.


## WP-04 Outbox dispatcher branch audit（2027-01-01）

- SSE polling DB failure 分支已由 Shared CI run `53120341623` 验证，Web PostgreSQL/API integration 33 tests 全部通过（control-plane 17、uploads 6、review-playback 5、outbox 4、SSE failure 1）。
- Outbox lease recovery 已补过期 PROCESSING lease reset/reclaim、attempts 递增、新 lease token 及旧 token complete/renew/fail 全部拒绝的 DB 断言；本轮继续补 dispatcher ready success、dispatch failure/backoff、安全错误码及 lease lost 分支。本提交 CI 待核验，GAP-019 继续开放。


## WP-04 Outbox dispatcher and SSE branch verification — 2027-01-01

- Shared CI run `53120888589` for head `90116dadba724cb59a77a895a217765cdb480855` passed all quality gates after formatting the Outbox integration additions.
- Web PostgreSQL/API integration now has 36 passing tests across 5 files: control-plane 17, uploads 6, review-playback 5, outbox 7, and SSE polling failure 1. Outbox assertions cover expired PROCESSING lease reclamation, attempts increment, replacement token, rejection of stale-token complete/renew/fail, dispatcher success, safe failure/backoff, lease loss, and terminal exhaustion.
- SSE polling query failure emits `DEPENDENCY_UNAVAILABLE` on the established stream and stream cancellation releases resources. Sweeper COMPLETING reconciliation covers missing object, HEAD error, byte-size mismatch, and verified completion.
- This remains incremental route/service branch evidence, not proof of all DB branches at 100%. GAP-019 stays open; PR #17 remains Open / Draft and must not be merged yet.


## WP-04 Outbox dispatcher 与 health DB failure（2027-01-01）

- Shared CI run `53120888589` success：Web PostgreSQL/API integration 36 tests 全部通过（control-plane 17、uploads 6、review-playback 5、outbox 7、SSE failure 1）；Outbox 过期 lease 回收、旧 token fencing、dispatch success/failure/backoff/leaseLost 均有数据库状态断言。
- 当前新增 system health 的数据库依赖失败隔离测试，验证 writeSql 拒绝时响应 503/degraded、database unavailable / storage ok、缓存响应一致且只执行一次数据库探针；对应提交 CI 待验证。
- GAP-019 仍开放，不宣称 DB branch 100%。PR #17 继续 Open / Draft。


## WP-04 health DB and dispatcher failure verification — 2027-01-01

- Shared CI run `53121157355` for head `ca2352ecf0b61d45a16269cf04600c92e33c798a` passed all quality gates, including format, lint, typecheck, Drizzle checks, PostgreSQL integration, Web integration, coverage, security audit, license inventory, and Next build.
- Web PostgreSQL/API integration now has 37 passing tests across 6 files: control-plane 17, uploads 6, review-playback 5, outbox 7, system-health DB failure 1, and SSE polling DB failure 1.
- The system-health DB failure case verifies that a failed database probe is handled through the degraded health response rather than leaking an unhandled exception. Outbox dispatcher lease and failure paths and SSE polling dependency failure are also covered.
- These are incremental branch proofs only. GAP-019 remains open pending the complete source-to-test DB branch matrix; PR #17 remains Open / Draft.


## WP-04 Outbox empty-claim branch — 2027-01-01

- Added a PostgreSQL assertion for pending Outbox work whose `next_attempt_at` is still in the future: claim returns an empty list and the event remains `PENDING` with `attempts = 0`.
- Shared CI run `53121726608` for head `6f9f7afb2c8429204f9b29dc64c882272423bfc9` passed all quality gates. Web PostgreSQL/API integration reached 38 passing tests across 6 files: control-plane 17, uploads 6, review-playback 5, outbox 8, system-health DB failure 1, SSE polling DB failure 1.
- Outbox branch evidence now includes empty/not-yet-due claim, expired lease reclaim, stale token fencing, dispatch success/failure/backoff, lease loss, and terminal exhaustion. GAP-019 remains open; no claim of exhaustive DB branch coverage. PR #17 remains Open / Draft.


## WP-04 Outbox advisory-lock contention — 2027-01-01

- Added a PostgreSQL integration branch for Outbox claim advisory-lock contention: when another transaction holds the claim lock, the competing claim path returns without blocking or claiming the same work.
- Shared CI run `53121994795` for head `2c559c03cf85c19fd408239893ed01865d4a73db` passed all quality gates. Web PostgreSQL/API integration now has 39 passing tests across 6 files: control-plane 17, uploads 6, review-playback 5, outbox 9, system-health DB failure 1, SSE polling DB failure 1.
- Outbox claim evidence now includes not-yet-due work, advisory-lock contention, expired lease reclaim, stale token fencing, dispatch success/failure/backoff, lease loss, and terminal exhaustion. GAP-019 remains open; PR #17 remains Open / Draft.


## WP-04 Sweeper retention branch audit（2027-01-01）

- Shared CI run `53121994795` success：Web PostgreSQL/API integration 39 tests 全部通过；Outbox advisory-lock contention、未到期事件 empty-claim、lease reclaim/fencing、dispatcher success/failure/leaseLost 均已覆盖。
- 本轮补充 Sweeper 的 PlaybackTicket 过期删除、HandoffTicket ACTIVE/REVOKED 过期删除与 CLAIMED 保留、Outbox COMPLETED 事件 7 天归档（包含 archive insert 与 ON CONFLICT update），并断言近期事件不归档。当前提交待 CI 验证；GAP-019 仍开放。


## WP-04 Sweeper retention branches — verified 2027-01-01

- Shared CI run `53122989371` for head `fdd39404fbf4812e5185c61a5290a199cc8b9293` passed all quality gates. Web API/PostgreSQL integration: 40/40 tests across 6 files (control-plane 18, uploads 6, review-playback 5, outbox 9, system-health DB failure 1, SSE polling DB failure 1).
- Sweeper retention assertions verify: expired PlaybackTicket deletion; expired ACTIVE and REVOKED HandoffTicket deletion while preserving CLAIMED; aged COMPLETED Outbox event archival; archive insert and ON CONFLICT update; and recent completed event retention. Counter assertions are lower bounds because Sweeper is intentionally global and may also clean qualifying stale rows created by other integration scenarios.
- The added test originally exposed a cross-test fixture assumption (global HandoffTicket deletion count was 3 rather than 2); it was corrected to assert the records owned by this test instead of assuming no other stale records exist.
- GAP-019 remains open pending full source-to-test DB branch reconciliation. PR #17 remains Open / Draft and is not ready to merge.

## WP-04 Upload reconciliation transaction-failure branch — 2027-01-01

- 新增隔离式数据库边界测试：stale `COMPLETING` Session 的对象 HEAD 校验成功后，最终状态持久化事务失败；reconciliation 应将该 Session 计入 `failed`，不计入 `completed`，并让失败留在可由后续 Sweeper 重试的状态。
- 测试只 mock `writeSql.begin` 事务边界及 Storage HEAD，不破坏共享 PostgreSQL 服务或其他集成测试。该项补充的是事务失败处理证据，不代替 PostgreSQL 成功路径及最终状态断言。
- 当前提交对应 Shared CI 尚待核验；GAP-019 继续开放，PR #17 维持 Open / Draft。


## WP-04 Sweeper retention 与 Handoff status/claim branches（2027-01-01）

- Shared CI run `53122989371` success：7 个 integration files，Web PostgreSQL/API integration 40 tests（control-plane 18、uploads 6、review-playback 5、outbox 9、health DB failure 1、SSE failure 1）。Sweeper retention 删除过期 playback ticket、过期 ACTIVE/REVOKED handoff ticket，保留 CLAIMED，并归档旧 COMPLETED Outbox event（insert 与 conflict update），保留近期事件。
- 本轮补充 Handoff 过期 claim 拒绝、CLAIMED/REVOKED status projection 与重复 claim 拒绝断言；对应提交 CI 待验证。GAP-019 仍开放。


## WP-04 upload reconciliation transaction failure — verified 2027-01-01

- Shared CI run `53124021588` for head `d5dd00aa2d7908bd46b92f964c35aeba90267c8a` passed all quality gates: runtime contract, Drizzle baseline/migration checks, formatting, lint, typecheck, PostgreSQL integration, Web integration, unit coverage, vulnerability audit, license inventory, and Next build.
- Web PostgreSQL/API integration now has 41 passing tests across 7 files: control-plane 18, uploads 6, review-playback 5, outbox 9, upload reconciliation DB failure 1, system-health DB failure 1, and SSE polling DB failure 1.
- The upload reconciliation DB failure test confirms object HEAD succeeds, the finalization transaction rejects, the result counts one failure and zero completion, and only one DB read/HEAD attempt occurs. This covers a previously untested database-finalization failure branch without mutating the shared PostgreSQL service.
- GAP-019 remains open pending complete source-to-test DB branch reconciliation. PR #17 remains Open / Draft; do not merge until WP-04 closure criteria are satisfied.

## WP-04 Handoff lifecycle evidence（2027-01-01）

- Shared CI run `53124021588` success：Web integration 41 tests / 7 files；Sweeper retention 的 playback/handoff ticket 删除、CLAIMED 保留、Outbox archive insert/conflict update 通过。Handoff 状态覆盖 ACTIVE、EXPIRED、CLAIMED、REVOKED，expired/repeated claim 返回 404，status projection 保留 claimed assetId。
- 当前补充 Handoff 创建持久化失败映射 503/DEPENDENCY_UNAVAILABLE 的隔离测试；本提交 CI 待验证。GAP-019 仍开放。


## WP-04 Handoff persistence failure 与上传恢复分支核验（2027-01-01）

- 提交 `4752f8718b46af1040fe59d81f34102f5aac484b` 修正 Handoff 创建数据库失败测试：错误 envelope 包含动态 `requestId`，测试现在验证 UUID 格式而非错误地要求完整 JSON 对象只含静态字段。
- Shared CI run `53125488820` 对应 PR #17 最新 head 全部通过：Quality gates job 成功；Web API/upload integration 8 个文件、42/42 tests 通过；单元测试 6 个文件、18/18 tests 通过；unit coverage statements/branches/functions/lines 均为 100%；Drizzle baseline/migration、PostgreSQL、format、lint、typecheck、audit、license 与 Next build 全部通过。
- 源码复核 `apps/web/src/app/api/cron/sweeper/route.ts` 与 `apps/web/src/server/uploads.ts`：过期 ACTIVE 与超时 ABORTING 会话均由 Sweeper 进入/保持 ABORTING，StoragePort abort 成功后才在事务内推进 UploadSession、Asset 与关联 Handoff Ticket；存储清理失败保留 ABORTING，后续 Sweeper 可重试。现有 PostgreSQL integration 已验证清理失败保留状态及重试成功。
- 新增的 Handoff 创建持久化失败测试现已由上述 Shared CI 验证：HTTP 503、`DEPENDENCY_UNAVAILABLE`、动态 UUID requestId，且数据库写入调用一次。
- 本轮未关闭 GAP-019：上传生命周期剩余重点仍是逐项核对 `finalizeCompletedUpload` 的并发更新未命中/已完成幂等路径，以及 Storage abort 成功后最终数据库事务失败的恢复边界。当前证据不等于全部 DB branch 100% 覆盖。
- PR #17 仍 Open / Draft；不合并、不启动 WP-05；用户认证/授权/审计继续延期至未来 3A 系统接入。


## WP-04 Upload initialization compensation boundary — verified 2027-01-01

- Commit `879bb038f66fb1a73a26966bbf81fe45a714aa4a` adds an isolated Route Handler integration test for upload initialization persistence failure. It verifies that a provider multipart upload is aborted after the database transaction rejects, and that a second provider-abort failure does not replace the original persistence-failure response (HTTP 409 / CONFLICT).
- The source comment in `apps/web/src/server/uploads.ts` now accurately states that no UploadSession exists for Sweeper discovery when the initial persistence transaction fails. The fallback is the bucket-level 24-hour incomplete-multipart lifecycle rule specified in `ARCHITECTURE.md`, not Sweeper session metadata.
- Shared CI run `53127134049` for this head passed all quality gates. Web API/PostgreSQL integration: 43/43 tests across 9 files; Shared contracts: 48/48 tests; DB unit tests: 17/17; DB integration: 4/4; unit coverage statements/branches/functions/lines: 100%. Formatting, lint, typecheck, Drizzle baseline/history, empty PostgreSQL migration, vulnerability audit, license inventory and Next.js build all passed.
- Scope boundary: the test isolates the database and StoragePort failure boundary; it does not prove the object-storage lifecycle rule is deployed. WP-05 must implement and verify the configured 24-hour `AbortIncompleteMultipartUpload` rule on the private storage bucket(s), including its prefix/scope and provider-specific behavior, before the fallback can be claimed operational.
- GAP-019 remains open pending complete source-to-test database branch reconciliation. PR #17 remains Open / Draft; do not merge or start WP-05 until WP-04 acceptance is complete. API identity/authentication/authorization/audit remain deferred until future 3A integration.


## WP-04 Upload abort finalization failure — verified 2027-01-01

- Commit `4c3ace2f8a7fa5da1c7d766e5dd45203719c467b` updates `abortUpload`: after provider-side multipart abort succeeds, a failure in the final database transaction is logged as `upload.abort.persistence_failed` and surfaced as HTTP 503 / `DEPENDENCY_UNAVAILABLE` ("Upload cleanup is pending"), rather than leaking as an unclassified HTTP 500.
- The UploadSession's earlier ACTIVE→ABORTING claim remains committed outside the failed finalization transaction. The session therefore remains eligible for the existing Sweeper ABORTING retry path; the transaction rollback prevents partial updates to Asset and Handoff Ticket.
- Added `apps/web/integration/upload-abort-db-failure.integration.ts` to verify the API mapping, transaction-failure boundary, and that provider abort has already been invoked.
- Shared CI run `53128245104` for this head passed. Web API/upload integration: 44/44 tests across 10 files; Shared contracts: 48/48; DB unit: 17/17; DB integration: 4/4; unit coverage statements/branches/functions/lines: 100%. Format, lint, typecheck, migration history/baseline, PostgreSQL, security audit, license inventory and Next.js build all passed.
- This new test isolates the transaction failure using a DB mock; actual PostgreSQL rollback is guaranteed by transaction semantics and the existing Sweeper integration tests cover ABORTING retry after provider abort failure. Keep GAP-019 open until all remaining DB state branches are reconciled against tests.
- PR #17 remains Open / Draft; no merge. API identity/authentication/authorization/audit remain deferred until future 3A integration.


## WP-04 Concurrent upload finalization idempotency — verified 2027-01-01

- Commit `6b84705cfbfd054a3823ea5e6e961332d386e817` fixes the lost-race branch in `finalizeCompletedUpload`. When the UploadSession update misses because another finalizer has already committed COMPLETED, the transaction now reads the persisted `START_MASTER` Outbox event and returns its existing `jobId`. If the event is missing, it fails with a 409 conflict rather than returning a newly generated, non-persisted job identifier.
- Added a PostgreSQL integration race simulation in `apps/web/integration/uploads.integration.ts`: a competing finalizer commits the session, Asset and Outbox event during the storage HEAD boundary; the losing finalizer must return the same persisted job ID and leave exactly one START_MASTER event.
- Shared CI run `53128906046` for this head passed. Web API/upload integration: 45/45 tests across 10 files; Shared contracts: 48/48; DB unit: 17/17; DB integration: 4/4; unit coverage statements/branches/functions/lines: 100%. Format, lint, typecheck, Drizzle migration/baseline, empty PostgreSQL, security audit, license inventory and Next.js build all passed.
- GAP-019 remains open: this closes the identified concurrent-finalization fake-job-id branch, but does not by itself prove every remaining database state branch. Continue source-to-test reconciliation before WP-04 acceptance.
- PR #17 remains Open / Draft; no merge. API identity/authentication/authorization/audit remain deferred until future 3A integration.


## WP-04 Concurrent upload claim serialization — verified 2027-01-01

- Commit `74d39fa7c12f82795a8b49cb13e2d50df5f32097` adds a PostgreSQL integration race test for two completion requests that both read ACTIVE and reach the multipart-list boundary before either attempts the ACTIVE→COMPLETING claim.
- Exactly one request wins the atomic claim and completes; the losing request receives 409 CONFLICT. The persisted Outbox contains exactly one `START_MASTER` event for the Asset.
- Shared CI run `53129516094` for this head passed all gates. Web API/upload integration: 46/46 tests across 10 files; Shared contracts: 48/48; DB unit: 17/17; DB integration: 4/4; unit coverage statements/branches/functions/lines: 100%. Formatting, lint, typecheck, Drizzle migration/baseline, empty PostgreSQL, security audit, license inventory and Next.js build passed.
- GAP-019 remains open until the remaining upload, handoff and Sweeper DB state branches are reconciled. PR #17 remains Open / Draft; no merge. API identity/authentication/authorization/audit remain deferred until future 3A integration.


## WP-04 Multipart completion integrity retry branches — verified 2027-01-01

- Commit `995886178166a13486ba6cc3ae1cc67c62df4971` adds PostgreSQL integration coverage for two provider integrity failures after the session has entered COMPLETING: an empty ETag returned by CompleteMultipart, and a completed object whose post-completion HEAD byte size does not match the expected size.
- Both failures return 503 while preserving COMPLETING for recovery. A subsequent retry observes the already-completed object, verifies its size, and successfully finalizes the session.
- Shared CI run `53130152140` for this head passed. Web API/upload integration: 48/48 tests across 10 files; Shared contracts: 48/48; DB unit: 17/17; DB integration: 4/4; unit coverage statements/branches/functions/lines: 100%. Format, lint, typecheck, Drizzle history/baseline, empty PostgreSQL, security audit, license inventory and Next.js build all passed.
- GAP-019 remains open pending final source-to-test reconciliation across all remaining DB state transitions. PR #17 remains Open / Draft; no merge. API identity/authentication/authorization/audit remain deferred until future 3A integration.


## WP-04 Upload completion integrity rejection and retry — verified 2027-01-01

- Commit `995886178166a13486ba6cc3ae1cc67c62df4971` adds two further real-PostgreSQL recovery scenarios: (1) a COMPLETING session whose existing object has the wrong byte size is rejected without advancing the Asset; (2) an empty CompleteMultipart ETag and a post-completion HEAD size mismatch both return 503 while retaining COMPLETING, after which a retry verifies the now-completed object and finalizes successfully.
- Shared CI run `53130377316` for this head passed all gates. Web API/upload integration: 48/48 tests across 10 files; Shared contracts: 48/48; DB unit: 17/17; DB integration: 4/4; unit coverage statements/branches/functions/lines: 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL, security audit, license inventory and Next.js build passed.
- GAP-019 remains open until remaining state transitions are reconciled; PR #17 remains Open / Draft. No merge. API identity/authentication/authorization/audit remain deferred until future 3A integration.


## WP-04 Finalizer / Handoff / Sweeper rollback branches — verified (2027-01-01)

- Tightened `finalizeCompletedUpload`: when a session is COMPLETING, its Asset must transition from UPLOADING exactly once. A pre-existing non-UPLOADING state now returns 409 and rolls back instead of treating TRANSCODING as an acceptable concurrent result and inserting another START_MASTER event.
- Added PostgreSQL integration coverage for this inconsistent Asset state, asserting the session remains COMPLETING, the Asset remains unchanged, and no START_MASTER event is inserted.
- Added PostgreSQL Handoff completion coverage for CLAIMED → CONSUMED, asserting the Handoff Ticket, UploadSession, Asset and unique START_MASTER event reach their expected committed states together.
- Added Sweeper failure injection with a temporary PostgreSQL trigger: Provider abort succeeds, the final DB transaction fails, and the session/Asset remain ABORTING/UPLOADING; after trigger removal, the next Sweeper run recovers to ABORTED/ABORTED.
- Shared CI run `53133877703` for head `b86aee8827d050c9209b742006f6cdf7b22d4161` passed every quality gate. Web PostgreSQL/API integration: 51/51 tests across 10 files (control-plane 19, uploads 12, review-playback 5, outbox 9, plus five one-test failure-boundary suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 and statement/branch/function/line coverage all 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build all passed.
- The trigger-based Sweeper test uses a PostgreSQL function with a named dollar-quote delimiter; the injected finalization failure rolls back while preserving ABORTING/UPLOADING, and a later run recovers to ABORTED/ABORTED. The Asset conflict test leaves COMPLETING/TRANSCODING unchanged and inserts no START_MASTER; the Handoff completion test commits CLAIMED→CONSUMED with the completed session, transcoding Asset and exactly one START_MASTER event.
- This is incremental branch evidence, not exhaustive DB branch coverage. GAP-019 remains open; PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Handoff claim / Outbox claim transaction rollback — verified 2027-01-01

- Added a PostgreSQL integration failure injection after upload initialization has atomically claimed a Handoff ticket but before Asset insertion. The failed transaction leaves the ticket ACTIVE with `claimed_asset_id = NULL`, creates neither Asset nor UploadSession, and the provider multipart upload is aborted as compensation.
- Added a PostgreSQL Outbox claim failure injection after expired lease reclamation begins. The temporary trigger rejects the subsequent PENDING → PROCESSING update; the enclosing transaction rolls back the earlier lease reset, preserving PROCESSING status, original expired lease token, attempts count and future `next_attempt_at`. After trigger removal, a new claim recovers the event with a new lease token and increments attempts exactly once.
- Shared CI run `53134702372` for head `6aca3448ab7b75850ecf2e35164bfab0c3b1284c` passed all quality gates. Web PostgreSQL/API integration: 53/53 tests across 10 files (control-plane 19, uploads 13, review-playback 5, outbox 10, plus six one-test failure-boundary suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build all passed.
- GAP-019 remains open pending the full source-to-test database branch matrix. PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Outbox completion persistence failure — verified 2027-01-01

- Commit `e874d3092826dfbcc9311a662012e99788217d13` separates external dispatch failure handling from Outbox completion persistence. The dispatcher now calls `failOutboxEvent` only when the external dispatch operation itself throws. If dispatch succeeds but the database cannot persist COMPLETED, the persistence error propagates and the event remains PROCESSING under its lease for expiry-based recovery; it is not incorrectly reset to PENDING as though delivery had failed.
- Added a PostgreSQL integration test with a temporary trigger rejecting the COMPLETED transition for one event type. It verifies dispatch occurred, the row remains PROCESSING with attempts=1 and an active lease, then after lease expiry a new claim uses a new token, increments attempts to 2 and completes successfully.
- Shared CI run `53135046443` for head `9f5101d05de2ea33d39c7541a627a7d67bae145f` passed all quality gates. Web PostgreSQL/API integration: 54/54 tests across 10 files (control-plane 19, uploads 13, outbox 11, review-playback 5, plus six one-test failure-boundary suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build all passed.
- GAP-019 remains open pending full source-to-test database branch reconciliation. PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Finalizer Outbox insertion rollback — verified 2027-01-01

- Added a PostgreSQL failure-injection test for the Finalizer transaction's Outbox insert. A temporary trigger rejects `START_MASTER` insertion after UploadSession and Asset updates have been issued; the transaction rollback preserves UploadSession COMPLETING, Asset UPLOADING, Handoff CLAIMED and zero worker events.
- After trigger removal, a retry recognizes the completed source object and atomically commits UploadSession COMPLETED, Asset TRANSCODING, Handoff CONSUMED and exactly one START_MASTER event.
- Shared CI run `53135401531` for head `dc711cd1fbb782ac0229eaea6b5fe9a338b58eb4` passed all quality gates. Web PostgreSQL/API integration: 55/55 tests across 10 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage all 100%. Format, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, vulnerability audit, license inventory and Next.js build all passed.
- GAP-019 remains open pending complete source-to-test database branch reconciliation. PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Sweeper provider success followed by DB rollback — verified 2027-01-01

- Strengthened the Sweeper cleanup failure-injection integration test to include a claimed Handoff ticket and explicit provider-abort evidence. The provider abort succeeds first; a PostgreSQL trigger then rejects the UploadSession ABORTING → ABORTED update, causing the final DB transaction to roll back. Assertions verify UploadSession ABORTING, Asset UPLOADING, Handoff CLAIMED, and claimed_asset_id preserved.
- After trigger removal and retry eligibility, the Sweeper completes the terminal transition to UploadSession ABORTED, Asset ABORTED and Handoff REVOKED, preserving the claimed Asset reference. This confirms the external abort may be repeated safely while the DB cleanup remains retryable.
- Shared CI run 53136331965 for head 34dba92f6a0908bae1c3034338ec5985d45cf031 passed every quality gate. Web API/upload PostgreSQL integration remains 55/55 across 10 files; the existing control-plane test was strengthened without increasing the test count. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, security audit, license inventory and Next.js build passed.
- GAP-019 remains open pending complete source-to-test DB branch reconciliation. PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Manual abort finalization rollback — verified 2027-01-01

- Added a real PostgreSQL integration failure injection for manual upload abort. Provider multipart abort succeeds before a trigger rejects the final UploadSession transition; the endpoint returns 503 and the transaction rollback leaves UploadSession ABORTING, Asset UPLOADING and Handoff CLAIMED with claimed_asset_id preserved.
- After trigger removal, retrying manual abort succeeds and atomically persists UploadSession ABORTED, Asset ABORTED and Handoff REVOKED. The provider upload remains marked aborted, demonstrating idempotent provider cleanup across DB retry.
- Shared CI run 53137591222 for head d901025bb3d38d62fa8545854993d8f0b81c13b7 passed all quality gates. Web PostgreSQL/API integration: 56/56 across 10 files (control-plane 19, uploads 15, outbox 11, review/playback 5, plus six one-test failure-boundary suites); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statement/branch/function/line coverage 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, dependency audit, license inventory and Next.js build passed.
- GAP-019 remains open pending exhaustive source-to-test database branch reconciliation. PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Upload initialization full transaction rollback — verified 2027-01-01

- Moved the PostgreSQL failure injection in the Handoff initialization rollback test from the Asset INSERT to the later UploadSession INSERT. The injected failure now occurs after Handoff CLAIMED, Asset INSERT and SourceResource INSERT have been issued in the same transaction.
- Assertions verify full rollback: Handoff returns to ACTIVE with claimed_asset_id NULL; Asset, SourceResource and UploadSession counts are all zero; the provider multipart upload is compensated successfully. This closes the earlier evidence gap where the trigger failed before the Asset/SourceResource writes.
- CI run 53138267420 for head e2a8dbf6e5540c28baef3176da6b1613f61d240d passed every quality gate. Web API/upload integration remains 56/56 across 10 files; the existing test was strengthened without increasing test count. Drizzle baseline/migration, empty PostgreSQL migration, formatting, lint, typecheck, shared/security tests, DB tests, unit coverage, vulnerability audit, license inventory and Next.js build all passed.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Initialization compensation failure — Lifecycle fallback boundary verified 2027-01-01

- Added a second real PostgreSQL failure-injection scenario for upload initialization. The UploadSession INSERT fails after the transaction has claimed Handoff and inserted Asset and SourceResource; the provider multipart abort then also fails. Assertions prove the DB transaction still fully rolls back (Handoff ACTIVE, claimed_asset_id NULL, Asset/SourceResource/UploadSession all absent), and the provider multipart upload remains incomplete for the configured bucket Lifecycle fallback.
- This test verifies only the application compensation-failure boundary. It does not claim the actual cloud Lifecycle policy is deployed or working; the 24-hour incomplete multipart cleanup must be implemented and verified in WP-05.
- CI run 53138853702 for head 82643bee9f1913d9e7b5461f67ea11cf3175a157 passed all quality gates. Web API/upload PostgreSQL integration: 57/57 across 10 files; uploads.integration.ts 16/16. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with statements, branches, functions and lines all 100%. Formatting, lint, typecheck, Drizzle history/baseline, empty PostgreSQL migration, vulnerability audit, license inventory and Next.js build passed.
- GAP-019 remains open pending exhaustive source-to-test database branch reconciliation. PR #17 remains Open / Draft; do not merge or start WP-05. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Outbox failed-dispatch persistence boundary — verified 2027-01-01

- Added real PostgreSQL failure injection for the branch where worker dispatch fails and the database then rejects the retry-state persistence (`PROCESSING → PENDING`). Assertions prove the failure propagates, the event remains `PROCESSING`, attempt count stays 1, and its lease token/expiry remain intact. Once the trigger is removed and the lease expires, the next claim increments attempts to 2, obtains a new lease, and completes the event.
- This closes the specific test-evidence gap for `failOutboxEvent()` persistence failure; it does not close GAP-019 globally.
- CI run 53141077787 for head 24754d269487a5609e7ec32783a18394f8c2d7fb passed all quality gates. Web API/upload PostgreSQL integration: 58/58 across 10 files; Outbox integration: 12/12. Formatting, lint, typecheck, Drizzle checks, empty PostgreSQL migration, shared/security tests, DB tests, unit coverage, dependency audit, license inventory and Next.js build passed.
- PR #17 remains Open / Draft / not merged. WP-05 remains blocked until WP-04's remaining database-state branches are reconciled and accepted. API identity/authentication/authorization/audit remain deferred to future 3A integration.


## WP-04 Sweeper maintenance transaction atomicity — verified 2027-01-01

- Added PostgreSQL failure injection at Outbox archive insertion, after the Sweeper transaction has attempted expired playback-ticket deletion. The same transaction includes expired Handoff deletion and marking expired uploads ABORTING. Assertions verify that the injected failure rolls back every earlier mutation and prevents later state changes: playback/Handoff rows remain, Outbox remains COMPLETED and unarchived, UploadSession remains ACTIVE, and Asset remains UPLOADING.
- After trigger removal, retry succeeds: expired tickets are deleted, Outbox event is archived and removed from the active table, and expired upload cleanup reaches ABORTED for both session and Asset. This verifies the complete transaction rollback/retry boundary rather than only the happy path.
- CI run 53141985505 for head 56d0f4e528f63e9be853111d580fc38ca7c979bc passed every quality gate. Web API/upload PostgreSQL integration: 59/59 across 10 files; control-plane 20/20; Outbox 12/12. Formatting, lint, typecheck, Drizzle checks, empty PostgreSQL migration, shared/security tests, DB tests, unit coverage, dependency audit, license inventory and Next.js build passed.
- GAP-019 remains open until all remaining DB branches are mapped and accepted. PR #17 remains Open / Draft / not merged. WP-05 remains blocked; no real cloud Lifecycle or browser E2E claims are made.


## WP-04 Handoff read dependency failure mapping — verified 2027-01-01

- Source-to-test review found that Handoff status and claim database read failures fell through to the generic 500 INTERNAL_ERROR envelope, unlike Handoff creation's explicit dependency-unavailable mapping. Both handlers now log the persistence read failure and return 503 DEPENDENCY_UNAVAILABLE without exposing the underlying exception.
- Added two isolated Route Handler tests that reject the `readSql` boundary and assert the 503 response/error envelope. These are mocked database-dependency tests, not real PostgreSQL outage tests.
- Shared CI run `53142996617` for head `67dab4b7c62a1eeba478c74cf0997197c459d6f0` passed all quality gates. Web API/upload integration: 61/61 tests across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with 100% statements/branches/functions/lines.
- GAP-019 remains open pending exhaustive DB-state branch reconciliation. PR #17 remains Open / Draft / not merged. WP-05 remains blocked; API identity/authentication/authorization/audit remain deferred until future 3A integration.


## WP-04 Sweeper per-item cleanup failure isolation — verified 2027-01-01

- Strengthened the existing Sweeper expired-upload integration case to process two selected uploads in one batch with an item-specific provider abort failure. The failed upload remains `ABORTING`, while the sibling reaches `ABORTED` in the same run; a later retry completes the failed item.
- This proves the route's per-item catch boundary isolates provider cleanup failures and preserves retryability without blocking unrelated expired uploads. The existing test was strengthened; Web API/upload integration remains 61/61 across 11 files.
- Shared CI run `53144498096` for head `98524f6c66061e756404f000c6f876838c8bc755` passed all quality gates. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; Web API/upload integration 61/61; unit tests 18/18 with statements/branches/functions/lines all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged. WP-05 remains blocked; no real cloud Lifecycle or browser E2E claims are made.


## WP-04 COMPLETING reconciliation batch failure isolation — verified 2027-01-01

- Strengthened the Sweeper reconciliation integration test to process two stale `COMPLETING` sessions together while injecting a HEAD failure for one object key only. The failed session remains `COMPLETING`; the sibling is finalized to `COMPLETED`, its Asset reaches `TRANSCODING`, and only its START_MASTER event is written.
- Removing the targeted failure and retrying the stale session completes it successfully. This proves per-item reconciliation isolation and retryability while preserving the existing 61/61 Web API/upload integration test count.
- Shared CI run `53145764452` for head `4004576e518ca32daec20a50dc279a9c1280c54b` passed all quality gates. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; Web API/upload integration 61/61; unit tests 18/18 with statements/branches/functions/lines all 100%.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged. WP-05 remains blocked; real cloud Lifecycle and browser E2E remain outside WP-04.


## WP-04 Outbox mid-batch completion persistence failure recovery — verified 2027-01-01

- Strengthened the existing successful-dispatch completion persistence integration test to claim two Outbox events in one batch. A PostgreSQL trigger rejects the first event's `PROCESSING → COMPLETED` persistence after its dispatch succeeds; the drain aborts before dispatching the second event.
- Both claimed rows remain `PROCESSING`, attempts=1, with valid leases. After removing the trigger and expiring the leases, the next drain reclaims and dispatches both events; both reach `COMPLETED`, attempts=2. This demonstrates lease-based recovery of the whole claimed batch, including the unprocessed tail, after a mid-batch persistence exception.
- The existing test was strengthened, not duplicated. Outbox integration remains 12/12; Web API/upload PostgreSQL integration remains 61/61 across 11 files. Shared CI run `53146804122` for head `cc1ccb65664a5e0e56eb003a5aab2d70ec918545` passed all quality gates; Shared contracts 48/48, DB unit 17/17, DB integration 4/4, unit tests 18/18 with 100% statements/branches/functions/lines.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation. PR #17 remains Open / Draft / not merged. WP-05 remains blocked; do not infer real worker idempotency or external execution semantics from this WP-04 lease-state test.


## WP-04 Finalizer stale-session and missing-Outbox defensive branches — verified 2027-01-01

- Added PostgreSQL-backed API integration coverage for `finalizeCompletedUpload()` when its conditional `COMPLETING` session update affects zero rows.
- A concurrent transition to `ABORTING` maps to 409; the Asset remains `UPLOADING` and no START_MASTER event is emitted. A concurrent transition to `COMPLETED` without a persisted START_MASTER event also maps to 409; the finalizer does not fabricate a job ID or return success.
- Shared CI run `53147433257` for head `7f09bd30ad64c06481f2adb1fb646c0e8b0c039f` passed all quality gates. Web API/upload PostgreSQL integration 62/62 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with 100% statements/branches/functions/lines.
- These tests cover the two identified defensive branches only; they do not close GAP-019 globally. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## WP-04 Manual Abort and Sweeper atomic Asset-state finalization — verified 2027-01-01

- Source-to-test review identified a partial-transition risk: manual Abort and Sweeper finalization did not verify the affected-row count for UploadSession and Asset updates. An Asset no longer in `UPLOADING` could leave a committed `ABORTED` session paired with a non-ABORTED Asset.
- Fixed both transaction paths to require exactly one matching UploadSession and Asset row. If either precondition misses, the transaction rolls back. Manual Abort surfaces 409 `CONFLICT` for the state mismatch; Sweeper catches the per-item failure and preserves `ABORTING` for retry.
- Added PostgreSQL-backed integration tests. Manual Abort state mismatch retains `ABORTING` and the independently changed Asset state; after restoring the precondition, retry reaches `ABORTED`. Sweeper retains `ABORTING` when Asset finalization misses, then retries to `ABORTED` after the Asset is returned to `UPLOADING`.
- Shared CI run `53148814696` for head `a2fdef639ddf53938c6573a5270c831898cc1c16` passed all quality gates. Web API/upload PostgreSQL integration 64/64 across 11 files (uploads 18/18, control-plane 21/21, Outbox 12/12); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with 100% statements/branches/functions/lines.
- This closes the specific partial-abort transition gap only; GAP-019 remains open globally. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## WP-04 Finalizer Handoff consumption state guard — verified 2027-01-01

- Source-to-test audit found the Finalizer previously updated associated Handoff tickets from CLAIMED to CONSUMED without checking the affected-row count or rejecting an associated ticket already in another terminal state. In that inconsistent state, upload completion could commit while Handoff remained REVOKED.
- Finalizer now locks associated Handoff rows with `FOR UPDATE`, permits no Handoff for ordinary uploads or exactly one CLAIMED ticket for Handoff uploads, and rejects multiple or non-CLAIMED rows. The CLAIMED → CONSUMED update is checked with `RETURNING`; any mismatch throws 409 and rolls back UploadSession, Asset and Outbox changes together.
- Added real PostgreSQL integration coverage for the stale Handoff state: REVOKED ticket causes 409, preserves UploadSession COMPLETING and Asset UPLOADING, and emits no START_MASTER. After restoring CLAIMED, retry succeeds with UploadSession COMPLETED, Asset TRANSCODING, Handoff CONSUMED and exactly one START_MASTER.
- Shared CI run `53150261177` for head `7120be0772d18cbd9e5f0bc0f1332fab8e6c3cfa` passed all quality gates. Web API/upload PostgreSQL integration 65/65 across 11 files; uploads 19/19; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with 100% statements/branches/functions/lines.
- This closes only the identified Handoff finalization consistency branch. GAP-019 remains open globally; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## WP-04 Manual Abort / Sweeper Handoff revocation state guards — verified 2027-01-01

- Source-to-test review found Manual Abort and Sweeper previously issued `CLAIMED → REVOKED` updates without verifying the associated Handoff row state. A ticket already in another terminal state could be silently left inconsistent while UploadSession and Asset committed ABORTED.
- Both paths now lock associated Handoff rows, allow either no ticket or exactly one CLAIMED ticket, and reject multiple/non-CLAIMED rows. The `CLAIMED → REVOKED` write uses `RETURNING` and verifies exactly one affected row. Manual Abort returns 409 on a mismatch; Sweeper increments per-item cleanup failure and retains ABORTING for retry.
- PostgreSQL integration tests force the Handoff to REVOKED before Manual Abort and Sweeper finalization. Manual Abort preserves ABORTING/UPLOADING/REVOKED and succeeds after restoring CLAIMED; Sweeper likewise records cleanupFailed=1, preserves the state, and succeeds on a later retry. Final state is ABORTED/ABORTED/REVOKED.
- Shared CI run `53151529584` for head `05e202cc219e01a5fe9707bec68919f26c553c50` passed all quality gates. Web API/upload PostgreSQL integration 67/67 across 11 files (uploads 20/20, control-plane 22/22); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with 100% statements/branches/functions/lines.
- These checks close only the identified Handoff abort consistency branches; GAP-019 remains open globally. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## WP-04 Concurrent Manual Abort idempotency — verified 2027-01-01

- A deterministic PostgreSQL integration race reproduced two abort requests interleaving: the first had already changed ACTIVE → ABORTING and paused inside StoragePort abort; the second observed ABORTING and committed ABORTED; the first then resumed and previously returned 409 despite the desired terminal state already being committed.
- Manual Abort now treats a persisted ABORTED UploadSession + ABORTED Asset, with either no Handoff or exactly one associated REVOKED Handoff, as idempotent success. It also rechecks persisted terminal state when its conditional UploadSession update loses a race. Other mismatched states remain conflicts.
- The new barrier-controlled integration test asserts both concurrent requests return 200 and database state is ABORTED/ABORTED. Shared CI run `53153556093` for head `9bf48cee387fe5a851814d04a8d14cf7ff8a08c8` passed all gates; Web API/upload PostgreSQL integration 68/68 across 11 files (uploads 21/21, control-plane 22/22); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage statements/branches/functions/lines 100%.
- This closes the reproduced Manual Abort race only. GAP-019 remains open globally; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## WP-04 Concurrent Manual Abort race and deterministic crypto test — verified 2027-01-01

- A deterministic PostgreSQL race test reproduced Manual Abort requests interleaving after the first had transitioned ACTIVE → ABORTING. The second request committed ABORTED; the first previously returned 409 despite the desired terminal state. Manual Abort now treats a committed ABORTED/ABORTED pair, with no Handoff or a REVOKED Handoff, as idempotent success; it also rechecks state after losing the conditional update race. Both concurrent requests now return 200.
- The first CI attempt on the documentation tree exposed a pre-existing nondeterministic assertion in `packages/shared/src/crypto.test.ts`: replacing the last ciphertext byte with `00` could leave it unchanged when the random ciphertext already ended in `00`. The test now deterministically alters the first ciphertext byte to a different value.
- Shared CI run `53154081074` for head `ebad5b1ac6313b1d61614732710aeb8acd5065aa` passed all quality gates. Web API/upload PostgreSQL integration 68/68 across 11 files (uploads 21/21, control-plane 22/22); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage statements/branches/functions/lines 100%.
- GAP-019 remains open globally; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## WP-04 Concurrent upload initialization idempotency — verified 2027-01-01

- A source-to-test concurrency audit reproduced an idempotency race: two identical requests both observed no existing Asset before creating provider multipart uploads. The winning transaction committed; the other transaction failed the unique `client_request_id` constraint and previously returned 409 even though a valid active session now existed.
- Initialization now compensates the losing provider multipart upload, then re-reads the same idempotency key. When an UPLOADING Asset and ACTIVE UploadSession have been committed by the competing request, the loser returns the exact same Asset/session result. Otherwise the original conflict/persistence error remains.
- A deterministic PostgreSQL integration test barriers both StoragePort multipart-create calls after the initial DB lookup. It verifies both requests return 201 with equal response bodies, exactly one Asset and UploadSession persist, and exactly one of the two provider multipart uploads is aborted.
- Shared CI run `53156687819` for head `b3bb7ceb5703c9831f6d798fb9f499f6af72a0c6` passed all quality gates. Web API/upload PostgreSQL integration 69/69 across 11 files (uploads 22/22, control-plane 22/22); Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage statements/branches/functions/lines 100%.
- GAP-019 remains open globally; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-01 — Completion versus Manual Abort race — pending CI

- Added a deterministic PostgreSQL integration race at the boundary after the completion request has successfully listed provider parts but before it claims ACTIVE → COMPLETING. Manual Abort is allowed to win ACTIVE → ABORTING, abort the provider multipart upload and commit UploadSession/Asset as ABORTED.
- After the barrier releases, the stale completion request must fail its conditional ACTIVE → COMPLETING update with 409; it must not call multipart completion, create START_MASTER, or overwrite the ABORTED terminal state. The test asserts the HTTP outcomes, both persisted DB states and zero Outbox events.
- This closes only the tested completion/abort interleaving if the current-head Shared CI passes. GAP-019 remains open pending the complete source-to-test branch reconciliation; WP-05 remains blocked.


- Shared CI run `53157274855` for the first completion-versus-abort race commit stopped at `Check formatting`; all later gates were skipped. The test assertion was reformatted to the repository's Prettier rules. The test remains pending a fresh current-head CI run.


- Test hardening: the race assertion now checks the exact provider multipart upload associated with the tested UploadSession, avoiding contamination from completed uploads created by earlier cases in the shared in-memory StoragePort fixture.


## WP-04 Sweeper terminal Handoff retention correction — verified

- A source-to-test audit found expired `CONSUMED` Handoff tickets were not included in the Sweeper cleanup predicate. Since CONSUMED is terminal and no longer protects an in-flight upload, this left an unbounded retention branch.
- Sweeper cleanup now includes expired `CONSUMED` tickets, while retaining the existing rule that expired `CLAIMED` tickets are preserved. The PostgreSQL integration fixture now includes all four statuses and asserts deletion of ACTIVE/REVOKED/CONSUMED with CLAIMED retained.
- CI verification is pending for the current commit. GAP-019 remains open; WP-05 remains blocked; PR #17 remains Open / Draft.

- Shared CI run `53158452459` passed on head `05de1c8e557060028f9abec745f98f15d03068a8`. Web API/upload PostgreSQL integration: 70/70 across 11 files, including the four-state expired Handoff retention assertion. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18 with 100% statements/branches/functions/lines. This closes only the identified expired CONSUMED retention branch, not GAP-019 globally.


## WP-04 Control-plane Outbox persistence rollback — verified

- Added PostgreSQL failure injection for retry, publish and Worker chunk completion Outbox writes. The tests assert FAILED / REVIEW_READY / PENDING state rollback with zero corresponding Outbox rows, followed by successful retry and exactly one persisted event after removing the trigger.
- Current-head CI is pending; this closes only these three persistence-failure branches if CI passes. GAP-019 remains open.

- Shared CI run `53159375197` passed on head `885d5cf79e96c103b7e95dd4e3a7125478546b23`. Web API/upload PostgreSQL integration 71/71 across 11 files; control-plane 23/23. The three injected Outbox failures each rolled back the corresponding Asset/Segment transition and recovered after trigger removal. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage 18/18 with 100% statements/branches/functions/lines. GAP-019 remains open.


## WP-04 ShareLink PlaybackTicket transaction rollback — verified

- Added PostgreSQL failure injection after ShareLink view consumption but before PlaybackTicket persistence. The test asserts view_count and PlaybackTicket both roll back, then retry commits exactly one view and one ticket after removing the trigger.
- GAP-019 remains open.

- Shared CI run `53159784159` passed on head `af30a25544dd3ac4eef72d6c2c7d850ee380cd10`. Web API/upload PostgreSQL integration 72/72 across 11 files; control-plane 24/24. Failure injection proves view_count and PlaybackTicket roll back together, and retry persists exactly one of each. GAP-019 remains open.


## WP-04 Worker callback Asset integrity guard — verified

- Worker chunk completion now validates the logical Asset reference and requires Asset status TRANSCODING before advancing a non-duplicate Segment. The Asset row is locked FOR SHARE to prevent concurrent lifecycle changes during the callback transaction; missing Asset returns 404 and non-TRANSCODING returns 409.
- PostgreSQL integration asserts orphan and FAILED-Asset callbacks leave Segment PENDING and create no START_PACKAGER event. Current-head CI is pending; GAP-019 remains open.

- Shared CI run `53160347293` passed on head `ddbc768a0d8842036a1c7cba30ffe913a80641cf`. Web API/upload PostgreSQL integration 73/73 across 11 files; control-plane 25/25. ShareLink view-count rollback and Worker missing/non-TRANSCODING Asset guards passed PostgreSQL integration. Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage 18/18 with 100% statements/branches/functions/lines. GAP-019 remains open.


## WP-04 Review playback Asset-state recheck — verified

- After the external review storage grant is created, PlaybackTicket persistence now re-locks and revalidates the Asset as REVIEW_READY in a short DB transaction. The external call remains outside the transaction. A deterministic integration test changes the Asset to FAILED during grant creation and asserts 409 with no ticket row.
- Current-head CI is pending; GAP-019 remains open.

- Shared CI run `53160811687` passed on head `a05f6ec87905084f0b0e4f4033e9691bb0727fb5`. Web API/upload PostgreSQL integration 74/74 across 11 files; control-plane 26/26. Deterministic hook moved Asset to FAILED during external grant creation; route returned 409 and persisted no PlaybackTicket. GAP-019 remains open.


## WP-04 Archive URL Asset-state recheck — verified

- After external archive URL signing, the route re-locks the Asset FOR SHARE, rejects PUBLISHED state, and confirms the same validated ARCHIVE mapping remains available before returning the URL. The external signing call stays outside the DB transaction. PostgreSQL integration changes Asset to PUBLISHED during signing and expects 409.
- Current-head CI is pending; GAP-019 remains open.

- Shared CI run `53161223435` passed on head `8187566e4f3d7e7b9505d2f29f0c72f6865552b0`. Review playback rechecks REVIEW_READY after external grant creation; archive URL rechecks non-PUBLISHED Asset state and the same validated mapping after external signing. Web API/upload PostgreSQL integration 74/74 across 11 files; control-plane 26/26. GAP-019 remains open.


## WP-04 Review manifest mapping recheck — verified

- Review playback now revalidates the same REVIEW VIDEO_MANIFEST mapping after external grant creation, locking the logical resource and mapping before ticket persistence. The external call remains outside the DB transaction. PostgreSQL integration invalidates the mapping during grant creation and asserts 404 with no PlaybackTicket.
- Current-head CI is pending; GAP-019 remains open.

- Shared CI run `53272413038` passed on head `cf5dfe940424e56dc0fb3cbc2032da832791f23b`. PostgreSQL integration invalidated the REVIEW manifest mapping during external grant creation; the route returned 404 and wrote no PlaybackTicket. Web API/upload integration 75/75 across 11 files; shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage 100% across statements/branches/functions/lines. GAP-019 remains open.


## WP-04 Stale COMPLETING inconclusive reconciliation branches — verified

- Added PostgreSQL coverage for stale COMPLETING sessions whose provider object is absent or present at the wrong byte size. Both observations are intentionally non-terminal: the session remains COMPLETING, Asset remains UPLOADING, and no START_MASTER Outbox event is written. No external cleanup or unsafe terminal transition is inferred from inconclusive provider evidence.
- Test fixture cleanup restores both sessions to fresh ACTIVE state and resets the Provider object, preventing contamination of later Sweeper tests. Shared CI run `53273344815` passed on head `7d0cf78585981f6b5d8ba8634a4e11ebfbb47952`; Web API/upload PostgreSQL integration 77/77 across 11 files; shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage 100%. GAP-019 remains open.


## WP-04 当前 CI 与源码对账进度（2027-01-02）

- Branch `feat/wp04-control-plane` HEAD `cef0c92d40d8c176f3d6aca65020a45c89d0c6e2`; PR #17 remains Open / Draft / not merged.
- Shared CI run `53275391922` passed on that exact HEAD. Web API/upload PostgreSQL integration 76/76 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage statements/branches/functions/lines 100%.
- Added PostgreSQL coverage for stale COMPLETING reconciliation with absent and wrong-sized provider objects. The test confirms session remains COMPLETING, Asset remains UPLOADING, no START_MASTER event is emitted, and fixtures are restored to prevent cross-suite contamination.
- GAP-019 remains open pending exhaustive source-to-test DB branch reconciliation; WP-05 remains blocked; no real object-storage or browser E2E acceptance is claimed.


## WP-04 Upload Part signing race — pending CI

- Upload Part URL signing now reuses loadActiveSession after external signing; it requires ACTIVE and unexpired state before returning URLs. A PostgreSQL integration test pauses signing, lets Manual Abort commit, then asserts 409 and persisted ABORTED Session/Asset state. External signing stays outside the transaction.
- CI pending; GAP-019 remains open.


## WP-04 Upload Part signing race — verified

- Upload Part URL signing reuses the existing loadActiveSession database guard after all external signing calls finish. If Manual Abort commits while signing is paused, the post-I/O check returns 409 and the test asserts UploadSession=ABORTED and Asset=ABORTED. External signing remains outside DB transactions.
- Shared CI run `53275391922` passed on head `8cb12a3f3c36aef8f062e96f2894dc464cd44468`; Web API/upload PostgreSQL integration 77/77 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage 100%. GAP-019 remains open.


## WP-04 COMPLETING reconciliation provider HEAD failure — verified

- Added PostgreSQL integration coverage for a stale COMPLETING session whose provider HEAD call fails. The reconciler reports one failed item while preserving UploadSession=COMPLETING and Asset=UPLOADING with no START_MASTER event; the test restores the row after assertions.
- Shared CI run `53276139110` passed on source baseline `af81ba1c4a6d8f0a00cc6de1f5266f4201bdd470`; Web API/upload PostgreSQL integration 78/78 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage 100%. GAP-019 remains open; WP-05 remains blocked.


## WP-04 Concurrent Sweeper upload claim — CI verified

- Added a deterministic two-Sweeper integration scenario: the first invocation pauses in provider multipart abort after claiming an expired upload; a concurrent second invocation must report zero expired uploads and must not issue a second abort. Releasing the first invocation results in exactly one provider abort and committed UploadSession=ABORTED / Asset=ABORTED.
- The implementation uses `FOR UPDATE SKIP LOCKED` plus the ACTIVE→ABORTING transition and refreshed `updated_at` in the same short transaction. Storage I/O remains outside the transaction. This proves the tested concurrent claim path only; it does not close all WP-04 database branches.
- Source/test commit `3945e30d1b55505bc5d2925c8ab2167fcb828a55`; Shared CI run `53276927832` passed: Web API/upload integration 79/79 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage statements/branches/functions/lines 100%. GAP-019 remains open; WP-05 remains blocked; no real object-storage or browser E2E acceptance is claimed.


## WP-04 Manual Abort versus Sweeper finalization — CI verified

- A deterministic PostgreSQL race pauses Sweeper after it claims an expired UploadSession and enters provider abort. Manual Abort then observes ABORTING and commits UploadSession=ABORTED, Asset=ABORTED and Handoff=REVOKED before Sweeper finalization resumes.
- Sweeper now recognizes only that exact already-committed terminal combination as idempotent success instead of counting it as cleanup failure. Other state mismatches remain fail-closed. StoragePort abortMultipart contract explicitly supports at-least-once retry/concurrent duplicate abort calls where the provider upload is already absent.
- Shared CI run `53277576483` passed on source/test commit `de57bcc2af85ceaab991fcf76c341a9d01a6d807`: Web API/upload integration 80/80 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit coverage statements/branches/functions/lines 100%. GAP-019 remains open; WP-05 remains blocked; no real object-storage or browser E2E acceptance is claimed.


## WP-04 UploadSession timeout state and enum reconciliation — verified

- Implemented the architecture-defined timeout path ACTIVE→EXPIRED→ABORTING→ABORTED. The EXPIRED transition commits separately from the SKIP LOCKED cleanup claim, so a claim failure leaves a durable state that the next Sweeper or Manual Abort can recover. Provider I/O remains outside database transactions.
- Manual Abort explicitly supports EXPIRED and ABORTING, and rejects unsupported states before provider I/O. Removed the unused UploadSession.FAILED enum value because there is no UploadSession FAILED transition/writer; media-processing failure is represented by Asset.FAILED. Updated Drizzle schema, baseline SQL and snapshot consistently.
- Added PostgreSQL integration tests for durable EXPIRED recovery after injected claim failure and Manual Abort from EXPIRED; updated the maintenance rollback assertion for the separate expiry commit.
- CI run `53280241190` passed on source/schema/test commit `ef35783fadc6788614e93b403f342e3c582be2a5`: Web API/upload integration 82/82 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; 100% statements/branches/functions/lines. Drizzle generate produced no changes, db:check passed, and empty-PostgreSQL migration passed. GAP-019 remains open; WP-05 remains blocked; no real object-storage or browser E2E acceptance is claimed.


## WP-04 Bounded timeout marking — CI verified

- Sweeper marks at most 100 expired ACTIVE UploadSessions per invocation using a short `FOR UPDATE SKIP LOCKED` transaction, checks the affected-row count, commits EXPIRED, then uses a separate transaction to claim cleanup as ABORTING. This preserves recovery after process failure without unboundedly locking every expired session.
- Shared CI run `53280612010` passed on commit `99087f367521ac02b1870ef495cae9d88ff98b0e`; Web API/upload integration 82/82 across 11 files, all four coverage metrics 100%, Drizzle generation clean and empty-PostgreSQL migration passed. GAP-019 remains open; WP-05 remains blocked.

## WP-04 COMPLETED / ABORTED cross-table terminal invariants — verified

- Source audit found two idempotency shortcuts that bypassed cross-table verification: completeUpload returned immediately for UploadSession=COMPLETED without checking Asset/Handoff/Outbox or returning the persisted worker jobId; abortUpload returned immediately for UploadSession=ABORTED without checking Asset/Handoff.
- finalizeCompletedUpload now locks associated Handoff rows and the UploadSession/Asset rows, validates the terminal tuple before treating an already-completed finalization as success, and returns the original persisted jobId only when Asset=TRANSCODING, Handoff is absent or CONSUMED, and exactly one upload-completion START_MASTER event is correlated by Outbox.created_at = UploadSession.completed_at. Later FAILED→TRANSCODING retries may legitimately create additional START_MASTER events without changing the original upload-completion idempotency result. The nonterminal finalization path requires UploadSession=COMPLETING, Asset=UPLOADING and Handoff absent or CLAIMED before committing the related writes.
- Manual Abort now verifies UploadSession=ABORTED, Asset=ABORTED and Handoff absent or REVOKED before returning repeated-abort success. Other terminal combinations return 409 rather than being silently accepted.
- Added PostgreSQL integration tests for repeated complete (stable jobId, one completion-bound Outbox event, a subsequent Asset retry producing a second START_MASTER, and Asset/Handoff mismatch rejection) and repeated abort (Asset/Handoff mismatch rejection). An initial CI attempt exposed a compatibility regression: the repeated-complete response had dropped the existing `alreadyCompleted: true` field. The response contract was restored while retaining the state checks and persisted jobId.
- Source/test and documentation changes remain within PR #17 Draft. Shared CI run `53282994225` passed on head `19b484b60984c0c7a832d441437f1415add4e7e5`: Web API/upload PostgreSQL integration 84/84 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines coverage 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; WP-05 remains blocked; real S3/COS, browser E2E and production deployment acceptance remain deferred.

- Follow-up correctness refinement: an Asset may legitimately accumulate later START_MASTER events after FAILED→TRANSCODING retries. The completion idempotency lookup therefore identifies the one event created in the same PostgreSQL transaction as UploadSession.completed_at (Outbox.created_at = completed_at), not the total count of START_MASTER events for the Asset. Integration coverage now performs a real retry route call and proves repeated complete still returns the original completion jobId while total START_MASTER count becomes two.

## WP-04 affected-row branch exhaustion — CI verified

- Added Finalizer failure-injection coverage for all three conditional terminal writes: UploadSession COMPLETING→COMPLETED, Asset UPLOADING→TRANSCODING and Handoff CLAIMED→CONSUMED. A BEFORE UPDATE trigger returning NULL forces each RETURNING set to zero rows in turn; each transaction rolls back all related state and a retry after trigger removal succeeds.
- Added the same zero-row/rollback/retry pattern for Manual Abort's UploadSession ABORTING→ABORTED, Asset UPLOADING→ABORTED and Handoff CLAIMED→REVOKED writes.
- Sweeper cleanup claim now uses RETURNING id and checks claimed.length against the selected row count. Added PostgreSQL tests for zero-row ACTIVE→EXPIRED marking and EXPIRED→ABORTING claim updates, confirming the durable ACTIVE/EXPIRED boundary and successful later recovery. Added zero-row tests for Sweeper's UploadSession, Asset and Handoff terminal writes; each failed attempt preserves ABORTING/UPLOADING/CLAIMED and a later retry commits ABORTED/ABORTED/REVOKED.
- Extended the competing-finalizer-wins test with a claimed Handoff already CONSUMED by the winner. The second finalizer validates the completed Asset/Handoff/Outbox tuple and returns the original persisted jobId. Test trigger comparisons cast status enums to text to avoid cross-table enum-type comparison errors.
- Shared CI run `53283818258` passed on head `2dad8e565936be48bf0ae1248876e6fb43c34137`: Web API/upload integration 88/88 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines coverage 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next build passed. This is source/CI evidence only, not real S3/COS, browser E2E or production deployment acceptance. GAP-019 remains open; WP-05 remains blocked.

## WP-04 Outbox/Handoff cardinality and event-integrity branches — CI verified

- Added a COMPLETED/TRANSCODING terminal-state test that deletes the completion-bound START_MASTER event and verifies repeated complete returns 409; restoring the unique event restores idempotent success with the original jobId. Adding a second START_MASTER event with the same UploadSession.completed_at timestamp makes the terminal state ambiguous and is rejected.
- Added a multiple-associated-Handoff test. When two CLAIMED Handoff tickets reference the Asset, Finalizer fails before updating Asset, consuming either ticket or writing Outbox; UploadSession remains COMPLETING and both tickets remain CLAIMED.
- Shared CI run `53284237892` passed on head `d82aa700665247ffb4faf729ca1b3ea9d10cbac0`: Web API/upload integration 90/90 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open; PR #17 remains Draft; WP-05 remains blocked.

## WP-04 Outbox archive lifecycle and terminal recheck locking — CI verified

- Repeated-complete verification now unions live outbox_events with outbox_history_archive. It correlates live rows through created_at and archived rows through original_created_at to UploadSession.completed_at. This preserves the original jobId after the Outbox retention worker archives/deletes the live event, while rejecting duplicate completion-bound events even if one copy is archived and one remains live.
- Manual Abort and Sweeper now lock UploadSession + Asset when re-reading state after a zero-row terminal update; an already-ABORTED retry is accepted only with the matching Asset and valid Handoff terminal state.
- Added PostgreSQL integration coverage for archived completion-event idempotency and duplicate active+archived event rejection. Shared CI run `53284722238` passed on head `331f1d989ab52bfbcdce9e296177b651c5a90213`: Web API/upload integration 91/91 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next build passed. GAP-019 remains open.

## WP-04 abort race terminal recheck and row-lock serialization — CI verified

- Manual Abort and Sweeper terminalization now lock associated Handoff rows first, then lock UploadSession and Asset rows with FOR UPDATE OF s, a before reading the cross-table tuple. This preserves a consistent lock order with Finalizer and serializes the race-winner read with terminal writes.
- Manual Abort's zero-row UploadSession finalization branch now accepts a concurrent winner only when UploadSession=ABORTED, Asset=ABORTED, and Handoff is absent or REVOKED. It no longer accepts Session/Asset agreement while ignoring a CLAIMED or otherwise inconsistent Handoff.
- Sweeper's zero-row UploadSession finalization branch now performs the same locked full-tuple recheck. Other state combinations remain failures and roll back the transaction.
- Existing PostgreSQL integration coverage includes Manual Abort vs Sweeper race, concurrent Sweeper claims, zero-row failure injection for all Manual Abort/Finalizer/Sweeper conditional writes, rollback assertions and successful retry. The focused additions passed the complete PR CI run `53284722238` on source commit `331f1d989ab52bfbcdce9e296177b651c5a90213`: formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, Shared 48/48, DB unit 17/17, DB integration 4/4, Web API/upload integration 91/91, unit 18/18 with statements/branches/functions/lines all 100%, security/license audits and Next.js build.
- This is static/source and CI evidence only. Real S3/COS Lifecycle, browser E2E and production deployment acceptance remain deferred. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.

## 2027-01-02 — WP-04 Asset / UploadSession / Handoff write-path inventory — CI verified

- Audited the complete `apps/web/src` and `packages/db` source tree at PR head `627a82673e992c428d7ea3eec461981dd2caacf0` for direct `media_assets.status` writers and UploadSession/Handoff mutations. The production Asset status write paths are limited to upload initialization (insert `UPLOADING`), upload Finalizer (`UPLOADING → TRANSCODING`), Manual Abort/Sweeper (`UPLOADING → ABORTED`), retry (`FAILED → TRANSCODING`), and publish (`REVIEW_READY → PUBLISHING`). No additional API or Worker route was found that directly bypasses these transitions.
- Worker chunk callback does not write Asset status; it locks the Asset `FOR SHARE` and rejects missing or non-`TRANSCODING` Assets before mutating Segment state. Publish/retry and Worker callback have PostgreSQL integration coverage for atomic Outbox writes, rollback, source absence, duplicate chunk completion, and invalid Asset states.
- Handoff production mutations are limited to create (`ACTIVE`), atomic upload-init claim (`ACTIVE → CLAIMED`), Finalizer consume (`CLAIMED → CONSUMED`), Manual Abort/Sweeper revoke (`CLAIMED → REVOKED`), and expiry cleanup of `ACTIVE/REVOKED/CONSUMED` tickets. Claim/status endpoints are read-only. Upload integration covers claim serialization, persistence rollback, consume/revoke atomicity, duplicate terminal requests, multiple-ticket rejection and affected-row failure injection.
- The existing Asset transition helper is unit-tested as a documented transition matrix; SQL writers additionally fence each transition with conditional `WHERE status = ...` and transactionally couple related Outbox/Handoff writes where applicable. Actual media-processing/publishing workers remain outside WP-04 scope; no runtime `PUBLISHING → PUBLISHED` writer is claimed as implemented in this PR.
- Current PR head CI run `53284953757` passed on `627a82673e992c428d7ea3eec461981dd2caacf0`; all Quality gates steps succeeded, including Drizzle baseline generation/history, empty-PostgreSQL migration, PostgreSQL integration, Web API/upload integration, coverage, lint/typecheck and Next build. This is CI evidence only, not real object-storage/browser/production acceptance.
- GAP-019 remains open pending the complete cross-table source/test matrix and any remaining uncovered branch review. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E and production deployment acceptance remain deferred.

### WP-04 Outbox-to-Asset terminal boundary — deferred to WP-07

- `drainOutboxBatch` is deliberately deferred while the Worker dispatch port is unconfigured in WP-04. The lease lifecycle is implemented and tested (PENDING/PROCESSING/COMPLETED/FAILED, lease expiry/reclaim, stale-token fencing, backoff, max-attempt terminal failure, batch rollback/recovery), but it does not itself mutate `media_assets.status`.
- If a future configured dispatch port exhausts retries and an Outbox event reaches FAILED, the current WP-04 code leaves the associated Asset in its pre-dispatch business state (for example TRANSCODING or PUBLISHING). This is not represented as successful media processing; WP-07 must explicitly define and test the dispatch-exhaustion → Asset/operation recovery policy before enabling the real Worker adapter. `COMPLETED` here means event delivery persistence, not business-job completion.
- GAP-019 therefore remains open for this deferred cross-table terminal mapping in addition to the remaining WP-04 branch matrix. Do not claim Outbox FAILED → Asset FAILED behavior exists in WP-04.

## 2027-01-02 — WP-04 cross-table status matrix — in progress

- Added an explicit persisted-status and cross-table operation matrix to `docs/WP-04_MANIFEST.md`, covering Asset, UploadSession, Handoff and Outbox state domains; upload initialize/complete/repeat-complete/abort/timeout/reconciliation; retry/publish/Worker chunk callbacks; Outbox lease/retry/archive behavior; and the PostgreSQL integration test names/evidence for each branch family.
- Clarified that Handoff expiry is a read-time projection (`ACTIVE` + elapsed `expires_at` → API `EXPIRED`), not a persisted enum value. Sweeper deletes expired ACTIVE/REVOKED/CONSUMED Handoff rows but deliberately retains CLAIMED rows until the associated upload lifecycle resolves. UploadSession EXPIRED is durable and separate from the ABORTING cleanup claim.
- Clarified Outbox state invariants: PROCESSING requires lease token/expiry, non-PROCESSING requires both null; Outbox COMPLETED is delivery persistence only. Outbox FAILED after max attempts currently has no Asset transition; event-type-specific dispatch exhaustion recovery is explicitly WP-07 and must be designed/tested before enabling a real Worker adapter.
- No production source behavior changed in this matrix update. PR #17 remains Open / Draft / not merged. GAP-019 remains open pending exhaustive per-route/per-branch source-to-test reconciliation; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker failure convergence remain deferred. The manifest update is documentation-only and has not yet received a new CI run.

### WP-04 Route Handler integration-entry inventory — 23/23

- Enumerated all 23 `apps/web/src/app/api/**/route.ts` handlers in the current API tree and parsed all `apps/web/integration/*.ts` imports. Every one of the 23 route handlers is directly imported by at least one PostgreSQL integration test file; exact route → test-file mapping is recorded in `docs/WP-04_MANIFEST.md`.
- This confirms 23/23 route-entry presence only. It does not establish exhaustive branch coverage or prove every branch has both response and persisted DB outcome assertions; those remain the next GAP-019 task. No source behavior changed. Latest docs-only commits do not have a CI run; last verified source CI remains run `53284722238` on source/test head `331f1d989ab52bfbcdce9e296177b651c5a90213`.


## 2027-01-02 — WP-04 Worker distinct-final-chunk concurrency race — CI verified

- Source-to-test review found a real READ COMMITTED race in `worker/chunk-complete`: concurrent callbacks for two different final Segment rows could both hold the Asset row with `FOR SHARE`, each update its own Segment, and each count before seeing the other's uncommitted update. The final persisted state could be all Segments `SUCCEEDED` with no `START_PACKAGER` event.
- Changed the Asset lock to `FOR UPDATE` before the Segment row lock. This serializes chunk completion callbacks per Asset; a later callback sees earlier committed Segment state and performs the one packaging-intent insert in its transaction.
- Added a deterministic PostgreSQL integration test using a sequence-backed trigger rendezvous to force the old interleaving. It asserts both HTTP responses are 200, exactly one response reports `completed: true`, both Segment rows are `SUCCEEDED`, and exactly one `START_PACKAGER` event is persisted.
- The first CI attempt `53289758667` and follow-up `53289917096` stopped at formatting only; the test formatting was corrected. Final Shared CI run `53290143423` passed on source/test head `0da1ddd7b5c598fd58ce8af7bdc892ff7e6a8cc2`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This is source and CI evidence, not real Worker deployment/runtime acceptance. GAP-019 remains open pending the remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 ShareLink logical-reference and affected-row branches — CI verified

- Expanded the ShareLink play PostgreSQL integration assertions to cover missing PUBLIC manifest (404 with view_count=0 and no PlaybackTicket), an orphan ShareLink→Asset logical reference (409 with no view or ticket), and an Asset leaving PUBLISHED (409 with no additional view or ticket).
- Added a PostgreSQL trigger-injected zero-row branch for the conditional ShareLink `view_count + 1` update. The route returns 409; the ShareLink counter remains zero and no PlaybackTicket is persisted. The trigger/function are removed in `finally`.
- The missing Asset fixture inserts an orphan row directly into `asset_share_links`; it does not attempt physical Asset deletion. The first test attempt was correctly blocked by the existing `prevent_media_asset_delete()` guard (`SECURITY_VIOLATION`); the fixture was changed to preserve the no-physical-delete rule while exercising the logical-reference failure.
- Final Shared CI run `53290821438` passed on source/test head `3b370f8012dc361ae1effa7b6cf1a75d6cc58a4e`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This is source and CI evidence only. GAP-019 remains open pending remaining route/branch/affected-row mapping; PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Archive URL post-sign mapping revalidation — CI verified

- Added a deterministic PostgreSQL integration hook that invalidates the exact ARCHIVE storage mapping during the external signing call. The route's post-sign recheck returns 404; the test verifies the mapping remains INVALID and no signed URL is returned.
- Existing archive URL assertions cover valid mapping, invalid query (400), provider signing failure (503), missing track (404), already-PUBLISHED Asset (409), and Asset changed to PUBLISHED during signing (409).
- The defensive post-sign missing-Asset branch remains fail-closed. The database `prevent_media_asset_delete()` trigger forbids physical Asset deletion, so the test does not bypass that invariant to simulate the branch.
- Shared CI run `53291276904` passed on source/test head `7cc6ebb1b09ab7945248d5f22daa9f0d1e8b77de`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Publish / Retry missing-Asset branches — CI verified

- Added PostgreSQL integration assertions for valid UUIDs that reference no Asset on both publish and retry routes. Both return 409; the test verifies zero Asset rows and zero Outbox events for each missing aggregate.
- Existing cases continue to cover non-eligible existing Asset states, successful publish/retry transitions, missing retry source, repeated requests, and Outbox insertion failure rollback.
- Shared CI run `53291532463` passed on source/test head `c4e2dc61ff5f031f795a40ca2b7662754deaf93`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- This is source and CI evidence only. GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 ShareLink create missing-Asset branch — CI verified

- Added PostgreSQL response + persisted-state assertions for ShareLink creation with a valid UUID that has no Asset row. The route returns 404 and no `asset_share_links` row is created for that Asset ID.
- Shared CI run `53291778406` passed on source/test head `d6ddbc8ca92b242e86bb1f557e16ebed17315bec`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 18/18; statements/branches/functions/lines 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL migration, security/license audits and Next.js build passed.
- GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Handoff claim missing-token branches — CI verified

- Added PostgreSQL integration coverage for malformed Handoff token and well-formed opaque token whose digest has no persisted ticket. Both claim requests return 404; the absent-digest case also asserts no ticket row exists for that digest.
- Existing coverage confirms claim is read-only for ACTIVE tickets, expired and repeated/non-ACTIVE claim return 404, both claim/status database read failures return 503, and status projects ACTIVE/EXPIRED/CLAIMED/CONSUMED/REVOKED. Upload initialization remains the state-changing claim operation and is covered for atomic CLAIMED transition, concurrency, rollback, CONSUMED completion and REVOKED abort.
- Shared CI run `53292299866` passed on source/test head `b487054f391e8c21a02f51b959ca71e0b302004f`: Web API/upload PostgreSQL integration 92/92 across 11 files; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- GAP-019 remains open pending remaining route/branch/affected-row reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Handoff / Upload initialization / missing-session branches — CI verified

- Added PostgreSQL assertions for Handoff claim malformed and well-formed-but-absent tokens (404; absent digest has no row). Existing coverage verifies ACTIVE claim is read-only, expired/repeated/non-ACTIVE claim returns 404, claim/status DB failures return 503, and status projections cover ACTIVE/EXPIRED/CLAIMED/CONSUMED/REVOKED.
- Upload initialization now verifies mismatched Idempotency-Key and extension/MIME mismatch return 400 before provider or DB writes; provider multipart creation failure returns 503 without Asset/UploadSession rows; idempotent replay rejects FAILED Asset and non-ACTIVE session states while preserving row cardinality.
- Unknown UploadSession IDs now return 404 on status, sign-parts, complete and abort; tests assert no session row and no provider multipart side effect.
- Initial CI exposed a hard-coded provider fixture count that became order-dependent after adding earlier tests; fixed to compare against the test's starting count. A separate formatting-only failure was corrected. Final shared CI run `53293263275` passed on `6986cc37b77ed1ad6fc8929b804a6e5182fac99d`: Web API/upload integration 95/95 across 11 files; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- GAP-019 remains open pending remaining route/branch/affected-row reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Manual Abort multiple-Handoff guard — CI verified

- Added a PostgreSQL integration case with two CLAIMED Handoff tickets referencing one Asset. Manual Abort returns 409 and leaves the upload retryable as UploadSession ABORTING / Asset UPLOADING, with both tickets still CLAIMED. Removing the duplicate logical reference allows retry to commit UploadSession ABORTED / Asset ABORTED / original Handoff REVOKED.
- Shared CI run `53293525539` passed on source/test head `e2e1e76aa8b42419bc7c72ffa46afca409fa96c4`: Web API/upload integration 96/96 across 11 files; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Sweeper multiple-Handoff guard — CI verified

- Added a PostgreSQL integration case with two CLAIMED Handoff tickets referencing one expired Upload Asset. Sweeper reports cleanupFailed=1 and uploadsAborted=0 while retaining UploadSession ABORTING / Asset UPLOADING / both Handoffs CLAIMED. Removing the duplicate reference and aging the ABORTING row permits retry to commit UploadSession ABORTED / Asset ABORTED / original Handoff REVOKED.
- The first CI attempt failed only formatting for the new test; formatting was corrected. Shared CI run `53293937316` passed on source/test head `ffd207e34cb40c3b4cbba03ce829128aed4b3dbf`: Web API/upload integration 97/97 across 11 files; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Review playback / ClearKey ticket-consumption outcomes — CI verified

- Added persisted-state assertions that valid ClearKey tickets are deleted after successful consumption and also after later 403/503 outcomes (Asset no longer REVIEW_READY, missing packaging plan, missing master-key configuration, invalid ciphertext, wrong-length clear key). Replay remains 404.
- Review-session failure cases now assert no PlaybackTicket is created for storage-grant failure, non-REVIEW_READY Asset or missing review manifest; existing post-grant Asset/mapping race tests also assert zero tickets.
- ClearKey is a one-shot operation: ticket consumption is intentionally irreversible even if subsequent Asset or decryption checks fail. Review-session ticket insertion occurs only after grant creation and post-grant Asset/manifest revalidation.
- Shared CI run `53294225068` passed on source/test head `f7ae304dc23ae1356ff3b411e39f597ac161968e`: Web API/upload integration 97/97 across 11 files; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 ShareLink absent-token / CDN dependency outcomes — CI verified

- Added a valid opaque token with no ShareLink row; playback returns 404 and PostgreSQL confirms zero rows for its digest. This covers the absent logical reference separately from malformed token validation.
- Missing PUBLIC_CDN_DOMAIN now asserts 503 with no view increment and no PlaybackTicket, proving the dependency check occurs before consumption.
- Existing tests cover malformed, expired, revoked and exhausted links; missing/non-PUBLISHED Asset; missing PUBLIC manifest; zero-row view increment; concurrent max-view consumption; and PlaybackTicket insertion rollback with persistent-state assertions.
- Shared CI run `53294517531` passed on source/test head `b3b05120c33d91410c0ea1e25c0936d98db444fe`: Web API/upload integration 97/97 across 11 files; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Asset list cursor / grouped count branches — CI verified

- Added 400 assertions for malformed cursor shape, invalid cursor UUID, invalid cursor timestamp, limit below minimum and unsupported status. Existing malformed cursor parsing remains covered.
- Pagination now assigns the same created_at to both fixture rows, exercising the `(created_at, id)` cursor tie-breaker. Both rows are returned exactly once across two pages.
- Asset counts response asserts all seven supported Asset status keys.
- Shared CI run `53295578022` passed on source/test head `d2a69a9c3ea3dcb3f4a2025e10b73a7fa1cca759`: Web API/upload integration 97/97 across 11 files; Shared 48/48; DB unit 17/17; DB integration 4/4; unit 18/18; all four unit coverage metrics 100%; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL migration, security/license audits and Next build passed.
- GAP-019 remains open pending remaining route/branch/affected-row mapping. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real S3/COS Lifecycle, browser E2E, production deployment and WP-07 business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Health database failure and Archive URL post-sign reference disappearance — CI verified

- Corrected the System Health DB-failure integration fixture to mock the read-only `readSql` probe rather than the obsolete `writeSql` path. The route continues to probe PostgreSQL read-only and returns a cached 503 degraded response when unavailable.
- Added PostgreSQL API integration cases where the Archive mapping, logical Track, or TrackArtifact disappears during external signing. The final transaction recheck returns 404 and does not return the signed URL.
- Added a focused route test for the defensive `currentAsset`-missing branch by mocking the final transaction result. This tests the fail-closed 404 branch without disabling or bypassing the database `prevent_media_asset_delete()` trigger. The production no-physical-delete invariant remains intact.
- Root Vitest now resolves the web `@/` source alias so the route-level defensive test runs in the standard unit suite.
- Shared CI run `53306314810` passed on source/test head `1fed7a8ab86d909d051ff72a32f27f65828abc1f`: Web API/upload PostgreSQL integration 101/101 across 11 files; unit tests 19/19; all four configured coverage metrics 100%; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security audit, production license inventory and Next.js build all passed.
- This closes the listed Health and Archive reference-disappearance assertions only. GAP-019 remains open for the remaining route/branch/affected-row reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked; real object-storage provider acceptance, browser E2E, production deployment and WP-07 Worker business-failure convergence remain deferred.


## 2027-01-02 — WP-04 Worker chunk completion affected-row and Outbox rollback — CI verified

- Worker `chunk-complete` now updates Segment with an explicit prior-status predicate and `RETURNING id`; a zero-row result fails closed with 409 instead of reporting an accepted callback without persisting completion.
- Added PostgreSQL failure injection for a trigger-suppressed Segment update: response 409, Segment remains PENDING. Added a second injected failure on START_PACKAGER Outbox insertion: response 500, transaction rollback preserves Segment=PENDING and zero START_PACKAGER rows.
- Existing Worker tests continue to cover duplicate callbacks, FAILED/missing Segment, missing/non-TRANSCODING Asset, same-chunk concurrency, and distinct-final-chunk concurrency with exactly one START_PACKAGER event.
- Shared CI run `53307138820` passed on source/test head `88825d975374daaa57965ec7179ccebc36d74cfd`: Web API/upload PostgreSQL integration 102/102 across 11 files; unit tests 19/19; all four configured coverage metrics 100%; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security audit, production license inventory and Next.js build all passed.
- This closes the enumerated Worker affected-row and Outbox rollback cases only. API authentication/authorization remains deferred to unified user 3A; GAP-019 remains open for remaining route/branch/affected-row reconciliation. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Worker callback architecture/source alignment — documented

- Updated the Worker `chunk-complete` API row in `ARCHITECTURE.md` to reflect the explicit project decision that API identity/authentication is deferred until user 3A integration; removed the stale `WORKER_WEBHOOK_SECRET` implementation requirement from the current WP-04 contract.
- Replaced the stale optimistic-lock wording with the implemented and CI-verified same-Asset `FOR UPDATE` serialization, Segment row lock, status-conditional UPDATE / `RETURNING` affected-row check, and same-transaction START_PACKAGER Outbox insertion.
- Source/test evidence: CI run `53307138820` passed on `88825d975374daaa57965ec7179ccebc36d74cfd`; architecture wording correction was verified by docs-sync CI run `53307683473`, which also passed.
- No API authentication or authorization mechanism was added. That boundary remains deferred to the user's 3A integration decision.


## 2027-01-02 — WP-04 Share playback CDN URL construction transaction boundary — CI verified

- Share playback now constructs the final manifest URL inside the PostgreSQL transaction, before incrementing the ShareLink view counter or inserting the one-time PlaybackTicket. Invalid `PUBLIC_CDN_DOMAIN`/URL input therefore aborts the transaction instead of returning 500 after durable side effects.
- Added a PostgreSQL integration assertion using a malformed CDN base: the handler returns 500 and the persisted view count and PlaybackTicket count both remain zero. The existing missing-CDN, successful playback, max-view race and ticket rollback cases remain in place.
- Shared CI run `53308731001` passed on source/test head `8809498a4f52c7f8f04d81a1438d77c3152b0d64`: Web API/upload PostgreSQL integration 102/102 across 11 files; unit 19/19; statements/branches/functions/lines 100%; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; formatting, lint, typecheck, Drizzle checks, empty-PostgreSQL baseline migration, security/license audits and Next.js build all passed. This verifies the malformed-CDN atomicity assertion only; it does not close the broader ShareLink route matrix or GAP-019. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 concurrent ClearKey one-time ticket consumption — CI verified

- Added a PostgreSQL integration race using two concurrent ClearKey requests carrying the same valid Playback Ticket. It asserts exactly one 200 key-delivery response and one 404 replay response, verifies the successful response contains the expected review key, and confirms the ticket digest is absent from `playback_tickets` afterward.
- This verifies the existing atomic `DELETE ... WHERE expires_at > now() RETURNING asset_id` single-winner behavior under concurrency; no route implementation change or additional authentication boundary was introduced. CI evidence is pending. GAP-019 remains open; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 review playback grant / PlaybackTicket persistence failure — CI verified

- Added a PostgreSQL failure-injection integration case for the review `play-session` route. The StoragePort successfully creates the review directory grant (configured 1,800-second expiry), then a database trigger rejects the PlaybackTicket INSERT. The route returns 500, PostgreSQL confirms zero PlaybackTicket rows for the Asset, and the response contains neither `directoryGrant` nor `playbackTicket`.
- The test explicitly records the external-side-effect boundary: the grant has already been created and the current StoragePort exposes no grant-revocation operation. Because the credentials are not returned to the caller, the unused grant remains bounded by its provider expiry; this test does not prove provider-side revocation or real S3/COS behavior. The one-time PlaybackTicket has a separate 30-second expiry.
- Existing post-grant Asset-state and exact REVIEW manifest mapping rechecks remain covered; external grant creation remains outside the database transaction. No API authentication/authorization mechanism was introduced; that remains deferred to unified user 3A.
- Shared CI run `53312130268` passed on source/test head `25bfb2c9b8863fd9e84272538b75dd810e4bad70`: Web API/upload PostgreSQL integration 104/104 across 11 files; `review-playback.integration.ts` 8/8; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 19/19 with all four configured coverage metrics at 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security audit, production license inventory and Next.js build all passed.
- This closes only the PlaybackTicket persistence-failure outcome branch for review-session creation. It is not real Storage-provider acceptance and does not close GAP-019. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 QoE Telemetry validation, optional Asset association and DB failure — CI verified

- Extended the QoE contract test across valid lower/upper boundaries and invalid values: negative/over-limit startup and rebuffer metrics, fractional/negative/over-limit rebuffer count, overlong codec/error strings, invalid selected height and malformed Asset UUID. Existing non-empty-payload requirement remains.
- Extended PostgreSQL route integration: valid telemetry without an Asset association is accepted (202); valid Asset-associated telemetry leaves Asset status unchanged and creates no Outbox event; missing Asset returns 404; empty payload returns 400. A one-shot readSql failure during Asset association lookup returns the standard 500 INTERNAL_ERROR response.
- The route remains read-only: it performs only the optional Asset existence SELECT and emits telemetry to the logger; it does not persist QoE rows or mutate Asset/Outbox state. No API authentication/authorization boundary was added.
- Shared CI run 53312905909 passed on source/test head 45e316c893bf2ab5d9a9d0dbb5b8eda0da77ea57: Web API/upload PostgreSQL integration 105/105 across 11 files; control-plane integration 39/39; review-playback integration 8/8; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build all passed.
- This closes only the enumerated QoE validation, Asset-association and read-only outcome branches. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Asset List / Counts database failure outcomes — CI verified

- Added a PostgreSQL integration test that injects failures into the Asset list and grouped-count read paths independently. Both handlers must return HTTP 500 with the standard `INTERNAL_ERROR` code; the test restores the database spy in `finally`.
- No route implementation change was needed; this closes the identified list/count database-read failure outcomes only. It does not claim exhaustive Asset route coverage or real-environment acceptance.
- Shared CI run `53313731421` passed on source/test head `82904d920ff79bfc9edd8e07656f07a79e01389e`: formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, Shared/security runtime tests, DB unit/integration tests, Web API/upload integration tests, unit coverage, dependency/license audits and Next.js production build all passed.
- GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real object-storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Asset SSE abort / connection-slot release — CI verified

- Strengthened the SSE AbortSignal integration test to use a stable client key, assert that the stream reader reaches `done` after abort, and reconnect with the same client key successfully. This proves the abort path releases its per-client connection slot, not merely that consumer cancellation is tolerated.
- Existing SSE PostgreSQL integration also covers the 300-connection limit (301st request returns 429), release after cancellation, reconnect after database poll failure, dependency-unavailable error event followed by stream close, invalid Last-Event-ID fallback, and composite timestamp/UUID cursor continuation.
- Shared CI run `53314361085` passed on source/test head `32e3713c5d060c79378882deb020b6573412b3f9`: Web API/upload integration 106/106 across 11 files; control-plane integration 40/40; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 19/19 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes the identified SSE abort-slot-release assertion only; GAP-019 remains open for exhaustive route/branch/affected-row reconciliation. Real storage, browser E2E and production deployment acceptance remain deferred; PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Upload read-path database failure outcomes — CI verified

- Added dedicated mocked-failure integration coverage for the initial database lookup in Upload Status, Sign Parts, Complete and Abort. Each route maps the read failure to HTTP 500 / `INTERNAL_ERROR`.
- Side-effect assertions verify that failed session lookups do not issue signed part URLs, call multipart list/complete, or invoke provider abort cleanup. Existing tests separately cover Abort finalization transaction failure (503), Upload initialization persistence compensation, provider failures, concurrency/idempotency, Outbox rollback and affected-row mismatches.
- Shared CI run `53315016640` passed on source/test head `0e81e1c9481d1b95995d8b3417930f6923127c31`: Web API/upload integration 110/110 across 12 files; control-plane integration 40/40; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 19/19 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only the four Upload read-path failure outcomes. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real object-storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 ShareLink creation transaction rollback — CI verified

- Added a PostgreSQL integration failure-injection case for ShareLink creation. A scoped trigger rejects the target Asset's `asset_share_links` insert; the route returns HTTP 500, the published Asset remains `PUBLISHED`, and no ShareLink row is persisted. Trigger/function cleanup runs in `finally`.
- Existing ShareLink playback coverage also verifies atomic view consumption + PlaybackTicket insertion, malformed CDN rollback, missing/revoked/expired/exhausted links, non-published Asset rejection, zero-row view increment conflict, PlaybackTicket persistence rollback/recovery, and concurrent max-view=1 requests yielding exactly one success and one rejection.
- Worker callback coverage was reviewed: duplicate chunk idempotency, FAILED/missing segment, missing/non-TRANSCODING Asset, concurrent distinct final chunks, exactly one START_PACKAGER event, zero-row segment completion, and Outbox failure rollback are already exercised. Handoff create/read database failure outcomes and expiry/malformed/absent token behavior are covered by dedicated tests.
- Source/test CI run `53316042891` passed on `6985990192d394d7f19894b532fd1e4d6fa88104`: Web API/upload integration 111/111 across 12 files; control-plane integration 41/41; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 19/19 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only the ShareLink creation persistence-failure branch. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real object-storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Publish / Retry concurrent transition fencing — CI verified

- Added PostgreSQL integration coverage that concurrently invokes Publish twice for the same `REVIEW_READY` Asset and Retry twice for the same `FAILED` Asset. Each pair must yield exactly one HTTP 200 and one HTTP 409; the final states must be `PUBLISHING` and `TRANSCODING` respectively, with exactly one Outbox event per Asset.
- This confirms the conditional state-transition updates serialize concurrent requests and do not enqueue duplicate work. Existing tests continue to cover missing/invalid states, missing retry source, and transactional rollback when Outbox persistence fails.
- Source/test CI run `53316491838` passed on `6f5c249e21eff7be430f8ad68e3dc4985e0b9deb`: Web API/upload integration 112/112 across 12 files; control-plane integration 42/42; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit tests 19/19 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes the concurrent Publish/Retry transition assertions only. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real object-storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


## 2027-01-02 — WP-04 Archive URL database failure outcomes — CI verified

- Added two failure-injection integration cases for Archive URL: initial mapping lookup failure returns HTTP 500 / `INTERNAL_ERROR` without calling Storage signing; post-sign transactional recheck failure returns HTTP 500 / `INTERNAL_ERROR` and does not disclose the already-created signed URL in the response.
- No Route Handler behavior was changed. The existing 60-second signed URL TTL remains the bounded external artifact lifetime if the later DB recheck fails; no unapproved revoke endpoint or cleanup mechanism was introduced.
- Source/test CI run `53317485055` passed on `784712a58c3c524f12a6a0cd9b19c0805c16f893`: Web API/upload integration 114/114 across 13 files; control-plane 42/42; Shared contracts 48/48; DB unit 17/17; DB integration 4/4; unit 19/19 with statements/branches/functions/lines all 100%; formatting, lint, typecheck, Drizzle generation/history, empty-PostgreSQL baseline migration, security/license audits and Next.js build passed.
- This closes only the two listed Archive URL DB-failure outcomes. GAP-019 remains open for exhaustive route/branch/affected-row reconciliation; real storage, browser E2E and production deployment acceptance remain deferred. PR #17 remains Open / Draft / not merged; WP-05 remains blocked.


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
