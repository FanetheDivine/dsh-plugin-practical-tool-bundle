# Quickstart: 简洁模式系统提示词缺陷修复

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

## 前置条件

- Node ≥ 24.9，pnpm 11
- 依赖已安装：`pnpm install`
- 真机验证使用 `.dsh/skills/real-device-test/` 的隔离 profile 工作流，Windows 环境需要可用的本机 Git Bash

## 本地验证

```sh
pnpm test:code --reporter=verbose tests/job-background-wait.test.ts tests/bash-instead-of-pwsh.test.ts
pnpm format && pnpm check
pnpm build
```

`pnpm check` 含类型检查、lint 与 `code` 项目测试；`pnpm build` 末尾运行 `test:dist`。

## 单元测试场景

| 场景 | 断言 |
| --- | --- |
| `toolStep.declarations` 命中任一 job 工具 | `tool:jobs` 文本等于规则常量，段落数与顺序不变 |
| PTC 根只声明 `run_code` 且 `tools:sdk` 顶层声明 job 工具 | 同上；注释提及工具名或无顶层声明的场景不替换 |
| 无 job 工具或无 `toolStep` | 装配结果与输入逐字一致 |
| 缺少 `tool:jobs` 段 | 不新增段落，装配结果与输入逐字一致 |
| 重复经过瀑布 | 结果幂等，`contexts` 与 `variables` 不变 |
| 停用后台任务行 | 监听释放，装配回到宿主原文 |
| 替换生效会话装配 | `tool:bash` 文本为空串，`tool:pwsh` 文本与其余内容不变 |
| 非替换会话装配 | `tool:bash` 与 `tool:pwsh` 原文保持 |
| 会话切回受限模式或销毁 | 不再置空 `tool:bash` |
| 停用替换行 | 监听释放，装配恢复处理前结果 |

## 真机验证

1. 按 `real-device-test` 流程在隔离 profile 装载当前 worktree 构建产物，启用 mock provider 记录 `requests.jsonl`。
2. 在 Windows 上新建简洁模式会话并发送一条消息。
3. 读取实际发往模型的系统提示词：
   - 包含 `## Background jobs` 与 5 条规则全文；`Track every background job id you start` 出现 0 次。
   - `Check the [exit code: N] marker on every bash result; investigate failures before moving on.` 出现 0 次。
   - `Non-zero exits are reported as [exit code: N] markers` 与 Windows 被杀进程说明出现 1 次。
4. 分别用标准模式、`ptc` 与自建预设新建会话：可见 job 工具的会话包含等待规则；PTC 会话的 job 工具通过 `tools:sdk` 段声明；`minimal` 提示词与改动前逐字一致。
5. 停用 `job-background-wait` 行：已打开与新建会话恢复宿主 `tool:jobs` 原文；重新启用恢复规则。
6. 停用 `bash-instead-of-pwsh` 行或将会话切到 `workspace-write`：确认不再执行退出码段去重，`pwsh` 保持可用。
7. 执行非零退出命令与中断命令，核对返回的 `[exit code: N]` / `[killed by signal: X]` 标记与保留的退出码说明一致。
8. 检查浏览器控制台无新增报错。

## 验收对照

| 判据 | 来源 |
| --- | --- |
| 简洁模式包含 `## Background jobs` 全文 | spec SC-001 |
| 后台任务只保留一种说法 | spec SC-002 |
| 多预设与不可见工具会话 | spec SC-003 |
| 停用行逐字回退 | spec SC-004 |
| 真实请求体与浏览器无报错 | spec SC-005 |
| `minimal` 与工具契约不变 | spec SC-006 |
| Windows 只保留一套退出码说明 | spec SC-007 |
| 非替换场景逐字不变 | spec SC-008 |
| 退出标记与说明一致 | spec SC-009 |
