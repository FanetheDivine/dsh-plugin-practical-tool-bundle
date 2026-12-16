# Research: 优化后台任务等待提示词并精简 job_output 工具定义

**Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

## R1 同时覆盖原生预设与 PTC 预设的 `job_output` 机制

**Decision**: 在 `job-background-wait` 行中通过 `host.tools.registered('job_output', agent)`（缺失时回退 `host.tools.get('job_output', agent)`）读取会话可见的底层 `job_output` 定义，并在 `agent.ctx.tools.register(shadow)` 注册作用域影子定义。

**Rationale**:
- 宿主 `@deepseek-ai/dsh-tools` 的 `ToolsService.registered(name, scope)` 直接沿 `layers` 作用域链解析可见注册，绕开 PTC 根注册表 `get(name)` 仅识别 `run_code` 的限制。
- 预设内置的 `@deepseek-ai/dsh-tool-jobs` 运行在预设层（`agent.ctx` 的父作用域），`agent.ctx.tools.register(shadow)` 注册在 `agent` 自身作用域，按近层遮蔽远层规则同时生效于原生根（模型工具声明表）与 PTC 根（`PtcToolRegistry.bindings()` 渲染的 `tools:sdk` 声明与程序调用）。
- 同步前先释放本行持有的旧影子，确保 `registered()` 读到的是底层原始定义而非自身覆盖后的定义，防止重复包裹 `execute`。

**Alternatives considered**:
- 仅使用 `host.tools.get('job_output', agent)`：PTC 根的 `get()` 只认 `run_code`，会漏掉 PTC 预设。
- 归属到 `slim-tool-schema` 行：`slim-tool-schema` 主动跳过 PTC 预设，且与 `job-background-wait` 独立开关会导致系统提示词与 `job_output` 描述脱节。

## R2 越界传入 `wait` 与 `timeout_ms` 的运行时处理

**Decision**: 包装 `execute`（及存在时的 `presentCall`），若入参为对象且含 `wait` 或 `timeout_ms` 属性，浅拷贝移除这两个键后再透传给底层实现；原始 `finalizeContent`、`output`、`presentResult`、`isConcurrencySafe` 等成员通过浅克隆原样保留。

**Rationale**:
- 宿主 `defineTool` 生成的 `execute` 内部闭包使用注册时的原始 JSON Schema 校验参数，其中 `wait` 与 `timeout_ms` 均为可选字段；剥离这两个字段后调用原始 `execute` 既能通过校验，又保证 `args.wait === true` 分支永不触发。
- 剥离并忽略多余字段可避免模型偶发携带已移除参数时整步报错，符合已确认的 `D-006` 决策。

**Alternatives considered**:
- 直接沿用原始 `execute` 不做包装：若模型凭记忆传 `wait: true`，宿主仍会进入阻塞等待逻辑。
- 按裁剪后 Schema 抛出 `ToolArgsError`：违背 `D-006`，在模型幻觉传参时会增加不必要的重试轮次。

## R3 `## Background jobs` 提示词与 `job_output` 描述成对去重

**Decision**: 在 `src/job-background-wait/rule.ts` 集中导出定稿常量 `JOB_WAIT_RULE`、`JOB_OUTPUT_TOOL_NAME`、`JOB_OUTPUT_DESCRIPTION` 与 `REMOVED_JOB_OUTPUT_PARAMETERS`，供运行代码与测试共同引用。

**Rationale**:
- `JOB_OUTPUT_DESCRIPTION`（`Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.`）承载“非阻塞读取最新输出或已完成结果”的工具契约。
- `JOB_WAIT_RULE` 承载 5 条编排规范（慢命令后台+结束本轮、延迟后台 `sleep`+结束本轮、记录 id+等通知不轮询不前台 `sleep` 不提前取结果、独立步骤并行不重复、通知后收尾+`job_kill` 清理），段内与工具描述无重复。

**Alternatives considered**:
- 在两处文案里分别说明读取最新输出或等待通知：造成语义重复，增加提示词噪音。

## R4 依赖注入与生命周期回退

**Decision**: `job-background-wait` 的 `inject` 扩展为 `['systemPrompt', 'tools', 'agents']`，在 `apply(ctx)` 内通过 `ctx.effect` 分别托管系统提示词瀑布监听与 `job_output` 影子注册表；影子同步在 `agent/created`、`agent/disposed` 与 `tools/change` 三个事件上受防重入守卫保护。

**Rationale**:
- 与 `slim-tool-schema` 的事件驱动模式一致，行停用时两个 `ctx.effect` 清理函数一并释放监听与全部作用域影子，系统提示词与 `job_output` 定义同步无损恢复宿主原样。

**Alternatives considered**:
- 仅在 `agent/created` 挂载、不监听 `tools/change`：宿主重载 `tool-jobs` 或其他插件变更工具表后影子会过时。

## R5 测试与文档同步范围

**Decision**:
- `tests/job-background-wait.test.ts`：覆盖 `inject` 断言、定稿 `JOB_WAIT_RULE` 内容、原生与 PTC 双模式 `job_output` Schema 裁剪与描述替换、`wait`/`timeout_ms` 执行期剥离、`tools/change` 重同步、不可见不注册、停用无损回退与幂等性。
- 文档同步：`README.md`、`rows/job-background-wait/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/known-risks.md`、`cordis.patch.yml` 注释与 `CHANGELOG.md`。
- 实机验证：在独立 DSH 测试实例上验证简洁模式、标准模式与 PTC 模式发往模型的系统提示词与 `job_output` Schema/描述，并保留实机运行现场供用户人工验收。

**Rationale**: 满足宪章原则 II（测试同步）与原则 III（文档结构）。
