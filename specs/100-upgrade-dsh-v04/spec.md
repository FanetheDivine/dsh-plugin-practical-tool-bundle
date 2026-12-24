# Feature Specification: 升级 DSH 宿主至 0.4.0-alpha.1 并完成全链路适配

**Feature Branch**: `feat/100-upgrade-dsh-v04`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "需要升级+实机测试 确保功能正常"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 依赖对齐、构建打包与全量静态门禁通过 (Priority: P1)

插件维护者将全部 DSH 开发依赖、peer 依赖、`minimumReleaseAgeExclude` 与前端平台白名单对齐到 `@deepseek-ai/dsh` `0.4.0-alpha.1` 及对应 `cordis` / `schemastery` 版本，使项目在安装、类型检查、代码规范、纯函数单测与产物打包测试上全部通过。

**Why this priority**: 依赖与构建对齐是所有运行时适配和实机验证的前置条件。

**Independent Test**: 运行依赖安装、`pnpm peers check`、`pnpm format && pnpm run full-check`，全部退出码为 0。

**Acceptance Scenarios**:

1. **Given** `package.json`、`pnpm-workspace.yaml` 与 `tsdown.config.ts` 已更新到 `0.4.0-alpha.1` 对齐版本，**When** 执行 `pnpm peers check` 与 `pnpm test:code`（`dependency-versions.test.ts`），**Then** `[Unit: Function I/O]` 无未满足的 peer 依赖，全部 `@deepseek-ai/dsh-*` 版本一致且均列入 `minimumReleaseAgeExclude`。
2. **Given** `tsdown.config.ts` 的 `PLATFORM_MODULES` 与 `0.4.0-alpha.1` 平台冻结列表同步，**When** 执行 `pnpm run full-check`，**Then** `[Unit: Function I/O]` 类型检查、Biome 检查、全部源码单测、产物构建与 `package-pack` / `dist-freshness` 产物测试全部通过。

---

### User Story 2 - 后端插件核心功能适配 `0.4.0-alpha.1` 运行时契约 (Priority: P1)

用户启用本插件的全部后端能力行（含 `agent-optimization`、`reasoning-reset`、`official-features`、`lite-send-message`、`sweeper`、`claude-skills`、`restart`、`lite-preset`、`codex-behavior`）在 `0.4.0-alpha.1` 原生与 PTC 模式下行为正常，不因宿主 API 变更而静默失效或报错。

**Why this priority**: 已发现 5 处确定破坏后端核心功能的 API/默认配置变更，若不修复会导致重试失效、PTC 下工具覆盖与提示词缺失、压缩配置失效与子代理发信异常。

**Independent Test**: 在纯函数单测中覆盖新旧契约分支后，在隔离的 `0.4.0-alpha.1` 宿主上完成装载与对应功能实机验证。

**Acceptance Scenarios**:

1. **Given** 宿主提供 `ToolsService.getRegistration()`（如 PTC 会话中的 `run_code` 模式），**When** `job-background-wait` 解析 `job_output` 或 `change-workdir` 解析 `bash`/`pwsh` 工具，**Then** `[Unit: Function I/O]` 通过 `getRegistration()` 成功识别并生效（不再因 `tools.get()` 返回 `undefined` 跳过）；`[Real-Device: DSH]` 在 PTC 预设会话中 `job_output` 影子规则与 `change_workdir` 生效且不出错。
2. **Given** PTC 会话的 `tools:sdk` 段采用 `Available run_code tool ...` / `tools.<name>:` 格式，**When** `job-background-wait` 检测工具是否暴露，**Then** `[Unit: Function I/O]` `declaresSdkTool` 正确返回 `true` 并注入等待规范段。
3. **Given** 宿主通过 waterfall 事件 `agent/request-finish` 报告请求结束，**When** `reason.kind === 'error'` 且为推理前缀/可重试错误时，**Then** `[Unit: Function I/O]` `reasoning-reset` 剥离失效推理块并按策略返回重试指令；当 `reason.kind === 'completed'` 等成功分支时，**Then** `[Unit: Function I/O]` 原样放行，绝不误重试。
4. **Given** 用户配置压缩阈值与尾部保留比例（`thresholdRatio` / `retainRatio`），**When** 插件向宿主写入 `compaction-basic` 配置，**Then** `[Unit: Function I/O]` 同步设置 `retainTail: true` 使 `retainRatio` 在 `0.4.0-alpha.1` 中实际生效，且不写入已移除的 `compactionRetries` 字段；`[Real-Device: DSH]` 设置面板保存后宿主压缩配置持久化并生效。
5. **Given** 宿主向工具与系统提示词回调传入 `Agent` 实例，且 `subagents.resolveName` 要求必传 `AbortSignal`，**When** `lite-send-message` 组装提示词或执行 `send_message` 工具，**Then** `[Unit: Function I/O]` 正确读取 `Agent` 对象与传递 `AbortSignal`，空值/异常分支按安全标识记录日志；`[Real-Device: DSH]` lite 预设会话中工具与子代理发送消息正常运作。

