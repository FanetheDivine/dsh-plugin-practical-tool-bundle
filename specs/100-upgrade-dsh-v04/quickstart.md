# Quickstart: 升级至 DSH 0.4.0-alpha.1 与隔离实机验证

## 前置条件

- Node.js `>=24.22.3`（与 `@deepseek-ai/dsh@0.4.0-alpha.1` 运行时要求一致）
- `pnpm`（`11.x`）
- 本机已安装 Google Chrome（供 Playwright 实机验证使用）

## 本地静态与产物全量检查

```sh
pnpm install
pnpm peers check
pnpm format && pnpm run full-check
```

预期全部命令退出码为 `0`，无未满足的 peer 依赖与打包产物差异。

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
- `run-test.mjs` 退出码 `0`（A1-A3 全 PASS，宿主版本显示 `0.4.0-alpha.1`）。
- `browser-test.mjs` 退出码 `0`（A3-A4、B1-B8、C1-C8、E1-E3 全 PASS，控制台错误数为 `0`）。
