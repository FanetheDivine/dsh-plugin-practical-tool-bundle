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
