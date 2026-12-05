bash: line 1: http://127.0.0.1:3000/: No such file or directory
bash: line 1: http://127.0.0.1:3000/: No such file or directory
bash: line 1: 3360281: command not found
# 垂直网格线间隔过大

- 日期：2026-12-05
- 状态：问题已记录，按用户要求暂不修复
- 本地复核：MarketX 本机图表 `http://127.0.0.1:3000/`，AUDJPY、15m

## 问题现象

图表的垂直网格线间隔过大、数量过稀，视觉上几乎看不见；水平网格线可见，十字光标的垂直线可见。“垂直网格线”设置开关已确认开启，所以现象不是单纯由开关关闭造成。

## 用户补充的原因与后续要求

用户指出，当前网格密度/间距此前主要按 Binance 的 BTC 图表效果优化，其他交易对没有做相应优化。后续会增加更多交易对，因此需要让网格密度适配不同交易对及其时间周期，而不能只根据 Binance BTC 的表现判断。

以上原因来自用户补充；不同交易对上的完整复现范围和具体代码根因尚未独立验证。本记录只登记问题和后续要求，不代表已修复。

## 交易所公开市场数据 API 核查

核查日期：2026-12-05。四家均有公开市场数据 API，可用于读取行情/K 线，不需要 API Key。它们的私有账户和交易接口仍要求认证；公开接口有各自的限频、产品范围及地区访问限制。

- Binance：官方 REST 文档把 `NONE` 定义为公开市场数据，并为只读公共行情提供 `https://data-api.binance.vision` 基础地址。参见 [General REST API Information](https://developers.binance.com/en/docs/products/spot/rest-api)。
- Bybit：官方 V5 提供 `GET /v5/market/kline`，覆盖 Spot、USDT/USDC 合约和 Inverse 合约；公共 WebSocket topics 不要求认证。参见 [Get Kline](https://bybit-exchange.github.io/docs/v5/market/kline) 和 [WebSocket Connect](https://bybit-exchange.github.io/docs/v5/ws/connect)。
- OKX：官方 V5 文档说明 Market Data endpoints 不需要认证，并提供 `GET /api/v5/market/candles`。参见 [OKX API V5 guide](https://www.okx.com/docs-v5/en/)。
- Bitget：官方文档把 Public Interface 定义为可读取配置和市场数据、无需认证，并提供按产品类型、symbol、interval 查询 K 线的接口。参见 [REST API overview](https://www.bitget.com/docs/uta/rest-api) 和 [Market Data](https://www.bitget.com/docs/catalog/market/market-data)。

## 已核对的本地实现线索

- 默认设置为 `vertGridVisible: true`、`vertGridOpacity: 1`、`vertGridStyle: "dotted"`（`frontend/src/store/chartSettingsModel.ts`）。
- 选项适配会把垂直线可见性、颜色、不透明度和样式传给 Lightweight Charts（`frontend/src/components/chart/settings/chartSettingsOptions.ts`）。
- 当前样式映射到 Lightweight Charts 的 `SparseDotted` 值 4；依赖中包含该样式的渲染实现，暂时没有证据表明枚举值不受支持。
- Lightweight Charts 按时间刻度 mark 的坐标绘制垂直网格线；浅色主题的水平线另由原生价格轴绘制。

## 待后续处理

检查不同资产与周期下实际应用的网格选项、时间刻度间距和视觉密度，确定独立于特定 Binance BTC 图表调参的适配规则；再选取多种交易对与周期进行验证。此记录任务没有修改应用代码，也没有执行测试。
