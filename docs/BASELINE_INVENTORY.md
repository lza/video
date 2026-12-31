# WP-00 仓库基线盘点报告

> 盘点基准：2026-12-31。仓库：`lza/video`。本报告仅记录可从 GitHub 当前分支、提交、树和文件直接核验的事实；未检查到实现文件不等于其设计不存在，均按“仓库中无实现证据”记录。

## 1. 盘点范围与方法

- 对比默认分支 `main` 与工作分支 `docs/architecture-baseline-and-ledger` 的递归 Git tree。
- 检查仓库元数据、默认分支、分支列表、PR 列表、提交历史、分支保护状态。
- 读取 `.gitignore`、`ARCHITECTURE.md`、`docs/PROJECT_LEDGER.md`、`docs/ENGINEERING_GOVERNANCE.md`。
- 检查 GitHub Actions workflow 文件是否存在，并检查当前分支最新提交的状态与 workflow runs。
- 本轮没有运行本地构建、单元测试、集成测试、数据库测试或端到端测试；仓库中也没有可供运行的应用工程配置。

## 2. 仓库与 Git 现状

| 项目 | 可核验结果 | 证据 |
|---|---|---|
| 仓库 | `lza/video`，公开仓库，未归档 | GitHub repository metadata |
| 默认分支 | `main` | repository metadata |
| `main` HEAD | `dfe3483b787377b828e2b1268d21f1b1375e74ad` | branches API |
| 当前工作分支 | `docs/architecture-baseline-and-ledger` | branches API |
| 当前分支 HEAD（本次文件数量与审查快照核对前） | `52d76982304f611d8144e277a79ce2fb78895177` | branches API / commit API |
| 分支保护 | `main` 与当前工作分支均未保护 | branches API 的 `protected=false` |
| Pull Requests | PR #1 `docs: establish architecture baseline and complete WP-00 inventory`，Open / Ready for review；尚无 review submission 或 inline review thread | PR search + reviews / review threads API |
| main 提交历史 | 仅观察到初始提交 `dfe3483` | commits API |
| 初始盘点时当前分支递归 tree | 5 个条目（4 个文件 + docs 目录）；tree 未截断（快照 HEAD：`8784708`） | Git tree API，recursive=true |
| Actions workflow | 当前分支树中没有 `.github/workflows/**`；未发现可执行 workflow | 递归 tree |
| CI 状态 | 当前审查基线提交 `161eb8bc` 的 combined statuses 为空，PR workflow runs 为空；仓库没有 `.github/workflows/**` | commit status / workflow runs / recursive tree |
| Release / Tag | 本轮未发现仓库内应用版本或发布证据；需在实现阶段继续按需复核 | 当前提交树及仓库基线 |

## 3. 初始盘点时的分支文件清单

该清单对应初始盘点快照 HEAD `87847085664af55262fdb0468ef9741143bd2c5f`。本报告、差距矩阵加入仓库后，当前分支递归 tree 已扩展为 7 个条目（6 个文件 + docs 目录）；见项目台账的最新状态。

| 路径 | 用途 / 观察 |
|---|---|
| `.gitignore` | 通用 Node.js / Next.js / TypeScript / pnpm 缓存与环境文件忽略规则；不是工程已建立的证据 |
| `ARCHITECTURE.md` | 初次迁入时为 912 行并与上传源文件逐字符一致；后续已按用户确认补充数据库设计规范 |
| `docs/PROJECT_LEDGER.md` | 唯一项目工作台账 |
| `docs/ENGINEERING_GOVERNANCE.md` | 文档先行、单一工作包、质量、安全、测试和 Git 治理规则 |

