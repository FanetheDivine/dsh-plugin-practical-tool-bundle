# Quickstart & Verification Guide

**Feature Branch**: `fix/069-tools-change-storm` | **Date**: 2026-12-18

## 1. 本地检查

在 worktree 根目录执行：

```bash
pnpm format && pnpm check
pnpm build
```

或定向运行相关测试：

```bash
pnpm exec vitest run tests/tool-change-coordinator.test.ts tests/agent-tools.test.ts tests/client-agent-tools.test.ts
pnpm exec vitest run tests/slim-tool-schema.test.ts tests/job-background-wait.test.ts tests/bash-instead-of-pwsh.test.ts
pnpm exec vitest run tests/metadata.test.ts tests/status-route.test.ts tests/row-status.test.ts tests/client-status.test.ts tests/lite-preset.test.ts
```

## 2. 关键验证场景

1. **协调器合批与屏蔽（`tests/tool-change-coordinator.test.ts`）**：
   - 同一轮同步发出多次 `tools/change`，微任务刷新只调用一次每个订阅回调。
   - `suppressToolsChange` 内发出的事件不触发刷新，异常后屏蔽深度恢复，后续外部事件仍可刷新。
   - 订阅释放后不再回调；不同 `agents` 宿主对象的合批与屏蔽状态互不影响。
2. **合并行配置与装配（`tests/agent-tools.test.ts`）**：
   - `resolveAgentToolsConfig` 对缺省值回落三个开关全开与路径缺省，对显式关闭与空白路径正确收敛。
   - `applyAgentTools` 仅调用已开启能力，向 pwsh 替换能力转发非空 `bashPath`，关闭全部选项时不调用任何能力。
   - 共享宿主中同时启用 slim 与 job 能力并批量触发 `tools/change`，确认每个能力只同步一次、影子写入不引发额外同步，热更新后影子反映新底层定义。
3. **配置面板（`tests/client-agent-tools.test.ts`）**：
   - `installAgentTools` 注册 `plugins.row.config`，键为 `${PLUGIN_NAME}#agent-tools`。
   - 摘要、加载、不可用、只读与可写视图渲染三个开关、路径输入与保存状态；中英文字典键集一致。
   - 配置操作构造只包含差异字段，并正确区分 `set` 与 `unset`。
4. **回归与产物**：
   - `tests/slim-tool-schema.test.ts`、`tests/job-background-wait.test.ts` 的 `tools/change` 热更新断言在微任务刷新后成立。
   - `tests/metadata.test.ts`、`tests/package-pack.test.ts`、`tests/client-bundle.test.ts`、`tests/dist-freshness.test.ts` 验证 `agent-tools` 入口、元数据与 `client.agent-tools.js` 分包，且旧三行入口与元数据不再存在。
   - `tests/bash-instead-of-pwsh.test.ts`、`tests/lite-preset.test.ts`、`tests/status-route.test.ts`、`tests/row-status.test.ts`、`tests/client-status.test.ts` 验证能力行为、导出与行状态。

## 3. 探针路由与压力验证

在构建并运行真实宿主后，在已登录页面内请求：

- `GET /api/dsh-practical-tools/agent-tools/probe` 返回 `{ ok: true, available: true, probe }`，快照包含事件、屏蔽、批次、监听、耗时、错误与能力副作用计数。
- 以 `DSH_PRACTICAL_TOOLS_PROBE=1` 启动 GUI 后，`POST` 同路由调用 `{ "action": "reset" }` 清空计数，再调用 `{ "action": "stress", "iterations": 100 }` 触发真实 Agent 作用域工具注册与释放批次；确认批次数增加 1、每项启用能力同步次数增加 1、错误为 0 且耗时低于阈值。

## 4. 实机测试与现场保留

使用 `.dsh/skills/real-device-test/scripts/setup-env.sh` 创建专用 profile，设置 `DSH_PRACTICAL_TOOLS_PROBE=1` 启动 GUI，依次运行 `run-test.mjs` 与 `browser-test.mjs`。完成后不删除 profile，不结束 GUI 进程，保留 `results.json`、`browser-results.json`、`report.md`、`shots/`、`requests.jsonl` 与 `gui-run.log`，并在最终回复中给出 profile 路径、GUI 进程号与日志中的复查地址来源。
