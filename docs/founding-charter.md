# MarketX 重新立项书

> 状态：已入新仓（`BFTwarrior/MarketX` 的 `docs/founding-charter.md`，与新仓
> AGENTS.md 配套）。盘点基线为 2026-12-08 旧仓 HEAD `3b484e9`；其后旧仓
> HEAD 推进至 `a18f976` 并以此版本改名归档。
> 2026-12-16 更新：本文现行条款中的 X 指所有者旧项目的只读前端
> `F:\项目\MT5-trading view（旧项目）\源码\MarketLens\frontend`。目录名沿用 MarketLens，外部上游仍排除。
> 旧项目当前核对版本为 `a18f9762`，导入登记保留原始版本。历史决定以第九节后续修订为准。
> 本文所称前端实现优先，仅适用于判断继承行为。所有者明确决定、已验证的 MarketX 改动和现行架构边界优先于旧版实现。
> Core decision: Build the Rust kernel and project scaffold from scratch. Current
> owner-authored X implementation code is the highest authority. Make a targeted
> refactor to unify inconsistent styling while adapting it to Tauri/Rust. Preserve
> owner-compared icons and their pixel placement, verified behavior, and existing
> visual design. Tests and documentation are supporting evidence and may be wrong
> or stale. MarketLens is upstream; X is owner-authored.

---

## 一、为什么重新立项

MarketX 脱胎于上游 MarketLens（DEVfancybear）：产品名、仓库名改了，但底子还是别人的 ——

- **命名**：229 个文件、934 处仍写着 MarketLens，19 个文件名直接带它；
  EA 叫 `MarketLensExecutionEA`，本地存储键是 `marketlens.*`，设计系统目录叫 `marketlens/`。
- **习惯**：状态文件六份并行记账（根目录 STATUS/HANDOFF/HANDOVER + docs 里另一套），
  old-coder 时代 48 个档案文件仍在 docs 里，根目录躺着给其他 AI 的便签。
- **架构**：绘图层、Pine 引擎、状态管理等核心实现都是上游的做事方法，
  本方的分叉（编译式 Pine、绘图控制点层）是在别人地基上打的补丁，越补越拧巴。

结论（所有者拍板）：不在上游的后端与工程地基上继续修补，Rust 内核和工程
骨架从零建设；前端使用所有者自写的 X 项目作为实现与视觉基线，保留已对齐
TradingView 的图标、位置、尺寸与交互，只统一实际不一致的风格并逐步适配新架构。
旧仓库作为补充行为证据与经验库。

## 二、新项目定位

- **名称**：对外显示名 Market X；GitHub 新仓为 `BFTwarrior/MarketX`
  （仓库名不能带空格），旧仓已改名 `BFTwarrior/MarketX-Archive` 并设私有
  （2026-12-09 已执行，见第九节）。
  新模块和新包名从第一天起就用自己的命名体系；X 中已有的所有者自写前端
  可保留既有标识，新写代码遵守新命名规则。
- **一句话定位**：TradingView 级的图表与交易工作站：深度图表、Pine 脚本引擎、
  Market Replay、多账户 MT5 执行，一体化。
- **目标用户**：其他交易者 —— 这是一个要交付给别人用的**产品**（所有者 2026-12-08 拍板）。
  所有者本人是第一个用户和品控基准，但设计以"别人装上就能用、升级不丢数据"为准。
- **与上游的关系：彻底断开**（所有者 2026-12-08 拍板）。不合并上游更新、不跟踪上游
  动态、不再向上游提 PR。唯一保留的上游痕迹是 LICENSE 里依法必须保留的版权声明：
  仓库 LICENSE 为 MIT（Copyright (c) 2026 DEVfancybear），MIT 要求所有副本保留
  该版权声明与许可文本 —— 这是分发产品的法律义务，不是可选致谢。
- **产品形态：桌面程序**（所有者 2026-12-08 拍板）。交付物是装在用户机器上的
  桌面应用，不是浏览器里打开的网页应用。仓库操作、检索、编辑、Git、构建和测试
  一律在 WSL 中执行；Windows 文件通过 WSL 挂载路径访问。
- **体积红线**：禁止 Cherry 式做法（Electron 把整个 Chromium 打进安装包的做法，
  旧仓 cherry-ai-connect 即此教训）。标杆是 CC Switch 那种迷你桌面程序：
  系统 WebView + 原生壳（Tauri 路线：Rust 核心 + 系统自带 WebView2），
  安装包以"几 MB 到十几 MB"为合格线，而不是一两百 MB。
  这条与第四节"精益求精"是同一条原则的产品级落地。
- **产品化含义**：
  - 新写的内核代码、EA 产物名、新协议字段与新前端存储键全部用 marketx
    命名空间；X 中既有所有者设置和布局先盘点，再以保留数据的方式适配到
    新存储边界；归档仓对外部用户的数据迁移仍不在本项目范围内；
  - 旧版没有所有者之外的用户（2026-12-08 确认），**不做面向外部用户的数据迁移、
    不做导入器**；新内核数据从新 schema 起步。

