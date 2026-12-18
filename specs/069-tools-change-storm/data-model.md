# Data Model: 合并优化 Agent 工具行并消除工具变更事件风暴

**Feature Branch**: `fix/069-tools-change-storm` | **Date**: 2026-12-18

## 1. `agent-tools` 行配置

| 字段 | 类型 | 默认值 | 约束与语义 |
| --- | --- | --- | --- |
| `slimToolSchema` | `boolean` | `true` | 控制原生会话工具 Schema 影子裁剪；关闭时不注册监听与影子 |
| `jobBackgroundWait` | `boolean` | `true` | 控制后台任务等待提示词与 `job_output` 影子；关闭时不注册提示词瀑布与影子 |
| `bashInsteadOfPwsh` | `boolean` | `true` | 控制 Windows `danger-full-access` 会话的 Git Bash 替代；关闭时不探测也不挂载 |
| `bashPath` | `string \| undefined` | `undefined` | 可选 Git Bash 可执行路径；缺省或空白时沿用自动探测 |

- 宿主 `Config` schema 负责类型校验与默认值填充；`resolveAgentToolsConfig` 对缺省或非布尔值回落默认开启，对空白路径回落 `undefined`。
- 配置面板只提交与当前有效值不同的字段：布尔字段使用 `set`，清空已设置路径使用 `unset`，非空路径差异使用 `set`。

## 2. 工具变更协调状态

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `listeners` | `Set<() => void>` | 当前已订阅 `tools/change` 的三个能力回调集合，每个能力各一个回调 |
| `suppressDepth` | `number` | 同步写入屏蔽深度，大于 0 时忽略宿主发出的 `tools/change` |
| `dirty` | `boolean` | 当前合批窗口内是否已有待刷新事件 |
| `scheduled` | `boolean` | 是否已安排微任务刷新 |

### 状态流转

1. 外部 `tools/change` 到达且 `suppressDepth === 0` → `dirty = true`；未安排微任务时 `scheduled = true` 并 `queueMicrotask`。
2. 微任务执行 → 复位 `scheduled`，若无待刷新则返回；否则复位 `dirty` 并按订阅快照调用各能力同步回调。
3. 能力在 `suppressToolsChange` 内执行释放、注册与限制写入 → 宿主同步发出的事件看到 `suppressDepth > 0` 直接忽略，不改变 `dirty` 与 `scheduled`。
4. 订阅释放 → 从 `listeners` 移除并调用该订阅自己的 `host.on` 释放函数；无订阅时待执行微任务因监听为空而空转返回。
5. `suppressDepth` 在 `finally` 中递减，保证写入异常不泄漏屏蔽状态。

## 3. 三个能力持有状态

| 能力 | 状态载体 | 写入路径 |
| --- | --- | --- |
| `slim-tool-schema` | 每 Agent 影子 disposer 数组映射 | 释放旧影子、读取底层定义、注册裁剪影子 |
| `job-background-wait` | 每 Agent `job_output` 影子 disposer 映射 | 释放旧影子、读取底层定义、注册裁剪影子 |
| `bash-instead-of-pwsh` | 每 Agent `SwapState` 与在途挂载 Promise 映射 | 隔离 `shell` 领域子插件、`tools.restrict` 隐藏 `pwsh`、释放回滚 |

全部写入路径均包裹在 `suppressToolsChange` 中；`agent/created`、`agent/disposed`、`session/event` 的沙箱模式处理保持原有立即生效流程。

## 4. 客户端配置面板状态

| 状态 | 来源 | 说明 |
| --- | --- | --- |
| `form` | 槽位 `PluginConfigViewProps.form` | 宿主配置命名空间快照与修订栅栏写入操作 |
| `summary` | `view === 'summary'` | 行列表摘要文案 |
| `loading` / `unavailable` | `form` 缺失或 `state.status` | 等待宿主配置命名空间或部署未提供 |
| `readOnly` | `state.writable === false` | 仅查看当前配置 |
| `draft` | 本地草稿 | 三个开关值与 `bashPath` 文本 |
| `saving` / `failed` | 保存过程 | 保存中禁用控件并阻止重复提交，失败显示提示 |

## 5. 工具变更探针

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `activeListeners` | `number` | 当前有效订阅数量 |
| `toolsChangeEvents` | `number` | 宿主传入协调器的 `tools/change` 总数 |
| `suppressedEvents` | `number` | 屏蔽区间内忽略的事件数 |
| `batchesScheduled` / `batchesFlushed` | `number` | 已安排与已执行的微任务批次数 |
| `listenerRuns` / `maxListenersPerBatch` | `number` | 监听调用总数与单批最大调用数 |
| `flushDurationTotalMs` / `flushDurationMaxMs` | `number` | 单批监听回调总耗时与最大耗时 |
| `syncDurationTotalMs` / `syncDurationMaxMs` | `number` | 单能力同步累计与最大耗时 |
| `syncs` | `Record<string, number>` | 按能力标签统计的同步次数 |
| `features` | `Record<string, number>` | 精简工具影子注册释放、`job_output` 影子注册释放与 pwsh 替换挂载卸载装饰计数 |
| `errors` | `number` | 监听回调抛错次数 |
| `lastFlushAt` | `number \| null` | 最近一次批刷新完成时刻，毫秒时间戳 |

探针按宿主 `agents` 服务对象隔离，仅保存计数、耗时、时间戳与能力名；GET 返回快照副本，POST `reset` 清空计数，POST `stress` 仅在 `DSH_PRACTICAL_TOOLS_PROBE=1` 时通过活跃 Agent 作用域 `tools.register()` 与释放函数执行 N 轮真实写入，并在响应前清理临时工具与等待批刷新完成。
