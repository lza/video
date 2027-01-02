# 《ToB 企业级视频上传与分布式转码分发系统》产品与技术架构设计

> 本文是当前唯一现行架构规范。正文中的产品边界、处理流程、资源模型、生命周期、编码与验收要求均为规范性内容；历史估算只作背景，不构成性能承诺。若历史补遗与正文冲突，以正文及最后的“现行规则索引”为准。

---

## 一、产品定位、业务边界与核心设计铁律

### 1. 产品定位与职责边界

本系统是企业级视频上传、媒体处理、分布式转码、内部审校预览与公开分发基础设施。系统负责视频及其关联资源的接入、处理、持久化、完整性验证、安全访问和发布分发；不替代外部三审三校服务，不建设独立人工审批工作流。

系统不建设企业账号注册、登录、SSO、RBAC/ABAC 用户授权体系；不建设独立播放授权服务器；不引入独立 Release Manifest、发布版本表或逐切片数据库索引；不建设已发布视频的多版本输出管理。上传票据、匿名上传配额、滥用防护、对象存储访问隔离、任务隔离、文件解析安全、内容密钥保护和传输安全仍属于本系统职责。

字幕是视频资产的可选关联媒体资源，按本文件新增的独立字幕章节处理；不烧录进视频画面。Data Analytics 是独立分析能力，不属于转码、审校或发布的硬性处理步骤。

### 2. 六项核心架构铁律

1. **资产不可覆盖，资源按明确生命周期管理**：已上传素材不得覆盖；新提交创建独立 Asset。Source、Review、Archive、Visual、Public 各自按本文件规定的阶段和用途管理，不以“零物理删除”作为覆盖全部资源类别的绝对规则。
2. **审校优先（P0 Review First）**：P0 加密审校流优先交付；P1 正式无加密流在后台独立完成。P0/P1 状态、失败原因和恢复边界分离。
3. **单一编码产物，多阶段封装**：视频与音频分别形成独立完整轨道；不生成预先混流的 AV1/H.264 双份 MP4 归档。P0/P1 使用同一组已验证的完整轨道作为封装输入。
4. **保留源时间语义**：不得无条件剥离输入 Edit List、重建时间戳、补齐时间空洞或分别归零音视频。通过可验证的帧级时间映射、确定性合并及统一时间轴平移保持音画关系；无法证明连续性和同步时拒绝处理。
5. **私有存储与公开分发隔离**：对象存储桶不匿名公开；CDN 是正式发布资源唯一公开入口，CDN 源站桶保持私有。完整轨道归档、原始素材、P0 加密流及内部中间产物不得进入 Public。
6. **按真实资源与结果验收**：资源调度依据实时 CPU、内存、磁盘和任务复杂度；旧固定并发、固定耗时和成本测算只作历史估算。性能与播放体验以真实素材、真实部署资源、真实网络和播放器端到端测试验收。

### 3. 审校与发布阶段

**Review 阶段**包含原始素材接入、探测与合法性校验、视频/音频标准化、字幕处理（如有）、分布式编码、完整音视频轨道合并、独立轨道归档、P0 加密 CMAF 封装、视觉资源生成、内部预览及必要的技术完整性校验。

**Publish 阶段**将已完成处理的 P1 无加密媒体流、播放清单、字幕独立轨道和视觉资源复制至 CDN 专用私有源站桶，验证目标资源及引用关系，建立 Public 映射，最后将 Asset 更新为 `PUBLISHED`。Publish 不重新编码、不重新合并完整轨道、不重新生成已完成资源。

界面中的“确认发布”仅作为发布触发入口，不代表本系统实现外部三审三校流程。实际业务可由外部三审三校服务调用发布接口。

### 4. 资源用途边界

`storagePurpose` 至少区分 `SOURCE`、`REVIEW`、`ARCHIVE`、`PUBLIC`、`VISUAL`。`VISUAL` 是尚未正式发布的 Asset 级私有视觉资源用途，独立记录生成任务状态及物理映射；不得把视觉资源混同为完整音视频轨道归档。字幕的 SOURCE/ARCHIVE/REVIEW/PUBLIC 归属按字幕章节执行。

## 二、全生命周期七态状态机流转详图

    [ UPLOADING ] ──(24h超时未合并 或 用户主动取消触发 AbortMultipartUpload)──> [ ABORTED ] (自动清理碎片)
          │
          │ (ETag规范化清洗 + ListParts自愈核验 + 合并响应ETag强断言 + Outbox异步触发)
          v
    [ TRANSCODING ] ──(视频、音频或字幕处理最终失败 / 输入非法 / 时间轴完整性无法证明 / 自动重试耗尽)──> [ FAILED ]
          ▲                                                                                    │
          │                                                                                    │
          └──────────────────────────────(仅限 FAILED 状态：人工点击“一键重跑”重置作业)─────────┘
          │
          │ (Packager 完成 P0 cbcs 加密流封装及资源完整性校验)
          v
    [ REVIEW_READY ] ──(目录级临时鉴权 + 一次性 Ticket + ClearKey 解密 + AV1/H.264 兼容策略)
          │
          │ (用户显式点击“确认发布” -> 数据库行级原子锁更新状态 -> 写入 Outbox 触发异步发布)
          v
    [ PUBLISHING ] ──(异步 Worker 按实时资源能力调度，严格白名单复制，先媒体/视觉资源后清单并完成完整性校验)
          │
          │ (全量白名单文件校验落盘 -> 安全清理私有桶 pub/ 暂存副本)
          v
    [ PUBLISHED ] ──(公开 CDN 分发；校验完成后清理 ARCHIVE 对象及其物理映射，SOURCE/REVIEW/VISUAL 各自按生命周期管理)

## 三、核心功能与工程架构详细规范

### 模块一：前端准入、Web Worker 沙盒与高可靠直传（基于 Uppy）

#### 1. 首屏能力自检、双重防重入与防误触离开保护

- **首屏浏览器能力自检横幅**：前端根组件挂载时执行 1 毫秒原生 API 自检（`window.Worker`、`window.crypto?.subtle`、`navigator.locks`、`window.MediaSource` 或原生 HLS 支持）；若检测到极老旧浏览器内核（如 IE11 / 兼容模式 / Chrome < 80），顶部直接展示温和升级引导横幅拦截无效操作。
- **按钮防抖与幂等键**：前端上传按钮点击后立即锁定防抖并生成唯一 `clientRequestId` 作为请求头 `Idempotency-Key`。后端在 `media_assets` 表对 `client_request_id` 建立唯一索引，且在 `UPLOADING` 态幂等重试时安全透出 `uploadId` 供发起方接管续传；若已进入后续状态则隐藏 `uploadId` 直接返回最新进度。
- **全局防误拖拽与离开拦截**：
  - 根布局挂载全局 `window` 级 `dragover` / `drop` 默认跳转拦截，防止上传或审校期间拖拽文件落在指定区域外导致浏览器直接离开当前网页；
  - 在 `isUploading === true` 期间挂载原生 `beforeunload` 事件拦截提示，防止用户误点刷新或关闭标签页打断大文件直传。

#### 2. 第一道防线：Browser Web Worker 独立沙盒预检与指纹计算

- **独立后台线程执行**：所有本地文件二进制读取与哈希计算全部移入独立 Web Worker（`precheck.worker.ts`），解析完成立即调用 `worker.terminate()` 销毁线程释放内存，确保 UI 主线程 60fps 零卡顿。
- **容器白名单与体积上限**：仅放行 **`.mp4`、`.mov`、`.mkv`、`.webm`、`.m4v`、`.ts`**；单文件最大限制 **20GB**；入库前用 Zod 清洗控制字符与路径穿越符号，归档下载头严格采用 RFC 5987 编码 `Content-Disposition: attachment; filename="archive.mp4"; filename*=UTF-8''...`。
- **轻量级编码与质量预检**：读取文件前 **512KB** 头部二进制块（`mp4box.js` 局部切片探测），毫秒级拦截纯音频伪装文件、商业 DRM 加密源视频及损坏容器（超大型 `moov` 后置文件超时 1.5s 自动放行交由服务端 `ffprobe` 二次兜底）；对短边 `< 720px` 或原始帧率 `< 20fps` 的合法源片打上非阻断式“低清/低帧率源片提示”徽标，提前管理预期。
- **轻量级特征指纹与开传前变更校验**：读取**头部 2MB + 中部 2MB + 尾部 2MB + 文件总字节数**生成 SHA-256 指纹（彻底避免数 GB 大文件计算全量哈希导致浏览器 OOM）；多文件批量拖入排队轮到开传瞬间核验 `(file.size, file.lastModified)`，若排队期间本地文件被修改则自动重跑预检并重算指纹。

#### 3. 全局单文件队列、动态并发退避与动态自适应分片算法

- **跨标签页硬件级互斥队列与吸顶汇总条**：
  - 允许用户在界面一次性批量拖入最多 **10 个**文件进入本地有序排队列表（`queue.length > 1` 时自动浮现吸顶式批量队列进度汇总条，展示 `已完成数 / 总任务数`、总剩余体积估算时间及“清空未开始队列”按钮）；
  - 底层通过浏览器原生 **`Web Locks API`（`navigator.locks.request('video-global-upload-lock', ...)`）+ `BroadcastChannel`** 保证同一浏览器多标签页下全局严格只有 **1 个视频文件** 处于网络上传中，其余文件自动排队等待锁释放；
  - 通过 `BroadcastChannel` 每 2 秒向同源标签页节流广播一次轻量进度消息（`{ type: 'UPLOAD_PROGRESS', assetId, percentage, speedMbps }`），让其他标签页同步看到实时网速与百分比。
- **动态并发线程退避**：单个文件内部默认开启 **4 线程分片并发**（`limit: 4`）；若通过 `navigator.connection?.effectiveType`（`2g/3g`）或探测 RTT `> 800ms` 识别为弱网环境，自动降级为 **2 线程并发**，优先保障单分片稳健落盘不超时。
- **动态自适应分片尺寸与单次降块熔断**：
  - 初始分片尺寸：`< 500MB` 按 **5MB** 切分（小文件作为 `partNumber = 1` 单分片特例）；`500MB ~ 5GB` 按 **16MB** 切分；`5GB ~ 20GB` 按 **32MB** 切分；
  - **弱网超时自适应降块（最多 1 次熔断）**：若监测到连续 2 个分片因企业网关 30s 超时失败（且 `hasDownsized === false`），前端先调用 `/api/uploads/abort` 作废旧会话，再以降档分片（`32MB -> 16MB` 或 `16MB -> 8MB`）与新 `clientRequestId` 重开纯净上传会话；若降块后依然超时则直接进入优雅暂停态等待人工恢复，杜绝无限循环重开。
- **低存储配额降级与内存即时回收**：每传完一片即时清理内存中已完成的预签名 URL 映射；初始化前通过 `navigator.storage?.estimate()` 探测可用配额，剩余配额 `< 50MB` 或处于浏览器无痕模式（Incognito）时自动降级为纯内存轻量运行（不抛 `QuotaExceededError`）；页面加载时自动清理 `IndexedDB` 中超过 **24 小时**的陈旧断点记录。

#### 4. 安全隔离秒传、跨端扫码接力与极端网络保护

- **安全克隆秒传**：仅当数据库存在同指纹且处于已完成状态（`REVIEW_READY` / `PUBLISHING` / `PUBLISHED`）的资产时，克隆一条独立状态机的资产记录（仍需走完内部审校才能发布，绝不绕过审校）并将物理源 `refCount + 1`；若同指纹资产正处于 `UPLOADING` 或 `TRANSCODING`，则走正常独立上传路径。
- **跨设备受限扫码投递（Mobile Handoff Ticket）**：
  - PC 端点击“手机扫码传片”时，后端颁发一个有效期 **5 分钟**、仅限执行单次上传动作（无权查看列表、无权审校或发布，未来接入企业 SSO 账号体系时直接绑定发起人 `userId`）的受限投递 Token（`/mobile-upload?handoff={token}`）并渲染为二维码；
  - 手机端单页内建 iPhone 相册防压缩操作引导（提示点击底部“选项”并勾选“当前”以原片极速直传）；
  - 手机端扫码并成功初始化上传后，后端将该 Token 标记为 `CLAIMED` 并关联 `assetId`，PC 端弹窗通过轮询/SSE 感知后自动优雅关闭二维码弹窗并刷新列表。
- **预签名防雪崩、休眠唤醒与极端网络容错**：
  - **跨刷新双向握手断点续传**：利用 `IndexedDB` 持久化断点，页面刷新后顶部展示“检测到未完成断点，重新选择该文件即可秒级续传”温和提示条；选入文件恢复前先调 `/api/uploads/status` 双向握手核验资产仍处于 `UPLOADING` 状态；
  - **防休眠与 `Single-Flight` 签名合并**：活跃上传期间申请 `navigator.wakeLock?.request('screen')` 防止电脑闲置进入睡眠；批量申请预签名 URL（单次上限 **10 片**，后端有效期 5 分钟），前端设置本地 **4 分钟**安全过期阈值（全部基于 `Date.now()` 绝对时间戳判定，免疫后台标签页定时器节流），并通过内存级 **`Single-Flight` 请求合并锁**确保 4 个并发线程遇到签名过期时仅发出 1 次批量重签请求，杜绝自我踩踏触发 `429`；
  - **弱网挂起、蜂窝提醒与假在线探针**：配置阶梯指数退避重试队列及 `online/offline` 自动挂起续传；监听 `navigator.connection` 切换为蜂窝移动网络（`cellular`）且剩余待传体积 **`> 500MB`** 时自动暂停并弹窗确认防烧流量；连续 2 片超时自动向 `/api/health/ping` 发送心跳探针，识别企业 VPN“假在线”静默断流；
  - **平滑速率与外接存储容错**：基于 5 秒滑动窗口（EMA 平滑滤波）实时计算上传速率（`MB/s`）与预计剩余时间（`ETA`）；专门捕获外接 U 盘/移动硬盘/NAS 断连的 `NotReadableError` 并转化为中文恢复指引。
- **云端自愈合并与主动取消清理碎片**：
  - 合并分片（`/api/uploads/complete`）时执行 ETag 双引号规范化清洗；若云端首次报错返回 `InvalidPart` / `InvalidPartOrder`，后端自动调用 `ListParts` 拉取云端真实落盘分片进行字节对齐自愈重试，并强断言合并响应 `ETag` 存在且非空；
  - 用户主动暂停或取消上传时立即调用 `/api/uploads/abort` 触发 `AbortMultipartUpload` 当场物理销毁未合并碎片。

### 模块二：媒体探测、标准化、分布式转码与封装架构（Fan-out / Fan-in）

#### 1. 输入探测、准入与标准化

Master 对 SOURCE 执行渐进式 Range 探测；必要时扩大读取范围或执行完整探测。准入至少验证有效视频流、时长范围 `1s–14400s`、分辨率上限 `7680×4320`、非不支持的商业 DRM、解码可用性及有效帧率。探测结果、输入流索引、旋转信息、源时间轴和媒体元数据必须持久化。

旋转信息先校正显示宽高，SAR 先还原显示比例。输出画布采用固定标准尺寸、等比缩放和补黑边，不拉伸、不裁切、不改变画面比例；输出 SAR 为 1，宽高为偶数。标准画布为横屏/竖屏 4K `3840×2160 / 2160×3840`、1080p `1920×1080 / 1080×1920`、720p `1280×720 / 720×1280`。低于 720p 的输入统一上采样到 720p，是唯一允许的上采样例外；按 SOURCE 实际显示分辨率向下映射输出规格。

HDR PQ/HLG 转换为 BT.709 SDR，参考白 `100 cd/m²` 并保留高光层次。SDR 色彩元数据完整时按其声明处理；部分缺失时结合可靠信息；无法判断且无矛盾时按 BT.709 SDR 安全处理并记录；矛盾无法消解则输入异常失败。输入色彩范围优先按流标记，缺失时结合可靠信息；仍无法判断则记录未知并安全处理。输出统一 BT.709 Limited Range，并验证黑位、白位和灰阶。

Alpha 透明素材合成纯黑背景（BT.709 Limited Range 黑电平），与 Letterbox/Pillarbox 补边使用相同背景；合成后移除 Alpha，输出 8-bit YUV420。

#### 2. 时间轴、帧率与音视频处理

输入侧不得无条件剥离 `elst` 编辑列表；必须理解其时间语义并保留真实源音画关系。不得无条件使用 `+genpts`、`+igndts`、强制时间戳归零 或类似选项掩盖时间戳异常。持久化帧级时间映射，按确定性规则合并分片；只允许对音视频轨道施加相同的整体时间平移，不允许分别归零。无法证明时间连续性或音画同步时拒绝处理。

普通帧率档上限为 `30fps`；高帧率档由用户主动选择，上限为 `60fps`。两档均允许 VFR，不强制 CFR。高于所选档位上限时均匀采样降帧，不改变播放速度；低于上限时保留实际帧率，不补帧；不使用 AI 补帧或运动插值。隔行素材先去隔行，保留可恢复的运动时间信息，再按所选档位处理。帧率转换必须纳入帧级映射与确定性合并。

音频内部管线采用 32-bit 浮点 `fltp`、48kHz；执行 80Hz 高通、声道矩阵下混及 Two-Pass EBU R128 响度均衡。综合响度 `-16 LUFS`，真峰值 `-1.5 dBTP`；人声会议 LRA `7 LU`，音乐宣传片 LRA `11 LU`；后置砖墙限幅器为 `alimiter=limit=0.84:attack=5:release=50`。最多保留前 2 条有效音轨；单声道复制为 Stereo，多声道按完整声道矩阵下混。输出 AAC-LC、48kHz、Stereo、目标码率 `128kbps`。

音频时间空洞只有在 SOURCE 时间轴明确记录且能够定位时，才按原始时间轴补静音；不得拉伸或压缩音频掩盖异常。音轨起始偏移按真实偏移保留。无有效音轨时生成静音 AAC 轨道，其起止时间必须覆盖视频轨道实际呈现区间并与之相同；如需归一化，只允许对音视频施加相同整体时间平移。音轨保留语言、编码、声道数、采样率及默认轨道等元数据；缺失语言不得伪造。

#### 3. 输出编码规格

AV1 与 H.264 均生成，但职责不同：AV1 是主播放格式，按 SOURCE 能力生成适用梯度；H.264 仅生成 720p 旧设备兼容轨。播放器优先使用 AV1；设备不支持 AV1 时切换至 H.264 720p，不在播放过程中跨编码格式混合梯度。

- AV1：Main Profile、8-bit、YUV420、BT.709 SDR。
- H.264：Main Profile、Level 4.0、8-bit、YUV420、BT.709 SDR。
- AV1 Level：720p `≤30fps: 3.1`、`≤60fps: 4.0`；1080p `≤30fps: 4.0`、`≤60fps: 4.1`；4K `≤30fps: 5.1`、`≤60fps: 5.1`。
- 编码器：SVT-AV1 preset 5；libx264 medium。
- 编码模式：AV1 单遍 Lookahead VBR；H.264 单遍受约束 VBR；不强制两遍统计编码。