## 三、旧仓库的角色：参考实现与资产矿

旧仓库（已改名 BFTwarrior/MarketX-Archive）是**现行实盘版**：立项后继续正常使用与必要
维护，直到新版能实盘接替为止，届时才转只读归档（所有者 2026-12-08 拍板）。
过渡期内它同时是新代码的参考实现。

> **前置动作（所有者本人，立项启动前）**：旧仓目前散落在不同设备上，各设备版本
> 不尽一致。所有者先把各处旧仓整理合并成**一个完整版**，以该完整版为唯一参考
> 基线 —— 参考实现必须先收敛，否则新仓对齐的只会是碎片。整理完成的标志是
> 完整版推上 GitHub 并以它为锚点（见第四节原则 6），其余副本自此降为工作副本。
> 此项仍未完成，是当前唯一的未决前置动作。
>
> **仓库更名与新建（2026-12-09 定，同日已执行）**：原定顺序为完整版收敛后
> 依次 ① 改各设备旧克隆的 remote、② 旧仓改名私有、③ 新建新仓。2026-12-09
> 所有者指令提前执行 ②③：旧仓已改名 `BFTwarrior/MarketX-Archive` 并设私有
> （归档基线为旧仓 HEAD `a18f976`），新仓 `BFTwarrior/MarketX` 已建立并
> 写入 AGENTS.md 与本立项书。**第 ① 步仍未做**：各设备旧克隆的 remote
> 仍指向已被新仓接管的旧地址，在任一旧克隆推送前必须先改指
> `MarketX-Archive` 或设为禁推，否则旧代码会误推入新仓。旧仓改名私有后
> 在过渡期内仍是所有者的现行实盘与参考版本，只是对外不可见。

值得挖的资产：

| 资产 | 用途 |
|---|---|
| **Primary — current owner-authored X implementation code** | Highest authority for existing frontend behavior and visual design. |
| **Supporting — X tests and documentation** | Corroborate the current implementation and help identify behavior; they may be wrong or stale and never override code. |
| Repository-local TradingView design-spec skill/reference | Measurement guide only; use it to compare measured details, but never to override current X implementation code. |
| Grid-alignment findings (nativeTimeGrid, uniformDistribution; commits aeecbc7 / 4c65ae0) | Supporting engineering evidence for chart-grid behavior; verify claims against current X code. |
| 旧项目版本 | 以所有者指定目录中的前端实现为准。历史快照用来追溯差异，旧后端不作为目标架构。 |
| Pine 支持矩阵（docs/PINE_V6_SUPPORT_MATRIX.md 等） | Pine 引擎的范围基线 |
| MT5 系列 runbook 与验证记录（docs/MT5_*、agent-evidence） | 执行链的坑位图，新实现逐项对照 |
| AGENTS.md（现行版） | 工作纪律直接继承：gauntlet、EVIDENCE、无自动推送、行情红线 |
| 数据库迁移 0001–0044 与数据模型 | 仅作数据模型参考；新 schema 从零建（已定，见第九节） |

**明确不引入上游 MarketLens 代码、品牌、命名或设计习惯**。指定的旧项目前端是所有者
自写的前端基线，应保留可兼容的实现。两套状态文件体系、old-coder 档案、
DEEPSEEK.md 便签、PR-LIST 流程、.claude 提示词仍不引入。

## 四、立项原则（全文以新仓库 AGENTS.md 为准，此处列纲）

1. **精益求精**：用最少的代码完成最多的功能；包体与安装体积能小则小；细节打磨到位。
   评审时主动指出臃肿、重复和将就。
2. **证据优先**：行为开发走 RED→GREEN→REFACTOR；gauntlet 不过关不提交、不推送；
   每项任务留 EVIDENCE。
3. **无自动推送**：Conventional Commits；只暂存本次真正改动的文件，禁止无脑 `git add .`。
4. **行情红线**：不编造价格与 K 线；一个品种一条 WebSocket；单一中心化行情 store；
   不留 TODO 占位。
5. **文档单一事实源**：一类状态只许一个文件说了算；新仓库从第一天起只建一套。
6. **GitHub 唯一锚点**（2026-12-08 定）：代码状态永远以 GitHub 上的版本为准。
   各设备上的本地副本、云盘副本都只是工作副本，不构成"版本"；出现分歧，
   一律以 GitHub 为准对齐。没推上 GitHub 的改动，视为不存在 —— 这条同时是
   对"代码散落多台设备、各版本不一致"的根治。
7. **Frontend implementation authority**: Current owner-authored X implementation
   code is the highest authority for existing frontend behavior and visuals. Tests
   and documentation are supporting evidence and may be wrong or stale. If a test
   conflicts with current code, follow the code and correct the test after confirming
   the discrepancy. Do not change code merely to satisfy an unverified test. The
   repository-local TradingView design-spec skill/reference is a measurement guide
   only; the archived upstream is supplemental evidence.
