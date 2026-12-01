# Research: 简洁模式优化、工具 Schema 精简行与官方功能开关重构

所有结论来自 `@deepseek-ai/dsh` `0.2.2-rc.5` 安装源码核查与临时隔离 profile 实机探针测试。

## R-001 独立「精简工具 Schema」行的挂载机制

- **Decision**: 新增宿主功能行 `slim-tool-schema`（模块入口 `dsh-plugin-practical-tool-bundle/slim-tool-schema`）。启用时订阅 `agent/created` 与已有 live agents，在每个使用原生执行器的 `agent.ctx` 作用域内，通过 `agent.ctx.tools.register(slimmedDefinition)` 对可见的 `bash`、`pwsh`、`edit`、`write` 四个工具注册作用域影子定义（`tools.register` 作用域层天然覆盖外层/预设层的同名工具定义），并监听 `tools/change` 与卸载清理。
- **Rationale**:
  - 查核 `dsh-tools/src/index.ts`：
    1. `setExecutor()` 卸载时故意保留 `record.executor = undefined`（`ToolExecutorUnavailableError`）防止回落，无法在运行中热卸载。
    2. `tools.register()` 在 `agent.ctx` 作用域注册同名工具时，按 `ToolsService.view(scope)` 规则（第 219-225 行），`own` 层的定义**直接覆盖**全局层与预设层同名定义，并且 `effect` 卸载时直接从 `own.tools` 删除，立刻无损恢复外层/预设层原始定义！
    3. 完全复用官方 `NativeToolExecutor`（以及 `ToolExecutionPipeline`、并发调度、取消、日志、`pre-execute`/`post-execute` 拦截器），**零执行器替换、零额外 `@deepseek-ai/dsh-tools` 依赖**！
    4. 对于 PTC 等自定义执行器会话（例如 `ptc` 预设挂载 `@deepseek-ai/dsh-tool-executor-ptc`），通过 `agentPresets.inspectCompositions(agent.ctx)` 检查活动模块中是否含 `@deepseek-ai/dsh-tool-executor-ptc`（或其它自定义执行器），有则直接跳过，不改写 PTC SDK。
    5. 影子定义直接复用原 `ToolDefinition` 的 `output`、`execute`、`projectContent`、`finalizeContent`、`timeoutMs`、`isConcurrencySafe`、`presentCall`、`presentResult` 全部回调，仅在返回给模型的 `description`（仅 `bash`/`pwsh`）与 `parameters`（移除 `properties.sandbox_permissions`、`properties.justification` 以及 `required` 中对应项）上做纯浅克隆裁剪。
    6. `defineTool` 的 `execute` 闭包校验的是原始 `parameters`（`sandbox_permissions` 与 `justification` 本来都是可选字段），所以模型不传它们时 100% 通过校验，原执行逻辑与前端卡片完全不受影响。
  - **关键细节**：`agent.ctx.tools.get(name, agent)` 若已经注册了影子定义会读到自己，因此只在 `agent.ctx` 层尚未注册（或通过先读未加影子前的原始定义、或监听 `tools/change` 时先释放旧影子再重读原始定义）即可安全处理工具重注册（例如 `tool-bash` 随 `jobs` 服务上下线替换定义）。为避免 `tools/change` 重入循环，维护一个 `syncing` 标志忽略自身注册/卸载引发的 `tools/change`。
- **Alternatives Considered**:
  - 在 `agent.ctx` 上调用 `tools.setExecutor()`：卸载后留下 `record.executor = undefined`，该 live Agent 后续步骤会直接抛 `ToolExecutorUnavailableError`，无法热停用；且强依赖 `@deepseek-ai/dsh-tools/pipeline` 内部导出。
  - 在 `llm/stream` 瀑布流中改写 `options.tools`：`agent-loop` 在 `buildRequest()` 中已经将 `options` 和 `request/header` 事件 `deepFreeze` 并落盘，`llm/stream` 明确禁止改写带 `markAgentLoopRequest` 的冻结请求，且会导致 session 日志记录的 `request/header` 与实际发送的工具不一致。
  - 直接在 `preset-lite` 里写死：与用户「独立成一个可开关插件行」的需求不符。

## R-002 `bash` 与 `pwsh` 顶层描述裁剪文案

- **Decision**:
  - 对 `bash` 工具顶层 `description`，裁剪沙箱相关句，保留核心执行规则（独立 shell、`workdir` 代替 `cd`、`$DSH_*` 环境变量、长输出截断与文件保存、先写 `description` 再写 `command`、删除/移动前核对绝对路径与 `${VAR:?}` 防空变量）。
  - 对 `pwsh` 工具顶层 `description`，裁剪 `[sandbox: ...]` 及整段 Windows 受限令牌（`ConstrainedLanguage` / named-pipe `EPERM`）说明，保留核心执行规则（独立 pwsh、`workdir` 代替 `cd`、Windows 路径与 `$env:NAME`、`$env:DSH_*`、长输出截断、强杀 `[exit code: 1]`、先写 `description` 再写 `command`、删除/移动前核对绝对路径、不修改 `$HOME` 等自动变量）。
  - 对 `edit` 与 `write`，顶层 `description` 本身已极短（1 句），保持原样不变，仅删除 `parameters.properties.sandbox_permissions` 与 `parameters.properties.justification`。
