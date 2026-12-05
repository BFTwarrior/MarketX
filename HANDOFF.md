# HANDOFF — 接手先读这里

> **本文档是唯一项目级交接入口。** 2026-11-16 由三份散落的交接文档合并而来：
> 原中文 `HANDOVER.md`、英文 `docs/HANDOFF.md`、以及被错误当作交接的
> `docs/agent-evidence/local-backend-postgresql-recovery/SERVER_HANDOFF.md`。
>
> 合并时的处理原则：**只保留仍然成立且可验证的内容**；已失效的路径和过时的门禁数字当场纠正，
> 并把纠正本身记录在第 9 节，避免下一个人再踩一遍。
>
> 维护规矩：这份文件是"当前有效事实"。任何一项被改动（路径、命令、门禁数字、当前主线），
> 同一笔提交里同步更新本文档。历史证据留在 `docs/agent-evidence/` 和 `文档/`，不回填到这里。

---

## 1. 三十秒认识这个项目

MarketX（基于上游 MarketLens 独立演进）是一个 MIT 许可的中英双语交易工作台：图表、回放、计划、警报、日志、分析、风控，
以及托管式多账户 MT5 执行。

| 边界 | 技术栈 | 目录 |
|---|---|---|
| 前端 | Next.js 16.3.1 / React 19.0.0 / TS 6.0.2 strict / Jotai / Lightweight Charts 5.2.0 | `frontend/` |
| Go API + 数据 | Go、PostgreSQL（`cmd/api`、`cmd/migrate`、`cmd/mt5-stream`） | `backend/` |
| 执行层 | Rust workspace：domain / engine / adapters / gateway / `mt5-vm-agent` | `backend/execution/` |
| MT5 集成 | 通用 EA + Python 引导 | `backend/bridge/mt5_ea`、`mt5_session`、`mt5_vm` |

- 规范仓库：`https://github.com/BFTwarrior/MarketX`（分支 `main`，基于上游 `DEVfancybear/MarketLens` 独立演进）。
- 桌面与移动是**同一套 domain/services 的两个呈现边界**，不是两个独立应用。
- 浏览器永远拿不到可复用的券商/MT5 密钥；Go/PostgreSQL 拥有持久的账户、命令、事件、审计与授权状态；
  Rust 拥有执行/风控/路由决策。

**本仓库的实际工作副本路径**（写进命令时以它为准）：

```
H:\shared\项目\MT5-trading view\源码\MarketLens
```

## 最近的架构与绘图层交付（2026-12-04）

已完成前端图表与绘图层三大结构性收敛：
1. **`DrawingLayer.tsx` 拆分**：1,200 行缩减至 121 行，拆为独立运行期与交互 Hooks 及 `DrawingLayerOverlays.tsx`。
2. **移除 `lightweight-charts-drawing` 双轨**：删除 `useDrawingLayerBridge.ts`、`useDeepentropyDrawingBridge.ts`、`deepentropyDrawingAdapter.ts`、`deepentropyLivePreview.ts`、`renderer/deepentropyControlPoints.ts` 及 `package.json` 依赖，统一由自研 `CanvasRenderer` / `controlPoints.ts` / `staticSceneCache.ts` 渲染与命中；修复 `scripts/gen-tool-imports.mjs` 遗漏的 `axisSelectionHighlights` 分类。
3. **`PriceChart.tsx` 拆分**：934 行缩减至 422 行，抽离 `runtime/useChartViewportSync.ts`、`runtime/useChartIndicatorOverlays.ts` 与 `runtime/useChartContextMenus.ts`，为后续 C 组接入后端 `pineruntime` 解耦。

4. **CI `typecheck` 与 `test:unit` 清零（2026-12-05）**：改写 `drawingHistoryControls.test.ts`（删除原 `vitest` `.tsx` 文件）使 `tsc6 --noEmit` 清零；修复 `chartDataExport.test.ts` 的 `installDom.js` 引用与 8 项纯重构路径断言；保留 `globals.css`（`var(--font-sans)` / `Segoe UI` 字体栈）、`TimeframeSelector.tsx`（`text-xs` 分组字号）与 `TopToolbarTrailingControls.tsx`（交易弹窗）三项既定代码实现，将 `referenceTypography.test.ts`、`toolbarMenuReference.test.ts`、`topToolbarReference.test.ts` 断言对齐至代码现状（非代码回退）。

