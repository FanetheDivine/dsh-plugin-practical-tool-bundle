# Quickstart: 合并功能行并调整行顺序

## 1. 静态检查与纯 Node 单元测试

```bash
pnpm format && pnpm check
```

预期：类型检查、Biome lint 与全部源码单测通过，退出码为 `0`。

## 2. 构建与发布包回归

```bash
pnpm format && pnpm run full-check
```

预期：
- `dist/` 产出根行、`lite-preset`、`agent-optimization`、`experience-optimization`、`widgets`、`official-features`、`codex-behavior`、`lite-send-message` 宿主入口，以及 `client.js` 与全部按需分包（含 `client.experience-optimization.js`、`client.widgets.js`）。
- `tests/dist-freshness.test.ts` 与 `tests/package-pack.test.ts` 通过，确认新行元数据与图标全部进包、无旧行导出残留、无源码目录进包。

## 3. 隔离真实 DSH 宿主实机测试与配置页截图

按 `.dsh/skills/real-device-test/SKILL.md` 在隔离环境执行：

1. 运行 `setup-env.sh` 初始化独立 `DSH_HOME`、同版本 `@deepseek-ai/dsh` 与隔离工作区。
2. 安装本仓库打包产物到隔离 profile，运行 `run-test.mjs` 验证根行与 5 个功能行全部 `ACTIVE` 且无已删旧行。
3. 启动隔离 GUI（`gui-up.sh`），运行 `browser-test.mjs` 验证：
   - Plugins 页按「简洁模式、Agent 优化、体验优化、小工具、官方插件配置」顺序展示 5 个功能行且图标互不重复。
   - 「体验优化」配置页 5 个开关热切换保存生效（含动画样式即时卸载/恢复、侧栏能力路由启停）。
   - 「小工具」配置页 2 个开关热切换保存生效（重启按钮与清理按钮即时隐藏/恢复及路由启停）。
   - 全程无 `console.error` 与 `pageerror`。
4. 留存并核对三组截图：
   - Plugins 页本插件展开后的功能行列表页截图。
   - 「体验优化」行内配置页截图。
   - 「小工具」行内配置页截图。
5. 运行 `gui-down.sh` 清理临时进程。
