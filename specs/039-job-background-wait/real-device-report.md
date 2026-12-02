# 实机验证报告：统一后台任务等待规范

**Date**: 2026-12-02 | **宿主**: 全局 `dsh` 0.2.2-rc.5 | **Profile**: `rdt-039`（隔离，验证后删除）

## 环境

- 插件以链接方式安装本 worktree，宿主监听 `dist/`。
- 隔离配置：真实模型停用，`mock` provider 固定回复；会话与存储写入 profile。
- 验证方式：在宿主进程内按预设创建真实 Agent，用真实工具集与服务装配系统提示词，读取 `tool:jobs` 段。

## 结果

| 用例 | 条件 | 断言 | 结果 |
| --- | --- | --- | --- |
| A1 装载 | 行默认启用 | `include:job-background-wait` 在 loader 中启用，入口模块名正确 | PASS |
| A2 产物一致 | 同上 | 已安装版本 2.0.4，`dist/index.mjs` 哈希 `f4e71e78b969` 与仓库一致 | PASS |
| A3 已删除行 | 同上 | 已移除的行不在 loader（216 条目） | PASS |
| D1 规则注入 `standard` | 行启用 | 段内出现 `## Background jobs`，宿主原文 0 次 | PASS |
| D2 规则注入 `ptc` | 行启用 | 同上 | PASS |
| D3 规则注入 `lite` | 行启用 | 同上 | PASS |
| D4 完整提示词预设 `minimal` | 行启用 | 无 `tool:jobs` 段，规则 0 次 | PASS |
| D5 停用回退 `standard` | 行停用 | 宿主原文复原，规则 0 次 | PASS |
| D6 停用回退 `ptc` | 行停用 | 同上 | PASS |
| D7 停用回退 `lite` | 行停用 | 同上 | PASS |

## 未覆盖

- 模型行为：mock provider 固定回复，未验证模型是否照规则执行；该项需真实模型会话抽样。
- 浏览器用例：本行没有路由与界面，未运行 `browser-test.mjs`。

## 复现

1. `bash .dsh/skills/real-device-test/scripts/setup-env.sh <repo> rdt-039`（Windows 原生 bash 需要 `cygpath` 替身）。
2. 在 profile 目录的 `run-test.mjs` 的 `ROWS` 中补上 `slim-tool-schema` 与 `job-background-wait` 后运行。
3. 装配探针按预设 `resolve` → `agents.create` + `agentPresets.mount` → `tools.resolve` → `systemPrompt.assemble`，读取 `tool:jobs` 段。
4. 停用回退：在 profile 的 `cordis.patch.yml` 追加 `- id: job-background-wait` 与 `disabled: true` 后重跑探针。