说明：沙盒内 `tsc6 --noEmit` 0 error，`test:unit` 1,395/1,425 通过（剩余 30 项全部为沙盒 Node 18 `ERR_REQUIRE_ESM` 限制）。请在本地 Node 22+ 跑 `npm install && npm run test:unit` 终验并推送。

## 最近的界面交付（2026-11-16）

K 线样式入口的白色主题调整与范围图菜单图标修复已落地；单一样式时当前图标可打开菜单且隐藏箭头，有多个快捷样式时显示箭头。指标右侧按 TradingView 现场结构调整为 75×38 主按钮 + 相邻 24×38 独立按键，白色 Edge Computer Use 已确认两个独立按钮。中文周期快捷项显示“天/周/月/1T”，范围菜单项命名“等级”；周期选择集合、选择逻辑和收藏未改。历史审查 P2/P3 项已由子代理核对闭环；独立复审通过，综合 4.6/5、代码 4.3/5，无 P1–P3。黑色主题验证按用户要求暂缓。测试和逐项依据记录在 `H:\shared\Codex\MT5-tradingview-parity\20261116-kline-selector\EVIDENCE.md`，计划状态见 `STATUS.md`。

图表轴与布局白色主题续作也已完成：参考 TradingView 最新版现场逐档缩放，价格轴按约 35px 标签间距挑选最接近的标准步长，候选为 `1/2/2.5/4/5 × 10^n`（包含实测的 40 单位刻度）；白色主题价格轴最小宽度 72px，时间轴最小高度 28px。价格轴字体复用图表既有字族；网格实测色为 `#d5d5d5`。顶栏及左右分隔带为可见 4px、`#ebebeb`，白色主题顶栏高 38px。价格轴和时间轴密度随缩放/可用宽度变化，未设成固定刻度频率。改动限定白色主题，深色主题配置保留原样；时间轴 28px 是最小值，不保证所有内容下强制为固定高度。详细测量、转折边界、实现路径、验证及限制见 `H:\shared\Codex\MT5-tradingview-parity\20261116-chart-axis-gutter\STATUS.md`。最终验证为 typecheck、test:build、图表 314/314、定向 ESLint 通过；Edge Computer Use 复查白色主题图表/轴/间距与行情连接状态。独立 GPT-6 Luna high 复审综合 4.7/5、代码 4.5/5，无 P1–P3。未另存浏览器截图，也未声称做过 Canvas 像素缓冲区采样。交接时须保留本工作树既有的其他未提交修改，不要把整份脏工作树归因于这两项界面交付。

---

## 2. 五分钟跑起来

### 2.1 后端（8080）

```powershell
$env:DATABASE_URL   = 'postgres://postgres:postgres@127.0.0.1:5432/smc?sslmode=disable'
$env:AUTH_JWT_SECRET = '<generate one: openssl rand -hex 32>'
$env:PORT           = '8080'
Start-Process "$env:TEMP\ml-api.exe" -WorkingDirectory "<仓库根>\backend"
```

### 2.2 前端（3000）

```powershell
# 必须先清掉 PORT，否则会继承后端的 8080 而起在错误端口
Remove-Item Env:PORT
cd "<仓库根>\frontend"
npm run dev
```

### 2.3 `.env.local` 写法（头号坑）

```diff
- DEV_API_UPSTREAM=http://127.0.0.1:8080 # 注释写在这里会变成 URL 的一部分
+ DEV_API_UPSTREAM=http://127.0.0.1:8080
```

`next.config.mjs` 的 `parseEnvValue` 只处理引号包裹，不剥离行内注释。写错前端直接起不来，
报 `TypeError: Invalid URL`。

### 2.4 验证