第一版目标平均视频码率（不含 AAC 音频）：

| 编码 | 分辨率 | 普通档 ≤30fps | 高帧率档 ≤60fps |
|---|---:|---:|---:|
| AV1 | 720p | 1.5Mbps | 2.5Mbps |
| AV1 | 1080p | 3.0Mbps | 4.5Mbps |
| AV1 | 4K | 10Mbps | 15Mbps |
| H.264 | 720p | 2.5Mbps | 4.0Mbps |

Master 基于完整 SOURCE 分析每条输出轨道的目标平均码率、峰值约束和全片预算；Worker 按分片复杂度分配局部预算，不简单平均。AV1 第一版 GOP 预算上限按对应平均码率的 2 倍作为预算约束，不将其描述为严格瞬时峰值保证；不得假设 SVT-AV1 VBR 可用 `maxrate/bufsize` 严格模拟 VBV。H.264 libx264 峰值/VBV：720p30 平均 `2.5Mbps`、峰值 `5Mbps`、VBV `10Mbit`；720p60 平均 `4Mbps`、峰值 `8Mbps`、VBV `16Mbit`。对 1 秒、5 秒、单 GOP 和完整轨道统计实际码率；普通 VOD 允许合理波动，偏差告警但不阻断发布、不自动重转码。编码器版本、构建信息、预设固定记录并绑定配置版本，Worker 不得自行修改。后续可依据真实素材实测优化并版本化配置。

#### 4. 分布式切分、Fast-Path 与恢复

分布式切分时长：

| 输出规格 | 普通档 | 高帧率档 |
|---|---:|---:|
| 4K | 45 秒 | 30 秒 |
| 1080p | 60 秒 | 30 秒 |
| 720p | 60 秒 | 30 秒 |

切分边界依据可验证关键帧和源时间轴规划；不为满足并行度而自动重编码插入关键帧。长 GOP 无法安全切分时降低并行度或串行处理；无法验证时间连续性则拒绝处理。最大工作量同时受分辨率、帧数和复杂度约束。末尾不足 15 秒的分片并入前一分片；若合并会超过工作量上限，则提前规划切分，不盲目生成超大任务。

Fast-Path 阈值：普通档 1080p/720p `≤75s`；普通档 4K `≤60s`；高帧率档全部分辨率 `≤45s`。符合条件的短视频由 Master 本地完成，不切分、不唤起 Chunk Worker。阈值分别由对应分布式切分时长加 15 秒尾片窗口确定。

保留四级恢复粒度：单个编码分片、单个输出轨道、完整轨道合并/封装阶段、Master 阶段。恢复时只重做缺失或校验失败的最小单元；复用对象前必须验证存在性、大小、SHA-256 和可复用性。分片、分片轨道关系、帧级映射、Worker 尝试信息、合并关系和完整轨道产物均需持久化。

资源配置仅作为初始部署参考档位：Master `2 vCPU/4GB/10GB`；Chunk `8 vCPU/16GB/10GB`；Packager `4 vCPU/8GB/30GB`（临时空间至少 20GB）；Publisher `2 vCPU/4GB/512MB`。任务并发依据实时 CPU、内存、磁盘和任务复杂度动态调度；资源不足时等待，不降低质量、不擅改编码配置。超时按分辨率、帧率、分片时长和复杂度配置；最多执行三次（首次加两次重试）。不得把旧 `p-limit(15/30)`、4K 固定核分配、Packager 固定 30 分钟或 Publisher 固定 50 并发作为全局硬约束。

#### 5. 完整轨道归档与 PackagingPlan

处理顺序为：SOURCE → 分片 → 并行编码 → 每条音视频轨道独立合并 → 完整轨道校验与归档 → Shaka Packager。取消 `archive/av1_master.mp4`、`archive/h264_compat.mp4` 两份混流归档，不再要求先把视频和音频混流成完整 MP4。

每条完整视频轨道和音频轨道分别形成 TrackArtifact，保存稳定 `trackId`、轨道类型、编码/规格元数据、参与合并的分片及顺序、Object Key、大小、SHA-256、处理状态和校验状态。完整轨道归档是 Packager 的正式输入。P0/P1 的 PackagingPlan 明确指定输入轨道集合、轨道类型、稳定 ID、完整轨道产物、编码规格、音频语言及关联、HLS/DASH 输出配置。Packager 不得扫描对象存储目录推断输入。

P0 使用已验证的完整音视频轨道生成加密 CMAF 审校流；P1 使用同一批轨道生成无加密正式播放流。P0 与 P1 独立持久化 PackagingExecution 和恢复状态。P0 成功不要求 P1 同步完成；P1 失败不得反向触发 P0 重编码。

#### 6. CMAF、HLS/DASH 与播放清单

常规 CMAF 目标分发 Segment 时长为 5 秒；超短视频总时长 `≤6s` 可动态采用单 Segment。单条媒体轨道内部，一个 Segment 对应一个完整 Fragment，即一个 `.m4s` 对应一个完整 `moof+mdat`。视频轨道之间 Segment 边界对齐并满足随机访问点；音频按 AAC 完整帧边界切分，音视频 Segment 时长和边界不要求完全相同。清单必须准确表达各自时间范围和关联，不得改变音频速度制造边界一致。

`fragment_duration` 与 `segment_duration` 的 1:1 关系仅指单条轨道内部。`#EXT-X-INDEPENDENT-SEGMENTS` 只有在实际验证其覆盖范围内全部相关音视频媒体分片均可独立解码时才允许声明；不得因标签缺失而自动注入。HLS `BANDWIDTH`、`AVERAGE-BANDWIDTH`、`CODECS`、`RESOLUTION`、`FRAME-RATE`、Audio Group 及 DASH 表达必须与实际输出轨道和媒体资源一致，码率声明按真实输出统计，不沿用 AAC 固定切片峰值包络的错误假设。

ABR 业务验收要求零音画卡顿、零黑屏；验收依据为编码兼容边界、视频 Segment 对齐和随机访问点、音频连续性、稳定时间轴及真实播放器设备测试，不把固定 90kHz 时间基或无条件禁用 Edit List 当作强制实现条件。

#### 7. P0/P1、字幕和视觉资源的失败边界

任何必须交付的字幕处理失败都使 Asset 进入失败流程，停止后续处理并按对应阶段资源清理规则执行；不得跳过失败字幕、降级为无字幕版本或仅发布其他字幕。视频、音频、字幕、视觉资源任务的失败级联及清理必须遵守各自阶段规则，不得用一个全量删除动作替代阶段化清理。

VISUAL 资源在 Master 阶段与转码主控任务并行生成并独立持久化任务状态；视觉资源生成不等于 Data Analytics 质量分析。

### 模块三：双桶镜像目录、全链路安全与播放器治理

#### 1. 双桶镜像对齐存储结构（按编码与自适应码流分目录）

    private-review-bucket/
    ├── temp/{assetId}/                               # 【自动清理区】匹配 S3/COS 原生前缀 Lifecycle (24h 自动清理)
    │   ├── audio_0.m4a / audio_1.m4a                 # Two-Pass 响度均衡后的完整 AAC 音轨 (最多2条)
    │   └── chunks/                                   # 关键帧原始切块 & 并行容器中间产物
    └── assets/{assetId}/                             # 按资源用途与阶段规则管理
        ├── raw/source.{ext}                          # 1. 原始上传素材
        ├── enc/                                      # 2. P0 审校专用 ClearKey 加密 CMAF 流
        │   ├── manifest.mpd / master.m3u8
        │   └── audio_0/ | audio_1/ | av1_4k/ | av1_1080p/ | av1_720p/ | h264_720p/  # 各含 init.cmf[av], media.m3u8, seg_*.m4s
        ├── review-visuals/                           # VISUAL：未正式发布的资产级私有视觉资源
        │   ├── poster.webp
        │   ├── poster.jpg
        │   ├── thumbnails.vtt
        │   └── sprites/
        ├── archive/                                  # ARCHIVE：阶段性保留的独立完整音视频/字幕轨道
        │   ├── video/{trackId}/
        │   ├── audio/{trackId}/
        │   └── subtitles/{subtitleId}.vtt
        └── pub/                                      # P1 发布暂存目录；失败/重试/成功后按发布清理规则回收
            ├── manifest.mpd / master.m3u8
            ├── subtitles/{subtitleId}.vtt
            └── media tracks and visual resources

    public-cdn-bucket/
    └── assets/{assetId}/pub/                         # 正式 Public 媒体、字幕、清单及视觉资源；源站桶保持私有

#### 2. 发布原子顺序、存储生命周期与灾备治理

- **发布顺序与完整性校验**：Publisher 按实时资源能力调度；先复制全部媒体切片、字幕轨道和视觉资源，再复制 HLS/DASH 清单。校验对象存在性、文件大小、必要的 SHA-256/完整性信息、清单引用关系、VTT 雪碧图引用及字幕轨道关联。全部成功后建立 Public 映射并更新 `PUBLISHED`；随后清理私有 `pub/` 暂存副本。正式发布对象不可覆盖，媒体切片采用 `Cache-Control: public, max-age=31536000, immutable`。
- **内网访问、纵深加密、FinOps 标签与分用途生命周期**：
  - 转码容器优先使用同地域 VPC 内网 Endpoint 访问对象存储；
  - 私有桶启用默认静态加密、成本标签、版本控制、访问日志和按需跨区域复制；
  - `temp/` 按 24 小时策略清理；`SOURCE`、`REVIEW`、`VISUAL`、`ARCHIVE`、`PUBLIC` 分用途管理生命周期。ARCHIVE 仅在 P1 正式发布成功且全部公开资源校验通过后清理该 Asset 的归档对象及其物理映射；P0/P1 失败或发布未成功时不得清理 ARCHIVE。
  - 私有桶依赖目录级临时凭证防护，公开桶配置宽松防盗链（允许合法业务域名 + 显式放行移动端空 Referer），全站及存储域名强制 **TLS 1.2+**；
  - 支持 `STORAGE_FAILOVER_MODE=true` 一键切换异地灾备桶读取，并内建双桶自动回退读兜底（若灾备桶尚在 CRR 异步复制延迟窗口返回 `NoSuchKey`，自动静默回退读取主桶）。

#### 3. 分层命名空间滑动窗口限流与企业 VPN 公用 NAT IP 保护机制

针对企业内部员工经常通过**统一企业 VPN 网关或总部办公网出口（数百人共享同一个公网 NAT IP）**同时打开工作台并建立 `/api/assets/stream` SSE 长连接的典型 ToB 场景，内存级滑动窗口限流器严格按业务风险拆分为三个独立命名空间隔离配额，既防恶意刷爆，又 100% 避免误杀同办公室正常员工：

- **`write`（高危写操作严控桶）**：
  - **覆盖接口**：`/api/uploads/init`、`/api/uploads/sign-parts`、`/api/uploads/complete`、`/api/uploads/abort`、`/api/handoff/create`、`/api/assets/[id]/publish`、`/api/assets/[id]/retry`、`/api/assets/[id]/share`、`/api/assets/[id]/archive-url`（请求必须指定 `trackId`）；
  - **精确限流配额**：单 IP 每分钟最多 **`60 次`**（突发上限 15 次/10 秒），超限返回 `429 Too Many Requests` + 精确 `Retry-After` 响应头，严防恶意刷上传与存储费用攻击。
- **`auth`（敏感密钥与票据核销严控桶）**：
  - **覆盖接口**：`/api/assets/[id]/play-session`、`/api/share/[token]/play`、`/api/drm/clearkey`；
  - **精确限流配额**：单 IP 每分钟最多 **`40 次`**，防止外部爬虫对 30 秒一次性 `Playback Ticket` 或临时分享口令进行高频重放探测与暴力枚举。
- **`read_sse`（列表只读查询与 SSE 长连接宽容桶——VPN 公用 IP 保护）**：
  - **覆盖接口**：`/api/assets`、`/api/assets/counts`、`/api/assets/stream`（SSE 实时流）、`/api/system/health`、`/api/telemetry/qoe`；
  - **精确限流配额**：单 IP 每分钟放宽至 **`600 次`**（支持同一企业 VPN 出口 IP 下 **200+ 名员工同时打开浏览器标签页建连与轮询**而零误伤）；同时在服务端对单 IP 活跃 SSE 连接数设置软上限（`MAX_SSE_PER_IP = 300`），既保障大办公室全员流畅实时刷新，又防止恶意脚本耗尽 Node.js 文件描述符。

#### 4. 前端路由页面、两级预览与播放器极致治理

- **前端 App Router 三大独立路由页**：
  1. **主工作台（`/`）**：集成批量拖入上传区、状态筛选与实时角标（`/api/assets/counts`）、`300ms` 防抖关键词模糊检索（配合 `TanStack Query` `AbortSignal` 取消竞态旧请求）、`base64url` 游标分页、SSE 断线重连静默校准、局部原地更新（`setQueriesData` 不重置滚动位置）、`TanStack Query` 智能退避重试（`400/401/403/404` 绝不重试，遇到 `429` 自动解析 `Retry-After` 秒数延迟退避）、仅 `FAILED` 卡片二次确认“一键重跑”按钮、错误卡片“一键复制排障诊断码（`Asset ID` + `Client Request ID` + `Trace ID`）”三元组、多协议一键复制菜单（审校直链 / 公开 HLS `.m3u8` / DASH `.mpd` / 双封面 / 完整轨道资源短效下载链接）及系统健康状态栏。
  2. **受控临时只读分享页（`/share/[token]`）**：校验有效期与最大观看次数未超限后颁发 30 秒一次性播放 Ticket，复用核心加密播放器，无操作按钮与列表入口。
  3. **手机端单次扫码投递页（`/mobile-upload?handoff={token}`）**：极简移动端单页，内建 iPhone 相册“点击底部「选项」勾选「当前」原片直传”提示引导，认领后自动触发 PC 端二维码弹窗关闭。
- **两级极速预览与 W3C ClearKey 加密播放**：
  - `TRANSCODING` 期间仅原生容器（`.mp4` / `.webm`）签发 60 秒短效原片流秒开兜底；审校流响应头强制 `Cache-Control: no-store`、`Content-Disposition: inline`、`nosniff` 与 24 小时 CORS 预检缓存（`Access-Control-Max-Age: 86400`）；
  - 审校播放结合 **30 分钟目录级临时访问凭证**与 **30 秒一次性阅后即焚 `Playback Ticket` + 多版本密钥环（`v1:`/`v2:`）AES-256-GCM 信封加密 ClearKey**；
  - API 层挂载请求体字节上限（常规 `64KB`、合并接口 `2MB`，超限返回 `413`）、`READ_ONLY_MODE` 应急只读开关以及 `X-App-Version` 版本更新温和提示条。
- **播放器全生命周期体验与硬件防泄漏**：
  - 全局单例解码器互斥锁防 OOM；弹窗打开自动无障碍聚焦 `<video>` 防空格滚动；全屏状态下按 `Esc` 仅退出全屏不关弹窗；触发关窗瞬间同步执行 `videoEl.pause(); videoEl.muted = true;` 毫秒级静音切断；半屏分屏（`@container < 520px`）自适应精简控制栏；
  - 竖屏视频双层高斯模糊展框封面，锁定 `aspect-video` 骨架容器与 `onError` SVG 占位防裂图；悬停按水平百分比精确计算雪碧图坐标（`targetSec = Math.floor(percent * durationSec)` -> `frameIdx = Math.floor(targetSec / 5)` -> `pageIdx = Math.floor(frameIdx / 400) + 1` -> `20×20` 网格 `background-position`）无流量扫片；集成 `MediaSession API`；新片起播重置 `1.0x` 倍速与 `preservesPitch = true`；本地 `localStorage` 记忆观看断点（保留最近 50 条，播完 95% 清除）；超 30 分钟视频自动生成每 15 分钟刻度标尺；
  - 兼容 PC/Android/iOS 全屏（iOS 自动降级 `webkitEnterFullscreen()`）；画中画 PiP 保持 15s 缓冲，非 PiP 切后台将 `bufferingGoal` 降至 `4s` 省流且离开超 30s 温和省电暂停；`online` 事件主动调用 `player.retryStreaming()` 秒级续播；大跨度拖拽（Seek > 60s）主动淘汰缓存防内存膨胀；
  - `Shaka Player` 精确配置 `bufferingGoal: 15`、`bufferBehind: 10`、滞回防横跳 ABR（`switchInterval: 8`、`bandwidthUpgradeTarget: 0.85`、`bandwidthDowngradeTarget: 0.95`）；4 秒首帧超时或捕获 AV1 硬件解码谎报异常（`MEDIA_ERR_DECODE`）自动锁死降级 `720p H.264`；支持手动锁定清晰度关闭 ABR；校验 `powerEfficient: true` 硬件能效偏好与 `abr.restrictToScreenSize: true` 省流量封顶；极弱网（`< 300kbps`）支持自动降级 `128kbps` 纯音频保底模式；关闭弹窗时通过 `navigator.sendBeacon` 零阻塞上报播放质量 QoE 遥测指标。

## 四、 后端全量 REST API 接口契约与双探针分离规范

### 1. 进程存活探针（Liveness Probe）与深度健康看板（Deep Health）严格分离规范

为彻底杜绝云厂商负载均衡（AWS ALB / 腾讯云 CLB）或容器编排器（ECS / TKE）每 10 秒一次的高频健康检查引发数据库查询风暴与误判重启雪崩，系统严格拆分为两个独立探测端点：

- **`GET /api/health/ping`（零外部依赖进程存活探针——专供负载均衡 & VPN 假在线检测）**：
  - **实现机制**：不连接 PostgreSQL / PgBouncer，不调用任何 S3 / COS 接口，纯内存直接返回 **`HTTP 204 No Content`**（响应头附带 `Cache-Control: no-store`），单次耗时 **`< 2ms`**；
  - **双重职责**：1) 绑定至云端 ALB / CLB / Kubernetes Liveness Probe（仅当 Node.js 事件循环卡死或进程崩溃时才触发容器重启，绝不因外部存储抖动误杀正常 API 实例）；2) 前端 Uppy 上传器在连续 2 个分片超时时向该端点发起轻量探针，用于识别企业 VPN“假在线”静默断流。
- **`GET /api/system/health`（深度业务健康看板——专供运维巡检与管理台）**：
  - **实现机制**：并行探测 `PgBouncer` 连通性（`SELECT 1`）、私有桶与公开桶连通性（`HeadBucket`），并从 `dbRead` 聚合返回**累计原始资产总容量、归档压缩后总容量、AV1 平均存储节省率（%）、近 7 天新增容量趋势及当前构建版本指纹（`NEXT_PUBLIC_BUILD_SHA`）**；
  - **防刷保护**：内置 **30 秒服务端内存短缓存**（30 秒内多次访问复用同一次探测结果），既保证管理员巡检数据鲜活，又防止多人同时打开看板打爆 S3 API 配额。