递归树中未发现以下工程文件或目录：`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`tsconfig.json`、`next.config.*`、`apps/**`、`packages/**`、`drizzle.config.*`、Drizzle schema/migrations、SQL DDL、`tests/**`、`infra/**`、`.github/workflows/**`、Dockerfile、Compose 文件、README、RUNBOOK、GO_LIVE_CHECKLIST。

## 4. 技术栈决策核对

用户明确指定：TypeScript 全栈、pnpm + Monorepo、Next.js、Zod、Drizzle、drizzle-zod、PostgreSQL、Tailwind CSS、shadcn/ui。

该决策与 `ARCHITECTURE.md` 第六节“全栈技术栈选型最终定稿矩阵”一致；该节明确写有：
- TypeScript 全栈 + pnpm Workspace (Monorepo)；
- Zod + drizzle-zod；
- Next.js + Tailwind CSS + shadcn/ui；
- PostgreSQL 16 + PgBouncer（Transaction 模式）+ Drizzle ORM。

用户输入中的“shadui”按架构文档既有的正式名称统一为 `shadcn/ui`，不另引入第二套 UI 组件方案。

需注意：技术选型已确定不代表依赖已安装、配置已建立或实现已存在。当前仓库没有 package manifest、lockfile 或应用源码，所有上述技术均属于“已决策、未实现”。

## 5. 主要发现与风险

1. 仓库仍处于文档基线阶段，没有可运行的应用代码或工程配置；不得将 `.gitignore` 中出现 Next.js / pnpm 忽略项误判为已初始化工程。
2. 当前分支已纳入架构文档、项目台账和工程治理规则；`main` 仍保持初始提交，未被本轮改动。
3. 当前没有 GitHub Actions workflow 或 commit status checks；PR #1 已于 2026-12-31 合并（Squash Merge，`82a2b651e348f010c79018038a7f3003e52a17d2`）。用户明确批准仅对纯文档 WP-00 采用一次性 CI 例外；该例外不代表 CI 通过，WP-01 必须建立正式 CI 门禁。
4. 两个分支均未启用分支保护。该事实记录为治理风险，不在 WP-00 未经授权擅自更改仓库设置。
5. 架构文档范围覆盖上传、预检、媒体探测与转码、分布式任务、封装、双桶存储、REST API、PostgreSQL、DRM、字幕、Analytics、可观测性、供应链、基础设施、运维和 SLO。实施必须按依赖关系形成完整工作包，不能只搭一个 Next.js 页面就视为架构落地。
6. 架构中包含 Docker Compose 本地沙盒、AWS 首期部署、腾讯云二期映射、对象存储和 Serverless Worker 等基础设施要求；它们是后续实现范围，不是本轮仓库中已有能力。

## 6. WP-00 结论

- **仓库状态：** 文档基线已建立，应用工程尚未初始化。
- **架构状态：** 技术栈与主要产品/工程规范已在 `ARCHITECTURE.md` 明确。
- **CI 状态：** 未配置；当前无 workflow run 和 status check。
- **代码状态：** 未发现可供审查或复用的应用源码、数据库实现、测试或部署配置。
- **实现准入：** WP-00 完成并经审查前，不启动代码实现。下一工作包必须先补齐 Monorepo 工程基线设计和验收标准，再实施工程初始化。
- **边界：** 本报告不推断云账号、数据库实例、密钥、对象存储桶、域名或外部服务已经存在；这些均需在相应工作包中以实际环境证据核实。


## 7. 历史 PR 审查快照（已由本节最终合并记录 supersede）

- PR #1：Open / Ready for review，目标分支为 `main`，工作分支为 `docs/architecture-baseline-and-ledger`。
- 截至本次复核，PR 没有 review submission，也没有 inline review thread；因此状态仍为待审查，不能视为已批准或关闭。
- 最新分支提交（审查快照更新前）`161eb8bcf1301698c9d3e1533ed72051b9ca3981` 的 combined status 为空，PR 事件 workflow runs 为空；仓库无 Actions workflow，故没有 CI 通过证据。
- 本轮数据库设计决策已写入架构第五章，并同步到差距矩阵 GAP-003 与项目台账；没有增加应用代码或运行配置。当前 PR 可合并性复核为 true，但尚无正式 review submission，仍未批准。


## 8. WP-00 最终合并核验（2026-12-31）

- PR #1 已合并：Squash Merge，提交 `82a2b651e348f010c79018038a7f3003e52a17d2`。
- PR #2 已合并：Merge Commit，提交 `2a9769b734c38bb403540c7539c98316096fb06d`；`main` HEAD 已核实指向该提交。
- PR #1 与 PR #2 均为纯文档 WP-00 收尾变更，分别依据用户明确授权采用 CI 例外。仓库当时无 workflow、status checks、workflow runs；不得将其描述为 CI 通过。
- WP-00 已完成并关闭。WP-01 尚未启动，须先完成文档先行设计并建立正式 CI 门禁。


## 9. WP-01 启动前的远端复核（2027-01-01）

| 项目 | 当前可核验结果 | 证据 |
|---|---|---|
| `main` HEAD | `2b56aa19051503bf1ab8fc899c159db0206573cb` | GitHub branches API |
| 开放 PR | 0 | GitHub pulls API，state=open |
| main 分支保护 | 未启用，`protected=false` | GitHub branches API |
| Rulesets | 0 个可见规则集 | GitHub rulesets API |
| Actions runs | 0 | GitHub Actions runs API |
| Actions artifacts | 0 | GitHub Actions artifacts API |
| 应用源码 / 工程配置 | WP-01 正式交付前尚未存在 | 递归 Git tree |

本节是 WP-01 开始前的最新快照；历史章节保留原始盘点时点，不应把旧 PR 编号、旧 HEAD 或旧目录计数当作当前状态。