8. **文档语言分工**（2026-12-08 定）：给用户看的用中文（README、发布说明、用户手册）；
   给项目用的用英文（AGENTS.md、架构与设计文档、任务记录、状态文件）。文件名与目录名
   一律英文，不再出现中文目录名。
9. **代码规模**：见下方专款。

### 代码规模专款（2026-12-08 定）

背景实测：旧仓 1,428 个手写代码文件、平均 207 行、82% ≤ 300 行，底子健康；
病灶集中在 8 个 > 2,000 行的文件（全在 Rust 执行层，最大 main.rs 达 16,210 行）。
上限的目的不是限制生成 —— AI 写几千行不卡 —— 而是保住**可改、可验、省 token**：
文件越大，后续修改的定位与误伤成本、人工验收成本、智能体重读上下文的成本越陡。

- 普通手写文件：**目标 ≤ 400 行**；401–800 行为黄区，评审必须问一句"能不能按职责拆"；
  **> 800 行红区，禁止合入**。
- 单函数目标 ≤ 80 行，超过 120 行必须拆。
- 例外（登记制，不计上限）：生成代码、i18n 语言包、数据/常量表、数据库迁移文件；
  测试文件放宽至 1,200 行。X 中继承的所有者自写前端文件登记为既有基线，
  不要求为迁移而整体拆分；新文件与实质性重写遵守本节规模线。
- 反向同样算臃肿：只有几十行、纯转发套娃的碎文件禁止 —— 拆分按职责拆，
  判据是"一个文件一个说得清的职责"，行数只是报警器。
- **行数不是目标（2026-12-09 补）**：本专款管的是文件规模，不是鼓励把代码
  往少里压。写新代码与重构时必须遵循 **code-simplification 技能**
  （`addyosmani/agent-skills`，见工具链专款）：简化的目标是更容易读懂，
  不是更少的行数；清晰优先于聪明，禁止为了少几行把代码写得不工整、
  难读 —— 一行嵌套三元不比五行 if/else 更简单。规模线与可读性两条规矩
  并行，互不替代。
- 执行：新仓脚手架阶段就把行数检查加进 CI/gauntlet，超线直接红，不靠自觉。

**豁免复核（2026-12-16）**：逐文件、逐规则核对内容和来源。目录名、扩展名、
测试标记和继承关系均不能单独作为豁免依据。语言包与数据表中混入的手写业务逻辑
按普通文件检查，生成物须能追溯生成器。测试只放宽文件上限，其他规则分别审查。
历史登记须同时匹配唯一路径、SHA-256 和具体检查项。移动或修改后重新检查，
不得批量登记、刷新哈希、扩大忽略范围或改名规避检查。新增或扩大豁免须经所有者
明确批准并修订立项书。提交前按 AGENTS.md 补查工具未覆盖的内容，
记录路径、规则、依据、原因和复核条件。行数豁免不自动授予查重或命名豁免。

### 不堆积专款（2026-12-08 定）

- **禁止补丁摞补丁**：出了 bug 或发现设计不对，修法是把出问题的那个文件/模块
  **重写到干净状态**，不许在外面再包一层 workaround 往上堆 —— 堆一层，
  后来者就要多读一层，越堆越多，最后没人敢动。
- **同物只许一份**：禁止 `xxx_v2`、`xxx_new`、`xxx_old` 式新旧并存；替换完成
  即删除旧的。旧仓的教训现成：7 个双轨死文件、六份状态文件并行，全是堆出来的。
- **死代码、死文件当场清**：不留"以后可能有用"的代码；真要留档进 git 历史，
  不进工作树。
- **判据**：同一处逻辑被打第二次补丁时，先停下来评估重写；评估结论写进 EVIDENCE。

### 查重专款（2026-12-08 定）

目的：旧项目 bug 多、防智能体把旧文件改名搬进新仓"旧瓶装新酒"，让重写白写。
用 token 级查重工具（jscpd 类）挂进 CI，旧仓快照作对照语料，两条线：

- **跨仓查重**（新仓 vs 旧仓）：单个新文件与旧仓任一文件的 token 相似度 **> 40%
  直接拦截评审**，提交者必须说明为何如此相似；业务逻辑代码是严查对象。
- **仓内查重**：新代码内部重复率 **< 3%**，防在新仓里复制粘贴造轮子（与不堆积专款呼应）。
- **豁免登记**：协议常量（MT5/交易所 API 字段）、接口与类型定义、测试场景
  （行为契约本应对齐）、i18n 数据 —— 这些"像"是合法对接，报备登记后不计，
  但登记在案、可查可撤。仅对已逐项登记的所有者自写前端文件适用对应的查重豁免，避免把与归档的相似度误判成
  上游复用；新写文件仍执行跨仓查重。

### 规则底层化专款（2026-12-08 定）

本节及前三款（规模、不堆积、查重）不只写进文档，而是**嵌进系统底层**，
目标是：任何智能体都无法悄悄绕过或删改；想动规则，必须大动干戈、留痕、经所有者手。
四层落地：