### 2. 全量 23 个 REST API 接口契约表

| 接口路径                        | HTTP 方法 | 请求体上限 | 限流桶     | 核心职责与契约说明                                                                                                        |
| :------------------------------ | :-------- | :--------- | :--------- | :------------------------------------------------------------------------------------------------------------------------ |
| `/api/health/ping`              | `GET`     | 无         | 豁免       | 零外部依赖存活探针，返回 `204`（`< 2ms`），供 ALB 存活检查与前端 VPN 假在线探测。                                         |
| `/api/system/health`            | `GET`     | 无         | `read_sse` | 深度系统健康看板（30s 内存缓存：PgBouncer、双桶连通性、存储水位、7天增量、AV1 节省率及版本指纹）。                        |
| `/api/uploads/init`             | `POST`    | `64KB`     | `write`    | 校验幂等键 `clientRequestId`；命中安全克隆秒传直接生成 `REVIEW_READY`；否则初始化分片上传或核销 `Mobile Handoff Ticket`。 |
| `/api/uploads/status`           | `GET`     | 无         | `read_sse` | 跨刷新断点续传双向握手接口，核验资产是否仍处于合法 `UPLOADING` 状态。                                                     |
| `/api/uploads/sign-parts`       | `POST`    | `64KB`     | `write`    | 批量签发分片直传预签名 URL（单次上限 10 片，有效期 5 分钟）。                                                             |
| `/api/uploads/complete`         | `POST`    | `2MB`      | `write`    | 清洗 ETag、失败触发 `ListParts` 自愈对齐合并、强断言合并 `ETag` 非空、同一事务写入 `START_MASTER` Outbox。                |
| `/api/uploads/abort`            | `POST`    | `64KB`     | `write`    | 主动取消上传或降块重开时调用 `AbortMultipartUpload` 当场物理清理未合并碎片并标记 `ABORTED`。                              |
| `/api/handoff/create`           | `POST`    | `64KB`     | `write`    | PC 端生成 5 分钟有效、仅限单次上传权限的 `Mobile Handoff Ticket` 二维码令牌。                                             |
| `/api/handoff/[token]/claim`    | `GET`     | 无         | `read_sse` | 手机扫码打开投递页面时校验 `Mobile Handoff Ticket` 有效性及剩余有效期。                                                   |
| `/api/handoff/[token]/status`   | `GET`     | 无         | `read_sse` | PC 端二维码弹窗轮询手机扫码认领状态（`PENDING` / `CLAIMED`），认领后自动关窗。                                            |
| `/api/assets`                   | `GET`     | 无         | `read_sse` | 游标分页列表（`base64url` 游标、状态过滤、`pg_trgm` 关键词模糊检索），走 `dbRead` 与 `SAFE_ASSET_COLUMNS` 投影。          |
| `/api/assets/counts`            | `GET`     | 无         | `read_sse` | 单次 `GROUP BY status` 聚合查询，返回各状态实时数字角标。                                                                 |
| `/api/assets/stream`            | `GET`     | 无         | `read_sse` | Server-Sent Events（SSE）实时状态流推送（单 IP 上限 300 连接），断线重连触发前端状态校准。                                |
| `/api/assets/[id]/play-session` | `POST`    | `64KB`     | `auth`     | 颁发 30 分钟目录级临时访问凭证 + 30 秒一次性 `Playback Ticket`。                                |
| `/api/share/[token]/play`       | `POST`    | `64KB`     | `auth`     | 校验受控临时外链有效期与观看次数未超限，递增观看计数并颁发 30 秒一次性播放 Ticket。                                       |
| `/api/drm/clearkey`             | `POST`    | `64KB`     | `auth`     | W3C EME 密钥协商接口，原子核销一次性 `Playback Ticket` 并解密返回标准 JWK ClearKey 密钥。                                 |
| `/api/assets/[id]/archive-url`  | `POST`    | `64KB`     | `write`    | 仅在 ARCHIVE 尚处于保留阶段时，按 `trackId` 为内部受控提取签发独立完整轨道资源短效下载链接（带 RFC 5987 UTF-8 `Content-Disposition` 响应头）；发布成功清理后不再提供归档下载。                              |
| `/api/assets/[id]/share`        | `POST`    | `64KB`     | `write`    | 生成受控只读临时外链 `/share/[token]`（配置有效期与最大观看次数）。                                                       |
| `/api/assets/[id]/publish`      | `POST`    | `64KB`     | `write`    | 数据库行级条件原子更新为 `PUBLISHING` 并在同一事务写入 `START_PUBLISHER` Outbox。                                         |
| `/api/assets/[id]/retry`        | `POST`    | `64KB`     | `write`    | 仅限 `FAILED` 状态资产触发受控重跑，重置转码作业并写入 `START_MASTER` Outbox。                                            |
| `/api/worker/chunk-complete`    | `POST`    | `64KB`     | 用户 3A 接入前不实施 API 身份认证（统一延期） | 幂等记录分片完成进度；同一 Asset 的回调先通过 `FOR UPDATE` 串行化，再锁定 Segment 并使用状态条件 UPDATE / `RETURNING` 检查 affected rows；末片与 `START_PACKAGER` Outbox 同事务提交。 |
| `/api/telemetry/qoe`            | `POST`    | `64KB`     | `read_sse` | 接收前端 `navigator.sendBeacon` 零阻塞上报的起播耗时、卡顿次数与编码器质量遥测指标。                                      |
| `/api/cron/sweeper`             | `POST`    | `64KB`     | 内部鉴权   | 每 2 分钟运行；Outbox 领取与 lease 回收受事务咨询锁 `900001` 保护；UploadSession 清理使用逐行 `FOR UPDATE SKIP LOCKED` 与 `ABORTING/updated_at` 重试 fencing 协调并发，不由 Outbox 锁全局串行化。        |

## 五、数据库逻辑模型与内核防护清单（PostgreSQL 16 + PgBouncer）

系统使用 PostgreSQL 16、PgBouncer transaction 事务级连接池及 Drizzle ORM。审计功能整体延期至未来接入用户系统后统一设计；当前不建立审计表、身份登记表、审计分区、审计触发器、审计专属索引或审计维护任务。没有账号认证时，用户触发的确认操作只能表述为请求持有者触发，不得宣称已验证具体用户。数据库对象按业务职责和关系完整性设计，不将“9 张核心表”作为固定架构约束。具体表可以按实现合理拆分或组合，但必须保留以下逻辑实体及关系：

1. **`Asset`**：资产主体、状态、源文件信息、处理进度、失败阶段、发布时间及必要的业务元数据。
2. **`SourceResource` / `LogicalResource`**：描述用户上传原始视频、用户上传字幕和其他逻辑资源身份。
3. **`StorageMapping`**：保存 `logicalResourceId`、`objectKey`、`storageProvider`、`storagePurpose`、文件大小、SHA-256、校验状态及时间信息；`storagePurpose` 至少包括 `SOURCE`、`REVIEW`、`ARCHIVE`、`PUBLIC`、`VISUAL`。
4. **`LogicalTrack`**：视频、音频等逻辑轨道的稳定身份与轨道元数据。
5. **`Segment` / `SegmentTrack`**：分片时间边界、分片与轨道关联、处理状态、尝试次数、产物 Object Key、文件大小、SHA-256、校验状态和失败原因。
6. **`TrackArtifact`**：完整轨道产物、参与合并的分片及顺序、合并状态、归档映射和可复用性校验结果。
7. **`PackagingPlan` / `PackagingExecution`**：P0/P1 封装输入轨道集合、输出配置、执行状态、失败原因、产物及恢复信息。
8. **`Subtitle`**：每份字幕唯一 `subtitleId`、所属 Asset、来源类型、上传 SOURCE ID 或内嵌来源视频 SOURCE ID/原始流索引/编码、语言、用户指定默认标记及处理状态。字幕元数据与文件资源记录分离，通过 Subtitle ID 关联。
9. **`VisualTask` / 视觉资源记录**：记录 poster、thumbnails VTT、sprites 等 VISUAL 资源的独立生成任务状态及对应物理映射。
10. **`PlaybackTicket`、`MobileHandoffTicket`、`AssetShareLink`**：分别承担一次性播放票据、受限扫码投递和临时分享。
11. **`OutboxEvent`、`OutboxHistoryArchive`**：承担事务发件箱及已完成事件归档。

Asset、Subtitle、TrackArtifact、LogicalResource 与 StorageMapping 之间的引用完整性由应用层维护，不建立数据库物理外键；所有创建、读取、更新、发布和清理操作都必须验证引用关系。不得依赖对象存储目录扫描重建资源关系。


PgBouncer 使用 transaction 模式；Serverless 数据库客户端控制连接数并关闭不兼容的 prepared statements。所有有效期写入和核销统一使用数据库服务端时钟。敏感密钥字段必须通过 `SAFE_ASSET_COLUMNS` 等最小投影隔离。Outbox 与业务状态变更在同一数据库事务中提交，外部 HTTP/对象存储操作在事务外执行。

### 2. 主键、金额、逻辑引用与索引规范（用户确认）

#### 2.1 主键与跨服务标识

- 业务实体主键默认采用 **UUIDv7**，PostgreSQL 列类型统一为 `uuid`；由应用/服务端受控生成器生成，不依赖单一数据库实例的自增序列，也不要求跨云服务共享数据库状态。
- UUIDv7 是跨服务、跨云边界的通用标识；新建业务表不得自行改用随机 UUIDv4、自增整数或雪花 ID。确有特殊约束需要例外时，必须先提交设计依据并经架构决策确认。
- 生成器应正确处理同一毫秒内的高并发生成、时钟回拨及多实例碰撞风险；不得把 UUIDv7 的时间有序性描述为绝对无页分裂或严格全局递增。
- UUIDv7 的时间有序特征用于改善相对于随机 UUID 的 B-Tree 插入局部性；实际页分裂、右侧热点、索引膨胀和写入吞吐必须在 WP-02 使用目标 PostgreSQL 版本与代表性并发负载验证。

#### 2.2 精确金额与十进制传输

- 所有真实金额、费用、计费单价及需要精确货币运算的金额字段统一使用 PostgreSQL `NUMERIC(19, 4)`；不适用于媒体时长、时间戳、帧序号、码率、字节数、计数器等非金额数值。
- TypeScript/API 边界以规范化十进制字符串传输和解析金额；不得将金额转换为 JavaScript `number` 后执行要求精确的计算。
- 金额必须与币种代码、舍入模式及舍入发生边界共同定义；不得假定所有币种均使用相同小数位，也不得在未声明规则时隐式舍入。
- 对精度、范围、舍入及序列化建立 Zod / drizzle-zod 契约和 PostgreSQL 集成测试。

#### 2.3 逻辑外键与数据库约束

- 业务实体之间继续采用逻辑外键：**不创建业务关系的物理 FOREIGN KEY 约束**，引用完整性由应用层服务、事务边界和必要的数据库保护机制维护。
- 所有逻辑引用字段必须有明确类型、命名、唯一性/可空性语义及查询索引；写入、读取、状态迁移、发布、重试和清理时验证引用对象存在且关系合法。
- 不建立物理外键不代表放弃数据库约束。主键、唯一约束、NOT NULL、CHECK、排他约束（适用时）及必要的部分唯一索引仍应由数据库执行。
- 对跨实体写入，使用事务、条件更新、唯一约束和幂等机制防止并发竞态；不得以应用层“先查再写”替代必要的数据库原子约束。

#### 2.4 高频查询联合复合索引

- 索引必须从真实查询模式出发设计，至少审查过滤条件、等值列、范围列、排序方向、游标分页、逻辑关联字段、数据分布及写入频率。
- 联合 B-Tree 索引按查询谓词与排序要求确定列顺序，评估最左前缀可用性；仅在有明确查询收益时使用部分索引、覆盖索引或其他索引类型。
- 高频查询索引候选示例（仅为设计候选，须由实际 SQL 与 EXPLAIN (ANALYZE, BUFFERS) 验证，不构成所有表的强制模板）：
  - 资产状态游标列表：`(status, created_at, id)`；
  - Outbox 待处理扫描：`(status, next_attempt_at, created_at)`；
  - 分片任务状态查询：`(job_id, status, segment_index)`；
  - 资源映射查询：`(logical_resource_id, storage_purpose)`。
- 不得仅为覆盖所有字段而堆叠索引。每个索引都必须记录支撑的查询、预期选择性、写入维护成本及删除/替换条件。
- WP-02 必须使用代表性数据量和并发写入压测，比较 UUIDv7 主键索引局部性、页分裂/索引膨胀、WAL、写入吞吐及关键查询计划；未实测的性能效果不得写成已达成指标。

## 六、 全栈技术栈选型最终定稿矩阵

| 架构层级                 | 最终锁定选型                                                                                                        | 核心职责与架构契合点                                                                                                                                    |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **工程与语言规范**       | **TypeScript 全栈 + pnpm Workspace (Monorepo)**                                                                     | 端到端类型共享，根配置 `typecheck` 提交门禁与 Expand-and-Contract 无锁零停机迁移铁律（`lock_timeout = '3s'`）。                                         |
| **同源契约与安全投影**   | **Zod + drizzle-zod + `contracts.ts` + `SAFE_ASSET_COLUMNS`**                                                       | 数据库 Schema 与前后端 API DTO 单一数据源派生，编译期类型防漂移，物理隔离敏感密钥字段。                                                                 |
| **前端框架与状态**       | **Next.js (Standalone + `instrumentation.ts` 优雅退出) + Tailwind CSS + shadcn/ui + TanStack Query**                | 游标分页、防抖搜索取消、SSE 断线校准、局部原地更新、原生桌面通知、429 退避与严格 CSP 信任域安全头。                                                     |
| **前端上传与沙盒预检**   | **Uppy (`@uppy/core` + `@uppy/aws-s3` + `@uppy/golden-retriever`) + Web Worker (`mp4box.js`)**                      | 独立线程预检与指纹、跨标签页 `Web Locks` 互斥、单次降块熔断、弱网降并发、蜂窝防烧流量与 `Wake Lock` 防休眠。                                            |
| **前端流媒体播放器**     | **Google Shaka Player (仅核心引擎 + 全局单例锁)**                                                                   | Apache 2.0 开源免授权费；双清单全兼容、AV1/H.264 无感降级、ClearKey 解密、分页雪碧图、MediaSession 线控与 `@container` 半屏适配。                       |
| **后端 API 与运维治理**  | **Next.js Route Handlers + Transactional Outbox + 分层限流桶**                                                      | 一次性 Ticket、多版本密钥环、受控重跑、2 分钟自愈扫表（`/api/cron/sweeper`）及健康看板（`/api/system/health`）。 |
| **数据库与连接池**       | **PostgreSQL 16 + PgBouncer (Transaction 模式) + Drizzle ORM**                                                      | 事务级连接池扛住突发并发；事务咨询锁 `900001` 仅保护 Outbox 领取/lease 回收；Sweeper UploadSession 清理通过逐行 `SKIP LOCKED` 与 ABORTING retry fence 协调重叠运行；内核触发器仅保护核心资产禁止物理删除。             |
| **存储、CDN 与跨云兼容** | **兼容 S3 协议的对象存储 + CDN + VPC 内网 Endpoint**（首期 **AWS S3 + CloudFront**，二期兼容 **腾讯云 COS + CDN**） | 虚拟主机风格 + 严格超时预算熔断（连接 3s / 读取 10s）+ VPC 免费内网通道 + 声明式双桶初始化、FinOps 成本标签与最小权限 IAM 策略模板。                    |
| **Serverless 转码容器**  | **Multi-Arch Docker (`amd64`/`arm64`, `node:26.15.0-bookworm-slim` + `tini` + `USER node`)**                        | 原生 `glibc` 满血多线程 + ARM64 降本 30%+，静态锁定 FFmpeg 7.1+ & Shaka Packager v3.2+（SHA-256 校验），非特权运行与优雅退出。                          |
| **本地沙盒与可观测性**   | **Docker Compose 四件套 + W3C traceparent primitives + 全套脱敏管道**                                              | 内置 PostgreSQL 16 + PgBouncer + MinIO + Jaeger 本地沙盒；跨异步边界 W3C `traceparent` 追踪、`safeLogger` 正则凭证脱敏。                                |

---

## 七、 工程配套文档与 10 大自动化运维工具链清单

1. **标准工程文档套件**：`README.md`（1 分钟本地启动手册）、`RUNBOOK.md`（值班运维应急 SOP）、`CHANGELOG.md`（`v1.0.0` 基线日志）、`GO_LIVE_CHECKLIST.md`（生产准入 14 项卡点）、`.github/pull_request_template.md`（PR 架构防腐化自检清单）及 `infra/iam-least-privilege.json`（最小权限策略模板）。
2. **启动与安全自检工具 (`pnpm preflight`)**：校验 `APP_ENV` 多环境防串扰、多版本密钥环完整性与互异性、加解密闭环、PgBouncer 连通性、内核防删触发器、双桶连通性、私有桶公网阻止开关及 24h 碎片清理规则。
3. **开发期一键沙盒种子填充 (`pnpm db:seed`)**：调用本地 `FFmpeg` 生成 10 秒合法测试音视频上传 MinIO，一键填充全状态演示资产。
4. **开发期一键沙盒洁净重置 (`pnpm sandbox:reset`)**：内置 `APP_ENV === 'development'` 强守卫，10 秒内清空本地 MinIO -> 重建表与触发器 -> 初始化双桶 -> 自动灌入全新演示数据。
5. **全自动端到端冒烟测试 (`pnpm test:e2e`)**：20 秒内全自动跑通上传 -> 转码 -> `REVIEW_READY` -> 核销 Ticket -> 发布 `PUBLISHED` -> 校验公开桶零 `.mp4` 残留完整黄金链路。
6. **批量受控失败重跑脚本 (`pnpm repair:failed`)**：按时间窗口以每秒 2 个受控速率批量恢复异常任务。
7. **跨云迁移一致性校验脚本 (`pnpm verify:migration`)**：二期迁移时比对 AWS S3 与腾讯云 COS 对象数量与字节大小。
8. **自动化巡检与维护接口（`/api/cron/sweeper`）**：每 2 分钟补偿 Outbox、重启僵尸作业、归档 7 天历史并清理超时碎片。
9. **GitHub Actions CI/CD 自动化流水线**：完整 Quality Gates 使用 GitHub 托管 `ubuntu-24.04` Runner，不使用 Job Container；通过固定 SHA 的 `actions/setup-node` 安装 Node.js `26.15.0`，pnpm 固定 `12.31.0`，Git 使用 Runner 预装能力，PostgreSQL 16 使用独立 service container 并经 `localhost:5432` 连接。FFmpeg 仅在转码专项任务按需提供。PR CI 执行冻结依赖安装、Drizzle migration drift、PostgreSQL 空库迁移与集成测试、typecheck、lint、format、unit coverage、`pnpm audit`（依赖漏洞审计）和许可证清单；普通 PR 不构建或发布 OCI 镜像，多架构镜像、SBOM 与 Trivy 留在生产化阶段。