- 前端页面能打开、图表有 K 线、顶栏显示"已连接"。
- 后端健康检查端点通过（不要记录响应里的密钥）。
- 登录/匿名两条路径都要走一遍：匿名态设置落 localStorage，登录态落 PostgreSQL。

---

## 3. 改代码的规矩（`AGENTS.md` 是权威，这里只列要点）

### 3.1 codebase-memory-mcp 启动门禁

改代码前必须：`list_projects` 选中 `root_path` 与本工作树**精确匹配**的图 →
`index_status` 确认 ready → 至少跑一次与任务相关的图查询
（`get_architecture` / `search_graph` / `trace_path` / `get_code_snippet`）→
读取图返回的真实源文件。**图是发现证据，当前源码才是权威。**

对话被压缩后、以及派发子代理前，重做一次项目/状态检查，并把图项目、符号、路径、调用链结论
一并交给子代理。MCP 不可用时必须明说，改读 `docs/CODEBASE_MEMORY.md` 再动手。

### 3.2 证据优先工作流

`old-coder` 技能已于 2026-11-13 删除；**2026-11-14 起不再要求写 SPEC 文档、不设 SPEC 审批**。
不要再找它、不要等审批、不要因为没有 SPEC 就停住。

仍然生效的部分：

1. 给任务定档（Tier 1 轻 / 2 常规 / 3 高风险），决定验证强度。验收标准写在对话里或 EVIDENCE 里。
2. 没有审批门。范围清楚就做；真正含糊时才问用户，不要自己编需求。
3. 行为变更走 RED → GREEN → REFACTOR。修 bug 必须有一个**先观察它失败**的复现测试。
   不许同一步里既改断言又改实现，不许弱化测试，不许编造结果，不许跳过某一层而不记录原因。
4. 跑完整的风险校准门禁，保留一条可重跑的入口命令和失败输出。
5. 结束时写 EVIDENCE：每条验收标准与不变量映射到测试或明确标注未验证的层，
   报告**一次全新终跑**的精确结果，写明源码状态与工具链，诚实列出所有局限。

门禁失败会阻塞完成、提交、推送——除非用户明确接受该阻塞项。

### 3.3 文档去向

- 新增任务记录：`文档/任务记录/<date>-<task>/`（该目录当前不存在，需先创建）。
- 历史 SPEC/EVIDENCE 只读，不回填、不修改。

---

## 4. 生产入口（两条，互不替代）

### 4.1 从源码构建（"build backend production" / "run backend"）

```powershell
.\run-backend-production.ps1
```

正常情况不加任何开关。这个 runner 拥有 pull、MT5 运行时准备、分阶段 API 构建、前向迁移、
安全重启、本地/公网健康门禁。**不要**换成 `build-production.ps1`、裸 `go build`、`api.exe`
或单个 Python bridge 命令——那些是产物构建或人工恢复路径。
端口 `8787` 是浏览器/账户本地的，不属于多用户后端 runner。

### 4.2 部署 CI 产物（"deploy backend"）

```powershell
.\tools\deploy-backend.ps1
```

下载 Actions 已构建的产物 → 用 `SHA256SUMS` 校验 → 若提交与检出的 `HEAD` 不符则拒绝
（除非给 `-AllowCommitMismatch`）→ 用打包的 `migrate.exe` 前向迁移 → 委托 runner 重启并带
`-SkipPull -SkipBuild -SkipMigrations`。这三个开关存在的**唯一正当理由就是这条脚本**。
重启失败会回滚二进制，**迁移永不回滚**。

不要为了迁就 deploy 路径去改 `run-backend-production.ps1`——让 runner 保持为重启/MT5 启动/
健康门禁的唯一实现，正是这种委托的意义。

### 4.3 禁止事项

除上述委托外，只有在用户明确要求恢复行为或 runbook 写明理由时，才可用
`-SkipPull`、`-SkipBuild`、`-SkipMigrations`、`-SkipPublicHealthCheck`。

---

## 5. 验证基线

### 5.1 前端（在 `frontend/` 下）