1. **文档层**（最弱，只作说明）：立项书 + 新仓 AGENTS.md 写明规则与数值。
2. **脚本层**：行数检查、查重、命名扫描做成仓库内脚本（`tools/guardrails/`），
   阈值集中在一个配置文件里，脚本与阈值互为一体。
3. **CI 层**：检查挂进 GitHub Actions，红了不许合入。注：现仓 CI 是手动触发制，
   新仓这组"护栏检查"应为例外 —— 提 PR 自动跑，不靠人记得去点。
4. **平台层**（真正的锁）：GitHub 分支保护/ruleset 设为"护栏检查必须通过才能合并"；
   `.github/workflows/`、`tools/guardrails/`、AGENTS.md 三处用 CODEOWNERS 锁给
   所有者 —— 改检查、改阈值、改规则文档，任何一处都要所有者本人审。
   三处互相守：删脚本过不了 CI，改 CI 过不了 CODEOWNERS，绕过平台设置只有所有者能操作。

如实说明：所有者本人永远有最高权限，这锁防的不是所有者，而是"智能体顺手把规则
改松、删掉、或假装没看见" —— 任何松动都必须变成一次显式、留痕、经所有者批准的动作。

### 工具链与分工专款（2026-12-08 定）

干活的工具与分工写死，不许各用各的：

| 环节 | 用什么 | 规矩 |
|---|---|---|
| UI and chart measurements | Current owner-authored X implementation code; repository-local design-spec reference is supplemental | Preserve X's current blue accent (#2962ff), owner-compared icons and pixel placement, verified behavior, and existing visual design. The skill is only a measurement guide and cannot override code; violet is not the primary or brand color. |
| 写代码 | **待所有者后续指定** | 候选方案：Z Code / Codex 等智能体编码，并用子代理交叉审核（写的人和查的人分开）；定版前本行不作数，其余各行照常有效 |
| 编程技能包 | **agent-skills**（`addyosmani/agent-skills`，Addy Osmani） | 2026-12-09 定：整包引入新仓作标准技能库，其余技能按需自取；其中 **5 个列为强制**，对应环节必须使用：`code-simplification`（简化与重构，可读性优先于行数）、`code-review-and-quality`（合并前评审）、`incremental-implementation`（增量实现、薄切片）、`debugging-and-error-recovery`（排障）、`test-driven-development`（逻辑开发与修 bug）。引入时固定版本，不跟随上游漂移 |
| 开发执行环境 | Z Code / Codex 等智能体，Windows + WSL | 代码与构建在 WSL 里跑，智能体在 Windows 侧 |
| 代码图谱 | codebase-memory | 见图谱专款：先建图、改完同步更新 |
| 查重 | jscpd 类 token 查重工具 | 见查重专款：跨仓对照旧仓快照、仓内自查，进 CI |
| 护栏执行 | `tools/guardrails/` 脚本 + GitHub Actions + 分支保护/CODEOWNERS | 见底层化专款：四层锁 |
| Alignment acceptance | Current X implementation code is authoritative; tests/docs, archive, and design measurements are supporting evidence | Preserve the current code's behavior and owner-compared visuals. When a test conflict is confirmed, correct the stale test; do not alter code to satisfy an unverified test. |

### 代码图谱专款（2026-12-08 定）

- 新仓开发**必须用 codebase-memory 维护代码图谱**：开工先建图、改完同步更新图谱，
  不许只改代码不更新图 —— 图谱是智能体在这个仓里干活的地图，地图过期等于瞎走。
- 图谱快照（`.codebase-memory/`）随仓入库（旧仓已在归档前补上，新仓持续执行）；
  每个模块交付时图谱与代码不一致，视为未完成，gauntlet 不放行。
- 查重、行数、命名等护栏检查之外，图谱也是验收依据之一：新模块必须在图谱里
  结构清晰、依赖关系说得清，不许出现图谱上都理不顺的糊涂模块。

### 命名规范（2026-12-08 定；仓库名 2026-12-09 补定）

总原则：新写代码全英文；各语言按各自社区惯例，不自创风格；新标识统一
marketx，不新增 MarketLens 命名，不许中文名和 _v2 式后缀。X 中所有者自写的
既有标识可保留在迁移基线；新存储命名使用 marketx，若需读取旧 marketlens 键，
必须经明确的数据迁移或兼容读取，不得静默丢弃。

- **品牌**：对外显示名 `Market X`；代码、包、产物里统一小写连写 `marketx`。
- **仓库名**：GitHub 仓库名不允许空格。旧仓改名为 `BFTwarrior/MarketX-Archive`
  并设私有，新仓接管 `BFTwarrior/MarketX`（执行顺序与 remote 风险见第三节）。
- **Rust（内核）**：crate 用 kebab-case 按层命名，如 `marketx-core`、`marketx-pine`、
  `marketx-mt5`、`marketx-store`；模块/函数 snake_case、类型 PascalCase（Rust 官方惯例，
  编译器会对不合规命名发警告，等于免费护栏）。
