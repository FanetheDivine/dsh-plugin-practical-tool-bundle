# Quickstart: 统一后台任务等待规范

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

## 前置条件

- Node ≥ 24.9，pnpm 11
- 依赖已安装：`pnpm install`
- 真机验证需要可写的 DSH profile，且本包以 `plugin_manager` 安装

## 本地验证

```sh
pnpm test:code --reporter=verbose tests/job-background-wait.test.ts
pnpm check
pnpm build
```

`pnpm check` 含类型检查、lint 与 `code` 项目测试；`pnpm build` 末尾运行 `test:dist`，覆盖打包内容。

## 单元测试场景

| 场景 | 断言 |
| --- | --- |
| 可见 `job_output` | 装配结果中 `tool:jobs` 的文本等于规则常量，段落数不变 |
| 不可见 `job_output` | 装配结果与输入逐字一致 |
| 装配缺 `toolSet` | 装配结果与输入逐字一致 |
| 段不存在 | 装配结果与输入逐字一致（不新增段） |
| 同一装配重复经过 | 结果幂等 |
| 停用本行 | 监听释放，装配回到宿主原文 |
| 段序与上下文 | `sections` 顺序、`contexts`、`variables` 不被改动 |

## 真机验证

1. 在 DSH 的 Plugins 页安装本包并确认 `job-background-wait` 行处于启用状态。
2. 分别用 `standard`、`ptc`、`lite` 与一个自建（可挂 `tool-executor-ptc`）预设新建会话。
3. 每个会话发一句：「跑一条 `sleep 10` 的命令，等它结束后报告当前时间」。
4. 观察：回合在 `run_in_background` 之后立即结束；本回合内没有前台 `sleep` 与 `job_output` 空读；通知到达后下一步用 `job_output` 取回输出。
5. 停用该行，在同一会话再发同类请求：模型回到宿主原文行为，提示词恢复原样。
6. 用 `minimal` 预设新建会话：提示词与未安装本包时逐字一致。

## 验收对照

| 判据 | 来源 |
| --- | --- |
| 每个预设都注入规则 | spec SC-001 |
| 会话内后台任务指引只有一段 | spec SC-002 |
| 无 job 工具会话不出现规则 | spec SC-003 |
| 停用后逐字回退 | spec SC-004 |
| 真机回合与轮询次数 | spec SC-005 |
| `minimal` 不受影响 | spec SC-006 |
| job 工具契约不变 | spec SC-007 |