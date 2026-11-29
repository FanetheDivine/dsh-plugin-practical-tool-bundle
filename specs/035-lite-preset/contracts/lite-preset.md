# 契约：简洁模式预设

**Feature**: `feat/035-lite-preset` | **Date**: 2026-11-29

## 1. `preset-lite` 声明

- 行 id `preset-lite`，模块 `@deepseek-ai/dsh-agent-preset`。
- `config.id` 为 `lite`，名称「简洁模式」，`order` 为 2。
- `plugins` 依序为：

| 子行 | 模块 | 关键配置 |
| --- | --- | --- |
| persona | `@deepseek-ai/dsh-persona` | `prefix: ''` |
| agent-instructions | `@deepseek-ai/dsh-agent-instructions` | `maxBytes: 65536` |
| time-context | `@deepseek-ai/dsh-time-context` | 无 |
| tool-bash | `@deepseek-ai/dsh-tool-bash` | Windows 停用 |
| tool-pwsh | `@deepseek-ai/dsh-tool-pwsh` | 非 Windows 停用 |
| tool-fs | `@deepseek-ai/dsh-tool-fs` | `applyPatch: false` |
| tool-fs-search | `@deepseek-ai/dsh-tool-fs-search` | `sampleOverCapGlobResults: false` |
| tool-jobs | `@deepseek-ai/dsh-tool-jobs` | 无 |
| skill-filesystem | `@deepseek-ai/dsh-skill-filesystem` | `customSkillDirs` 指向 `@deepseek-ai/dsh-agent-preset/skills` |
| tool-skill | `@deepseek-ai/dsh-tool-skill` | 无 |
| tool-subagent | `@deepseek-ai/dsh-tool-subagent` | `provider: spawn`、`toolName: subagent` |
| lite-send-message | `dsh-plugin-practical-tool-bundle/lite-send-message` | 无 |
| tool-ask-user | `@deepseek-ai/dsh-tool-ask-user` | 无 |
| tool-web | `@deepseek-ai/dsh-tool-web` | `fetch: true`、`searchTimeoutMs: 60000` |
| compaction | `cordis:group` | 隔离 compaction 与 toolResultPruner，含 basic、compact、pruner |
| codex-behavior | `dsh-plugin-practical-tool-bundle/codex-behavior` | 无 |

## 2. 工具面

预设贡献 16 个工具名：`ask_user_question`、`edit`、`glob`、`grep`、`job_kill`、`job_list`、`job_output`、`pwsh`、`read`、`read_image`、`send_message`、`skill`、`subagent`、`web_fetch`、`web_search`、`write`。

会话工具目录另含宿主全局行提供的工具；`web_search` 在无检索提供方时不进入目录。

## 3. `codex-behavior`

| 段名 | 段序 | 文本 |
| --- | --- | --- |
| `codex:responsiveness` | 100 | S3 响应性原文 |
| `codex:progress-updates` | 110 | S4 进度更新原文 |
| `codex:stop-loss` | 120 | S6 止损收敛原文 |

## 4. `lite-send-message`

- 注册工具 `send_message`，参数 `agent`、`message` 均为必填字符串。
- 输出 `{ messageId }`，渲染文本 `message delivered to agent <name>`。
- 执行：校验非空字符串与非空 `exec.agent`，`resolveName` 后 `sendMessage` 一个文本块。
- 注册 `systemPrompt.context`：名称 `lite-send-message:identity`，段位 `SUBAGENT_DELEGATION`，必填，不插值。
  - 根代理：`You are the root agent. Your name is "<self>". To message a subagent you started, use send_message({ agent: "<agent-name>", message: "..." }).`
  - 子代理：`You are a subagent delegated by agent "<parent>".` 换行 `Your name is "<self>". To message your parent, use send_message({ agent: "<parent>", message: "..." }).`
  - 无法识别代理：`Your agent id is "<id>". Your subagent tree root is unavailable.`

## 5. 撤销标准模式

- 补丁不再含 `standard-codex` 行。
- `preset-standard` 不被任何本包行读写；其 persona 前缀保留 `{{model}}` 句，子行列表保持官方状态。