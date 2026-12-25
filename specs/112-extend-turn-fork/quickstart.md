# Quickstart: 拓展「体验优化」中的 Turn Fork 能力

## 前置条件

1. 当前工作区位于 `worktrees/112-extend-turn-fork`（分支 `feat/112-extend-turn-fork`），已完成 `pnpm install --offline`。
2. 本机已安装 Chrome，可用于运行隔离实机测试。

## 1. 本地门禁与单元测试

```sh
pnpm format && pnpm run full-check
```

预期结果：
- 退出码 `0`。
- `pnpm test:code` 全部通过（覆盖 `extendTurnFork` 配置解析、状态路由、`startRowWatch` 分包装卸、`patchTurnTailNode`、`wrapChatSnapshotForTurnTail`、`resolveInterruptedFallbackSeq` 与 `installTurnTailPatch`）。
- `pnpm test:dist` 全部通过（确认 `dist/client.extend-turn-fork.js` 与 12 项状态字段进入产物且包边界正确）。

## 2. 隔离真实 DSH 宿主实机验证

```sh
eval "$(.dsh/skills/real-device-test/scripts/setup-env.sh --export)"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(.dsh/skills/real-device-test/scripts/gui-up.sh)"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
.dsh/skills/real-device-test/scripts/gui-down.sh --clean
```

预期结果：
- `run-test.mjs` 全部 `PASS`（退出码 `0`）。
- `browser-test.mjs` 全部 `PASS`（退出码 `0`），包括：
  - 状态路由返回 `extendTurnFork: true`；
  - 「体验优化」配置面板包含 6 个默认开启的原生开关；
  - 对文本后存在报错/工具调用/中止态等非正常结束 Turn，其尾部的原生 Fork 按钮处于可点击状态（无 `data-unavailable` / `aria-disabled`），点击后成功分叉并跳转新会话，且不新增或删减 Fork 按钮位置；
  - 在「体验优化」关闭 `extendTurnFork` 并保存后，同一 Turn 的 Fork 按钮立即恢复原生禁用态；重新开启并保存后恢复可用；
  - 全程 `console.error` 与 `pageerror` 为 `0`。