- **TS/React（外壳）**：组件 PascalCase（`ChartCanvas.tsx`）、hook `useXxx`、
  普通文件与函数 camelCase、类型 PascalCase。
- **产物与数据**：EA 为 MarketXExecutionEA；数据库 marketx.db；新存储键 marketx.*；
  用户配置目录 MarketX。迁移时将 X 的既有 marketlens.* 键映射到 marketx.* 并保留用户数据；
  不把旧命名继续作为新存储的命名空间。
- **注释与文档字符串**：一律使用英文。
- **文档**：惯例名英文大写（`AGENTS.md`、`README.md`、单一 `STATUS.md`），
  普通文档 kebab-case 英文名。

### 架构分层专款：内核与外壳（2026-12-08 定）

新产品明确分两层，不许混：

- **内核（Rust 核心层）**：行情 store、图表计算、Pine 引擎、MT5 执行、账户与设置、
  数据持久化 —— 数据、计算、执行、存储全归内核。内核不依赖外壳，
  必须能脱离界面被独立测试、独立验证。
- **外壳（WebView 里的 React 界面）**：只负责呈现与交互。外壳与内核只许通过
  Tauri command（invoke）通信，不许绕过内核自己存数据、自己算核心逻辑。
- **推论**：分层让外壳在架构上可以独立替换而不伤内核；本次从零建设 Rust
  内核与工程骨架，外壳以所有者自写的 X 前端为基线逐步适配。出 bug 先分层定位，
  不许跨层打补丁（与不堆积专款呼应）。Use the repository-local TradingView
  design-spec skill/reference only as a measurement guide. Current X implementation
  code is authoritative; tests and documentation support it and may be wrong or
  stale. This is a targeted refactor to unify inconsistent styling while preserving
  owner-compared icons and their pixel placement, verified behavior, and existing
  visual design.
  旧项目里这层边界是散的（图表运行时、Pine、Rust 执行层各自为政），
  新项目从地基阶段就把边界立死。

## 五、建设与迁移的范围及顺序

Build modules in dependency order and accept each against its own evidence. Build the
Rust kernel and project scaffold from scratch. For the frontend, current owner-authored
X implementation code is the highest authority. Tests and documentation are supporting
evidence and may be wrong or stale. The repository-local TradingView design-spec
skill/reference is a measurement guide only; the archived upstream is supplemental.
Perform a targeted refactor to unify inconsistent styling while preserving
owner-compared icons and their pixel placement, verified behavior, and existing
visual design. Keep X's current blue accent (#2962ff); violet is not the primary or
brand color. Adapt runtime boundaries to Tauri/Rust.


1. **地基**：仓库脚手架、CI、命名与目录规范、AGENTS.md、单一状态文档体系、
   `.codebase-memory/` 快照入库（旧仓已在归档前补上，新仓从第一天起持续入库）；
   以及规则底层化四层落地（护栏脚本、CI 强制、分支保护、CODEOWNERS，见第四节专款）
   —— 护栏必须在第一个业务模块之前就位，否则等于没锁。
2. **Frontend targeted refactor and adaptation**: Current owner-authored X
   implementation code is the highest authority. Tests and documentation are
   supporting evidence and may be wrong or stale. Unify inconsistent styling in
   thin slices while preserving owner-compared icons and pixel placement, verified
   behavior, and existing visual design, including X's blue accent (#2962ff).
   Violet is not the primary or brand color. Adapt Next.js, Go/HTTP, and browser-only
   boundaries to Tauri invoke and the Rust kernel. The repository-local
   TradingView design-spec skill/reference is a measurement guide only; the
   archived upstream is supplemental only.
3. **行情数据层**：逐步迁移并适配 X 中已有的 owner-authored frontend store；
   内核侧 MT5 数据通道从零，中心化 store 与 WebSocket 管理口径不变。
   中心化 store 与 WebSocket 管理的口径不变。
4. **图表呈现**：迁移并保留 X 已有的图表实现、TradingView 对齐设置与验证过的
   网格处理；只修正确认存在的样式不一致和新架构边界。内核侧图表计算从零建设，
   与前端数据契约对齐验收。
5. **绘图系统**：迁移 X 中所有者自写的绘图工具、控制点、属性面板和 K 线形态，
   保留其已验证交互；仅做风格一致性和 Tauri 架构适配。今后新增的每个工具与
   K 线形态各自一个文件夹（实现、属性面板、测试同夹），不为此强行拆动存量实现。