## 八、 Monorepo 仓库完整物理目录结构树

    enterprise-video-platform/
    ├── .github/
    │   ├── pull_request_template.md              # PR 架构防腐化、零停机迁移与文档同步自检清单
    │   └── workflows/
    │       └── ci.yml                             # ubuntu-24.04 hosted runner + pinned Node/pnpm + PostgreSQL 16 service + quality gates
    ├── infra/
    │   ├── docker-compose.yml                    # 本地沙盒四件套 (PostgreSQL 16 + PgBouncer + MinIO + Jaeger)
    │   ├── pgbouncer.ini                         # pool_mode = transaction, statement_timeout = 15000
    │   └── iam-least-privilege.json              # 云端 API 角色与 Worker 角色最小权限策略模板
    ├── packages/
    │   ├── shared/                               # 前后端与 Worker 共享核心包
    │   │   ├── src/
    │   │   │   ├── index.ts                      # 浏览器安全根入口，仅导出 contracts 与 paths
    │   │   │   ├── env.ts                        # Fail-Fast 环境变量强校验 (多环境防串扰 + 默认密钥黑名单 + 密钥互异性)
    │   │   │   ├── contracts.ts                  # 共享 Asset/Resource/Track DTO、上传/QoE/Worker 消息 Zod 契约
    │   │   │   ├── paths.ts                      # 安全 Object Key builders (raw / enc / review-visuals / pub / archive / temp)
    │   │   │   ├── crypto.ts                     # 最多三个活动版本的 AES-256-GCM 信封密钥环
    │   │   │   ├── logger.ts                     # safeLogger 结构化日志与凭据/签名 URL 脱敏
    │   │   │   └── telemetry.ts                  # W3C traceparent 校验、创建与 child-span 传播 primitives
    │   │   └── package.json                      # env/crypto/logger/telemetry 通过显式子路径导入，禁止客户端使用
    │   └── db/                                   # 数据库模型、连接池与内核防护包
    │       ├── migrations/                       # Drizzle 增量迁移 SQL 与快照
    │       ├── src/
    │       │   ├── index.ts                      # dbWrite / dbRead 读写分离路由 + 自适应 TLS + PgBouncer max:1
    │       │   ├── schema.ts                     # Asset/Resource/Track/Subtitle/Packaging/Outbox Drizzle 模型
    │       │   ├── validation.ts                  # drizzle-zod 派生校验与 SAFE_ASSET_COLUMNS
    │       │   ├── triggers.sql                  # pg_trgm 扩展 + media_assets 物理删除保护
    │       │   └── seed.ts                       # pnpm db:seed 一键生成测试视频并填充全状态沙盒数据
    │       └── package.json
    ├── apps/
    │   └── web/                                  # Next.js Standalone (前端界面 + 后端 Route Handlers)
    │       ├── next.config.ts                    # compress: true + 安全响应头基线 + 严格 CSP 信任域白名单
    │       ├── src/
    │       │   ├── instrumentation.ts            # Next.js SIGTERM 优雅退出 (刷新遥测 + 关闭连接池)
    │       │   ├── lib/
    │       │   │   ├── api-handler.ts            # withApiHandler 统一中间件 (只读开关 / 字节上限 / 分层限流 / 版本头)
    │       │   │   ├── s3-client.ts              # 虚拟主机风格 S3 客户端 + 超时预算熔断 + 灾备双桶回退读
    │       │   ├── workers/
    │       │   │   └── precheck.worker.ts        # 浏览器独立沙盒预检 (512KB mp4box 探测 + 6MB 抽样 SHA-256 指纹)
    │       │   ├── components/
    │       │   │   ├── SecureVideoPlayer.tsx     # 全局单例 Shaka Player (ClearKey / 4s降级 / PiP / MediaSession / @container)
    │       │   │   ├── VideoUploader.tsx         # Uppy 调度器 (Web Locks / Single-Flight / 单次降块熔断 / 吸顶队列条)
    │       │   │   ├── AssetPoster.tsx           # 竖屏双层高斯展框封面 + 悬停分页雪碧图 + onError 防裂图
    │       │   │   ├── MobileHandoffModal.tsx    # 手机扫码受限投递二维码与自动认领关窗
    │       │   │   └── ClientDateTime.tsx        # 跨时区安全水合时间组件
    │       │   └── app/
    │       │       ├── page.tsx                  # 审校主工作台 (状态角标 / 防抖搜索 / base64url 游标 / SSE 实时流)
    │       │       ├── mobile-upload/page.tsx    # 手机端极简传片单页 (含 iPhone 原片防压缩引导)
    │       │       ├── share/[token]/page.tsx    # 受控只读临时外链播放页
    │       │       └── api/...                   # 全部 24 个后端 REST 接口路由
    │       └── package.json
    ├── workers/
    │   └── transcoder/                           # Serverless 分布式转码与发布容器
    │       ├── Dockerfile                        # Multi-Arch (amd64/arm64) node:26.15.0-bookworm-slim + tini + USER node + SHA256校验
    │       ├── src/
    │       │   ├── index.ts                      # 温启动 /tmp 清理 + SIGTERM 优雅退出 + 路由分发
    │       │   ├── master.ts                     # 渐进式 Range 探测 + 32-bit 浮点双语音频 + 分页雪碧图 + 扇出节流
    │       │   ├── chunk.ts                      # 4K/1080p/720p AV1 + H.264 Main@4.0 并行压制 + 线程隔离
    │       │   ├── packager.ts                   # 帧级映射、确定性轨道合并、P0/P1 CMAF 封装
    │       │   ├── subtitles.ts                  # SRT/VTT 与受支持内嵌文本字幕处理、WebVTT 规范化
    │       │   └── publisher.ts                  # 动态资源调度、白名单复制、媒体/字幕/视觉引用完整性校验及 pub/ 清理
    │       └── package.json
    ├── scripts/                                  # 自动化运维与合规 CLI 工具集
    │   ├── setup-buckets.ts                      # 声明式双桶策略、CORS、AES-256 加密、FinOps 标签与生命周期初始化
    │   ├── preflight.ts                          # pnpm preflight 启动与安全自检
    │   ├── e2e-smoke.ts                          # pnpm test:e2e 20 秒全链路自动化冒烟测试
    │   ├── repair-failed.ts                      # pnpm repair:failed 受控速率批量失败重跑
    │   ├── verify-migration.ts                   # pnpm verify:migration 跨云双桶一致性校验
    ├── ARCHITECTURE.md                           # 本架构设计全书
    ├── README.md                                 # 1 分钟快速启动手册
    ├── RUNBOOK.md                                # 值班运维应急操作手册
    ├── CHANGELOG.md                              # v1.0.0 编码与架构基线日志
    ├── GO_LIVE_CHECKLIST.md                      # 生产环境上线 14 项必检卡点核查单
    └── package.json                              # 根 Workspace 脚本编排 (typecheck / sandbox:reset 等)

---

`@video/shared` 的根入口 `src/index.ts` 只导出浏览器安全的 `contracts` 与 `paths`。Node-only 的 `env`、`crypto`、`logger`、`telemetry` 通过 package exports 中的显式子路径导入，禁止从客户端组件引用。当前 `telemetry.ts` 只提供 W3C `traceparent` primitives；OTLP exporter 的初始化与关闭由 Web/Worker runtime 接入时实现和验收。

## 九、 全量环境变量清单与 Fail-Fast 校验字典（`packages/shared/src/env.ts`）

| 变量名                        | 必填 | 格式与校验规则                           | 核心用途与安全约束                                                                 |
| :---------------------------- | :--- | :--------------------------------------- | :--------------------------------------------------------------------------------- |
| `APP_ENV`                     | 是   | `development` / `staging` / `production` | 生产环境强制校验桶名含 `-prod` 且禁止连 `localhost`；非生产环境禁止连 `-prod` 桶。 |
| `DATABASE_POOL_URL`           | 是   | `postgresql://...`                       | PgBouncer 事务级连接池地址（主写库）。                                             |
| `DATABASE_READ_POOL_URL`      | 否   | `postgresql://...`                       | 只读副本连接池地址（未配置时自动回退使用 `DATABASE_POOL_URL`）。                   |
| `S3_REGION`                   | 是   | 字符串（如 `ap-southeast-1`）            | 对象存储区域标识。                                                                 |
| `S3_ENDPOINT`                 | 否   | `https://...`（本地沙盒可用 `http://`）  | 兼容腾讯云 COS 或本地 MinIO 端点；配置后强制启用虚拟主机风格。                     |
| `S3_ACCESS_KEY_ID`            | 条件 | 非空字符串                               | 与 `S3_SECRET_ACCESS_KEY` 成对提供；两者同时省略时由 AWS SDK 默认凭证链解析工作负载身份（如 IAM Role）。 |
| `S3_SECRET_ACCESS_KEY`        | 条件 | 非空字符串                               | 与 `S3_ACCESS_KEY_ID` 成对提供；两者同时省略时不得回退到占位静态密钥。                |
| `PRIVATE_REVIEW_BUCKET`       | 是   | 小写字母/数字/连字符                     | 私有审校与原始资产桶名称。                                                         |
| `PUBLIC_CDN_BUCKET`           | 是   | 小写字母/数字/连字符                     | 公开分发桶名称（严禁与私有桶同名）。                                               |
| `BACKUP_PRIVATE_BUCKET`       | 否   | 小写字母/数字/连字符                     | 异地灾备私有桶名称（开启灾备切换时必填）。                                         |
| `STORAGE_FAILOVER_MODE`       | 否   | `'true'` / `'false'`（默认 `'false'`）   | 一键切换读取异地灾备桶（内建主桶回退读兜底）。                                     |
| `PUBLIC_CDN_DOMAIN`           | 是   | `https://...`                            | 公开流分发 CDN 加速域名。                                                          |
| `PRIVATE_CDN_DOMAIN`          | 是   | `https://...`                            | 私有审校流分发 CDN 域名（支持目录级 Cookie/Token 鉴权）。                          |
| `MASTER_KEY_CURRENT_VERSION`  | 是   | `v1` / `v2` / `v3`                       | 当前签发新视频 ClearKey 使用的主密钥版本号；最多三个活动版本。                       |
| `MASTER_KEY_V1`               | 是   | 64 位十六进制字符串（32 字节）           | V1 主加密密钥（非开发环境禁止使用 `.env.example` 默认值）。                        |
| `MASTER_KEY_V2`               | 否   | 64 位十六进制字符串（32 字节）           | 密钥轮换密钥（若配置，必须与其他活动版本不同）。                                    |
| `MASTER_KEY_V3`               | 否   | 64 位十六进制字符串（32 字节）           | 第三个并行活动密钥版本；最多同时保留三个不同版本。                                   |
| `WORKER_WEBHOOK_SECRET`       | 是   | `>= 32` 位高熵随机字符串                 | 转码容器回调 `/api/worker/*` 与定时任务接口鉴权密钥。                              |
| `READ_ONLY_MODE`              | 否   | `'true'` / `'false'`（默认 `'false'`）   | 应急维护只读开关（开启后所有写接口返回 `503`，查询与播放 100% 正常）。             |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | 否   | `http(s)://...`                          | 预留的 OpenTelemetry OTLP/HTTP 追踪上报地址；Exporter 生命周期在 Web/Worker runtime 接入时验收。 |
| `OPS_WEBHOOK_URL`             | 否   | `https://...`                            | 可选企业微信 / 飞书运维周报与异常告警推送 Webhook。                                |
| `NEXT_PUBLIC_BUILD_SHA`       | 否   | Git Commit SHA                           | 构建期注入版本指纹，用于 `/api/system/health` 与 `X-App-Version` 更新提示。        |

### WP-03 共享运行时约束

- `S3_ACCESS_KEY_ID` 与 `S3_SECRET_ACCESS_KEY` 必须同时提供或同时省略。省略时对象存储适配器必须使用 AWS SDK 默认凭证提供链；环境解析不主动访问云端验证 IAM Role 或权限。生产环境不得依赖静态凭证作为唯一身份方案。
- `S3_ENDPOINT` 的 HTTP 仅允许本地开发沙盒使用；生产端点必须为 HTTPS。生产桶名必须包含 `-prod`，非生产环境不得连接生产桶。
- 环境解析必须显式调用，不得在模块导入时隐式读取并冻结 `process.env`；未知的进程级环境变量不影响解析。
- 密钥环最多同时加载三个不同的 32 字节密钥；当前签发版本必须存在。AES-256-GCM 信封采用 `vN:12-byte-IV-hex:16-byte-tag-hex:ciphertext-hex`，解密按信封版本路由，认证失败统一返回不泄露明文/密钥的错误。
- 对外 Asset DTO 包含必要的失败阶段 `failureStage`，但不包含数据库 Object Key、存储凭证、永久签名 URL、源文件 SHA-256、幂等键、内部失败原因或 metadata。`SAFE_ASSET_COLUMNS` 是数据库查询层的显式最小列投影。
- 对象路径必须由共享生成器构造，禁止将未校验用户输入直接拼接为对象 Key；PUBLIC、SOURCE、REVIEW、ARCHIVE、VISUAL 与 temp 前缀保持独立。
- safeLogger 在结构化日志输出前递归脱敏敏感字段、Bearer 凭证及签名 URL 查询参数。W3C traceparent helpers 只负责上下文校验/创建/子 Span 透传；具体服务的 OTLP exporter 生命周期与 instrumentation 在各运行时接入工作包完成。
- REST API 的稳定 DTO 与已定义的上传/QoE/Worker 消息契约集中于 `packages/shared`。各 Route Handler 的完整请求/响应 schema 必须与 WP-04 的具体接口实现同包验收，不允许为尚未实现的接口臆造业务字段。

## 十、 PostgreSQL 内核级触发器物理规范（`triggers.sql`）

    -- 1. 启用三元组模糊检索扩展
    CREATE EXTENSION IF NOT EXISTS pg_trgm;

    -- 2. 核心资产物理防删触发器 (锁定 media_assets 禁止任何 DELETE)
    CREATE OR REPLACE FUNCTION prevent_media_asset_delete()
    RETURNS TRIGGER AS $$
    BEGIN
      RAISE EXCEPTION 'SECURITY_VIOLATION: Physical deletion of media_assets (id=%) is strictly prohibited by system policy.', OLD.id;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_prevent_media_asset_delete ON media_assets;
    CREATE TRIGGER trg_prevent_media_asset_delete
      BEFORE DELETE ON media_assets
      FOR EACH ROW EXECUTE FUNCTION prevent_media_asset_delete();


---

## 十一、 双桶存储策略、白名单正则与生命周期规则（`setup-buckets.ts`）

### 1. 私有审校桶（`PRIVATE_REVIEW_BUCKET`）声明式策略

- **公共访问阻止（Public Access Block）**：`BlockPublicAcls: true`, `IgnorePublicAcls: true`, `BlockPublicPolicy: true`, `RestrictPublicBuckets: true`。
- **核心资产防误删 Bucket Policy**：
  - `Effect: "Deny"`，`Principal: "*"`，`Action: ["s3:DeleteObject", "s3:DeleteObjectVersion"]`
  - `Resource`: `arn:aws:s3:::${PRIVATE_REVIEW_BUCKET}/assets/*/raw/*`、`assets/*/enc/*`；不得对 `archive/*` 配置永久拒绝删除，因为 ARCHIVE 必须在 P1 发布成功且完整性校验通过后按规则清理。
- **生命周期规则（Lifecycle Rules）**：
  1. `abort-incomplete-multipart-24h`：全局前缀 `""`，未合并分片上传超过 **1 天（24h）** 自动执行 `AbortIncompleteMultipartUpload`；
  2. `cleanup-temp-prefix-24h`：前缀 `"temp/"`，对象创建超过 **1 天（24h）** 自动过期清理；
  3. `archive-cold-storage-tiering`：前缀 `"assets/"`，对象创建 **30 天**转入低频存储（`STANDARD_IA`），**90 天**转入深度归档（`GLACIER_IR`）。

### 2. 公开分发桶（`PUBLIC_CDN_BUCKET`）写入白名单正则

    ^assets\/[0-9a-f-]{36}\/pub\/(manifest\.mpd|master\.m3u8|poster\.(webp|jpg)|thumbnails\.vtt|sprites\/sprites_\d{3}\.jpg|subtitles\/[A-Za-z0-9_-]+\.vtt|(audio_[01]|av1_4k|av1_1080p|av1_720p|h264_720p)\/(init\.cmf[av]|media\.m3u8|seg_\d{5}\.m4s))$

## 十二、 全链路统一错误码字典与敏感日志脱敏规则（`logger.ts`）

| HTTP 状态码 | 内部错误码 (`code`)            | 触发场景与前端交互行为                                                             |
| :---------- | :----------------------------- | :--------------------------------------------------------------------------------- |
| `400`       | `INVALID_MEDIA_CONTAINER`      | 预检发现纯音频伪装、DRM 加密源或损坏容器，阻断上传并展示原因。                     |
| `400`       | `INVALID_CURSOR_FORMAT`        | 游标分页参数非法，提示列表参数异常并引导重置。                                     |
| `403`       | `TICKET_EXPIRED_OR_USED`       | 一次性 `Playback Ticket` 过期或已被重放核销，拒绝下发 ClearKey。                   |
| `409`       | `STATE_CONFLICT`               | 数据库行级原子条件更新未命中（如其他审校员已抢先发布），前端自动静默刷新最新状态。 |
| `413`       | `PAYLOAD_TOO_LARGE`            | 请求体超过字节硬上限（常规接口 `> 64KB`，合并接口 `> 2MB`）。                      |
| `429`       | `RATE_LIMIT_EXCEEDED`          | 触发分层滑动窗口限流，响应头携带精确 `Retry-After` 秒数，前端自动退避等待后重试。  |
| `503`       | `SYSTEM_READ_ONLY_MAINTENANCE` | 后端开启 `READ_ONLY_MODE=true`，友好提示“系统例行维护中，暂不支持新上传与发布”。   |

- **全局日志正则脱敏管道（`safeLogger`）**：所有 `stdout` / `stderr` 与 OpenTelemetry 属性落盘前自动掩码 `X-Amz-Signature`、`X-Amz-Security-Token`、`q-signature`、`token` 查询参数以及 `encryptedClearKey`、`clearKey`、`ticket`、`authorization`、`secret` 字段值。

---

## 十三、 云端最小权限 IAM 策略矩阵（`infra/iam-least-privilege.json`）