---

### User Story 3 - 前端界面、窄屏样式与宿主装载实机可用 (Priority: P1)

用户在 `0.4.0-alpha.1` Web 界面中启用插件后，状态路由、配置面板、扫帚、重启按钮、右侧文件栏增强与窄屏/移动端布局均正常渲染与交互，无控制台错误或样式失效。

**Why this priority**: 宿主的移动端框架与主框架 DOM 在 `0.4.0-alpha.1` 已重写，未适配时窄屏大按钮样式完全失效，且前端各槽位与 DOM 约定需在真实宿主上验证。

**Independent Test**: 在隔离 `DSH_HOME` 与独立工作区中启动 `0.4.0-alpha.1` 宿主并加载本插件构建产物，使用 Playwright 驱动真实浏览器验证桌面端与窄屏端界面。

**Acceptance Scenarios**:

1. **Given** `0.4.0-alpha.1` 宿主使用 `AppFrame`（`data-sidebar-drawer`、`data-sidebar-collapsed`）与 `HeaderLeadingControls`（`data-sidebar-opener`）替代原 `dsh-web-mobile`，**When** 用户在窄屏视口（`<= 767px`）打开插件加载后的界面并启用 `mobile` 行，**Then** `[Real-Device: DSH]` 侧栏抽屉宽度、顶栏打开/操作按钮及输入区主按钮具备触控大按钮尺寸且布局无遮挡或错位。
2. **Given** 插件全部功能行在隔离的 `0.4.0-alpha.1` profile 中启用，**When** 在桌面视口浏览设置面板、侧栏底部按钮（扫帚、重启）、右侧文件树、文档预览/编辑、`@` 提及与文本引用跳转，**Then** `[Real-Device: DSH]` 各界面正常显示、交互生效且无未捕获异常或插件加载报错。
3. **Given** 插件卸载或某功能行在设置中停用，**When** 状态轮询同步后，**Then** `[Real-Device: DSH]` 对应前端增强界面按预期隐去或恢复宿主默认行为。

---

### Edge Cases

