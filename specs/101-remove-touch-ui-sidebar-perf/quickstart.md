# Quickstart: 移除 mobile-touch-ui 与侧边栏无渐变验证

## 前置条件

- Node.js `>=24.22.3`
- `pnpm`（`11.x`）
- 本机已安装 Google Chrome（供 Playwright 实机验证使用）

## 本地静态与产物全量检查

```sh
pnpm install --offline
pnpm format && pnpm run full-check
```

预期全部命令退出码为 `0`，且 `dist/` 不再生成 `dist/mobile.mjs`、`dist/mobile/` 与 `dist/client.mobile.js`。

## 隔离实机测试流程

在当前 worktree 根目录执行（全过程使用系统临时目录的独立 `DSH_HOME`、`RDT_HOST_CACHE` 与 `test-workspace`）：

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-$(date +%Y%m%d-%H%M%S)")"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
bash .dsh/skills/real-device-test/scripts/gui-down.sh "$RDT_PROFILE"
rm -rf "$RDT_RUN_ROOT"
```

预期输出：
- `run-test.mjs` 退出码 `0`：8 个功能行与根行均激活，`mobile-touch-ui` 不在 `app.loader` 中。
- `browser-test.mjs` 退出码 `0`：
  - `/api/dsh-practical-tools/status` 返回 8 个保留行布尔值，不含 `mobile`。
  - `/api/dsh-practical-tools/mobile.css` 返回 HTTP `404`。
  - 启用「性能优化」后左右侧边栏展开/收起相关样式计算值均为无动画（`transitionDuration: '0s'`、`animationName: 'none'`），停用后恢复宿主原有过渡。
  - 全流程控制台报错数为 `0`。