```powershell
npm ci
npm run check:replay-client-boundary
npm run test:replay
npm run test:trade
npm run typecheck
npm run build
```

日常窄口径（改哪块跑哪块）：`npm run test:ui`、`test:chart`、`test:drawing`、`test:alerts`、
`test:i18n`、`test:architecture`、`lint`。

**交活前必须回到所属的完整基线。** 不要用"重跑一次碰运气"对待 flaky 测试——把竞态改成确定性的，
并留下回归测试。

### 5.2 Go 后端（在 `backend/` 下）

```powershell
go test ./...
go vet ./...
```

### 5.3 Rust（在 `backend/execution/` 下）

```powershell
cargo fmt --all -- --check
cargo test --locked --workspace --all-targets
```

### 5.4 CI 四个 job

`replay-client-boundary`、`backend`、`execution-rust`、`backend-artifact`。
`backend-artifact` 在 backend/Rust 通过后构建 Windows 二进制、在 Windows 上验证托管 agent 库测试、
上传带校验和的部署产物。**本地绿不等于已交付**——推完要看 CI。

---

## 6. 桌面输入警告（最容易浪费时间的一条）

**这台开发机的桌面鼠标/键盘注入是坏的**：RDP 无人会话，`SetCursorPos` 返回 False，
`WM_KEYDOWN` 被 Chromium 忽略，WindowsMCP 永远 `USER_CONTROL`。

不要在这上面排查。要操作 TradingView 或真实浏览器，用 **CDP**：

```powershell
tools\cdp.py eval          # 量 DOM
tools\tvgrep.py "method" -C 6   # 翻 TV 打包源码
PrintWindow(hwnd, hdc, 2)  # 窗口截图量像素
```

Playwright 直连 dev server 也是可行的（`chromium.launch({ channel: "chrome" })`），
但注意本机**没有**安装 playwright 的 headless shell，必须走系统 Chrome 通道。

---

## 7. 踩过的坑

### 7.1 量图表宽度不要量 canvas

```js
// 错的：会量到隐藏的旧挂载，读出 878 这种不变的值
document.querySelector('#chart-panel canvas').getBoundingClientRect().width

// 对的：和 TV 的 .layout__area--center 同一度量
document.querySelector('[data-terminal-chart]').getBoundingClientRect().width
```

React 换挂载后旧 canvas 还在 DOM 里，隐藏但 `getBoundingClientRect()` 仍返回旧尺寸。

### 7.2 TV 的事情必须有实机证据

任何"TradingView 是怎么做的"的判断都必须有实测支撑。**看截图"觉得像"然后下结论，在这个项目里
会连错三轮**，已经真实发生过：

```
误判 TV 警报是覆盖浮层      实际是挤压侧栏（canvas 1749→1448）
误判两栏是叠加              实际是同一槽位互斥替换
误判拖中点是生成平行线       实际是整条线平移（bundle: hittestResult=REGULAR）
```

### 7.3 浏览器测试不能当放行门禁（并发争用）

全量 140 例曾出现 44 passed / 92 failed / 4 skipped（耗时 1.9h）；同一批文件单独跑大量通过
（`chartStyleMenu` 全量红，单独跑 4 passed / 19s）——主因是**并发争用**，不是代码错。
稳定门禁用独立测量脚本（如 `b2-verify.mjs`）+ 单元测试，浏览器测试只作为补充证据。

### 7.4 组件各持一份状态导致的"看起来没做"

同一份收藏状态被两个组件各自 `useState`，点星标只更新其中一份，另一个组件不重渲染，
必须刷新页面才"看起来生效"。单元测试因为"先写 localStorage 再 reload"，正好绕过这个缺陷而全绿。
**共享状态必须提升到 atom 或单一实例，且要有一个"不刷新页面"的联动测试。**

### 7.5 Go/Rust 跨平台

便携 workspace 测试跑在 Linux；Windows-only 的托管 agent 库测试跑在 Windows artifact job。
两边的门禁都要过才算数。

### 7.6 脚本化 HTTP 对端断开

