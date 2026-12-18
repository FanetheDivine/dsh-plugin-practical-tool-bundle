# Quickstart: 重命名 Agent 优化功能行

## 前置条件

- 位于 `worktrees/078-agent-row-rename` 工作区。
- 依赖已安装，可运行 `pnpm`。

## 验证场景

1. **元数据与标题**：`pnpm vitest run tests/metadata.test.ts`，确认行子路径为 `agent-optimization`，中文标题为 `Agent优化`，英文标题为 `Agent optimizations`。
2. **构建与打包**：`pnpm check`，确认 `dist/agent-optimization.mjs`、`dist/client.agent-optimization.js`、包导出与文件清单使用新名称。
3. **功能回归**：`pnpm vitest run tests/agent-optimization.test.ts tests/agent-optimization-probe.test.ts tests/client-agent-optimization.test.ts tests/status-route.test.ts tests/row-status.test.ts` 全部通过。
4. **旧标识残留**：全仓库搜索 `agent-tools`、`agentTools`、`AgentTools`、`优化Agent工具`，除 `specs/` 与 `changelogs/` 外无结果。

## 预期结果

- 全部检查与测试通过。
- 运行中的 DSH 热更新后，Plugins 页该行标题显示「Agent优化」。
