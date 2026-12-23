# Feature Specification: 升级 DSH 至 0.3.0-rc.5 并裁剪 bash/pwsh 的 description 参数

**Feature Branch**: `feat/098-slim-shell-description`

**Created**: 2026-12-23

**Status**: Confirmed

**Input**: User description: "对于本会话使用的“简洁模式” 我想精简一下tool的schema。> 移除 bash、pwsh 的 workdir 参数及对应描述。 再裁剪desc参数；把dsh升级到0.3.0 rc.5 最新版本已经去除了"

## Clarifications

### Session 2026-12-23

- Q: 裁剪 `description` 参数后，是否需要在前端增加轻量适配以保留原生终端卡片样式与退出码徽章？ → A: 将宿主依赖升级至 `@deepseek-ai/dsh@0.3.0-rc.5`。该版本在后端已解除 `defineTool` 内部对 `description` 的必填闭包校验，前端 `dsh-client-ui-tool` 也已通过 `block.meta.cwd` 原生识别无 `description` 的一次性 shell 调用并保留终端卡片，无需客户端工具视图适配。
- Q: `bash`/`pwsh` 的 `description` 参数裁剪应归属到哪个配置项与生效范围？ → A: 并入现有「Agent优化」的「精简工具 Schema」（`slimToolSchema`）开关，对所有原生会话生效并自动跳过 PTC 等自定义执行器预设。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 升级全部 DSH 依赖对齐至 `0.3.0-rc.5` (Priority: P1)

本插件的 `@deepseek-ai/dsh-*` 依赖、传递核心包版本、`minimumReleaseAgeExclude` 与文档全部对齐到 `@deepseek-ai/dsh@0.3.0-rc.5`，并通过依赖版本校验、peer 检查与隔离实机装载验证。

**Why this priority**: `@deepseek-ai/dsh@0.3.0-rc.5` 原生解除 `bash`/`pwsh` 内部闭包对 `description` 的必填校验并在前端原生支持无 `description` 的终端卡片，是本次裁剪方案的前提。

**Independent Test**: 运行 `pnpm peers check`、`pnpm test:code`（含 `tests/dependency-versions.test.ts`）与 `pnpm run build`，并在 `0.3.0-rc.5` 隔离宿主上验证插件全量装载。

**Acceptance Scenarios**:

1. **Given** 仓库已更新 `package.json`、`pnpm-workspace.yaml` 与 `pnpm-lock.yaml`，**When** 运行 `tests/dependency-versions.test.ts` 与 `pnpm peers check`，**Then** 全部 `@deepseek-ai/dsh-*` 直接依赖锁定 `0.3.0-rc.5`，`peerDependencies` 声明 `>=0.3.0-rc.5`，`minimumReleaseAgeExclude` 仅包含当前锁定版本且无未满足 peer 依赖。`[Unit: Function I/O]`
2. **Given** 隔离实机环境安装 `@deepseek-ai/dsh@0.3.0-rc.5` 并加载本插件，**When** 执行实机装载与核心交互检查，**Then** 根行与全部功能行正常激活，控制台零报错。`[Real-Device: DSH]`

---

### User Story 2 - 裁剪 `bash` 与 `pwsh` 的 `description` 参数及顶层描述引导句 (Priority: P1)

模型在目标会话中调用 `bash` 或 `pwsh` 时无需生成 `description` 参数，工具 Schema 移除 `description` 字段与顶层引导句，命令正常执行并在宿主前端保持原生终端卡片渲染。

**Why this priority**: 减少模型每次调用 shell 工具的 Schema 体积与输出 token，且依托 `0.3.0-rc.5` 宿主能力保持零侵入的原生执行与终端卡片体验。

**Independent Test**: 对含 `description` 参数与引导句的 `bash`/`pwsh` 定义执行纯变换函数，校验 `parameters` 与顶层 `description` 已准确清理；在 `0.3.0-rc.5` 隔离实机中发起仅含 `command` 的 shell 调用验证执行与界面展示。

**Acceptance Scenarios**:

