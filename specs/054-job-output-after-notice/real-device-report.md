# 实机验证报告：优化后台任务等待提示词并精简 job_output 工具定义

**Date**: 2026-12-16 | **宿主**: 本地 `dsh` 0.3.0-rc.2 | **Profile**: `rdt-054`（隔离，保留运行供人工验收）

## 环境

- 插件以链接方式安装本工作树，宿主监听 `dist/`。
- 隔离配置：真实模型停用，`mock` provider 固定回复「mock：已收到」；每次实际发往模型的请求写入 profile 下的 `requests.jsonl`。
- 验证方式：后端装载驱动（`run-test.mjs`）、浏览器路由与界面驱动（`browser-test.mjs`），以及针对本特性的真实 GUI 端到端脚本（在简洁模式、标准模式、PTC 模式、极简模式发送消息，并在插件管理器 UI 停用与重新启用「后台任务等待规范」后核对 `requests.jsonl` 中系统提示词与 `job_output` Schema/描述）。

## 结果

| 用例 | 条件 | 断言 | 结果 |
| --- | --- | --- | --- |
| A1 装载 | 行默认启用 | 根行与九行在 loader 中启用，条目 id 与入口模块名正确 | PASS |
| A2 产物一致 | 同上 | 已安装版本 2.0.14，`dist/index.mjs` 哈希 `3565b6c58176` 与工作树一致 | PASS |
| A3 已删除行 | 同上 | 已移除的行不在 loader（248 条目） | PASS |
| B/C 核心路由与界面 | GUI 已登录 | 状态路由九行可用；B1–B7（清理会话、重启、手机样式、已删除路由、官方功能、压缩配置）与 C1–C4（侧栏按钮、悬停样式、手机放大、控制台 0 error）全部通过 | PASS |
| D1 简洁模式 | `lite` 预设，行启用 | `## Background jobs` 出现 1 次且 5 条定稿规则逐字一致；宿主原文出现 0 次；`job_output` 描述与定稿逐字一致；`parameters.properties` 仅含 `['job_id']` | PASS |
| D2 标准模式 | `standard` 预设，行启用 | `## Background jobs` 出现 1 次且 5 条定稿规则逐字一致；宿主原文出现 0 次；`job_output` 描述与定稿逐字一致；`parameters.properties` 仅含 `['job_id']` | PASS |
| D3 PTC 模式 | `ptc` 预设，行启用 | 请求工具表仅含 `run_code`；`## Background jobs` 出现 1 次且 5 条定稿规则逐字一致；`tools:sdk` 段中 `job_output` JSDoc 与定稿逐字一致，输入类型仅含 `job_id: string`，不含 `wait` 与 `timeout_ms` | PASS |
| D4 极简模式 | `minimal` 预设，行启用 | 系统提示词保持 46 字符完整提示词；`## Background jobs` 出现 0 次；无 `job_output` 工具 | PASS |
| D5 停用回退与重新启用恢复 | 插件管理器 UI 切换「后台任务等待规范」开关 | 停用后标准模式与 PTC 模式均恢复宿主 `tool:jobs` 原文与含 `wait`/`timeout_ms` 的原始 `job_output` 定义；重新启用后标准模式与 PTC 模式均恢复定稿提示词与精简 `job_output` 定义 | PASS |

## 未覆盖

- 模型越界传入 `wait: true` / `timeout_ms` 时的真实工具执行调用：`mock` provider 固定回复文本、不发起真实工具调用；该运行时参数剥离逻辑已由单元测试覆盖（`tests/job-background-wait.test.ts`）。
- 浏览器脚本中依赖预置已打开文件栏会话的 C5–C8 用例未纳入本次后台任务验证范围。

## 复现

1. 在仓库根目录执行 `RDT_DSH_VERSION=0.3.0-rc.2 bash .dsh/skills/real-device-test/scripts/setup-env.sh <repo> rdt-054`。
2. 在 profile 目录运行 `node run-test.mjs` 核对 A1–A3。
3. 启动 GUI（`http://127.0.0.1:3210`），分别在简洁模式、标准模式、PTC 模式、极简模式新建会话并发送消息，核对 profile 下 `requests.jsonl` 中系统提示词与 `job_output` 声明。
4. 在插件管理器展开「DSH 实用工具组合包」，关闭「后台任务等待规范」开关后在标准模式与 PTC 模式发送消息核对恢复宿主原样，再重新打开开关核对恢复生效。