6. **Pine 引擎**：内核侧从零，按支持矩阵分级实现，编译式路线（本方分叉已验证的方向）。
   Pine 指标实行**双形态**（2026-12-08 定）：源码按文件夹/模块拆分维护（同上，
   为后期修改方便）；对外分享打包成 **zip 包**（脚本 + 依赖资源 + 说明一次打包，
   方便传播与保存），产品内一键导入该 zip；同时兼容导入社区现行的单文件
   `.pine` 脚本 —— 源码组织格式与流通格式分开，互不迁就。
   **包机制（2026-12-08 定）**：上述 zip 不只是导出格式 —— 产品内这类可分享单元
   （Pine 指标为首，形态/工具包同理）在存储与文件列表里**就是一个 zip 包**，
   用户看到的、传播的、保存的都是它；打开编辑或运行时，系统**自动展开**成
   文件夹工作区，保存时再自动打包回去，转换全程对用户无感
   （如 docx/vsix 之于 zip 的关系）。
7. **Market Replay**：客户端基于 X 中已有实现逐步迁移并适配；内核侧回放数据服务从零建设。
8. **MT5 执行链**：EA、桥接、托管 worker；新 EA 命名 `MarketXExecutionEA`，
   与旧 EA 的共存/切换单独成项。
9. **账户与设置**：内核数据与新协议统一用 marketx 命名空间；先盘点 X
   中现有设置/布局的归属与存储方式，再决定对应的 Tauri 迁移方案，避免误删所有者
   自己已有的工作成果。
10. **产品化收尾**：升级路径、发布说明、安装包体积核查。

## 六、版本规范（所有者 2026-12-08 定）

- 新产品从 **0.0.1** 开始以版本号命名发布（现仓库至今没有任何版本号，这是从零立规矩）。
- 日常发布**只涨第三位**（0.0.1 → 0.0.2 → …），一位一位往上加；
- 第二位、第一位什么时候涨，**只有所有者特别要求时才涨**，智能体不得自行升位。
- 起算时点（2026-12-08 拍板）：**新项目脚手架落地的第一个版本就是 0.0.1**，
  不给旧仓补基线号，也不等功能齐备。

## 七、风险与对策（说实话部分）

| 风险 | 说明 | 对策 |
|---|---|---|
| 重写周期长 | 全功能对齐以月计，期间旧版是唯一能用的版本 | 旧仓只做必要维护、保持可运行，新功能只进新项目；新版按模块交付，不等全齐才见人 |
| 对齐缺口 | 旧代码里大量隐性修复（网格、控制点、MT5 坑）新代码容易漏 | 每模块验收必须包含旧仓回归清单逐项核对，漏项记 KNOWN_ISSUES |
| 范围蔓延 | "既然重写就顺便加个新功能"是重写杀手 | 立项期功能清单以旧仓现有功能为上限，新想法一律排进 NEXT_TASKS |
| 双线维护分心 | 旧版继续在用、必然要维护，注意力被撕成两半 | 所有者已接受过渡期双线；纪律是新功能只进新项目，旧仓只做必要维护，不在旧仓开新功能大项 |

## 八、验收标准（总）

1. Use the current owner-authored X implementation code as the highest authority
   for frontend behavior and visual acceptance (charts, drawings, Pine, Replay, MT5
   execution, and settings). Tests and documentation support it and may be wrong or
   stale; archived tests are supplemental. Confirm discrepancies before correcting
   stale tests, and do not change code merely to satisfy an unverified test.
2. CI 全绿、typecheck 0 error、全部回归测试通过；关键场景有新旧对比证据。
3. 新写代码、新文件与新仓自有文档无 MarketLens 命名（含前端存储键与
   设计系统目录，统一 `marketx` 命名空间）；LICENSE 中的 DEVfancybear
   版权声明依法保留。
4. 文档只有一套事实源；`.codebase-memory/` 快照已入库。
5. 安装包/产物体积按精益原则核查，无旧仓遗留的冗余依赖。

## 九、决策记录

**已拍板（2026-12-08）**
- **定位**：做成产品，给其他交易者用。
- **与上游关系**：彻底断开，不合并、不跟踪、不提 PR。
- **重构深度**：Rust 内核和工程骨架从零建设；前端以 X 文件夹的所有者自写
  实现为基线迁移并统一不一致风格。2026-12-09 的前端整体重写决定后经所有者澄清
  来源后已被最新条目取代。归档仓为补充参考，不再做改名重构（处置节奏见“旧仓处置”条）。

**已拍板（追加）**
- 2026-12-08 **产品形态**：桌面程序；开发环境 Windows + WSL（智能体在 Windows 侧，
  代码与构建在 WSL）。壳走 CC Switch 式迷你路线（Tauri：Rust + 系统 WebView），
  禁止 Electron 式大安装包。
