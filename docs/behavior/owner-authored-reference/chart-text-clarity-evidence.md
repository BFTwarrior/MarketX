# EVIDENCE — 图表文字清晰度（2026-10-12）

## 变更摘要

- 深色/浅色坐标文字对比度分别提高到 `#b8c3d4` / `#475467`。
- 图表默认文字字号从 12px 调整为 13px；默认设置 store 与图表布局保持一致。
- 当前价格标签使用 12px 无衬线字，倒计时使用 11px 无衬线字；日级倒计时为 10px。
- 只影响默认值；图表设置清理函数仍保留用户已保存的颜色和字号。
- 未调整价格计算、倒计时计算、坐标轴宽度、图表缩放或蜡烛布局；无依赖变更、无截图文件、无提交。

## 验证结果

| 检查 | 结果 | 证据 |
|---|---|---|
| 先行失败验证 | 通过 | 实施前轴字号断言以实际 12px 对 13px 失败；Edge 当前价标签断言以实际 11px 等宽字对目标 12px 无衬线字失败。 |
| `npm run test:chart` | 通过 | 246 tests，246 pass，0 fail。 |
| `npm run typecheck` | 通过 | `tsc --noEmit` 成功。 |
| ESLint（涉及组件、主题、设置模型、测试与 Edge 验证脚本） | 通过 | 所列文件 lint 成功，退出码 0。 |
| `git diff --check` | 通过 | 无空白错误；Git 仅对既有共享工作树文件提示 LF/CRLF 转换警告。 |
| Edge 连接现有 MarketLens 服务 | 通过 | `frontend/tools/verify-chart-text-clarity.mjs` 先验证 `/api/test/ready` 项目身份，再以 1366px、1100px 两种视口检查标签字号、字体、倒计时、可访问名称和价格轴边界。 |
| 手动 mutation（隔离编译产物） | 通过 | 分别将坐标字号 13 改为 12、深色轴色改回 `#9aa7bd`、浅色轴色改回 `#56637a`；对应图表单测均拒绝突变，随后恢复编译产物原值。 |

Edge 核验两种视口均得到：价格 12px、倒计时 11px；字体为 `Inter, SF Pro Display, Segoe UI, system-ui, sans-serif`；标签宽 82px，价格轴宽 82px，右边缘对齐，没有溢出。

标准 Playwright 配置会尝试另外启动 Next 开发服务器；共享 `.next` 目录被现有服务占用时曾报 `Another next dev server is already running`，因此未把该 runner 的启动失败误报为测试通过。改用已身份校验的服务执行无截图保存的 Edge 验证脚本。验证后端口 3000 的 MarketLens 开发服务由本次任务启动并保持运行。

## 文件映射

- 坐标字号/对比度与默认值：`frontend/src/components/chart/chartVisualProfile.ts`、`frontend/src/components/chart/chartTheme.ts`、`frontend/src/store/chartSettingsModel.ts`。
- 当前价格/倒计时标签：`frontend/src/components/chart/PriceChart.tsx`。
- 行为与设置保留验证：`frontend/tests/chart/chartVisualProfile.test.ts`、`frontend/tests/chart/chartSettingsFinalCandidateStore.test.ts`、`frontend/tests/browser/desktopOverlayRegression.spec.ts`。
- 连接现有服务的 Edge 验证：`frontend/tools/verify-chart-text-clarity.mjs`。
- 需求场景：`docs/SPEC-chart-text-clarity-20261012.md`。

## 边界与状态

- 本次改动与共享工作树中其他并行改动共存；未回退、覆盖或提交其文件。
- 完整 mutation 工具扫描未运行；以上执行了 3 个隔离的手动突变，验证字号和两套主题轴色断言都能捕获回归。
- 工作树没有提交；证据只覆盖本次文字清晰度改动与所列验证。
