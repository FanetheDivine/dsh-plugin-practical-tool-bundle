# Research: 升级 DSH 宿主至 0.4.0-alpha.1 并完成全链路适配与实机验证

## External References

| Source | Public URL | Cached Path |
| --- | --- | --- |
| DSH `0.4.0-alpha.1` 源码仓库标签 `dsh-v0.4.0-alpha.1` | https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-alpha.1 | — |
| `@deepseek-ai/dsh@0.4.0-alpha.1` npm 包元数据 | https://www.npmjs.com/package/@deepseek-ai/dsh/v/0.4.0-alpha.1 | — |

## Repository Findings

- **当前版本锁定与构建配置**：
  - `package.json` 当前将 14 个 `@deepseek-ai/dsh-*` 开发依赖锁定为 `0.3.0-rc.5`，`peerDependencies` 声明为 `>=0.3.0-rc.5`，`cordis` 为 `~4.2.1`，`schemastery` 为 `~3.20.1`，`cordis-plugin-loader` 为 `~1.2.1`。
  - `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 列出全部直接与传递 `@deepseek-ai/*` 包版本；`tests/dependency-versions.test.ts` 校验所有 `@deepseek-ai/dsh-*` 版本一致、`peerDependencies` 下界匹配且与 `pnpm-lock.yaml` 对齐。
  - `tsdown.config.ts` 的 `PLATFORM_MODULES` 包含 `@deepseek-ai/dsh-client-web-react`、`@deepseek-ai/dsh-client-ui-attachment` 与 `@deepseek-ai/dsh-client-schema-form`；上游 `packages/client/web/src/platform.ts` 已移除这 3 个模块，新增 `zod`、`@tanstack/react-virtual`、`@deepseek-ai/dsh-client-store` 与 `@deepseek-ai/dsh-client-ui-dockkit`。

- **已确认 7 处破坏性变更（对照上游 `dsh-v0.4.0-alpha.1`）**：
  1. **PTC 工具注册查询 API 变更**：上游 `ToolsService` 移除 `registered(name, scope)`，改为 `getRegistration(name, scope)`。PTC 模式下 `tools.get(name, agent)` 仅返回 `run_code`。本地 `src/job-background-wait/shadow.ts`（`resolveJobOutput`）与 `src/change-workdir/shell-workdir.ts`（`resolveShellTool`）回退到 `tools.get()`，在 PTC 模式下会静默失效。
  2. **PTC `tools:sdk` 段落格式变更**：上游 `packages/core/tool-registry-ptc/src/ts-types.ts`（`renderToolsSdk`）不再渲染 2 空格缩进接口属性 `  job_output:`，改为按工具渲染 ``Available `run_code` tool `job_output`:`` 与 `tools.job_output:`。`src/job-background-wait/index.ts` 的 `declaresSdkTool` 正则 `/^[ \t]{2}${escaped}(?:\?)?\s*:/m` 恒返回 `false`。
  3. **`agent/request-error` 事件移除**：上游 `packages/core/agent/src/runtime-types.ts` 移除 `agent/request-error`，替换为 waterfall 事件 `agent/request-finish`（`RequestFinishPayload` 含 `config.provider` 与 `reason`，仅当 `reason.kind === 'error'` 或 `'aborted'` 时存在 `reason.failure`）。`src/reasoning-reset/index.ts` 仅监听 `agent/request-error`。
  4. **压缩配置 `retainTail` 默认值为 `false`**：上游 `packages/compaction/compaction-basic/src/config.ts` 中 `retainTail` 默认 `false`（仅 `retainTail: true` 时 `retainRatio` / `retainTokens` 才生效），且移除 `compactionRetries`。本地 `src/compaction-config.ts`、`src/official-features/index.ts` 与 `src/client/compaction-config.tsx` 仅传递 `{ thresholdRatio, retainRatio }`。
  5. **`lite-send-message` 中 `agent` 与 `SubagentsService` 契约变更**：上游 `packages/subagent/subagent/src/index.ts`、`packages/core/tools/src/contracts.ts` 与 `packages/core/system-prompt/src/index.ts` 中，`exec.agent`、`AssembleContext.agent` 以及 `subagents.namesOf` / `resolveName` / `sendMessage` 的首参均为 `Agent` 实例，且 `resolveName(caller, name, signal)` 的 `signal` 为必传 `AbortSignal`。本地 `src/lite-send-message/index.ts` 将 `agent` 按 `string` 类型声明与判空，且未向 `resolveName` 传递 `AbortSignal`。
  6. **前端 `PLATFORM_MODULES` 漂移**：`tsdown.config.ts` 需同步 `packages/client/web/src/platform.ts` 的外部依赖列表。
  7. **移动端布局重构导致 `assets/mobile.css` 失效**：上游移除 `@deepseek-ai/dsh-web-mobile`，改由 `packages/client/ui-layout/src/client/AppFrame.tsx`（`data-sidebar-drawer`、`data-sidebar-collapsed`、`data-shell-leading`）与 `packages/client/ui-sidebar/src/client/HeaderLeadingControls.tsx`（`data-sidebar-opener`）提供响应式抽屉布局。`assets/mobile.css` 大量规则依赖 `[data-mobile-nav="frame"]`、`[data-mobile-nav="toggle"]`、`[data-mobile-nav="files"]` 及旧版 CSS Module 哈希类名，在新版 DOM 中全部失配。

- **已核对兼容的核心契约与上游依赖版本**：
  - `@deepseek-ai/dsh@0.4.0-alpha.1` 声明依赖 `@deepseek-ai/cordis` `~4.2.2-alpha.3`、`@deepseek-ai/schemastery` `~3.20.2-alpha.3`、`@deepseek-ai/cordis-plugin-loader` `~1.2.2-alpha.3`、`@deepseek-ai/cordis-plugin-include` `~1.2.2-alpha.3`，Node.js 要求 `^24.22.3 || >=26.13.1`。
  - `src/` 内无 3 参数布尔 `ctx.on`/`ctx.once` 调用，无 `'remote.*'`/`'connection.*'`/`'uiSession.*'` 点号服务名。
  - `LocalBashExecutor`（`bash-instead-of-pwsh`）、`workingDirectory`、`SkillProvider`、`agentPresets`、`systemPrompt`、`session-persistence-jsonl` 两级目录、`ui-slots`、`ui-sidebar-files`、`ui-sidebar-documentpreview`、`ui-conversation`（`userText.register` 与 `conversation.user.text.node`）、`ui-workspace` 与 `open-in-app` 核心接口仍与本地用法匹配，仍需通过实机验证确认交互细节（如 `restart.tsx` 折叠态侧栏间距与 `sidebar-file-tools` DOM 交互）。

- **文档与规范约束**：
  - `.specify/constitution.md` 原则 I 约束全部 `@deepseek-ai/dsh-*` 锁定同版本、`peerDependencies` 使用 `>=<锁定版本>`、`cordis`/`cosmokit`/`schemastery` 与宿主一致并通过 `pnpm peers check`、受约束包列入 `minimumReleaseAgeExclude`。
  - 原则 II 约束单测禁止假 DOM/静态 HTML/mock 自测，且涉及前端 UI、DOM、宿主装载或前后端通信变更与 `dsh` 版本变更后须执行隔离实机测试并提醒用户目标版本号。
  - 原则 III 要求变更宿主版本说明时同步更新 `docs/known-risks.md`、`docs/how-it-works.md`、`README.md`（若用户可见行为变化）及 `CHANGELOG`。

## Technical Decisions

### Decision 1: 依赖与前端外部模块白名单对齐策略

- **Decision**:
  - `package.json` 中所有 `@deepseek-ai/dsh-*` 开发依赖锁定为 `0.4.0-alpha.1`，`peerDependencies` 中的 `@deepseek-ai/dsh-*` 更新为 `>=0.4.0-alpha.1`。
  - `cordis` 更新至 `~4.2.2-alpha.3`、`@deepseek-ai/cordis-plugin-loader` 更新至 `~1.2.2-alpha.3`、`@deepseek-ai/schemastery` 更新至 `~3.20.2-alpha.3`，`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 清理 `0.3.0-rc.5` 与旧 `cordis`/`schemastery` 条目并写入安装后 `pnpm-lock.yaml` 解析到的全部直接与传递 `@deepseek-ai/*` 精确版本。
  - `tsdown.config.ts` 的 `PLATFORM_MODULES` 同步为 `packages/client/web/src/platform.ts` 的 11 项冻结列表：`react`、`react/jsx-runtime`、`react-dom`、`react-dom/client`、`@deepseek-ai/cordis`、`zod`、`@tanstack/react-virtual`、`@deepseek-ai/dsh-client-store`、`@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-dockkit`。
- **Rationale**: 满足 `.specify/constitution.md` 原则 I 与原则 II（`dependency-versions.test.ts`），同时避免浏览器分包把宿主已冻结共享库重复打包。
- **Alternatives considered**: 保留旧版 `PLATFORM_MODULES` 或仅升级部分 `dsh-*` 包；会直接违反 `dependency-versions.test.ts` 或引发打包/运行时双实例冲突，故拒绝。

### Decision 2: `ToolsService.getRegistration()` 与 `tools:sdk` 解析适配

- **Decision**:
  - 在 `src/job-background-wait/shadow.ts`（`resolveJobOutput`）与 `src/change-workdir/shell-workdir.ts`（`resolveShellTool`）中，优先调用 `tools.getRegistration(name, agent)`，仅当宿主不提供 `getRegistration` 时回退到 `tools.registered(name, agent)` 与 `tools.get(name, agent)`。
  - 在 `src/job-background-wait/index.ts` 的 `declaresSdkTool` 中同时匹配新格式（``Available `run_code` tool `${name}`:`` 与顶层 `tools.${name}:`）和旧格式（2 空格缩进接口成员）。
- **Rationale**: 优先走 `0.4.0-alpha.1` 的官方 `getRegistration()` 与新 `tools:sdk` 格式，确保 PTC 模式下 `job_output` 影子化、等待规则注入与 `bash`/`pwsh` `workdir` 剥离正常生效，同时保留函数边界兼容性。
- **Alternatives considered**: 通过监听 `tools/change` 猜工具名；PTC 下 `tools.get()` 仅暴露 `run_code`，无法取得目标工具定义与 schema，故拒绝。

### Decision 3: `reasoning-reset` 迁移至 `agent/request-finish`

- **Decision**:
  - 在 `src/reasoning-reset/index.ts` 将事件订阅从 `agent/request-error` 迁移到 `agent/request-finish`。
  - 处理器检查 `payload.reason.kind === 'error'` 后再读取 `payload.reason.failure` 与 `payload.config.provider`；非错误分支（如完成或无失败对象的中止）必须直接委托 `next()` 且不触发剥离与重试。
  - 对失败分支沿用既有 `shouldReset`、`stripReasoning` 与 `next()` 瀑布流逻辑；`{ kind: 'retry' }` 返回形态按 `@deepseek-ai/dsh-agent` 的 `RequestFinishAction` 契约输出（`{ kind: 'retry' }` 或先调用上游退避再返回）。
- **Rationale**: 契合 `0.4.0-alpha.1` 的 `RequestFinishPayload` 与 `RequestFinishAction` 契约，避免漏判或误重试成功请求。
- **Alternatives considered**: 仅从 `agent/error` 事后补救；`agent/error` 属于 emit 通知而非拦截重试点，无法像 `agent/request-finish` 一样就地重试当前步，故拒绝。

### Decision 4: `compaction-config` 显式写入 `retainTail: true`

- **Decision**:
  - 在 `src/compaction-config.ts` 中，当保存或构建包含 `retainRatio` 的 `compaction-basic` 配置时显式保留 `retainTail: true`，读取时同步校验并返回有效配置；禁止写入已移除的 `compactionRetries`。
  - `src/client/compaction-config.tsx` 与 `src/official-features/index.ts` 保持现有用户可见表单字段（`thresholdRatio`、`retainRatio`），由写入映射确保在 `0.4.0-alpha.1` 下 `retainRatio` 真正起效。
- **Rationale**: 在不破坏现有 UI 交互与用户已有配置习惯的前提下，避免 `retainTail: false` 默认值使 `retainRatio` 静默归零。
- **Alternatives considered**: 在前端面板新增独立 `retainTail` 开关或改为暴露 `quoteRatio`；属于非必要交互变更，先保证现有两个配置项行为与先前一致。

### Decision 5: `lite-send-message` 适配 `Agent` 对象与必传 `AbortSignal`

- **Decision**:
  - 更新 `src/lite-send-message/index.ts` 中的类型声明与运行时判断：`agent` 与 `sender` 接收 `Agent` 对象（兼容提取 `agent.id` 用于空值校验与日志安全格式化），`resolveName(caller, name, signal)` 始终传入 `exec.signal ?? new AbortController().signal`。
- **Rationale**: 完全对齐 `@deepseek-ai/dsh-subagent`、`@deepseek-ai/dsh-tools` 与 `@deepseek-ai/dsh-agent` 的类型及运行时要求，消除 `JSON.stringify(agent)` 潜在循环引用或冗余输出风险。
- **Alternatives considered**: 通过 `String(agent)` 强转字符串；无法通过 `subagents.namesOf` / `resolveName` / `sendMessage` 的运行时校验，故拒绝。

### Decision 6: `assets/mobile.css` 基于 `AppFrame` 属性重写

- **Decision**:
  - 移除 `assets/mobile.css` 中全部 `[data-mobile-nav="frame"]`、`[data-mobile-nav="toggle"]`、`[data-mobile-nav="files"]` 及 `0.3.0-rc.5` 哈希类名（`ZKlsPq_trigger` 等）。
  - 改用 `0.4.0-alpha.1` `AppFrame`、`HeaderLeadingControls`、`SidebarRoot`、`WorkspaceBrowser`、`ConversationRoot`、`InputBar` 的稳定结构与属性：`[data-sidebar-drawer]`、`[data-sidebar-collapsed]`、`[data-sidebar-opener]`、`[data-composer-card]`、`[data-composer-input]`、`[class*="sidebarCol"]`、`[class*="footerActions"]`、`[class*="headerActions"]`、`[class*="modes"]`、`[class*="tools"]`、`[class*="primary"]` 等，并在无旧移动层 `!important` 压制时简化合理特异性，同时保持对 `328px` 抽屉宽度与 `min-height: 44px` 触控按钮尺寸的支持。
- **Rationale**: 适配 `0.4.0-alpha.1` 原生响应式框架并满足原则 VI 与 `real-device-test` C3 验收。
- **Alternatives considered**: 删除 `mobile` 行；会缩减插件既有功能范围，违背向后兼容用户需求。