1. **API 网关运行角色（`EnterpriseVideoApiRole`）**：仅对私有桶 `assets/*` 放行 `s3:PutObject`、`s3:GetObject`、`s3:AbortMultipartUpload`、`s3:ListMultipartUploadParts`、`s3:HeadObject`；**严禁对公开桶 `${PUBLIC_CDN_BUCKET}` 执行任何写入操作，严禁执行 `s3:DeleteObject`**。
2. **转码与发布容器角色（`EnterpriseVideoWorkerRole`）**：对私有桶 `temp/*` 与 `assets/*` 放行读写；`s3:DeleteObject` 严格限定为 `assets/*/pub/*` 与 `temp/*`；对公开桶仅放行 `assets/*/pub/*` 的 `s3:PutObject`。

---

## 十四、 Next.js 安全响应头与严格 CSP 信任域白名单（`next.config.ts`）

- **全局安全响应头**：`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`、`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`，所有 `/api/*` 强制 `Cache-Control: no-store`。
- **严格 CSP 白名单指令**：`default-src 'self'`；`script-src 'self' 'unsafe-inline'`（禁 `unsafe-eval`）；`style-src 'self' 'unsafe-inline'`；`img-src 'self' data: blob: https://*.amazonaws.com https://*.myqcloud.com ${PUBLIC_CDN_DOMAIN} ${PRIVATE_CDN_DOMAIN}`；`media-src 'self' blob: https://*.amazonaws.com https://*.myqcloud.com ${PUBLIC_CDN_DOMAIN} ${PRIVATE_CDN_DOMAIN}`；`connect-src 'self' https://*.amazonaws.com https://*.myqcloud.com ${PUBLIC_CDN_DOMAIN} ${PRIVATE_CDN_DOMAIN}`；`worker-src 'self' blob:`；`frame-ancestors 'none'`。

---

## 十五、 本地沙盒四件套与 PgBouncer 事务连接池参数字典

- **Docker Compose 本地四件套（`infra/docker-compose.yml`）**：PostgreSQL 16（`5432`，自动挂载 `triggers.sql`）、PgBouncer 1.23+（`6432`）、MinIO（API `9000` / 控制台 `9001`）、Jaeger All-in-One（OTLP HTTP `4318` / UI `16686`）。
- **PgBouncer 核心参数（`infra/pgbouncer.ini`）**：`pool_mode = transaction`、`max_client_conn = 2000`、`default_pool_size = 40`、`reserve_pool_size = 10`、`server_idle_timeout = 60`、`ignore_startup_parameters = extra_float_digits`。

## 十六、 容器间异步消息体契约与 W3C ClearKey 密钥协商协议

### 1. Outbox 与 Serverless 容器间事件载荷（Payload Schema）

- **`START_MASTER`**：`{ "assetId": "uuid", "jobId": "uuid", "rawKey": "assets/{id}/raw/source.{ext}", "rawExtension": ".mp4", "rawFileSize": 1073741824 }`
- **`START_CHUNK`**（扇出限流 固定并发 15）：`{ "assetId": "uuid", "jobId": "uuid", "chunkIndex": 0, "totalChunks": 12, "chunkKey": "temp/{id}/chunks/raw_000.mp4", "chunkStartSec": 0, "targetSpecs": ["av1_4k", "av1_1080p", "av1_720p", "h264_720p"], "fpsFilter": "fps=30", "videoFilterPrefix": "yadif=0:-1:0,scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1" }`
- **`START_PACKAGER`**：`{ "assetId": "uuid", "jobId": "uuid", "totalChunks": 12, "durationSec": 1420, "audioTracks": [{ "index": 0, "lang": "zho", "key": "temp/{id}/audio_0.m4a" }], "targetSpecs": ["av1_4k", "av1_1080p", "av1_720p", "h264_720p"], "encryptedClearKey": "v1:iv:tag:cipher" }`
- **`START_PUBLISHER`**：`{ "assetId": "uuid", "expectedFileCount": 348 }`

### 2. W3C EME `org.w3.clearkey` 密钥协商协议（`/api/drm/clearkey`）

- **请求体**：`{ "ticketId": "uuid", "kids": ["base64url_encoded_16byte_kid"], "type": "temporary" }`
- **响应 JWK Set**：原子核销一次性票据后返回 `{ "keys": [{ "kty": "oct", "alg": "A128CTR", "k": "base64url_key", "kid": "base64url_kid" }], "type": "temporary" }`

---

## 十七、 首期 AWS 与二期腾讯云 1:1 跨云基础设施映射表

| 架构组件             | 首期生产环境（AWS 云底座）                                  | 二期平滑迁移（腾讯云底座）                                  | 跨云零改代码保障机制                                                       |
| :------------------- | :---------------------------------------------------------- | :---------------------------------------------------------- | :------------------------------------------------------------------------- |
| **Web & API 托管**   | AWS ECS Fargate / App Runner (Standalone)                   | 腾讯云 TKE / 云托管 CloudBase Run                           | 标准 Docker 镜像，监听 `PORT=3000` 与 `/api/health/ping` 探针。            |
| **分布式转码容器**   | AWS Lambda（10GB `/tmp`）+ ECS Fargate（`>=20GB` Packager） | 腾讯云 SCF 云函数 + TKE Serverless Pod（`>=20GB` Packager） | Multi-Arch 镜像（ARM64 优先），统一读取环境变量与 Webhook 回调。           |
| **关系型数据库**     | AWS RDS for PostgreSQL 16（Multi-AZ + 7天 PITR）            | 腾讯云 CynosDB / PostgreSQL 16（多可用区 + 7天回档）        | 标准 PostgreSQL 16 内核触发器与声明式季度分区。                            |
| **事务级连接池**     | 独立部署 PgBouncer 容器 / RDS Proxy                         | 独立部署 PgBouncer 容器                                     | 应用侧统一连接 `DATABASE_POOL_URL`，配置 `max: 1, prepare: false`。        |
| **对象存储双桶**     | AWS S3（私有审校桶 + 公开分发桶 + 跨区域 CRR）              | 腾讯云 COS（私有桶 + 公开桶 + 跨地域复制）                  | 标准 `@aws-sdk/client-s3` 虚拟主机风格（腾讯云设置 `S3_ENDPOINT`）。       |
| **内网零流量费通道** | AWS VPC S3 Gateway Endpoint                                 | 腾讯云 VPC COS 内网域名（`cos-internal`）                   | 转码容器与存储同地域部署，内网传输流量费为 `0 元`。                        |
| **CDN 分发与鉴权**   | Amazon CloudFront（公开桶直连 + 私有桶 Signed Cookies）     | 腾讯云 EdgeOne / CDN（公开桶直连 + 私有桶 Type-D 路径鉴权） | 应用层 `play-session` 接口按配置签发对应 CDN 临时凭证，播放器无感。        |
| **定时巡检调度器**   | AWS EventBridge Scheduler（2分钟 & 每日凌晨触发）           | 腾讯云 SCF 定时触发器 / 云监控定时任务                      | 携带 `Authorization: Bearer ${WORKER_WEBHOOK_SECRET}` 调用 `/api/cron/*`。 |

---

## 十八、 运维应急 SOP（`RUNBOOK.md`）与上线准入核查单（`GO_LIVE_CHECKLIST.md`）

### 1. 值班运维五大标准应急操作手册（`RUNBOOK.md`）

1. **应急切换全站只读维护模式**：设 `READ_ONLY_MODE='true'` 并滚动重启 API，拒绝写操作（`503`），查询与播放 100% 正常。
2. **批量恢复异常失败任务**：执行 `pnpm repair:failed --since 6h`（每秒 2 个平滑限流）。
3. **无停机密钥环轮换（最多三个活动版本）**：按需新增 `MASTER_KEY_V2` / `MASTER_KEY_V3` 并更新 `MASTER_KEY_CURRENT_VERSION`；新资产使用当前版本，旧资产按密文 `vN:` 前缀继续解密。
4. **单切片时间点快速排查换算**：已知 `seg_00150.m4s`，对应视频物理时间点为 `(150 - 1) × 5 = 745 秒（12 分 25 秒）`。
5. **开启异地灾备存储桶读取**：设 `STORAGE_FAILOVER_MODE='true'` 并配置 `BACKUP_PRIVATE_BUCKET`，读链路切至灾备桶并内建主桶回退兜底。

### 2. 生产环境上线准入 14 项必检卡点核查单（`GO_LIVE_CHECKLIST.md`）

- [ ] 1. `APP_ENV=production` 已配置，且 `pnpm preflight` 全部绿灯通过（无默认密钥残留）。
- [ ] 2. `MASTER_KEY_V1` 与 `WORKER_WEBHOOK_SECRET` 为高熵随机生成且已安全备份。
- [ ] 3. 生产 PostgreSQL 已开启 Multi-AZ 多可用区高可用与 `>= 7 天` PITR 连续时间点恢复。
- [ ] 4. PgBouncer 已锁定 `pool_mode = transaction` 且默认 `statement_timeout = 15s`。
- [ ] 5. 数据库内核触发器 `trg_prevent_media_asset_delete` 已验证生效。
- [ ] 6. 私有桶已开启 `BlockPublicAccess` 全部 4 项阻止开关、AES-256 默认静态加密、版本控制与跨区域复制（CRR）。
- [ ] 7. 私有桶 Bucket Policy 已物理 `Deny` 对 `assets/*/raw/*`、`assets/*/enc/*` 的 `DeleteObject` 操作。
- [ ] 8. 私有桶生命周期已生效（24h 清理 `temp/` 与未合并碎片、30 天转低频、90 天转归档）。
- [ ] 9. 公开桶仅配置白名单后缀写入策略，且严禁存在任何 `.mp4` 完整文件。
- [ ] 10. 转码容器所在 VPC 已配置 S3/COS 内网 Endpoint，确认无公网 NAT 流量费用。
- [ ] 11. 存活探针已绑定 `/api/health/ping`（而非 `/api/system/health`）。
- [ ] 12. 定时触发器已配置 `/api/cron/sweeper`（每 2 分钟）。
- [ ] 13. 云账号已挂载 `infra/iam-least-privilege.json` 最小权限角色（API 角色禁止写公开桶）。
- [ ] 14. 生产预发环境已完整跑通一遍 `pnpm test:e2e` 20 秒全链路冒烟测试。

---

## 十九、 前端极致用户交互体验（UX）与防呆设计全量细节

### 1. 上传与排队交互体验（Upload & Queue UX）

- **首屏浏览器内核自检横幅**：页面挂载时 1ms 检测 `Worker`、`crypto.subtle`、`navigator.locks`、`MediaSource` 或原生 HLS 支持；检测到旧版浏览器内核（IE11 / 兼容模式 / Chrome < 80）时在顶部浮现温和升级引导横幅，提前拦截无效操作。
- **按钮防抖锁定与全局误拖拽拦截**：点击上传按钮瞬间锁定防抖（Debounce）；根布局拦截 `window` 级 `dragover` / `drop` 默认导航事件，防止拖拽文件落在投放区外导致浏览器直接离开当前网页；活跃上传期间挂载 `beforeunload` 二次确认拦截，防止误关标签页。
- **批量排队吸顶汇总条（Batch Queue Summary Bar）**：当拖入多个文件（`queue.length > 1`）进入有序排队时，顶部自动浮现轻量吸顶汇总条，聚合展示 **`已完成数 / 总任务数`**、**全队列剩余体积预计总耗时（ETA）**，并提供**“清空未开始队列”**快捷按钮（不影响当前正在传输的视频）。
- **跨标签页进度同步与刷新断点横幅**：利用 `BroadcastChannel` 每 2 秒节流广播一次实时网速（`MB/s`）与百分比，同一浏览器多开标签页也能同步看到跳动进度；页面刷新后若 `IndexedDB` 存在 24 小时内的未完成断点，顶部展示“检测到未完成上传断点，重新选择原文件即可秒级续传”温和引导横幅。
- **极端网络与硬件异常中文语义化提示**：
  - 切换至蜂窝数据（`cellular`）且剩余待传体积 **`> 500MB`** 时自动暂停并弹窗确认防烧流量；
  - 连续 2 片超时自动探测 `/api/health/ping`，识别企业 VPN“假在线”并提示检查内网代理；
  - 捕获外接 U 盘 / 移动硬盘 / NAS 拔出导致的 `NotReadableError`，转化为明确的中文存储设备重连提示；
  - 弱网超时自动触发单次降块重开纯净会话（`32MB -> 16MB` 或 `16MB -> 8MB`，最多 1 次），降块后仍超时则进入优雅暂停态等待人工恢复。
- **跨设备手机扫码接力交互（Mobile Handoff UX）**：PC 端点击“手机扫码传片”弹出 5 分钟有效二维码，手机扫码页 `/mobile-upload` 内置 **iPhone 相册防压缩图解引导（提示点击底部「选项」并勾选「当前」原片直传）**；手机开始传片后 PC 端自动优雅关闭二维码弹窗并刷新列表。

### 2. 审校主工作台列表与通知体验（Workspace List & Feedback UX）

- **状态实时数字角标与防抖竞态搜索**：状态筛选 Tab 旁实时显示聚合数字角标（如 `待审校 (12)`、`异常 (1)`）；搜索框配置 **`300ms` 输入防抖 + `TanStack Query` `AbortSignal` 自动取消过期在途请求**，彻底消除快速打字时旧搜索结果覆盖新结果的闪烁错乱。
- **上下文感知空状态引导（Empty State UX）**：
  - 若列表为空且当前带有搜索词或状态过滤，展示“未找到匹配《xxx》的筛选结果”并附带醒目的**“一键清除所有筛选条件”**按钮；
  - 若全局没有任何视频，展示带图标的**“上传第一个企业视频”**快捷引导卡片。
- **原地局部更新防滚动丢失（Scroll Preservation）**：当用户往下翻页加载了多屏数据，点击“确认发布”、“重跑转码”或收到 SSE 状态变更推送时，通过 `setQueriesData` **在内存中精准原地更新单条记录**，绝不重置已加载的多页游标列表，保持页面滚动位置纹丝不动。
- **上下文感知智能反馈与桌面通知**：
  - 后台转码完成进入 `REVIEW_READY` 时，若当前标签页处于后台隐藏状态（`document.hidden === true`），自动触发浏览器原生 **Notification 桌面通知**（点击通知直接聚焦当前审校标签页）；
  - 若检测到接口响应头 `X-App-Version` 与当前前端构建版本不一致，顶部展示温和的“发现新版本，点击刷新体验”提示条，绝不强行刷新打断正在进行的播放或上传。
- **排障诊断三元组复制与多协议一键复制**：
  - 所有 `FAILED` 或报错卡片底部内置**“一键复制排障诊断码（`Asset ID` + `Client Request ID` + `Trace ID`）”**快捷按钮，方便运营一键发给研发人员秒级定位火焰图；
  - 审校就绪/已发布卡片提供**多协议一键复制菜单**（受控审校直链 / 公开 CDN HLS `.m3u8` / DASH `.mpd` / 双封面直链 / 带 RFC 5987 文件名的完整轨道资源短效下载链接）。
- **跨时区零水合报错时间组件（`<ClientDateTime />`）**：服务端渲染骨架占位，客户端挂载后按用户本地浏览器时区统一格式化为 `YYYY-MM-DD HH:mm:ss`（悬停 `title` 显示具体时区如 `UTC+8`），消除跨国团队时间误解与 React 水合警告。

### 3. 列表卡片与加密流媒体播放器极致体验（Card & Player UX）

- **竖屏展框防裁切与固定骨架防裂图**：
  - 卡片封面锁定 `aspect-video`（`16:9`）固定容器防布局偏移（CLS）；针对手机竖拍视频（`height > width`），自动渲染**底层高斯模糊铺满背景 + 顶层完整居中主画面**的双层展框效果，100% 防止人物头顶被裁切；
  - 封面图绑定 `onError` 状态钩子，加载失败时优雅降级为胶片图标深色占位框，杜绝难看的浏览器裂图图标。
- **零流量鼠标悬停分页雪碧图扫片（Sprite Scrubbing）**：
  - 鼠标在视频卡片上左右移动时，按水平百分比实时计算对应秒数（`targetSec`）、全局帧号（每 5 秒一帧）、所属分页雪碧图（每 400 帧一页 `sprites_001.jpg` ~ `sprites_N.jpg`）及 `20×20` 网格 `background-position` 坐标，无需加载任何视频流即可丝滑预览全片画面，并在角落同步浮现当前时间码气泡。
- **半屏分屏响应式控制栏（`@container` Adaptive Controls）**：
  - 播放器容器启用 CSS Container Queries（`@container`），当用户在宽屏显示器上把浏览器拖成窄半屏（宽度 `< 520px`）审校时，控制栏自动折叠次要按钮（如画中画、倍速文字标签），保留播放/暂停、进度条、音量与全屏核心按钮，防止按钮重叠换行遮挡画面。
- **键盘快捷键、全屏层级隔离与关窗瞬时静音**：
  - 打开播放弹窗自动无障碍聚焦 `<video>` 元素（支持空格播放/暂停、左右方向键快退/快进 5 秒、上下方向键调节音量、M 键静音、F 键全屏），防止按空格误触发外层页面向下滚动；
  - **全屏 `Esc` 层级隔离**：在 `onEscapeKeyDown` 中判断若当前处于全屏状态（`document.fullscreenElement !== null`），按 `Esc` 键**仅退出全屏回归弹窗小窗**，绝不误关外层审校弹窗；
  - **关窗毫秒级同步静音切断**：触发弹窗关闭的第一毫秒同步执行 `videoEl.pause(); videoEl.muted = true;`，再异步销毁解码器实例，彻底消除弹窗关闭动画期间声音拖尾的尴尬。
- **播放记忆、刻度标尺、倍速保真与硬件媒体键**：
  - **本地断点记忆与长视频刻度标尺**：利用 `localStorage` 自动记忆观看进度（最多保留最近 50 条，播完 `95%` 自动清除断点）；超过 **30 分钟**的长视频在进度条上自动生成每 **15 分钟**等分刻度标尺，方便快速定位章节；
  - **新片倍速归位与音调保真**：每次打开新视频强制重置为 `1.0x` 正常倍速，切换 `1.25x / 1.5x / 2.0x` 时锁定 `preservesPitch = true` 保证人声不变调；
  - **原生 `MediaSession API` 集成**：同步注册锁屏封面、视频标题及蓝牙耳机/键盘物理媒体键（播放、暂停、快进 10s、快退 10s）。