- 2026-12-08 **后端形态**（所有者授权 Muse 定）：**逻辑迁进 Rust（Tauri 核心），
  去掉 Go，不带 sidecar、不留本地 HTTP 服务**。理由：① sidecar 等于多一个运行时、
  多一个进程、多一个本地端口攻击面，还多十几 MB 体积，与迷你路线冲突；
  ② 现项目已有 Rust 执行层，Rust 能力不是从零起步；③ Go 后端干的活（账户、设置、
  MT5 桥接、鉴权）全是桌面本地形态的活，没有一样需要独立服务器；
  ④ 前后端改走 Tauri command（invoke）直连，HTTP/CORS/本地端口问题整类消失。
  公开行情本来就由前端直连交易所 WebSocket，不经过后端，不受影响。
  代价如实记：Go 侧逻辑要用 Rust 重写一遍，这是重写工作量的一部分，不另算。
  **数据模型随之定**：新 schema 从零建（SQLite，Rust 侧 rusqlite），不背 0001–0044
  的迁移历史（旧版无外部用户，不做导入器，见下一条）。
  **目标平台**：Windows 优先（MT5 所在），Tauri 天然保留日后扩 macOS/Linux 的余地，
  立项期不为跨平台多付成本。
- 2026-12-08 **旧版用户**：无外部用户，只有所有者本人在用 → 迁移/导入器整项删除。
- 2026-12-08 **版本规范**：从 0.0.1 起算（新项目脚手架首版），日常只涨第三位，
  升第二/第一位须所有者特别要求（见第六节）。
- 2026-12-08 **旧仓处置**：继续正常使用与必要维护，新版能实盘接替后再转只读归档；
  过渡期新功能只进新项目。
- 2026-12-08 **文档语言**：给用户看的用中文，给项目用的用英文，
  文件名/目录名一律英文（见第四节原则 8）。
- 2026-12-08 **代码规模**：普通手写文件目标 ≤ 400 行、硬顶 800 行，单函数 ≤ 80/120 行，
  例外登记制，行数检查进 CI（见第四节专款）。所有者在 500/1200 与 400/800 两版中选了更严的后者。
- 2026-12-08 **不堆积**：出 bug 或设计不对就重写出问题的文件/模块，禁止补丁摞补丁、
  禁止同物多份并存、死代码当场清（见第四节专款）。
- 2026-12-08 **查重**：跨仓单文件相似度 > 40% 拦截评审、仓内重复率 < 3%，
  协议常量/接口/测试/i18n 豁免登记，查重挂 CI（见第四节专款）。
- 2026-12-08 **规则底层化**：规模/不堆积/查重等规则四层嵌入（文档、护栏脚本、CI 强制、
  分支保护 + CODEOWNERS），删改必须经所有者显式批准并留痕（见第四节专款）。
- 2026-12-08 **架构分层**：内核（Rust：数据/计算/执行/存储）与外壳（WebView：呈现/交互）
  严格分层，只许 Tauri command 通信，内核可脱离外壳独立测试（见第四节专款）。
- 2026-12-08 **代码图谱**：必须用 codebase-memory 维护代码图谱并随仓入库，
  图谱与代码不一致视为未完成（见第四节专款）。
- 2026-12-08 **Toolchain and roles**: Use the repository-local TradingView
  design-spec skill/reference as a UI/chart measurement guide, as qualified by the
  latest X ownership decision: current X implementation code has highest authority;
  tests and documentation are supporting evidence and may be wrong or stale. The
  skill cannot override current code. Code-graph, duplication, and guardrail tools
  are specified in the toolchain section. Coding assignments remain for the owner.
- 2026-12-08 **GitHub 唯一锚点**：代码状态永远以 GitHub 版本为准，本地与云盘副本
  只是工作副本；没推上 GitHub 的改动视为不存在（见第四节原则 6）。
- 2026-12-08 **绘图工具与形态结构**：今后新增的每个工具、每个 K 线形态单独
  一个文件夹，不再单文件实现；Pine 指标双形态 —— 源码拆分维护、对外分享打包 zip、
  兼容导入社区单文件 `.pine`；且 zip 为产品内包机制：存储/展示层是 zip 包，
  编辑/运行层自动展开为文件夹，系统双向自动转换（见第五节第 5、6 项）。
- 2026-12-09 **存量绘图工具与 K 线形态不重写**（历史决定；现行适配范围见最新的
  X 前端所有权与迁移条目）：所有者再次明确，前端不用重写，
  其中现有绘图工具不用重写、现有 K 线形态不用重写，均随前端原样搬入。
  文件夹定式只适用于今后新增，不为此回头拆分、搬动或改造存量。
- 2026-12-08 **前端保留**（历史决定；其保留方向由最新 X 前端迁移决定重申，
  但须适配不一致风格与 Tauri/Rust 边界）：所有者明确"前端要保留，那是我花了大心思建立起来的"，
  口径定为**原样搬进新仓、代码不动**。由此产生的口径修正一并生效：
  ① "从零重写"的范围修正为**内核从零、外壳继承** —— 重写的是 Rust 内核与整体
  工程骨架，前端作为外壳整体搬入；② 前端存量代码登记为查重与代码规模两款的
  **最大豁免项**（与旧仓相似度天然 100%、存量超线文件如 Watchlist.tsx 一并豁免，
  新写文件照章执行）；③ 前端代码内的既有命名随代码保留（含 `marketlens.*` 存储键
  与 `marketlens/` 设计系统目录，进命名白名单）—— 存储键不变正好保住所有者
  本人的设置与布局连续性；④ 唯一必须动的部位是**连接层**：前端原先以 HTTP 调
  Go 后端，新仓无 Go、无本地 HTTP 服务，连接层必须改为 Tauri invoke 适配 ——
  这是搬家接水电，不是重写；组件、样式、图表、绘图等主体一律不动。
  适配的边界（只许动连接层哪些文件）在脚手架阶段列清单经所有者确认。