- **Rationale**: 原 `tool-pwsh` 在 Windows 下仅沙箱段落就超过 140 词，清理后显著减重，同时保留每一条非沙箱的正确性规则。

## R-003 「官方功能开关」直接写 profile `cordis.patch.yml` 的实现与 `!!js` 保护

- **Decision**:
  - 声明式清单收敛为 6 项经实测安全的直接引入 DSH 宿主行功能：`schedule`（`schedule`、`ui-schedule`）、`plan`（`ui-plan`）、`present`（`deliverable-file-references`）、`harnessDevContext`（`harness-dev-context`）、`mcpResources`（`mcp-resources`）、`workspaceDependencies`（`workspace-dependencies`）。
  - 停用（`enabled: false`）：对每条受管宿主行，调用 `ctx.pluginManager.setPluginEnabled(entryId, false)`，复用宿主的文件锁、`cordis.patch.yml` 注释保留与 HMR 热重载。
  - 启用/恢复（`enabled: true`）：
    - 普通行：调用 `ctx.pluginManager.setPluginEnabled(entryId, true)`（`writePluginEnabled` 会自动把与 bundle 默认一致的 `{ id, disabled: true }` 覆写整条删掉，不留垃圾）。
    - **`!!js` 条件停用行（如 `workspace-dependencies`）**：`dsh-plugin-manager/src/patch.ts` 源码第 48-52 行证实，`implied()` 只把字面布尔值视为匹配，`!!js` 永远不匹配，所以 `setPluginEnabled(entryId, true)` 会在 `cordis.patch.yml` 写入 `disabled: false`，导致非 Desktop 环境下启动报 `ValidationError: $.source missing required value`。
    - **安全处理**：在读取功能状态时检查 `profileContext.patchPath` 中是否存在对该行的显式 `disabled: true` 覆写；当某行本身属于条件停用行（如 `workspace-dependencies`）且未在 profile 中被用户手动禁用、当前在 loader 中已处于停用时，将其标记为 `conditionalOff`（环境未启用），禁用切换或恢复时仅删除 profile 中的显式 `disabled: true` 覆写并触发 `hmr.reconcileProfile()`，绝不向 `cordis.patch.yml` 写入 `disabled: false`。
- **Rationale**: 兼顾「直接复用官方 `pluginManager`」与「实机发现的 `workspace-dependencies` `!!js` 保护」。
- **Alternatives Considered**:
  - 对所有行无条件调用 `pluginManager.setPluginEnabled(id, true)`：实测在非 Desktop 环境会写入 `disabled: false` 并引发 `ValidationError`。
  - 自行绕开 `pluginManager` 手写全部 YAML 操作：重复造锁与 HMR 协调逻辑；只在恢复条件停用行时清理我们自己的 `disabled: true` 覆写并在 `hmr.runExclusive` 内触发 `reconcileProfile`（或若 profile 中无覆写则直接返回无需修改）最稳妥。

## R-004 精简 `codex-behavior` 提示词

- **Decision**: 将 `src/codex-behavior/prompts.ts` 与 `src/codex-behavior/index.ts` 从三段（~220 词）精简为两段（~95 词，降幅 >55%）：
  - `codex:concise-updates`（order `100`）：`CONCISE_UPDATES`
  - `codex:evidence-stop-loss`（order `110`）：`EVIDENCE_AND_STOP_LOSS`（含证据闭环硬规则 + 止损收敛核心规则）
- **Rationale**: 保留 persona 之后、工具规则之前的段序区间（100/110），不含 `{{...}}` 与模型名，静态前缀 100% 稳定。

## R-005 依赖清理与版本锁定

- **Decision**:
  - 移除 `official-features` 的 `storageDomain` 后，全仓库不再使用 `@deepseek-ai/dsh-storage-domain` 与 `zod`（需先全仓 grep 确认无其他引用）。
  - 如全仓无引用，从 `package.json`（`peerDependencies`、`devDependencies`）与 `pnpm-workspace.yaml`（`minimumReleaseAgeExclude`）同步清理 `@deepseek-ai/dsh-storage-domain`、`@deepseek-ai/dsh-storage`、`zod`（需先核查 `tests/` 是否使用 `@deepseek-ai/dsh-storage`）。
  - `slim-tool-schema` 仅使用 `Context` 与结构化类型接口，无需新增任何 `@deepseek-ai/dsh-*` 运行时依赖。