- **跨端全屏、画中画缓冲保护与省电防过热**：
  - 兼容 PC / Android / iOS 全屏（iOS 自动降级调用 `videoEl.webkitEnterFullscreen()`）；
  - 激活画中画（PiP）悬浮小窗时保持满血 `15s` 缓冲；非画中画模式下切出当前浏览器标签页（`visibilitychange`）时自动将缓冲目标降至 `4s` 省流，离开超过 **30 秒**自动执行温和省电暂停，防笔记本风扇狂转与手机发烫；
  - 监听 `window` `online` 事件主动调用 `player.retryStreaming()`，切换 Wi-Fi 后秒级恢复播放；大跨度拖拽进度条（Seek `> 60s`）主动触发缓存淘汰防止长视频浏览器内存膨胀；
  - **智能起播降级与手动锁画质**：4 秒首帧超时或捕获 AV1 硬件解码谎报异常（`MEDIA_ERR_DECODE`）时自动锁死降级为 `720p H.264` 轨道秒开；支持用户手动锁定清晰度（关闭 ABR 自动切换）；手机端开启 `restrictToScreenSize` 省流量封顶；极弱网（`< 300kbps`）支持自动降级为 `128kbps` 纯音频不断流保底模式。

---

## 二十、 系统工程纵深防御与长效演进附录

### 1. 前端与移动端容错补充（Mobile & Low-Memory Resilience）

- **手机扫码页页面失活与锁屏防丢（Mobile Page Lifecycle Guard）**：
  - 手机端 `/mobile-upload` 扫码传片期间，用户常因切回微信回复消息或屏幕自动熄屏导致上传短暂挂起；页面挂载 `pageshow` 与 `visibilitychange` 恢复监听，回到前台立即触发 Uppy 断点心跳校验与自动续传，并在上传中提示“请保持当前页面开启以获得最高直传速度”。
- **播放列表切换与组件卸载异步竞态锁（Async Player Lifecycle Mutex）**：
  - 当用户在审校列表快速连续点开、关闭或切换不同视频时，通过递增的 `mountGenerationRef` 代际令牌锁住异步初始化流程（`play-session` 请求与 `player.load()`）；若请求返回时弹窗已关闭或已切换至新视频，旧协程立即静默丢弃并销毁残余实例，100% 杜绝“幽灵后台音轨串音”与内存泄漏。

### 2. 存储与账单防爆熔断机制（Storage & Cost Circuit Breaker）

- **单日上传总额度软熔断与水位告警（Daily Ingestion Quota Guard）**：
  - 为防止企业内部脚本误循环调用或测试账号异常灌入海量垃圾大文件引发云存储账单激增，在 `/api/uploads/init` 入口基于 `dbRead` 统计近 24 小时全平台新增原始字节总量（内置 60 秒内存缓存）；一旦突破预设阈值（默认 `DAILY_INGEST_LIMIT_GB = 2000`，即单日 2TB），自动拒绝新上传初始化并返回 `503` 提示管理员扩容，同时通过 `OPS_WEBHOOK_URL` 推送紧急告警。
- **S3/COS 客户端严格连接与读取超时预算（Timeout Budget & Retry Cap）**：
  - 所有服务端 `@aws-sdk/client-s3` 实例强制配置底层 HTTP Socket 超时预算（`connectionTimeout: 3000ms`、`socketTimeout: 10000ms`、`maxAttempts: 3`），防止云存储个别节点网络黑洞拖死 Serverless API 实例直至网关 `504` 超时。

### 3. 密码学密钥环演进与跨云迁移双写灰度规范（Crypto & Migration Lifecycle）

- **多版本密钥环信封格式与退休清理规程**：
  - 密文统一采用自描述格式 **`v{version}:{12字节随机IV_hex}:{16字节GCM_AuthTag_hex}:{密文_hex}`**；后端解析密文前缀自动路由至对应 `MASTER_KEY_V{version}` 解密，支持最多同时活跃 3 个历史版本实现零停机平滑轮换；只有确认某旧版本不再有任何活跃资产引用后方可从环境变量安全下线。
- **AWS S3 至腾讯云 COS 跨云迁移双阶段切换 SOP**：
  1. **存量同步与验真阶段**：保持读写仍在 AWS S3，使用 `rclone` 或腾讯云 COSCMD 同步存量双桶数据，运行 `pnpm verify:migration` 核对全量对象数与字节大小 100% 一致；
  2. **双桶回退灰度切换阶段**：将 `S3_ENDPOINT` 指向腾讯云 COS，同时开启 `MIGRATION_FALLBACK_AWS_READ=true`——所有新上传与新转码全部落盘腾讯云 COS，若极少数同步延迟的冷门历史切片在 COS 暂未命中（`NoSuchKey`），后端自动静默回退从原 AWS S3 读取，实现真正业务零感知、零中断的跨云平滑割接。

### 4. 灾难恢复与数据库备份自动化演练（DR & Backup Drill）

- **每日逻辑冷备与每周自动化恢复验真**：
  - 除云数据库自带的 Multi-AZ 与 7 天 PITR 连续日志归档外，每日凌晨由定时任务执行压缩逻辑备份（`pg_dump -Fc`）上传至异地独立备份桶；每周日在 CI/CD 流水线中自动拉起临时 PostgreSQL 沙盒容器执行一次全量 `pg_restore` 还原并校验核心表行数与触发器完整性，确保备份文件 100% 真实可用而非“假备份”。

---

## 二十一、可观测性协议、合规保留矩阵、供应链安全与性能 SLO 基准

### 1. 跨异步边界全链路追踪协议（OpenTelemetry `OTLP/HTTP`）

为解决分布式转码（API -> Outbox -> Master -> 几十个 Chunk -> Packager -> Publisher）异步跨容器调用的排障难题，全栈统一接入轻量化 `@opentelemetry/sdk-node`（通过 `OTLP/HTTP` 导出至本地 Jaeger 或云端 APM）：

- **W3C `traceparent` 上下文透传**：
  1. API 层接收请求时自动生成或继承 `traceId`，在写入 `transcode_jobs.trace_parent` 与 `outbox_events.trace_parent` 时持久化当前 Span 上下文；
  2. `Sweeper` 或异步触发器唤起转码容器时，将 `trace_parent` 注入环境变量 `TRACEPARENT`；
  3. 各转码容器启动时解析 `TRACEPARENT` 作为父级 Context 创建子 Span（`master.probe`、`chunk.encode.{index}`、`packager.cmaf`、`publisher.sync`），使整部视频从上传到发布在监控面板中呈现为**一张完整连贯的端到端火焰图**。
- **结构化 JSON 日志标准字段**：所有服务日志统一输出单行 JSON，强制包含 `timestamp`、`level`、`service`、`env`、`traceId`、`assetId`、`jobId`、`durationMs`、`message`，经 `safeLogger` 正则脱敏后落盘。

### 2. 数据保留、隐私脱敏与生命周期治理矩阵

| 数据类别                    | 存储位置                 | 保留期限         | 清理 / 治理策略                                        | 隐私与安全要求                                                |
| :-------------------------- | :----------------------- | :--------------- | :----------------------------------------------------- | :------------------------------------------------------------ |
| **原始素材 (`raw/`)** | 私有处理存储 | 按资产源资源保留策略 | 不因发布成功或 ARCHIVE 清理而连带删除 | 用户上传原件；仅受控私有访问。 |
| **Review 审校资源 (`enc/` 及 Review 映射)** | 私有处理存储 | 发布成功后继续保留 | P0/P1 失败不得误删；发布成功后 Review 物理对象与映射仍保留 | P0 流使用 ClearKey `cbcs` 加密，仅受控预览。 |
| **独立完整轨道 (`archive/`)** | 私有处理存储 | 阶段性保留 | P0/P1 未成功前保留；P1 发布成功且全部 Public 资源校验通过后，清理本 Asset 的 Archive 对象及物理映射 | 视频、音频和规范化字幕轨道独立归档；严禁进入 CDN。 |
| **未发布视觉资源 (`VISUAL`)** | 私有处理存储 | 按视觉资源阶段规则 | 独立任务状态和映射；按对应阶段清理规则处理 | poster、thumbnails VTT、sprites 等资产级私有视觉资源。 |
| **正式发布资源 (`PUBLIC`)** | CDN 专用私有源站桶 | 正式发布后持续提供 | Object Key 不可覆盖；CDN 为唯一公开入口 | 仅白名单媒体、字幕、清单及视觉资源；不含 SOURCE/ARCHIVE。 |
| **发布暂存目录 (`pub/`)** | 私有处理存储 | 发布执行期间 | 发布失败立即清理；重试前再次整目录清理；发布成功后清理暂存副本 | 只属于当前 Asset。 |
| **中间分片 (`temp/`)** | 私有处理存储 | 最长 24 小时（临时产物策略） | 对象存储 Lifecycle 与 Sweeper 幂等补偿清理 | 分片和中间产物与恢复所需持久化元数据分离。 |
| **一次性播放票据**          | `playback_tickets`       | **30 秒**        | 核销瞬间 `DELETE ... RETURNING` 物理销毁，过期自动清理 | 阅后即焚，彻底杜绝 ClearKey 密钥接口重放攻击。                |
| **手机扫码投递令牌**        | `mobile_handoff_tickets` | **5 分钟**       | 认领后标记 `CLAIMED`，过期自动失效                     | 最小权限隔离，无权查看列表与审校，预留操作人绑定。            |
| **Outbox 完结事件**         | `outbox_history_archive` | **永久归档**     | 超过 7 天的已完结事件由 Sweeper 自动转存归档表         | 保持热表 `outbox_events` 轻量毫秒级扫描性能。                 |

### 3. 软件供应链与开源许可证合规白名单（CI 强卡点）

为确保企业商业部署零知识产权传染风险与零高危漏洞，GitHub Actions CI 流水线强制执行以下门禁：

- **开源协议白名单**：使用 `license-checker` 扫描全量生产依赖（`--production`），**仅放行 `MIT`、`Apache-2.0`、`BSD-2-Clause`、`BSD-3-Clause`、`ISC`、`0BSD`、`CC0-1.0`、`Unlicense`**；一旦引入任何 `GPL`、`AGPL`、`LGPL`（静态链接）或 `SSPL` 传染性协议依赖，CI 立即阻断合并。
- **依赖漏洞与镜像扫描**：执行 `pnpm audit --audit-level=high` 拦截高危 NPM 依赖；构建 Multi-Arch Docker 镜像后运行 `Trivy` 扫描操作系统层 `CRITICAL` 级 CVE 漏洞；静态下载 `FFmpeg` 与 `Shaka Packager` 强制核对硬编码 `SHA-256` 摘要。

### 4. 首期上线量化性能与稳定性 SLO 基准（验收标尺）

| 性能 / 可靠性指标 | 目标 | 验收依据 |
|---|---|---|
| API 核心接口 P99 | `<150ms`（探针 `<5ms`） | 真实部署负载、PgBouncer 与数据库查询压测；保留既有目标，不以静态架构描述替代测量。 |
| 首帧起播时间（TTFF） | `<1.2s` | 真实网络、终端设备、播放器端到端测试；超过 4 秒仍未成功则降级至 720p H.264。5 秒切片、Fragment/Segment 1:1 或独立分片标签均不构成达标充分保证。 |
| P0 审校流交付耗时（90 分钟 1080p） | `<3 分钟` | 使用真实素材和实际部署资源进行端到端压测，记录探测、切分、编码、合并、封装、上传各阶段耗时。 |
| ABR 清晰度切换 | 零音画卡顿、零黑屏 | 真实播放器/设备矩阵测试，验证轨道兼容、视频随机访问点、音频连续性和时间轴稳定。 |
| 核心资产数据持久性 | 目标 `99.999999999%` | 以存储平台能力、备份恢复演练、访问控制和灾备验证为依据，不以单一触发器或 Bucket Policy 宣称绝对保证。 |

旧性能测算表中的编码器 preset、固定分片时长、固定并发数、耗时与成本数字均降级为历史估算，不构成性能承诺或验收依据。

## 二十二、存储桶 CORS 规则、前端 DTO 精确字段与资源算力基线

### 1. 对象存储双桶精确 CORS 跨域配置规范（`setup-buckets.ts`）

浏览器端 Uppy 直传分片与 Shaka Player 跨域拉取切片高度依赖存储桶层面的精确 CORS 响应头，初始化脚本必须幂等写入以下规则：

- **私有审校桶（`PRIVATE_REVIEW_BUCKET`）CORS 规则**：
  - `AllowedOrigins`: `[${APP_ORIGIN}]`（严格限定为企业工作台主域名，禁止 `*`）；
  - `AllowedMethods`: `["PUT", "GET", "HEAD"]`；
  - `AllowedHeaders`: `["*"]`；
  - **`ExposeHeaders`: `["ETag", "x-amz-request-id"]`**（**生死关键**：必须显式暴露 `ETag` 响应头，否则浏览器安全沙盒会屏蔽 `ETag`，导致 Uppy 无法收集分片校验和并触发 `/api/uploads/complete` 合并失败！）；
  - `MaxAgeSeconds`: `86400`（24 小时预检缓存）。
- **公开分发桶（`PUBLIC_CDN_BUCKET`）CORS 规则**：
  - `AllowedOrigins`: `["*"]`（供全网任意终端与第三方页面流畅加载公开视频流与雪碧图）；
  - `AllowedMethods`: `["GET", "HEAD"]`；
  - `AllowedHeaders`: `["Range", "Origin", "Accept"]`；
  - `ExposeHeaders`: `["Content-Length", "Content-Range", "ETag"]`；
  - `MaxAgeSeconds`: `86400`。

### 2. 前端列表 `AssetDTO` 与媒体资源 DTO

`GET /api/assets` 的 AssetDTO 由安全列投影和逻辑资源映射构建，不包含 `encryptedClearKey`、对象存储凭证或永久签名 URL。DTO 至少表达：

- 资产基础标识、状态、原始文件信息、媒体规格、处理进度、失败阶段及时间戳；
- `source`：当前访问场景允许返回的 SOURCE 资源；
- `videoTracks[]`、`audioTracks[]`：独立完整轨道及其当前访问场景对应的资源映射；
- `subtitleTracks[]`：每份字幕独立的 `subtitleId`、语言（缺失为未知）、用户指定默认标记、轨道顺序、处理/校验状态及资源 DTO；
- `mpd`、`m3u8`：播放清单逻辑资源；
- `posterWebp`、`posterJpg`、`thumbnailsVtt`、`sprites[]`：视觉资源。

资源 DTO 只包含当前访问场景选中的物理映射及后端动态生成的 URL。数据库只持久化 Object Key，不持久化签名 URL。审校、Source 和 Archive 私有资源按需签发短效 URL；正式发布资源使用 CDN URL。字幕元数据和字幕文件资源记录分离，通过 `subtitleId` 关联。

雪碧图 VTT 的相对路径必须以 `sprites/` 为前缀；发布复制保持 Review 与 Public 的相对目录、文件名和 VTT 内容一致。

### 3. Serverless 分布式转码容器初始资源参考档位

| 容器角色 | 初始参考 CPU | 初始参考内存 | 初始参考临时磁盘 | 说明 |
|---|---:|---:|---:|---|
| Master | 2 vCPU | 4GB | 10GB | 探测、规划、切分、任务调度及视觉资源任务编排。 |
| Chunk | 8 vCPU | 16GB | 10GB | 单个编码分片/轨道处理任务。 |
| Packager | 4 vCPU | 8GB | 30GB（至少 20GB） | 完整轨道合并及 P0/P1 CMAF 封装。 |
| Publisher | 2 vCPU | 4GB | 512MB | 资源复制和发布完整性校验。 |

以上仅为初始部署参考档位和容量规划基线，不是固定任务配额。并发由实时资源和任务复杂度动态调度；资源不足时排队等待，不得降低输出质量或自行修改编码配置。超时按分辨率、帧率、分片时长和复杂度配置，最多三次执行（首次加两次重试）。

### 4. 完整轨道归档与资源生命周期

完整音视频轨道分别存储，不生成 `av1_master.mp4` 或 `h264_compat.mp4` 混流归档。归档资源使用 `TrackArtifact` 与 `Storage Mapping` 表达，记录轨道 ID、类型、编码规格、分片来源、合并状态、Object Key、大小、SHA-256 和校验状态。

P0/P1 未成功前必须保留 Archive；发布失败时 Review、Source、Archive 的资源及映射不变。Archive 下载入口仅在 Archive 保留阶段可用。只有 P1 全部正式发布资源（包括媒体、播放清单、字幕、双封面、雪碧图和 VTT）写入 CDN 专用私有源站桶、引用关系及完整性校验全部通过、Public 映射建立且 Asset 状态成功更新为 `PUBLISHED` 后，才清理该 Asset 的 Archive 对象及对应物理映射。清理不得连带删除 SOURCE、REVIEW 或 VISUAL 资源。

## 二十三、历史工程细节与现行规则索引

本章仅保留仍然有效且不与正文冲突的工程细节。历史补遗不构成独立于正文的第二套规范；如有冲突，以第一至二十二章及第二十四、二十五章为准。已废止的固定编码参数、时间戳命令、旧切分值、旧归档形式和固定并发值不再作为现行要求。

### 1. 仍然有效的上传与前端交互细节

- Uppy 使用 Web Worker 完成文件预检和指纹计算；跨标签页使用 Web Locks；分片上传支持断点续传、弱网退避、单次降块熔断和 Single-Flight 批量签名。
- 移动端蜂窝网络提示不得阻断现场上传；通过非阻断状态提示展示流量消耗。
- 上传分片读取遇到外接设备 `NotReadableError` 时提供明确中文恢复提示，不丢弃已成功上传分片。
- 播放器关闭时立即暂停并静音；新视频播放速率恢复 `1.0x`；支持 Media Session、PiP、手动锁定清晰度和按设备能力适配。

### 2. 仍然有效的工程与运维细节

- 数据库结构变更遵循 Expand & Contract；Drizzle schema 与 migrations 保持一致，并通过 `drizzle-kit check` 检查迁移漂移。
- API、Outbox、Master、Chunk、Packager、Publisher 之间透传 W3C `traceparent`；结构化日志不得记录密钥、完整签名 URL 或其他敏感凭证。
- 容器以非特权用户运行，固定并记录 FFmpeg、SVT-AV1、libx264 和 Shaka Packager 的实际版本及构建信息；依赖完整性和容器漏洞纳入 CI。
- 数据库事务中不得执行外部 HTTP/对象存储操作；对象存储副作用通过事务外工作流和 Outbox 驱动。

### 3. 现行规则索引

| 主题 | 现行规范位置 |
|---|---|
| 产品边界、状态机、资源用途 | 第一至二章 |
| 媒体探测、时间轴、音视频标准化 | 第三章模块二 |
| 编码规格、码率、分布式切分、Fast-Path | 第三章模块二 |
| CMAF、HLS/DASH、TTFF、ABR | 第三章模块二及第二十一章 |
| Source/Review/Archive/Visual/Public 生命周期 | 第一章、第三章模块三、第二十一章 |
| Data Analytics Module | 第二十四章 |
| 字幕功能 | 第二十五章 |

### 4. 历史性能估算的处理

