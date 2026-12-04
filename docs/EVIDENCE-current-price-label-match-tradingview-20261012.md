# EVIDENCE — 当前价标签贴齐 TradingView 价格轴（2026-10-12）

## 结果

移除当前价标签左侧伸入绘图区的品种名色块与小三角。右侧价格、K 线倒计时、水平当前价线和 `EURUSD` 无障碍语义均保留。

## SPEC 到验证的映射

| SPEC 场景 | 验证方式 | 结果 |
|---|---|---|
| 价格轴不显示品种色块，价格仍显示 | Edge headless 浏览器连接现有 MarketLens `localhost:3000`，使用 EURUSD 和确定性 K 线 fixture 检查 DOM | 通过；色块节点数为 0，价格 `111.08679` 显示 |
| 倒计时仍显示 | 同一浏览器场景固定时间后读取倒计时 | 通过；显示 `14:30` |
| 辅助语义保留 | 检查 marker `aria-label` 和 `data-symbol` | 通过；标签包含 `EURUSD current price`，`data-symbol=EURUSD` |
| 窄视口仍贴齐价格轴 | 分别在 1366px 和 1100px 视口读取 marker 与价格轴单元格几何 | 通过；marker 宽度与价格轴均为 76px，边界落在原测试容差内 |
| 旧实现能被回归断言捕获 | 修改后的断言在改 UI 前连接旧页面运行 | 通过 RED；检测到 1 个品种色块，断言按预期失败 |

## 检查命令与结果

- `npm run typecheck`：通过。
- `npx eslint src/components/chart/PriceChart.tsx tests/browser/desktopOverlayRegression.spec.ts`：通过。
- `npx playwright test tests/browser/desktopOverlayRegression.spec.ts -g "current price marker stays inside the live price-scale geometry"`：未能进入用例。Playwright webServer 试图启动第二个 Next 实例时遇到共享 `.next` 开发服务器锁；直接复用 3000 端口又被当前配置的 `reuseExistingServer: false` 拒绝。没有停止或重启用户正在运行的服务。
- 为完成浏览器验收，使用 Edge headless 连接已经运行且 `/api/test/ready` 确认为本项目的 `localhost:3000`，重放用例中的 symbols route、K 线 fixture、固定时间和窄视口检查：通过。

## 文件范围

- 实现：`frontend/src/components/chart/PriceChart.tsx` 的 `CurrentPriceMarker`。
- 回归断言：`frontend/tests/browser/desktopOverlayRegression.spec.ts`。
- 未修改并行工作树中的其他文件，未提交代码。
