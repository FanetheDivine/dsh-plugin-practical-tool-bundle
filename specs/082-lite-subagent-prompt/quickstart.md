# Quickstart: 简洁模式补充 subagent 与 send_message 系统提示词

## 前提

- 工作区位于本特性 worktree，已安装依赖。

## 验证步骤

1. 运行 `pnpm format && pnpm run full-check`，退出码为 `0`。
2. 运行 `pnpm test:code -- tests/codex-behavior.test.ts`，确认：
   - 五段名称与段序（`100`–`140`）不变。
   - `EXECUTION_AND_DECISIONS` 包含探索/并行使用 `subagent` 与使用 `send_message` 发消息或唤醒 `idle` / `failed` `subagent` 的英文规则。
   - 五段总词数处于 `551`–`700` 词区间，无 `{{` 插值、模型名或外部品牌名。

## 预期结果

- 简洁模式新建会话在 `## Execution and decisions` 中获得两条新增行为约束。
- 其余预设提示词、`lite` 的 15 工具清单与 `lite-send-message` 既有定义保持不变。
