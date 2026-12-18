# Quickstart: 简洁模式移除 ask_user_question

## 前提

- 工作区位于本特性 worktree，已安装依赖。

## 验证步骤

1. 运行 `pnpm format && pnpm run full-check`，退出码为 `0`。
2. 检查 `cordis.patch.yml` 中 `lite` 预设的 `config.plugins`：
   - 共 15 行。
   - 不含 `tool-ask-user` 与 `@deepseek-ai/dsh-tool-ask-user`。
   - 其余子行 id 顺序与原清单一致。
3. 运行 `pnpm test:code -- tests/lite-preset.test.ts`，确认 15 行清单断言通过。

## 预期结果

- 新建简洁模式会话的工具清单不含 `ask_user_question`，其余工具与 `readLimit: 300` 保持不变。
- 标准模式与其他预设不受影响。