1. **Given** `bash` 或 `pwsh` 工具定义包含 `description` 参数（位于 `properties` 与 `required`）及顶层引导句 `Provide \`description\` before \`command\` in the arguments.`，**When** 执行裁剪，**Then** 模型可见的 `parameters.properties` 与 `parameters.required` 均移除 `description`，顶层描述移除该引导句，其余参数与描述内容保持原样。`[Unit: Function I/O]`
2. **Given** 已裁剪 `description` 的 `bash` 或 `pwsh` 工具定义，**When** 调用方省略 `description` 传入 `{ command: "git status" }`，**Then** `0.3.0-rc.5` 宿主 `execute`、`presentCall` 与 `presentResult` 正常执行无参数校验错误；若调用方误传空白或非字符串 `description`，包装层在转发前剥离该字段以避免触发 `invalid description` 报错。`[Unit: Function I/O]`
3. **Given** `edit`、`write` 或其他非 shell 工具定义，**When** 执行裁剪，**Then** 保留其原有参数与顶层描述，不误删无关字段。`[Unit: Function I/O]`
4. **Given** 隔离实机 `@deepseek-ai/dsh@0.3.0-rc.5` 加载本插件并新建原生会话，**When** 模型发起仅含 `command` 的 `bash` 或 `pwsh` 调用，**Then** 模型可见工具列表中对应工具不含 `description` 参数，命令正常返回退出状态与输出，前端正常呈现原生终端卡片。`[Real-Device: DSH]`

---

### User Story 3 - 与 `changeWorkdir`、`bashInsteadOfPwsh` 及热切换协同 (Priority: P2)

无论用户如何组合或热切换 `slimToolSchema`、`changeWorkdir` 与 `bashInsteadOfPwsh`，`bash` 与 `pwsh` 的参数裁剪与恢复都保持一致，无重名冲突或残留补丁。

**Why this priority**: 「Agent优化」行内多个能力共享 `bash`/`pwsh` 的作用域影子与原地补丁；任意开关组合异常都会导致参数残留或恢复失败。

**Independent Test**: 在单元测试中按不同顺序开关 `slimToolSchema`、`changeWorkdir` 与 `bashInsteadOfPwsh`，检查每一步后 `bash`/`pwsh` 的 `parameters`、`description` 与回调是否准确生效与恢复。

**Acceptance Scenarios**:

1. **Given** `slimToolSchema` 与 `changeWorkdir` 同时开启，**When** 同步原生会话的 `bash` 与 `pwsh`，**Then** 两者同时移除 `sandbox_permissions`、`justification`、`workdir` 与 `description` 参数及两条顶层引导句。`[Unit: Function I/O]`
2. **Given** `slimToolSchema` 开启、`changeWorkdir` 关闭且 `bashInsteadOfPwsh` 在会话自有层挂载了 Git Bash `bash`，**When** 同步会话工具，**Then** 该会话的 `bash` 通过可逆原地补丁移除 `description` 参数与引导句；关闭 `slimToolSchema` 后原始参数、描述与回调无损恢复。`[Unit: Function I/O]`
3. **Given** `slimToolSchema` 与 `changeWorkdir` 均已开启，**When** 以任意顺序关闭、重开任一开关，**Then** 保持开启的能力持续生效，已关闭能力裁剪的字段与描述准确恢复。`[Unit: Function I/O]`
4. **Given** 会话使用 PTC 等自定义工具执行器预设，**When** `slimToolSchema` 同步，**Then** 跳过该会话，保留其原始工具定义。`[Unit: Function I/O]`
5. **Given** 隔离实机 `@deepseek-ai/dsh@0.3.0-rc.5` 运行中，**When** 在「Agent优化」配置面板关闭再开启「精简工具 Schema」并保存，**Then** 活跃会话中 `bash`/`pwsh` 的 `description` 参数实时恢复与重新移除。`[Real-Device: DSH]`

---

### Edge Cases