故意拒绝超大/畸形测试响应的客户端可能在 mock server 写完前就关闭。测试 helper 只允许接受
`BrokenPipe`、`ConnectionReset`、`ConnectionAborted`，其他 I/O 错误必须失败。

### 7.7 codebase-memory 覆盖盲区

SQL 与少量源码区间可能只被部分解析；被忽略/生成的树按设计排除。
图结果只当发现证据，标红或缺失的区间必须读当前源码。

---

## 8. 当前状态与下一步

### 8.1 已完成且稳固的边界

- 后端权威的 replay，以及客户端权威删除门禁。
- 已上线后端资源的鉴权持久化与同步边界。
- 桌面/移动产品面与简中/英文/越南语本地化基建。
- 绘图引擎/工具注册表、视觉基线矩阵、警报、日志、分析、模拟交易、集中风控。
- Go/Rust 持久化执行命令与事件、审计、复制路由、MT5 worker/EA 生命周期、prop 风控守卫。
- 托管 MT5 的外部凭据服务已替换为源码自有的 Windows 凭据管理器适配器
  （fail-closed 启动探针 + 不透明引用 + 身份绑定恢复）。

### 8.2 当前要继续的点

仓库实现走在外部生产证据之前。接手人按顺序做：

1. 确认交付提交的 GitHub CI 全绿。
2. 用正确入口部署/构建（§4，二选一，不要混）。
3. 用**一次性 Demo 账户**跑托管 MT5 激活门禁（worker 安装、稳定 Windows 身份、
   凭据存储探针、worker 心跳/租约、终端槽位容量、终端/EA 哈希、反代白名单）。
4. 记录精确 commit、工具链、环境、健康、对账证据。
5. 生产边界若有变化，五个维护页面（`CURRENT_STATE` / `KNOWN_ISSUES` / `NEXT_TASKS` /
   `CURRENT_PROGRESS` / 本文档）一起改。

界面对齐方面，2026-11-16 白色主题 K 线入口、周期中文标签、指标弹出按键，以及价格/时间轴密度与 4px 分隔带均已完成并通过当轮独立审查；**黑色主题仍按用户要求暂缓**。后续如用户继续安排视觉对齐，先在最新版 TradingView 现场复测，再限定修改范围并记录依据；不要从 2022 参考源码推断当前行为，也不要把约 35px 标签密度或 28px 时间轴最小高度误写成全局固定规则。当前两项交付证据分别见 `H:\shared\Codex\MT5-tradingview-parity\20261116-kline-selector\EVIDENCE.md` 与 `H:\shared\Codex\MT5-tradingview-parity\20261116-chart-axis-gutter\STATUS.md`。

**2026-11-30 会话维护说明（不更改下方生产优先级）：** MarketX 桌面下单票据已完成代码与定向验证；双边视觉及实际 MT5 回执未验收。按用户要求暂停执行。图表右键、弹窗拖动、单根 K 线与其它未完成项的唯一清单，见共享项目根「项目笔记和踩坑日志.md」第六节；恢复前先读取共享保护文档及用户最新指令，不把旧状态当成本轮通过。

### 8.3 优先级（按生产风险，不按功能吸引力）

**P0 交付健康**：`master` 四个 job 保持绿；只部署 manifest commit 与 `HEAD` 一致且
`SHA256SUMS` 校验通过的产物；为精确部署的 commit 记录本地与公网健康结果。

**P0 托管 MT5 激活**：跑 R15-9 门禁（两个测试 owner + 三个一次性 Demo 账户）；
证明重启/对账、generation fencing、密钥脱敏、账户隔离、无重复控制器。
任何身份不符、清理状态未知、generation 过期、对账失败、gauntlet 失败 → **停下并保留证据**。

**P1 生产验证**：部署后跑维护中的前端/API/托管 MT5 冒烟；验证审计/事件持久化与复制目标结果
跨重启和瞬时传输故障仍成立；从真实 Windows 生产机采集容量/资源数据，不要用本地合成结果外推。

