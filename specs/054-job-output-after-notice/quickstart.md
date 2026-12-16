# Quickstart: 验证后台任务提示词与 job_output 精简

**Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

## 1. 本地自动化验证

在工作树根目录执行：

```bash
pnpm format
pnpm check
```

验证重点：
- `tests/job-background-wait.test.ts` 全部通过（定稿提示词替换、原生与 PTC 双模式 `job_output` 影子裁剪、`wait`/`timeout_ms` 参数剥离、`tools/change` 重同步、不可见不注入与停用回退）。
- `pnpm build`、类型检查、lint 与打包回归测试全部通过。

## 2. 真实 DSH 宿主实机验证

在隔离测试环境加载当前构建产物，启动带请求体抓取（mock LLM 或拦截器）的 DSH 宿主，分别新建以下会话并核对实际发往模型的请求体：

1. **简洁模式（`lite`）**：
   - 系统提示词包含 1 处 `## Background jobs` 且与定稿 5 条逐字一致；宿主原文 `Track every background job id you start. You are notified in-session when a job finishes — do not busy-poll` 出现 0 次。
   - 请求工具表中 `job_output` 的 `description` 为 `Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.`，`parameters.properties` 仅含 `job_id`，不含 `wait` 与 `timeout_ms`。
2. **标准模式（`standard`）**：
   - 与简洁模式一致，系统提示词与 `job_output` 工具声明均生效。
3. **PTC 模式（`ptc`）**：
   - 系统提示词包含 1 处定稿 `## Background jobs` 段。
   - 系统提示词 `tools:sdk` 段中的 `job_output` 绑定描述为定稿文本，入参类型仅含 `job_id`，不含 `wait` 与 `timeout_ms`。
4. **停用回退**：
   - 停用 `job-background-wait` 行后，系统提示词恢复宿主 `tool:jobs` 原文，`job_output` 恢复包含 `wait` 与 `timeout_ms` 的宿主原始定义。

按用户要求，实机验证完成后保留运行中的测试环境与访问入口供人工验收。