- 当同一份插件代码被同时测试 `0.4.0-alpha.1` 新接口与旧签名兼容分支（例如 `getRegistration` 与 `registered`）时，新接口必须优先匹配且不破坏已有边界测试。
- 当 `agent/request-finish` 的 `reason.kind` 为 `'aborted'` 或请求已成功（无 `failure`）时，`reasoning-reset` 不得返回重试指令。
- 当压缩配置中用户未开启尾部保留或未填写 `retainRatio` 时，不应强行写入无效数值；仅在配置 `retainRatio` 时确保 `retainTail: true` 一并下发，避免静默归零。
- 当 `lite-send-message` 收到未挂载 `signal` 的调用上下文时，须构造兜底 `AbortController().signal` 传给 `subagents.resolveName`，同时在无可用 `agent` 时安全降级。
- 当 `mobile` 样式表被注入桌面宽屏（`> 767px`）或未展开抽屉态时，不得污染桌面侧栏与输入栏布局。
- 当 `restart.tsx` 在新 `AppFrame` 中挂载折叠态侧栏按钮时，不能被左侧/底部边距裁切或与相邻元素重叠。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 项目依赖（`package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`）MUST 对齐 `@deepseek-ai/dsh` `0.4.0-alpha.1` 及其传递 `cordis` / `schemastery` / `cosmokit` 版本，并通过 `pnpm peers check` 与版本一致性测试。
- **FR-002**: `tsdown.config.ts` 的 `PLATFORM_MODULES` MUST 与 `0.4.0-alpha.1` 的前端平台冻结模块列表一致，移除已删除包并保留外部依赖语义。
- **FR-003**: `job-background-wait` 与 `change-workdir` 的工具注册解析 MUST 优先使用 `ToolsService.getRegistration(name, agent)`，并使 PTC 模式下的 `job_output` 影子化与 `workdir` 参数剥离正常运行。
- **FR-004**: `job-background-wait` 的 PTC `tools:sdk` 检测逻辑 MUST 适配 `0.4.0-alpha.1` 的 `Available run_code tool ...` / `tools.<name>:` 渲染格式。
- **FR-005**: `reasoning-reset` MUST 从 `agent/request-error` 迁移至 `agent/request-finish`，仅在失败分支读取 `reason.failure` 与 `config.provider` 并执行剥离重试。
- **FR-006**: `compaction-config` 读写与设置面板同步 MUST 适配 `0.4.0-alpha.1` 的 `compaction-basic` 配置结构，在配置 `retainRatio` 时显式携带 `retainTail: true` 并保持面板交互正常。
- **FR-007**: `lite-send-message` MUST 适配 `Agent` 对象与 `subagents.resolveName(..., signal)` 必传 `AbortSignal` 契约，保证上下文识别、日志输出与跨会话发信正常。
- **FR-008**: `assets/mobile.css` MUST 适配 `0.4.0-alpha.1` 的 `AppFrame`（`data-sidebar-drawer` 等稳定结构与属性）重写选择器，移除失效的 `[data-mobile-nav=...]` 与旧版 CSS Module 哈希类名。
- **FR-009**: 涉及行为与版本变更的技术文档（`docs/known-risks.md` 等）与 `CHANGELOG`（若适用）MUST 同步更新为 `0.4.0-alpha.1` 口径；若存在用户可见变更，同步更新 `README.md`。
- **FR-010**: 升级后 MUST 在完全隔离的 `@deepseek-ai/dsh@0.4.0-alpha.1` 宿主上完成 `real-device-test` 实机测试，验证插件装载、后端行为与桌面/窄屏前端交互。

### Key Entities

- **宿主锁定版本 (`0.4.0-alpha.1`)**：`package.json` 中 `@deepseek-ai/dsh-*` 的精确版本号与 `peerDependencies` 兼容下界。
- **平台模块表 (`PLATFORM_MODULES`)**：宿主浏览器端预加载并冻结的模块名列表，打包插件前端分包时必须设为 external。
- **隔离实机环境**：独立 `RDT_HOST_CACHE` 安装的 `@deepseek-ai/dsh@0.4.0-alpha.1`、独立 `DSH_HOME`、独立 profile 与仓库外工作区。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `pnpm peers check` 返回 0，无任何未满足的 `@deepseek-ai/*` peer 依赖。
- **SC-002**: `pnpm format && pnpm run full-check` 退出码为 0，全部源码单测与产物测试 100% 通过。
- **SC-003**: 在隔离的 `@deepseek-ai/dsh@0.4.0-alpha.1` 宿主上，插件全部行成功装载且处于活跃状态，无加载失败或未捕获运行时异常。
- **SC-004**: 实机验证覆盖后端关键链路（PTC 工具与后台等待、推理错误重试或压缩配置写入、文件操作/技能/扫帚/重启）与前端桌面/窄屏交互（设置面板、侧栏文件增强、窄屏抽屉大按钮），核心操作均按预期成功。

## Assumptions

- 升级目标版本为 npm 已发布的 `@deepseek-ai/dsh@0.4.0-alpha.1`（对应 GitHub tag `dsh-v0.4.0-alpha.1`）。
- 隔离实机测试遵循 `real-device-test` skill 规范，使用仓库外部的隔离目录与 `DSH_HOME`，不触碰本机 `~/.dsh` 与主工作区。
- 若实机测试中发现本次静态分析尚未暴露的 `0.4.0-alpha.1` 兼容问题，按 `speckit-intake` 流程记录并修复后再完成验收。
