# Research: 简洁模式移除 ask_user_question

## Findings

- `cordis.patch.yml` 的 `preset-lite` 行在 `config.plugins` 中声明 `tool-ask-user`（`@deepseek-ai/dsh-tool-ask-user`），是简洁模式 `ask_user_question` 工具的唯一来源。
- `src/lite-preset/index.ts` 将 `config.plugins` 原样交给 `agentPresets.register`，无需修改代码。
- `tests/lite-preset.test.ts` 固定断言 16 个子行 id 列表，删除后需更新为 15 行。
- 仓库中只有 `docs/how-it-works.md` 与 `AGENTS.md` 记录 16 工具口径；`README.md` 与行 locale 元数据不含工具清单。
- 宿主全局行提供的工具不在此预设清单内，不受影响。

## Decision

只删除 `cordis.patch.yml` 中的 `tool-ask-user` 条目，同步测试、技术文档与变更日志。

## Alternatives Considered

- 在运行期过滤预设插件：增加逻辑且偏离「声明清单原样注册」机制，不采用。
- 保留条目并禁用工具：预设清单无对应禁用机制，且违背移除请求，不采用。
