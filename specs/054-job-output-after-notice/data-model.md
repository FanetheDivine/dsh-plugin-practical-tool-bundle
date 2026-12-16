# Data Model: 优化后台任务等待提示词并精简 job_output 工具定义

**Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

## 1. 提示词与工具描述常量（`src/job-background-wait/rule.ts`）

| 标识符 | 值 / 结构 | 用途 |
| --- | --- | --- |
| `HOST_SECTION_NAME` | `'tool:jobs'` | 定位宿主自带后台任务提示段 |
| `JOB_TOOL_NAMES` | `['job_output', 'job_list', 'job_kill']` | 判定会话可见后台任务工具的名称集合 |
| `JOB_OUTPUT_TOOL_NAME` | `'job_output'` | 影子替换的目标工具名 |
| `REMOVED_JOB_OUTPUT_PARAMETERS` | `['wait', 'timeout_ms']` | 从 `job_output` Schema 与运行参数中移除的等待参数 |
| `JOB_OUTPUT_DESCRIPTION` | `'Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.'` | 替换后的 `job_output` 顶层描述 |
| `JOB_WAIT_RULE` | 标题 `## Background jobs` 与 5 条定稿英文规则 | 替换 `tool:jobs` 段的系统提示词文本 |

## 2. `job_output` 工具定义变换（`src/job-background-wait/shadow.ts`）

| 字段 | 变换前（宿主原始定义） | 变换后（作用域影子定义） |
| --- | --- | --- |
| `name` | `'job_output'` | `'job_output'`（不变） |
| `description` | 宿主原始描述 | `JOB_OUTPUT_DESCRIPTION` |
| `parameters.properties` | `{ job_id, wait, timeout_ms }` | `{ job_id }`（移除 `wait`、`timeout_ms`） |
| `parameters.required` | `['job_id']`（若含被移除项一并过滤） | 仅保留未被移除的必填项 |
| `execute(args, exec)` | 宿主原执行函数（支持 `args.wait === true` 阻塞等待） | 先剥离 `args` 中的 `wait` 与 `timeout_ms` 后透传原 `execute` |
| `presentCall(args)` | 宿主原卡片呈现函数（可选） | 存在时先剥离 `wait` 与 `timeout_ms` 后透传原 `presentCall` |
| `output` / `finalizeContent` / `presentResult` / `isConcurrencySafe` 等 | 宿主原成员 | 浅克隆原样保留 |

## 3. 作用域影子状态表与生命周期

| 状态 | 结构 | 转换触发 |
| --- | --- | --- |
| 活跃影子映射 | `Map<AgentLike, () => void>` | 记录每个已挂载 `agent` 对应的 `tools.register()` 清理函数 |
| 防重入标志 | `syncing: boolean` | 保护 `syncAll`、`onCreated`、`onDisposed` 与停用清理，避免注册/注销触发 `tools/change` 递归 |
| 创建 / 重同步 | 先注销旧影子 -> `resolveJobOutput(host.tools, agent)` -> 命中则注册新影子 | 插件启动、`agent/created`、`tools/change` |
| 会话销毁 | 注销该 `agent` 影子并删除键 | `agent/disposed` |
| 行停用 / 卸载 | 解除全部事件监听并注销全部影子 | `ctx.effect` 清理回调 |
