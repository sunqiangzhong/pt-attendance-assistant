# PT 签到助手（React UI）

这是浏览器扩展的 React 组件化版本。它保留原项目的 Cron 调度、站点适配器、MoviePilot 通知和自动签到逻辑，并重新实现了站点管理界面。

## 技术栈

- React 18
- Radix UI（Switch）
- Lucide React
- esbuild
- Manifest V3
- Vitest

## 开发

```bash
pnpm install
pnpm dev
```

`pnpm dev` 会持续监听并重新生成 `dist`，不会启动 Web 端口。在 Chrome 或 Edge 的扩展管理页中启用开发者模式，然后选择“加载已解压的扩展程序”，加载本项目的 `dist` 目录。

修改源码后扩展会自动重载；如果浏览器没有立即刷新扩展页面，可手动刷新一次配置页。

## 构建与检查

```bash
pnpm check
```

生产扩展输出到 `dist`。

## 目录

- `src/options`：React 配置界面及基础 UI 组件
- `src/background`：Cron 调度、签到任务和通知
- `src/content`：站点页面执行入口
- `src/sites`：各站点适配器
- `docs/site-adapter-guide.md`：新站点接入规范