此前基于旧编码器预设、固定 CRF、固定分片长度、固定并发和固定容器配额形成的耗时、成本及压缩率表，均为历史估算，不构成现行性能承诺。P0 90 分钟 1080p `<3 分钟` 目标继续保留，但必须通过真实素材和实际部署资源的端到端压测验证。

## 二十四、Data Analytics Module（独立媒体质量分析模块）

### 1. 模块边界与职责

Data Analytics Module 是独立于视频业务处理、审校和发布流程的媒体质量分析模块。其职责是基于真实视频技术数据执行分析，形成质量趋势、问题观察和编码配置优化建议；不负责视频转码、媒体资源生成、业务验收或发布决策。

黑屏、绿屏、花屏、冻结帧等视觉质量检测，以及 VMAF、SSIM、PSNR 和人工视觉抽检，均归入 Analytics。它们不得作为转码或发布的业务硬熔断条件，不得阻断 P0 审校或 P1 发布。媒体文件可解码性、轨道完整性、时间轴连续性、音画同步和清单引用完整性仍属于业务技术完整性校验，不因 Analytics 独立化而移除。

### 2. 执行隔离与资源治理

- Analytics 使用独立 Worker 执行池，与 Master、Chunk、Packager、Publisher 的业务处理资源隔离。
- Analytics 具有独立资源配额和调度，不得挤占或改变业务转码任务的资源承诺。
- Analytics 失败只记录分析任务失败，不改变 Asset 的转码、Review 或 Publish 状态。
- Analytics 不在业务数据库事务内调用外部分析服务或执行耗时分析。

### 3. 分析记录与可追溯性

每次分析至少记录 Asset 标识、分析任务状态、分析类型、输入资源标识、分析结果、资源消耗、模型版本、分析规则版本、开始/结束时间及失败原因。分析结果必须能够关联其使用的模型和规则版本，避免后续无法解释同一素材的结果差异。

### 4. 分析结果的使用边界

Analytics 结果仅用于质量趋势观察和编码配置建议。Data Analytics Module 可以基于真实视频技术数据分析并生成优化配置建议；建议经人工确认后，才允许写入业务配置并成为后续业务处理使用的配置。本阶段只要求人工确认，不设计审核、审批或审计流程。

Analytics 不自动修改正在执行的任务配置，不追溯性重编码已发布资产，不自动拒绝素材，也不自动改变发布状态。

## 二十五、字幕功能与独立字幕轨道

### 1. 产品范围与支持边界

字幕是 Asset 的可选关联资源，不烧录进视频画面，不参与视频分片编码，也不改变视频输出规格。支持多语种字幕，来源包括：

1. 用户上传的外部字幕文件：仅支持 SRT 和 WebVTT（VTT）。原始上传文件作为该 Asset 的 SOURCE 资源保留。
2. 视频内嵌文本软字幕：仅提取受支持的 SRT、WebVTT 和 `mov_text` 文本字幕流；提取与转换合并为一个处理任务，转换为 WebVTT 后直接进入 ARCHIVE，不生成独立 SOURCE 或中间字幕文件。

不支持 ASS/SSA、CEA-608/708 等其他字幕格式。PGS、VobSub、DVB 等图像型字幕不提取、不执行 OCR、不转换为 WebVTT，也不独立发布。没有上传字幕且视频没有受支持的内嵌文本软字幕时，不自动生成字幕，不进行语音识别或自动字幕生成。

### 2. 格式统一与内容保真

所有进入处理流程的字幕统一转换为 WebVTT，作为内部审校与正式发布使用的标准字幕格式。转换必须保留原始字幕文本、时间戳及必要样式信息；不得自动翻译、改写、纠错、重分段或擅自改变字幕语义。

时间戳及其源时间基语义必须原样保留，并通过与视频输出时间轴的确定性映射关联到实际播放时间轴，保证字幕与画面同步。不得为了匹配视频分片边界而独立平移、拉伸或重排字幕时间。非法格式、时间戳无效或无法可靠解析时，字幕处理失败。

### 3. 字幕轨道与元数据模型

每份字幕拥有唯一 `Subtitle ID`，并关联一个有效 Asset。字幕元数据与字幕文件资源记录分离，通过 `Subtitle ID` 关联；字幕元数据或文件资源不得仅靠路径命名推断身份。

- 用户上传字幕：记录关联的原始 SOURCE ID。
- 内嵌字幕：记录来源视频 SOURCE ID、原始字幕流索引及原始编码格式；提取/转换结果直接进入 ARCHIVE，不创建独立 SOURCE。
- ARCHIVE、REVIEW、PUBLIC 的字幕文件资源均通过同一 `Subtitle ID` 关联。
- 字幕资源映射的完整性由应用层维护，不建立数据库物理外键；创建、更新、读取、清理和发布时必须验证引用关系。
- 每份字幕作为独立字幕轨道，可在播放器中独立选择和切换；不得将多份字幕合并成一个不可区分的文件。

字幕语言使用可识别的语言代码。源字幕缺失语言信息时记录为未知，不根据文本内容猜测语言。轨道顺序按语言代码字母序升序；不支持用户自定义排序。默认字幕仅在用户明确指定时设置；不得自动选择某一语言作为默认字幕。

语言元数据、默认标记等属性变更不改变 Subtitle ID 和资源身份，不触发重新转换、重新加密或重新审校。

### 4. 处理、加密、审校与发布

字幕处理属于 Asset 的必要媒体资源处理链：

1. 接收用户上传的 SRT/VTT SOURCE，或探测并提取受支持的内嵌文本软字幕。
2. 将字幕转换为 WebVTT，验证格式、时间戳、内容及与视频实际播放时间轴的映射。
3. 用户上传字幕的原始文件保留在 SOURCE；其规范化 WebVTT 进入 ARCHIVE。内嵌字幕转换结果直接进入 ARCHIVE，不创建独立 SOURCE。
4. P0 审校时，字幕与视频一起纳入审校资源保护和加密处理；字幕作为独立轨道提供，不烧录到视频画面。
5. P1 发布时，字幕作为独立字幕轨道写入 CDN 专用私有源站桶，并在对应 HLS/DASH 播放清单中建立正确关联。字幕文件、轨道元数据、语言、默认标记和清单引用必须一致。
6. 发布完整性校验必须覆盖全部字幕轨道及其媒体引用；不得只验证视频/音频流而遗漏字幕。

### 5. 失败级联与资源清理

任一字幕处理任务失败，均视为该 Asset 的媒体处理失败：立即进入 Asset 失败处理流程，停止后续相关处理，并按既定 VISUAL 资源阶段清理规则及对应阶段的资源清理边界执行。不得跳过失败字幕、只发布其他成功字幕、降级为无字幕版本或将字幕错误降为非阻断告警。

字幕文件与字幕元数据纳入 Asset 生命周期统一管理。不允许单独删除某一份字幕而使字幕配置、播放清单或发布完整性失效。字幕资源必须随 Asset 生命周期统一清理，沿用既有阶段化清理、幂等删除及补偿规则；不得因字幕失败而扩大清理范围或覆盖其他资源类别的生命周期规则。

### 6. 发布验收

P1 发布成功前，必须确认：

- Asset 中所有应交付字幕均已成功转换并通过校验；
- 每份字幕均有唯一 Subtitle ID，关联正确的 Asset 和来源信息；
- 每份字幕独立轨道、语言代码、字母序顺序和用户指定的默认标记正确；
- WebVTT 时间戳映射与视频实际播放时间轴同步；
- HLS/DASH 播放清单正确引用全部应发布字幕轨道；
- Public 字幕文件存在且完整性校验通过；
- 没有不支持的图像字幕被误提取、OCR 或发布，也没有在无字幕输入时自动生成字幕。

任一项失败，Asset 不得更新为 `PUBLISHED`。

## 工程运行时版本基线（WP-01）

- Node.js 固定为 `26.15.0`；pnpm 固定为 `12.31.0`，由根 `package.json` 的 `packageManager` 字段和运行时校验脚本共同约束。
- 所有容器构建阶段及运行阶段统一使用官方镜像标签 `node:26.15.0-bookworm-slim`。不得继续使用 `node:20.18.1-bookworm-slim` 或其他 Node 20 镜像。
- GitHub Actions 的 PR 质量门禁运行于 `node:26.15.0-bookworm-slim` 容器，并在安装依赖前断言 Node.js 与 pnpm 的精确版本。
- 根目录唯一 `pnpm-lock.yaml`；CI 使用冻结锁文件安装。此工程基线不提前引入 WP-02 的 Drizzle schema、迁移或数据库运行时实现。


## 二十六、WP-04 后端 API 与业务状态控制面执行规范

### 1. 当前阶段的安全边界

- 当前阶段不建设 API 用户身份认证、用户授权、角色权限、管理 API 访问控制或业务审计；全部延期至后续接入用户 3A 系统时统一设计。不得以临时账号、VPN allowlist、独立 API Capability、临时 RBAC 或伪造操作者身份替代。
- 当前阶段仍须落实前端直连对象存储安全和审校期间视频资源内容安全。
- 对象存储桶及源站保持私有并阻止公共 ACL/匿名访问。服务端只签发短时、限定对象 Key、HTTP 方法、multipart uploadId 与 partNumber 的预签名 URL；每次最多 10 个分片 URL，单个 URL 有效期 5 分钟。前端不得持有长期云凭证或自行构造 Object Key。签名仅允许访问当前上传会话对应的 SOURCE 对象。
- 私有桶 CORS 严格限定 APP_ORIGIN；CORS 不是身份认证或授权机制。对象存储签名 URL 是特定对象操作的短期能力，不是用户身份凭证。
- 上传完成前，服务端通过 ListParts 校验真实分片、顺序、大小总和及 ETag；不得仅相信浏览器提交的分片清单或前端文件大小。上传会话过期、取消或失败时，必须幂等 AbortMultipartUpload 并清理临时分片。
- REVIEW、SOURCE、ARCHIVE、VISUAL 均不得匿名公开；审校资源不进入 Public CDN。P0 审校访问必须验证 Asset 当前状态和资源用途，使用现有 30 分钟目录级临时访问凭证、30 秒一次性 Playback Ticket、AES-256-GCM 密钥环及 ClearKey 流程；响应采用 no-store、nosniff，禁止缓存私有审校内容。
- PUBLISHED 之前不得创建公开分享链接或签发 PUBLIC 资源 URL。分享播放只读取 PUBLIC 映射，不得回退到 SOURCE、REVIEW 或 ARCHIVE。
- 3A 接入前 API 本身尚无身份认证保护，因此当前版本不是可对不可信互联网开放的完整生产安全边界；不得宣称已经通过 API 身份认证保护。

### 2. API 清单与统一处理契约

架构接口表逐项核对为 23 个不同 endpoint，原表标题误写 24，现已纠正。GET /api/handoff/[token]/claim 只验证令牌和剩余 TTL，不修改 Ticket；真正的 CLAIMED 状态变更发生在 POST /api/uploads/init 成功创建上传会话的事务内。

统一处理顺序：requestId / traceparent 提取或创建 → 请求体大小限制 → 限流（health ping 豁免）→ path/query/body 解析 → Zod 校验 → Service → 数据库事务 → 提交后外部存储/队列副作用 → 统一响应与日志。SSE 使用独立 text/event-stream，不包装 JSON。

成功响应使用 endpoint 自身定义的 JSON 对象，不额外增加 data 包装层，以兼容 WP-03 既有 AssetList、AssetCounts 和 Upload contracts；错误统一使用 WP-03 的 { error: { code, message, requestId?, details? } }。health ping 返回 204，无响应体。响应不得泄露内部 Object Key、provider multipart uploadId、密钥材料或数据库 metadata。

| Endpoint group | 关键契约 |
|---|---|
| health ping / system health | ping 为 204、no-store、无 DB/S3 依赖；deep health 缓存 30 秒，WP-05 未提供 storage health port 时必须返回 unavailable/degraded，不得伪报健康。 |
| uploads init/status/sign-parts/complete/abort | init 要求 Idempotency-Key 与 body.clientRequestId 一致；status/sign/complete/abort 只接受 uploadSessionId；provider uploadId 仅服务端使用；签名最多 10 片、5 分钟；complete 先 ListParts 校验，再更新 Asset 并写 Outbox。 |
| handoff create/claim/status | Handoff 有效期 5 分钟；claim GET 只读；uploads/init 事务内原子认领；token 仅单次上传，不提供列表/审校/发布能力。 |
| assets/list/counts/stream | SAFE_ASSET_COLUMNS 最小投影；游标分页；SSE 支持 Last-Event-ID 续接与断线校准。 |
| play-session / share-play / ClearKey | REVIEW 播放只访问私有 REVIEW 资源；share-play 只允许 PUBLISHED Asset 且只返回 PUBLIC 资源；Ticket 绑定 Asset 与资源用途，ClearKey 不得跨 Asset/用途复用。 |
| archive-url / share / publish / retry | archive-url 仅 Archive 保留阶段可签发；share 仅 PUBLISHED 可创建；publish 仅 REVIEW_READY 可迁移 PUBLISHING；retry 仅 FAILED 可迁移 TRANSCODING 并写 START_MASTER。 |
| worker chunk-complete / QoE / sweeper | Worker 回调幂等；QoE 不改变 Asset 状态；Sweeper 每 2 分钟运行；Outbox 领取/lease 回收使用 advisory lock 900001，UploadSession 清理使用逐行 `FOR UPDATE SKIP LOCKED` 与 ABORTING retry fence。 |

### 3. Asset 状态迁移与只读模式

| 当前状态 | 目标状态 | 条件与事务要求 |
|---|---|---|
| UPLOADING | TRANSCODING | 服务端核验 multipart 完整；Asset 条件更新与 START_MASTER Outbox 同事务提交。 |
| UPLOADING | ABORTED | 先记录 ABORTING；事务外 AbortMultipartUpload；成功或确认不存在后更新 ABORTED；清理可重试。 |
| TRANSCODING | REVIEW_READY | P0 加密封装及所有必需资源完整性校验成功后才允许迁移。 |
| TRANSCODING | FAILED | 最终处理失败或重试耗尽；记录 failureStage/reason 并执行对应阶段清理。 |
| REVIEW_READY | PUBLISHING | 显式发布触发；状态条件更新与 START_PUBLISHER Outbox 同事务提交。 |
| PUBLISHING | PUBLISHED | Public 白名单资源复制、完整性和引用校验全部成功后迁移；之后才清理 Archive。 |
| PUBLISHING | FAILED | 发布最终失败；不得留下可公开的部分发布，执行阶段化补偿。 |
| FAILED | TRANSCODING | 仅 FAILED 可重试；按既有架构重新执行 START_MASTER，不增加 publish-only retry。 |

ABORTED 与 PUBLISHED 为终态；FAILED 不是终态。所有迁移使用带当前 status 条件的 UPDATE 并检查 affected rows；并发冲突返回 409。重复 complete、publish、retry 和 Worker callback 必须幂等。

READ_ONLY_MODE 按业务副作用而非 HTTP method 分类。init、sign-parts、complete、handoff/create、share、publish、retry 返回 503；查询与播放保持正常。health probes、play-session/share-play/DRM Ticket 核销、上传 abort 清理、Worker 回调、Cron/Sweeper、QoE 遥测和只读 archive-url 继续允许。只读模式不得阻止必要清理或系统任务。

### 4. Ticket、UploadSession 与 ShareLink

- Mobile Handoff：ACTIVE → CLAIMED（仅 uploads/init 成功时，与 Asset / UploadSession 创建同事务）→ CONSUMED（上传完成）或 REVOKED；有效期 5 分钟。claim GET 无副作用。
- Playback Ticket：30 秒有效；遵循架构既定 DELETE ... RETURNING 原子核销，成功后物理删除；过期记录由 Sweeper 清理。不得改用 status=CONSUMED 的 UPDATE 语义。
- AssetShareLink：新增 maxViews 与 viewCount；CHECK maxViews > 0、viewCount >= 0、viewCount <= maxViews。share-play 使用带 revokedAt、expiresAt、viewCount < maxViews 条件的原子递增 RETURNING；只有成功取得行后才创建 Playback Ticket，两者同事务提交。只保存 token digest。
- 新增 upload_sessions：UUIDv7 session ID、Asset/LogicalResource 逻辑引用、对象 Key、provider multipart upload ID、状态、partSize、预期总字节数/分片数、expiresAt、completedAt、abortedAt 和时间戳；无物理 FK。session ID 仅为引用标识，不是身份认证。状态 ACTIVE → COMPLETING → COMPLETED；用户主动取消时 ACTIVE → ABORTING → ABORTED；超时 ACTIVE → EXPIRED → ABORTING → ABORTED。EXPIRED 是已过期、待清理状态，Sweeper 每批最多 100 条，在独立事务中通过 SKIP LOCKED 将过期 ACTIVE 标记并提交为 EXPIRED，再在后续独立事务中领取为 ABORTING；若领取失败，EXPIRED 保留并可由下一轮 Sweeper 或 Manual Abort 恢复。ABORTING 的 provider 清理失败或 DB finalization 失败均保留 ABORTING，按 fencing 窗口重试。UploadSession 不定义 FAILED 状态；处理失败由 Asset 状态表达。provider upload ID 仅服务端使用，不返回浏览器。
- PlaybackTicket schema 移除与 DELETE 核销冲突的 status / consumedAt 字段；Mobile Handoff 继续使用 ticketStatus。上述调整与 UploadSession、ShareLink 计数约束在 WP-04 Drizzle migration 一次性落地。

### 5. Outbox 领取、投递与恢复

- 业务状态与 Outbox 在同一 DB 事务提交；事务内不调用 S3、HTTP、队列或 Worker。
- advisory transaction lock 900001 只保护领取、lease 回收和归档数据库阶段，不跨外部网络请求持锁。
- 领取事务使用 FOR UPDATE SKIP LOCKED 选择到期 PENDING，原子设置 PROCESSING、attempts+1、leaseToken(UUIDv7)、leaseExpiresAt（默认 2 分钟）后提交；外部 dispatch 在事务外执行。
- 完成/失败更新必须同时匹配 event ID 与 leaseToken，防止旧 Worker 覆盖新领取者结果。lease 到期的 PROCESSING 回收为 PENDING。
- 外部 dispatch 成功而 DB 标记前崩溃时允许至少一次投递；消费者必须按 event ID 幂等。
- 默认最多 8 次；指数退避 5 秒起步、上限 15 分钟并加入 ±20% jitter。记录 lastErrorCode/lastErrorAt，不记录密钥、完整 URL 或敏感 payload。耗尽后转 FAILED 并执行对应补偿/告警。
- COMPLETED 事件 7 天后归档；FAILED 保留待处置，不自动归档或静默丢弃。Outbox 不是审计日志。

### 6. 限流、请求限制和健康探针