- 模型出于惯性仍传入非空字符串 `description`：保留并透传给底层实现。
- 模型误传空串、纯空白串或非字符串 `description`（如 `""`、`"   "`、`null`、`123`）：转发给底层回调前删除该无效键，按省略处理，避免触发 `0.3.0-rc.5` 的 `args.description?.trim().length === 0` 校验异常。
- 顶层描述不含 `Provide \`description\` before \`command\` in the arguments.`：保持顶层描述原引用不变。
- `bash` 或 `pwsh` 既无沙箱提权参数也无 `description` 参数且顶层描述无对应引导句：不注册多余影子。
- 底层工具因 `jobs` 服务变化重新注册：经共享协调器重同步，对新定义应用裁剪，不叠包旧回调。
- 宿主版本低于 `0.3.0-rc.5`：已由 `peerDependencies` 声明 `>=0.3.0-rc.5` 约束最低兼容版本。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 仓库 MUST 将全部 `@deepseek-ai/dsh-*` 直接依赖锁定为 `0.3.0-rc.5`，将 `peerDependencies` 中对应下界更新为 `>=0.3.0-rc.5`，同步对齐 `@deepseek-ai/cordis`、`@deepseek-ai/cordis-plugin-loader`、`@deepseek-ai/schemastery` 等传递依赖版本与 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，并通过 `pnpm peers check`。
- **FR-002**: 能力启用时，系统 MUST 从目标 `bash` 与 `pwsh` 工具的 `parameters.properties` 与 `parameters.required` 中移除 `description` 参数。
- **FR-003**: 能力启用时，系统 MUST 从目标 `bash` 与 `pwsh` 工具的顶层描述字符串中移除 `Provide \`description\` before \`command\` in the arguments.` 引导句，并保持其余描述语义与空白规范。
- **FR-004**: 裁剪 `description` 参数后，当入参对象包含空串、纯空白串或非字符串的 `description` 字段时，包装后的 `execute`、`presentCall` 与 `presentResult` MUST 在转发给底层回调前移除该无效字段；当未传入或传入非空字符串时保持原样透传。
- **FR-005**: 能力 MUST 与 `changeWorkdir` 和 `bashInsteadOfPwsh` 安全协同：无论是作用域影子注册还是 `agent.ctx` 自有层原地补丁，在任意启用、停用与热切换顺序下均不产生同名冲突或残留包装，停用后无损恢复原始工具定义。
- **FR-006**: 该裁剪能力 MUST 归属在「Agent优化」行的 `slimToolSchema` 开关下，对所有原生会话生效，并通过 `usesCustomExecutor` 自动跳过 PTC 等自定义执行器预设；配置面板与配置 schema 不新增独立开关。
- **FR-007**: 文档与元数据（`src/client/locales.ts`、`docs/how-it-works.md`、`docs/known-risks.md`）MUST 同步更新宿主目标版本 `0.3.0-rc.5` 与 `bash`/`pwsh` 的 `description` 参数裁剪说明。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `tests/dependency-versions.test.ts` 与 `pnpm peers check` 全通，全部 `@deepseek-ai/dsh-*` 对齐 `0.3.0-rc.5`。
- **SC-002**: 目标会话中模型可见的 `bash` 与 `pwsh` 工具 Schema 不含 `description` 参数，顶层描述不含 `Provide \`description\` before \`command\` in the arguments.`，单工具 Schema 减少约 280 字符。
- **SC-003**: 在 `0.3.0-rc.5` 隔离实机中省略 `description` 发起的 `bash`/`pwsh` 调用正常执行并保留原生终端卡片，零参数校验错误与控制台报错。
- **SC-004**: `slimToolSchema`、`changeWorkdir` 与 `bashInsteadOfPwsh` 任意开关组合与热切换均准确生效与恢复，跨能力事件回环为 0。
- **SC-005**: `pnpm format && pnpm run full-check` 退出码为 0。

## Assumptions

- 本次裁剪范围限于 `bash` 与 `pwsh` 的 `description` 参数，不涉及 `subagent` 等其他工具的参数或顶层描述。
- `@deepseek-ai/dsh@0.3.0-rc.5` 已在后端放开 `description === undefined` 且在前端通过 `block.meta.cwd` 原生渲染无 `description` 的一次性终端卡片，本插件无需新增前端工具视图覆盖逻辑。
