# Real-Device Test Report: 优化简洁模式系统提示词（044）

- **Date**: 2026-12-08
- **Branch**: `feat/044-optimize-lite-prompt`
- **Host**: `@deepseek-ai/dsh@0.2.2-rc.5`（独立隔离 profile `rdt-lite-prompt-044`，本地 Chrome + Playwright，mock provider 记录 `requests.jsonl`）

## 端到端用例结果

| 用例 | 结果 | 关键观测数据 |
| --- | --- | --- |
| A1 插件装载与产物一致（`run-test.mjs`） | PASS | 根行与 6 个受检功能行全部启用，已安装 `dist/index.mjs` 哈希与工作区一致（`2.0.7` / `f4e71e78b969`），`RDT_DONE {"pass":3,"fail":0}` |
| E1 浏览器新建「简洁模式」会话并连续两轮对话 | PASS | 通过 Playwright 在真实 DSH Web GUI 中选择测试工作区与「简洁模式」预设，连续发送两轮消息，均正常完成对话回合，`requests.jsonl` 记录 2 条请求 |
| E2 五段行为约束原文与严格段序 | PASS | `system` 消息总长 9,429 字符；5 段英文正文与 `dist/codex-behavior.mjs` 导出常量 100% 逐字匹配，字符偏移严格递增：`Scope and changes`（50）→ `Actions and risk`（1079）→ `Execution and decisions`（2091）→ `Verification and honesty`（3065）→ `Communication`（3677）；位于身份句（0）之后、文件工具指引（4935）之前 |
| E3 多轮前缀静态一致与零模型插值 | PASS | 两轮请求的 `system` 文本逐字节完全一致（`sys1 === sys2`）；不含 `{{` 模板插值，不含 `mock-model`、模型名或外部产品品牌名 |
| E4 工具清单、读文件上限与功能行共存 | PASS | 预设可见 16 个工具（`ask_user_question`、`edit`、`glob`、`grep`、`job_kill`、`job_list`、`job_output`、`pwsh`、`read`、`read_image`、`send_message`、`skill`、`subagent`、`web_fetch`、`working_directory`、`write`）；`read` 工具参数含 `300` 上限；`job-background-wait` 的 `## Background jobs` 段落正常共存 |
| E5 状态路由与浏览器零报错 | PASS | `GET /api/dsh-practical-tools/status` 返回 HTTP 200，`ok: true`，7 项功能行状态全为 `true`；浏览器 `console.error` 0 条、`pageerror` 0 条 |
| B1–B5 / C1–C4 既有前端与路由回归 | PASS | 侧栏清理/重启按钮、悬停样式、手机 390px 断点、控制台零报错及清理/重启/手机样式路由全部通过（`browser-test.mjs` 仅旧脚本 `A3` 硬编码断言 6 键未含 `slimToolSchema`，属历史脚本滞后，实际接口返回 7 键全部为 `true`） |

## 环境清理

- 测试用 DSH Web GUI 进程（端口 `3214`）已终止。
- 临时隔离 profile `rdt-lite-prompt-044` 已完整删除。
