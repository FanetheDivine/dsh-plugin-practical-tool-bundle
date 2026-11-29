# 实机验证报告：简洁模式预设

**Feature**: `feat/035-lite-preset` | **Date**: 2026-11-29

## 环境

| 项 | 值 |
| --- | --- |
| 宿主版本 | `dsh` 0.2.2-rc.5（全局 CLI） |
| profile A | `rdt-lite35`，安装本包，web 模板创建 |
| profile B | `rdt-official`，同一模板，已移除本包 |
| 模型 | `rdt-mock`，固定回复，请求写入各自 `requests.jsonl` |

## 用例

| 编号 | 操作 | 期望 | 结果 |
| --- | --- | --- | --- |
| A1 预设列表 | 读 `agentPresets.list()` | 含 `lite`，名称「简洁模式」，order 2 | 通过：`["standard","lite","ptc","minimal","cordis"]` |
| A2 lite 工具面 | `acquireScope('lite')` 读工具名 | 16 个预设工具全部在列，已裁工具不出现 | 通过：作用域 21 个名字，含 5 个宿主全局工具；预设贡献 16 个 |
| A3 lite 提示词 | GUI 新建 lite 会话发一条消息 | 三段各一次、顺序正确、无模型名 | 通过：系统提示词 6600 字符 |
| A4 standard 对照 | profile A 与 profile B 各建 standard 会话 | 系统提示词逐字一致 | 通过：两边均 6093 字符，`===` 为 true |
| A5 撤销确认 | 读 profile A 的 `preset-standard` 配置 | persona 保留 `{{model}}` 句，无 `codex-behavior` | 通过：23 个子行，官方状态 |

## lite 会话快照

- 会话头 `agentPreset` 为 `lite`。
- 请求工具 16 个：`ask_user_question`、`edit`、`glob`、`grep`、`job_kill`、`job_list`、`job_output`、`pwsh`、`read`、`read_image`、`send_message`、`skill`、`subagent`、`web_fetch`、`working_directory`、`write`。`web_search` 因无检索提供方未进入目录；宿主全局行另贡献 `working_directory` 与团队任务工具。
- 三段各出现 1 次，位置 50、663、1014；文件引用规则在 1641，read 规则在 2311。
- 首句为宿主身份句；不含 `You are a coding agent powered by`、`{{` 插值与 `mock-model`。
- 不含 S1、S2、S5、S7 文本。

## standard 对照

- profile A 与 profile B 的 standard 系统提示词均为 6093 字符，文本完全相同。
- 两边首句后均为 `You are a coding agent powered by the mock-model model.`，无三段 Codex 行为段。

## 结论

- 简洁模式预设可用：16 个工具、三段行为提示词、无模型名身份句。
- 标准模式回到官方状态，与无本包 profile 的系统提示词逐字一致。
- 2.0.1 的 `standard-codex` 行已删除，本包不再改写官方预设。