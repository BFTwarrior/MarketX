# Market X

Market X 当前提供图表和前端预览。交易执行、账户服务和持久化后端尚未接入。预览不生成模拟行情。

## 本机预览

在 Ubuntu WSL 里进入当前仓库根目录。使用 Node.js 24.15 及配套的 npm，在全新副本中运行以下命令。

```bash
npm ci
cd frontend
npm ci
npm run dev
```

在浏览器访问 [本机预览](http://127.0.0.1:1420/)。[ETHUSDT 15 分钟预览](http://127.0.0.1:1420/?marketxPreview=binance-ethusdt) 需要能访问 Binance 的公开行情接口。

构建后可在 `frontend` 运行 `npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort`。开发服务和 Vite 预览服务均提供只读公共行情代理。仅托管 `dist` 静态文件时，需要另行提供同源行情接口。

本地告警在页面打开时评估。模拟交易只使用当前品种的有效行情，未接入实盘。没有后端会话时，可以编辑或删除自定义数据源，测试连接和启用功能不可用。自选列表中的财报、分红和新闻功能尚未接入。

## 验证

在 frontend 目录运行 `npm run build` 和 `npm test`。在仓库根目录运行 `npm run test:guardrails` 及 `npm run guardrails`。开发者的本地浏览器工具不随应用分发，普通预览不需要安装这些工具。

## 前端参考

本机只读参考目录为 `F:\项目\MT5-trading view（旧项目）\源码\MarketLens\frontend`。新项目的开发和验证均在 MarketX 中进行。参考版本、迁移差异及验证范围见下方项目资料。

## 项目资料

- [当前状态与验收范围](STATUS.md)
- [前端交接](docs/development/frontend-handoff.md)
- [错误记录](docs/development/error-log.md)
- [前端迁移对照](docs/behavior/frontend-migration-map.md)
- [翻译手册](docs/development/translation-guide.md)