- 保留进程内滑动窗口：write 60/min、burst 15/10s；票据请求 40/min；read_sse 600/min；单 IP SSE 软上限 300。原架构 auth bucket 在本章按 ticket bucket 理解；限流不是身份认证或授权。
- 限流是进程本地，不是多实例全局配额；不引入 Redis，不宣称 Serverless 全局精确限流。
- health ping 不限流，204、no-store、无 DB/S3 依赖；<2ms 是设计目标，需真实测量。deep health 缓存 30 秒，存储状态由 WP-05 注入，未配置时不得伪报健康。
- 常规 JSON body 上限 64KB；uploads/complete 上限 2MB；超限 413。统一错误码至少覆盖 VALIDATION_ERROR、NOT_FOUND、CONFLICT、RATE_LIMITED、READ_ONLY、PAYLOAD_TOO_LARGE、INTERNAL_ERROR、DEPENDENCY_UNAVAILABLE。
- WORKER_WEBHOOK_SECRET 原用于 Worker/Cron API 身份验证；因用户明确延期 API 安全，本阶段不实施该 API 身份验证。相关端点不得被描述为已受身份认证保护，3A 接入时统一补齐。

### 7. 事务与集成测试验收矩阵

| 路由/事务组 | 关键失败与并发场景 | 必须断言 |
|---|---|---|
| uploads/init | 同幂等键并发、过期 Handoff、重复 claim | HTTP 状态；仅一份 Asset/session；Handoff 状态正确 |
| sign-parts/status | 过期 session、非法 part、abort 竞争 | URL 数量/状态正确；DB session 不越界 |
| uploads/complete | 缺片、ETag 错误、重复 complete、存储成功后 DB 失败 | Asset/UploadSession/Outbox 一致；失败不误入 TRANSCODING |
| uploads/abort | 重复 abort、Complete/Abort 竞争、存储失败 | HTTP 与最终状态一致；只清理当前 session |
| publish/retry | 非法状态、并发双击、重复事件 | 仅一个请求成功；目标状态与 Outbox 数量正确 |
| handoff | 过期、重放、两端并发 claim | 仅一个 Asset 绑定；claim GET 无副作用 |
| play/share/ClearKey | 过期/重放/跨 Asset、maxViews 竞态、撤销并发 | Ticket 只消费一次；viewCount 不超限；REVIEW 不进入 Public |
| worker callback | 重复/乱序/末片并发回调 | HTTP 与 DB 完成数、Outbox 数量一致 |
| sweeper | 两实例并发、进程崩溃、lease 过期、外部清理失败 | 领取唯一；过期 lease 可恢复；无重复归档/误删 |
| list/count/stream/health | 无效 cursor、断线重连、连接上限、依赖失败 | HTTP/响应结构、DB 结果、SSE 游标正确 |
| read-only | 所有 route 在开关开/关时执行 | 允许的查询/播放/清理/系统任务仍成功；普通写入 503 且 DB 不变 |

每条 Route Handler 必须有成功、schema invalid、not found、state conflict、依赖失败及适用的并发/幂等测试；每个 DB branch 必须断言真实数据库业务结果。WP-04 通过可注入 StoragePort 测试边界；真实 S3/COS、桶策略和 CORS 属于 WP-05，浏览器真实上传流程属于 WP-06。

### 8. 工作包边界

WP-04 负责 Route Handler、Service、Asset/Ticket/UploadSession/Outbox 事务控制、API integration tests、Drizzle schema/migration 和三份治理文档。WP-05 负责真实 S3/COS adapter、IAM、CORS、双桶与生命周期；WP-06 负责 Uppy/浏览器上传 UX；WP-07 负责媒体处理。用户 3A、API 身份认证/授权和业务审计不在本工作包实现。


### 9. WP-04 Route Handler 与集成测试实现状态（2027-01-01）

- 当前实现包含架构清单中的全部 23 个独立 REST endpoint；Route Handler 位于 `apps/web/src/app/api/**/route.ts`。成功响应、统一错误 envelope、requestId/traceparent、Zod body/query 校验、限流与 READ_ONLY_MODE 按本章既定规则实现。API 用户身份认证、授权、角色权限及业务审计仍整体延期至未来 3A 接入，不得把当前接口描述为已受身份认证保护。
- Web PostgreSQL 集成测试按路由组组织：`uploads.integration.ts` 覆盖 handoff create/claim 与 uploads init/status/sign-parts/complete/abort；`review-playback.integration.ts` 覆盖 play-session/ClearKey；`control-plane.integration.ts` 覆盖 archive-url、publish、retry、share、assets list/counts/SSE、Sweeper、handoff status、health ping/system health、share-play、QoE 和 Worker chunk callback。与前两份文件合计，23 个 endpoint 均有直接 Route Handler 集成测试入口。
- 集成测试必须同时断言 HTTP 响应和 PostgreSQL 业务结果；当前覆盖不等同于已证明所有错误分支、并发竞态和 DB branch 达到 100%。这些剩余场景仍按本章第 7 节逐项完成，不得仅凭 route import 数量宣布分支覆盖验收通过。
- 源码审查修正了 share-play 对 `storage_mappings` 的物理列名引用（`storage_purpose` / `validation_status`），并统一处理 PostgreSQL timestamp 值可能以 `Date` 或 ISO 字符串返回的情况（Asset list、SSE、Handoff status）。分享播放必须读取 PUBLIC 且 VALID 的映射，禁止回退至私有资源。


- WP-04 集成测试基线 Shared CI：run `53103045181`（head `87bbc75731cb66ff407b5a00834e67fc136e6564`）全部通过。后续新增的错误/状态分支测试与 StoragePort 依赖失败映射仍需由其自身提交对应的 Shared CI 验证。
- StoragePort 签发 Archive URL 或 REVIEW 目录凭证失败时，Route Handler 映射为 `503 DEPENDENCY_UNAVAILABLE`，不泄露底层异常；相关失败路径纳入 PostgreSQL API integration assertions。


- 最新分支基线 CI run `53104342410`（docs head `58e4d478680a3cc986251f318d61ad6ba1332b4f`）全部通过。Web PostgreSQL integration 共 22 项测试（control-plane 14、uploads 2、review-playback 3、outbox 3），包括 Archive / REVIEW StoragePort 依赖不可用映射、只读模式、状态冲突、幂等与 Worker 失败分支。


- 新增的 Sweeper PostgreSQL 场景覆盖过期 UploadSession 清理成功、对象存储 abort 失败后保持 ABORTING、超过 fencing 窗口后重试成功；Review playback 增加 Asset missing、非 REVIEW_READY、Review manifest missing 分支。上述扩展的 CI 结果待当前提交运行。


- 最新完整 Shared CI run `53104986772`（head `ced2dcb49932aee938cfe69edbb15082e130e696`）全部通过。Web PostgreSQL integration 为 23 tests：control-plane 14、uploads 2、review-playback 4、outbox 3。新增 Sweeper expired upload cleanup/retry 和 Review playback missing Asset / state conflict / missing manifest 场景。


- Upload StoragePort 的 sign-part、list-parts、head-object 与 complete-multipart 调用统一映射为 `503 DEPENDENCY_UNAVAILABLE`；初始化 multipart 和 abort 清理沿用既有 503 语义。失败后 UploadSession 保留可恢复的 ACTIVE/COMPLETING/ABORTING 状态，重试必须遵循现有状态机。
- 对应 PostgreSQL integration 新增 provider create/sign/list/head/complete/abort failure 场景；ClearKey 新增 malformed/unknown ticket、缺少 P0 decryption material、Master Key Ring 缺失、密文损坏和非 16-byte clear key 场景。当前 follow-up CI 尚待验证。


- 最新完整 Shared CI run `53105850979`（head `3f024c11a072975bc8cd01def03c2197ccfcaee0`）全部通过。Web PostgreSQL integration 共 26 tests：control-plane 14、uploads 4、review-playback 5、outbox 3。覆盖上传 provider 创建/签名/列举/检查/完成/中止失败与恢复，以及 ClearKey malformed/unknown ticket、missing plan/keyring、invalid ciphertext、wrong key length。


- 最新 Shared CI run `53106082616`（head `594f1f0b90d01ee058faab8d14700e29bd43d6b5`）全部通过。该 run 包含前述 26 项 Web PostgreSQL integration tests，并验证 upload provider failure 503 映射及失败后状态可恢复；format、lint、typecheck、Drizzle baseline、DB tests、coverage、audit、license 与 Next build 全绿。


- 并发验收继续扩展：分享链接 maxViews=1 的并发播放必须只成功一次；同一 Worker chunk 的并发 callback 必须幂等；同一 Handoff token 的并发 Upload 初始化必须只允许一个事务 claim 成功。SSE 最大连接数/并发释放仍单独列为未关闭项。当前新增并发断言待本轮 CI 验证。


- 最新 Shared CI run `53106954704`（head `f4ec2a9f699da3440eee368aa2d176f2f1432b81`）全部通过。Web PostgreSQL integration 共 27 tests；ShareLink maxViews 并发消费、Worker chunk 并发幂等、Handoff token 并发单次 claim 均通过数据库结果断言。SSE connection ceiling / abort under concurrent clients 仍待单独验收。


- SSE stream 生命周期修复：消费者主动 cancel 时执行与 request abort 相同的 close/cleanup，清除 interval、移除 abort listener 并幂等释放连接计数；轮询完成后若 stream 已关闭则不再 enqueue。新增 consumer cancel + 同 IP reconnect 集成断言；300-connection ceiling 已由压力测试验收。


- 历史 Shared CI run `53107364497`（head `6febb2367fe366692543ad00bdf25d7f8730f41c`）全部通过。Web PostgreSQL integration 28 tests 全部通过（control-plane 15、uploads 5、review-playback 5、outbox 3）。SSE consumer cancel 已执行 interval/abort-listener/connection counter 完整清理。


- 基线 Shared CI run `53107590437`（head `d63bb07103ce0109b826049f6945c5a82e39d499`）全部通过，Web integration 28 tests。新增 300 个同 IP SSE 连接的 ceiling / 301st 429 / cancel 后 slot reuse 压力测试；对应 run `53107798643` 已通过。


- 最新 Shared CI run `53107798643`（head `4f2d10a963698bfc971eade64a02578cf8436fdf`）全部通过。Web PostgreSQL integration 29 tests 全部通过；SSE 300 个同 IP stream 均成功，第 301 个返回 429，全部 cancel 后可重新连接，验证 connection ceiling 和 slot release。


- 最新 Shared CI run `53108243097`（head `d0d3ff00a4c58edb9facb7cca8d06880a296f43f`）全部通过。Web PostgreSQL integration 29 tests 全部通过（control-plane 16、uploads 5、review-playback 5、outbox 3）；300 SSE concurrent connection ceiling / 301st 429 / cancel slot reuse 全部通过。


- 基线 Shared CI run `53108243097`（head `d0d3ff00a4c58edb9facb7cca8d06880a296f43f`）success。新增 Assets cursor 分页成功路径、Handoff EXPIRED 状态、ShareLink expired / missing PUBLIC manifest、SSE invalid Last-Event-ID 后实际 Asset event 的 PostgreSQL 集成断言；本轮扩展提交待 CI 验证。


- Pagination cursor 精度修复：Asset list cursor 现在从 PostgreSQL `created_at::text` 保留数据库原始微秒精度，不再经 JS Date 截断；cursor 解码验证后以原始 timestamp string 参与 SQL tuple comparison。SSE poll cursor 显式序列化为 ISO timestamp string，避免 Date 参数传递差异。测试使用同一毫秒内不同微秒的两条记录验证分页连续性，并验证 invalid Last-Event-ID fallback 后实际推送 Asset event；当前提交 CI 待验证。


- 最新 Shared CI run `53109414586`（head `1e39edcf40828ab505da05aa754c94c4b6b534d1`）全部通过。Web PostgreSQL integration 30 tests 全部通过（control-plane 17、uploads 5、review-playback 5、outbox 3）。Asset cursor 以 PostgreSQL 原始 timestamp text 保留微秒精度，SSE poll 使用显式 ISO timestamp 参数；同毫秒分页连续性与实际 SSE Asset event 均有 DB-backed assertions。


- 基线 Shared CI run `53109609341`（head `a522a5dd3cce9ea758aad9c75a174b93fff3e667`）success。新增 malformed Handoff/Share token、revoked ShareLink、Upload status invalid query / missing session 的 HTTP + DB 断言；当前扩展待 CI 验证。


- 最新 Shared CI run `53110256031`（head `0adfe6fa24b5bc7a31751ee1e392edbc0ca4e0d7`）全部通过。Web PostgreSQL integration 30 tests 全部通过；新增 malformed Handoff/Share token、revoked ShareLink、Upload status invalid/missing session 分支已通过。所有质量门禁、审计、许可检查及 Next build 全绿。


- 最新文档提交 Shared CI run `53110483205`（head `50c9f8f1a833a77adcfcfb08d286be144d153d5d`）全部通过。当前 23 个 API Route Handler 均有直接集成测试入口；Web PostgreSQL integration 30 tests 全部通过。该结果不等于全部 DB branch 100% 已验收，剩余差距仍按 GAP-019 明确追踪。

 
## WP-04 upload-session branch audit addendum (2027-01-01)

The PostgreSQL integration suite additionally exercises expired ACTIVE session rejection without state mutation, idempotent repeat-abort behavior for ABORTED sessions, conflict on replaying an idempotency key after the upload is terminal, and recovery of a COMPLETING session when the expected source object already exists and passes the byte-size check. These are incremental branch proofs only; they do not establish complete WP-04 database-branch coverage. GAP-019 remains open until the remaining route/service branches are audited and backed by CI evidence.


## WP-04 health probe failure handling addendum (2027-01-01)

The system health endpoint now treats a rejected StoragePort health probe as an unavailable dependency and returns the normal degraded 503 representation rather than allowing an unhandled dependency exception to escape. Integration coverage checks healthy output, cache hits, expiry of the 30-second cache, an explicitly unhealthy provider, and a provider health exception. The upload lifecycle branch suite reached 31 passing tests in Shared CI run 53117459888; the health-probe change remains pending its own CI verification.


## WP-04 Sweeper and Outbox recovery evidence (2027-01-01)

Shared CI run 53118736558 passed with 31 Web PostgreSQL integration tests (control-plane 17, uploads 6, review-playback 5, outbox 3). Sweeper reconciliation now has DB-backed outcomes for missing source objects, storage HEAD failures, byte-size mismatch, and successful source-object recovery with a single START_MASTER event and Asset transition to TRANSCODING. Health-probe healthy/cache/degraded/provider-exception behavior passed run 53118011274. The next increment adds expired Outbox PROCESSING lease reclamation and stale-token fencing; it awaits CI. GAP-019 remains open.


## WP-04 Outbox dispatcher branch evidence (2027-01-01)

Shared CI run 53120341623 passed all quality gates and 33 Web integration tests, including the isolated SSE polling-query failure event and cancellation. The Outbox suite now additionally covers expired PROCESSING lease reclamation, attempts increment, replacement token fencing, dispatch success, worker dispatch failure/backoff, and lease loss during dispatch. This increment awaits its own Shared CI run; GAP-019 remains open.


## WP-04 Outbox and health database-failure evidence (2027-01-01)

Shared CI run 53120888589 passed with 36 Web integration tests, including Outbox lease reclamation, stale-token fencing, dispatcher success/failure/backoff, and lease-loss handling. The next increment adds an isolated system-health database-probe failure test asserting a degraded 503 response, independent storage health, and cache reuse without repeating the failed database probe. It awaits CI; GAP-019 remains open.


## WP-04 Sweeper retention evidence (2027-01-01)

Shared CI run 53121994795 passed with 39 Web integration tests, including Outbox advisory-lock contention and empty-claim behavior. The next increment adds DB-backed sweeper retention assertions for expired playback tickets, expired ACTIVE/REVOKED handoff tickets while preserving CLAIMED tickets, and completed Outbox events older than seven days, covering both archive insert and conflict-update paths while retaining recent events. It awaits CI; GAP-019 remains open.


## WP-04 Handoff state transition evidence (2027-01-01)

Shared CI run 53122989371 passed the sweeper retention branch suite. The next increment covers expired Handoff claim rejection, status projection for CLAIMED and REVOKED tickets, and rejection of a repeated claim after upload initialization. It awaits CI; GAP-019 remains open.


Upload reconciliation finalization failure coverage passed Shared CI run 53124021588: the isolated test forces the DB transaction boundary to reject after a successful object HEAD, verifies exactly one HEAD/read attempt, and confirms the reconciliation result reports failure without completion. Web integration reached 41 passing tests; GAP-019 remains open.

## WP-04 Handoff lifecycle evidence (2027-01-01)

Shared CI run 53124021588 passed with 41 Web integration tests across seven files. Handoff status and claim behavior now covers ACTIVE, EXPIRED, CLAIMED, and REVOKED states, including expired/repeated claim rejection and claimed asset projection. The next increment tests the handoff creation persistence-failure mapping to 503 / DEPENDENCY_UNAVAILABLE; it awaits CI. GAP-019 remains open.


## WP-04 implementation evidence refresh — 2027-01-01

WP-04 remains the only open implementation work package. PR #17 remains Open / Draft on `feat/wp04-control-plane`; do not merge or start WP-05 until WP-04's acceptance matrix is closed.

Current verified code head: `995886178166a13486ba6cc3ae1cc67c62df4971`. The subsequent documentation-only head is `e977ddbe215b114299573f15f869ea3579a25cf4`; Shared CI run `53130556640` passed on that tree. The immediately preceding code Shared CI run `53130152140` also passed all gates.

Current WP-04 test evidence:
- All 23/23 Route Handlers have direct integration-test entry points.
- Web API/upload PostgreSQL integration: 48/48 tests across 10 files.
- Shared contracts: 48/48; DB unit tests: 17/17; DB integration tests: 4/4.
- Unit coverage: 100% statements, branches, functions and lines.
- Added recovery and race evidence covers upload initialization compensation, abort finalization persistence failure, competing upload finalizers and job-ID reuse, concurrent ACTIVE→COMPLETING claim serialization, object-size/ETag/HEAD integrity failures and successful retry.
- Sweeper/Outbox/health/handoff branch evidence is recorded in `docs/PROJECT_LEDGER.md`.

Scope boundary remains unchanged: WP-04 tests the injected StoragePort boundary, not a deployed S3/COS adapter. The 24-hour incomplete-multipart Lifecycle fallback is specified but must be implemented and verified against the actual private bucket(s) in WP-05. Browser/Uppy E2E remains WP-06; media pipeline fault injection remains WP-07. User 3A integration, API identity/authentication/authorization and business audit remain explicitly deferred.

GAP-019 remains partially complete. The present CI results prove the listed tests and gates, not that every remaining WP-04 DB state branch has been reconciled. The current acceptance status and remaining evidence are tracked in `docs/WP-04_MANIFEST.md` and `docs/ARCHITECTURE_GAP_MATRIX.md`.