- 2026-12-08 **命名规范**：全英文、各语言按社区惯例、统一 `marketx` 标识
  （见第四节命名规范）。
- 2026-12-09 **仓库命名与处置**：GitHub 仓库名不能带空格；旧仓改名为
  `BFTwarrior/MarketX-Archive` 并设为私有，新仓接管 `BFTwarrior/MarketX`。
  同日已按所有者指令提前执行（归档基线 `a18f976`，新仓首批文件提交
  `046d82d`）；原定"先收敛完整版再改名"的顺序因此调整，各设备旧克隆的
  remote 改指 Archive 一步改为推送前的硬性前置（见第三节）。
- 2026-12-09 **代码简化技能定版**：写代码与重构必须使用 Addy Osmani
  `addyosmani/agent-skills` 中的 **code-simplification** 技能 —— 简化以降
  复杂度、保行为、提可读性为准，不以行数为目标，清晰优先于聪明。
  与代码规模专款并行：规模线管文件大小，本技能管写法（见第四节两处）。
- 2026-12-09 **编程技能包强制集**：`addyosmani/agent-skills` 整包引入新仓
  作标准技能库，其中 5 个列为强制：`code-simplification`、
  `code-review-and-quality`、`incremental-implementation`、
  `debugging-and-error-recovery`、`test-driven-development`；其余 21 个
  按需自取、不强制。引入时固定版本（见第四节工具链专款）。
- 2026-12-09 **前端整体重写（已被最新所有者澄清取代）**：当时将 X
  前端误认成带有 MarketLens 上游实现，因此决定从零重写并取消存量豁免。
  所有者随后明确 MarketLens 才是上游，X 文件夹中的内容是其本人编写；本条仅作
  历史记录，不再是现行规则，后续变更见紧接的“X 前端所有权与迁移”条目。


- 2026-12-09 **开发工具隔离**：开发期工具独立维护，应用运行和发布包不得依赖这些工具。
- 2026-12-09 **X frontend ownership and migration (historical path, updated 2026-12-16)**: The owner clarified
  that MarketLens is the upstream project and the frontend in
  the reference X directory is owner-authored. X remains read-only; changes
  are made in the MarketX workspace. Current owner-authored X implementation
  code is the highest authority for frontend behavior and visual design. Tests
  and documentation are supporting evidence and may be wrong or stale. If a test
  conflicts with current code, follow the code and correct the test after
  confirming the discrepancy; do not change code merely to satisfy an unverified
  test. This is a targeted refactor to unify inconsistent styling while
  preserving owner-compared icons and their pixel placement, verified behavior,
  and existing visual design. Adapt Next.js, Go/HTTP, and browser-only boundaries
  to Tauri invoke/Rust. The repository-local TradingView design-spec skill is a
  measurement guide only, and the archived upstream is supplemental only. Keep
  X's blue accent (#2962ff); violet is not the primary or brand color. Preserve
  the distinct verified disabled/gray and fully hidden states. MarketLens is not
  a code, brand, or style source. The 2026-12-16 decision below updates the reference location and scope.

- 2026-12-09 **Frontend-only phase scope**: For this milestone, complete the
  frontend only. Do not implement a Rust backend or market-data service today.
  The Vite/Edge preview must not fabricate candles or quotes.

- 2026-12-16 **前端参考与豁免复核**：以本文件开头的只读目录为现行前端来源，
  旧版 X 路径仅供追溯。保留已确认的新项目行为与架构边界。旧项目版本变化
  不会自动更新历史豁免。执行第四节逐文件复核要求。所有者长期授权通过验证和审查
  的本地提交，推送仍须明确授权和独立敏感信息检查。

- 2026-12-16 **P0 工程检查**：取消按业务目录自动放宽行数和重复率的规则。
  语言包须同时满足精确路径与静态内容检查。以 `46c6d1e` 识别增量，旧函数
  超过 120 行逐项报告，新增或改动的超长函数阻止通过。旧登记只允许收窄。
  跨仓检查对新增源码和旧项目 `a18f9762` 的源码进行连续五个词法单元的集合
  Jaccard 相似度比较，超过 40% 阻断。私仓比对在本机执行，CI 核对公开文件
  摘要，审查时须复核本机结果。图谱检查使用数据库内逐文件 SHA-256。

**待拍板**

- 写代码的具体分工仍在第四节工具链专款中标为待所有者后续指定。


---

*附：盘点数据源为 2026-12-08 对 HEAD `3b484e9` 的全仓扫描（文件名 19 个、内容命中
229 文件 / 934 处、状态文件行数、agent-evidence 文件数均为实测）。*