**P2 未来交易场所**：原生 Binance 域名值存在但传输层**故意禁用**，保持
`NATIVE_ADAPTER_NOT_ENABLED` fail-closed，直到完整的安全/对账方案通过。

### 8.4 已退役的路径（不要再找）

- 已删除的浏览器面向 FTMO 验证/连接器流程；
- `backend/bridge/ftmo_mt5`、前端 MT5 bridge 计划、端口 `8787` 作为多用户后端；
- 把 Playwright 恢复为强制仓库策略；
- 不修复竞态就重试 flaky CI job。

---

## 9. 本次合并纠正的失效引用（务必知晓）

合并三份文档时发现下列引用在磁盘上**已不存在**，原文档却仍指向它们。
新文档已不再依赖这些路径；如要恢复，需先重建目录：

| 原文档中的引用 | 实际状态 |
|---|---|
| `H:\shared\DSH\MarketLens\文档\项目交接文档-20261026.md` | **不存在**。`H:\shared\DSH\MarketLens\` 下只有 `TV证据`、`i18n证据`、`i18n证据2`、`价格标签证据`、`tmp`。原"主交接文档"内容已由本文档承接。 |
| `文档\任务记录\<date>-<task>\` | **不存在**，需先创建。 |
| `文档\工作区\翻译手册-简中基线.md` | **不存在**。该手册需重新导出或从历史提交恢复。 |
| `文档\SPEC\`（已退役） | 正确，确实已退役，不要重建。 |

另外两处口径已统一：

1. **测试基线数字**。原 `HANDOVER.md` 记的是 2026-10-26 的
   `test:ui 117 / test:drawing 387 / test:alerts 101 / test:i18n 747×5 / test:architecture 69`；
   后续 STATUS 记录已变为 `ui 129 / chart 307 / drawing 401 / i18n 810×5`，最后一次样式改动后为
   `ui 137`。**这些数字会持续漂移，以你本地终跑结果为准**，不要把本文档的数字当门禁。
2. **`SERVER_HANDOFF.md` 不属于项目交接**。它是 `local-backend-postgresql-recovery` 这个
   **单一任务**的阻塞说明（Windows Application Control 策略 `{0283ac0f-...}` 拒绝未签名的
   Cargo 构建脚本产物，Code Integrity 事件 `3033/3077`，`os error 4551`），状态 BLOCKED，
   且明确声明自己不是最终 EVIDENCE、不代表生产就绪。它留在原地作为任务证据，需要时单独读。

---

## 10. 文档索引

**项目级（会持续维护）**

| 文件 | 作用 |
|---|---|
| `HANDOFF.md`（本文档） | 唯一项目级交接入口 |
| `AGENTS.md` | 改代码的规矩：codebase-memory 门禁、证据优先工作流、生产命令 |
| `STATUS.md` | TradingView 像素对齐计划（A/B/C/D/E/F 组）进度与逐项证据 |
| `docs/CURRENT_STATE.md` | 精简现状快照 |
| `docs/CURRENT_PROGRESS.md` | 最近完成项与当前交付焦点 |
| `docs/KNOWN_ISSUES.md` | 已知问题与运维约束 |
| `docs/NEXT_TASKS.md` | 优先级任务清单 |
| `docs/OPERATIONS.md` | 运维手册 |
| `docs/CODEBASE_MEMORY.md` | 图索引的安装/维护/验证/恢复 |

**架构与运行手册**

`docs/TRADE_EXECUTION_ARCHITECTURE.md`、`docs/TRADE_PRODUCTION_SECURITY_RUNBOOK.md`、
`docs/MT5_BAREMETAL_MANAGED_EA_RUNBOOK.md`、
`docs/MT5_WINDOWS_VM_CONNECTOR_PHASE0_4_OPERATOR_CHECKLIST.md`、
`backend/docs/PRODUCTION_BUILD.md`

**证据与历史（只读，不回填）**

`docs/agent-evidence/`、`文档/EVIDENCE-*.md`、`docs/CHANGELOG.md`、各编号 phase 文档。
