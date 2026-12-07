# Feature Specification: 配置压缩参数（独立 Compaction 配置行）

**Feature Branch**: `feat/042-compaction-config-row`

**Created**: 2026-12-07

**Status**: Approved

**Input**: User description: "在实用工具组合包插件（dsh-plugin-practical-tool-bundle）的配置界面里单独起一行可调配置，行 ID 用插件自己的（自定义 id），插件实例用官方的 `@deepseek-ai/dsh-compaction-basic`，参数可调，默认值 `thresholdRatio = 0.4`、`retainRatio = 0.05`；这一行名称叫「配置压缩参数」。原有「官方功能开关」行不改名、不加内容。改完在浏览器上实测配置项能显示、能改、能生效。"

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-07

- [User Change] 不再放入「官方功能开关」分组，改为单独起一行，中文名称为「配置压缩参数」；原有「官方功能开关」行不改名、不加内容。
- [User Clarification] 采用最小直接方案：在 `cordis.patch.yml` 中新增一行，使用本包自定义行 id（`compaction-config`），插件实例直接使用官方 `@deepseek-ai/dsh-compaction-basic`，默认配置 `thresholdRatio: 0.4`、`retainRatio: 0.05`；参数在 Plugins 页该行的配置页中可显示、可修改、可保存生效。用户授权直接按此最小需求推进实现与浏览器实测。
- [Codebase & Host Discovery] 宿主 `@deepseek-ai/dsh-compaction-basic` 的 `BasicCompactionEngine` 导出普通非 volatile `Config`，因此不会自动生成宿主 settings 表单；通过宿主 `configEditor.edit(entry, ...)` 读写并热重载该行的 `config`，并通过本包根行 HTTP 路由 + `plugins.row.config` 槽位在 Plugins 页该行提供专属配置面板。

## Review Record

- 2026-12-07 | Decision: Approved (用户明确澄清最小方案并要求直接实现与浏览器实测) | Scope: current full document | Open items: none | Risks: 行声明直接实例化官方 `@deepseek-ai/dsh-compaction-basic`，插件行在宿主层提供全局 `compaction` 服务（各预设内部隔离组仍由预设自身管理）；在 Plugins 页中，宿主以模块 `@deepseek-ai/dsh-compaction-basic` 的元数据渲染行列表默认标题（中文「上下文压缩」），同时配置页槽位内清晰显示「配置压缩参数」标题与参数表单。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 在本包配置界面新增独立 Compaction 行并默认采用 0.4 / 0.05 (Priority: P1)

本包 `cordis.patch.yml` 声明一行使用自定义行 ID（`compaction-config`）的 `@deepseek-ai/dsh-compaction-basic` 实例，默认配置 `thresholdRatio: 0.4`、`retainRatio: 0.05`。在 Plugins 页本包详情页中，该行作为独立行展示并可点开进入配置页，面板显示「配置压缩参数」与当前 `thresholdRatio` / `retainRatio` 值。

**Why this priority**: 直接满足用户「单独起一行、自定义 id、实例用官方 `dsh-compaction-basic`、默认 0.4 / 0.05、能显示」的核心诉求。

**Independent Test**: 打开 Plugins 页本包详情，看到独立行 `compaction-config`，点击进入配置页，看到「配置压缩参数」及 `thresholdRatio = 0.4`、`retainRatio = 0.05`。

**Acceptance Scenarios**:

1. **Given** 本包已安装并启用，**When** 查看 Plugins 页中本包的功能行列表，**Then** 存在自定义 ID 为 `compaction-config`、模块为 `@deepseek-ai/dsh-compaction-basic` 的独立行，且提供进入配置页的入口；原「官方功能开关」行名称与内容完全不变。
2. **Given** 用户尚未修改过该行配置，**When** 打开该行配置页，**Then** 面板显示「配置压缩参数」，`thresholdRatio` 为 `0.4`，`retainRatio` 为 `0.05`。

---

### User Story 2 - 在配置页修改压缩参数并持久化生效 (Priority: P1)

用户在配置页修改 `thresholdRatio` 与 `retainRatio` 并保存（或恢复默认 `0.4` / `0.05`），后端校验并持久化写入当前 profile 的 `cordis.patch.yml`，触发宿主热重载重建该 `@deepseek-ai/dsh-compaction-basic` 实例，使新参数立即生效。

**Why this priority**: 满足「能改、能生效」核心诉求。

**Independent Test**: 在配置页修改 `thresholdRatio` 与 `retainRatio` 为合法新值（如 `0.55`、`0.1`）并保存，刷新页面仍显示新值，核对 profile `cordis.patch.yml` 写入新值且运行中 `BasicCompactionEngine` 实例的 `config.thresholdRatio` / `config.retainRatio` 已变为新值。

**Acceptance Scenarios**:

1. **Given** 用户打开 `compaction-config` 配置页，**When** 修改 `thresholdRatio` 与 `retainRatio` 为合法数值并点击保存，**Then** 后端通过宿主 `configEditor` 持久化到 profile 并热重载该行实例，页面显示已生效的新值，刷新后仍保持。
2. **Given** 用户点击恢复默认，**When** 请求完成，**Then** 参数恢复为 `0.4` / `0.05` 并生效。
3. **Given** 用户输入非法数值（空值、非数字、`<= 0`、`> 1`、或 `retainRatio >= thresholdRatio`），**When** 点击保存，**Then** 拒绝提交并提示明确错误，原有效配置保持不变。

---

### User Story 3 - 浏览器实测显示、修改与生效 (Priority: P2)

在真实隔离的 DSH 实例与浏览器中实测：打开 Plugins 页进入本包、`compaction-config` 行可见、进入配置页显示默认 `0.4`/`0.05`、修改为新值保存、刷新页面保持新值、运行中宿主实例配置与 profile 补丁同步生效、浏览器控制台零报错。

**Why this priority**: 需求明确要求浏览器实测通过后再报完成。

**Independent Test**: 通过真实 DSH 实例 + Playwright Chrome 端到端验证上述完整链路。

**Acceptance Scenarios**:

1. **Given** 真实 DSH 实例装载当前构建产物，**When** 在浏览器打开本包 → `compaction-config` 配置页 → 修改并保存 → 刷新验证，**Then** 全部断言通过且浏览器控制台无报错。

### Edge Cases

- 输入非数字、为空、`<= 0`、`> 1`、`retainRatio >= thresholdRatio` 时前后端一致拒绝。
- 只读部署（缺少 `configEditor`）时输入框与操作按钮禁用并显示只读提示。
- `compaction-config` 行被停用时，配置页不可编辑或隐藏入口，不影响本包其余功能行。
- 停用本包或删除 profile 覆盖后，行回归 `cordis.patch.yml` 声明的默认值 `0.4` / `0.05`。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `cordis.patch.yml` MUST 新增独立行，自定义 `id` 为 `compaction-config`，`name` 为 `'@deepseek-ai/dsh-compaction-basic'`，默认 `config` 为 `{ thresholdRatio: 0.4, retainRatio: 0.05 }`。
- **FR-002**: 原有「官方功能开关」（`official-features`）行及其配置页、中英文元数据与文档 MUST 保持原样，不改名、不加内容。
- **FR-003**: 本包根行 MUST 提供配置读写路由（`GET`/`POST /api/dsh-practical-tools/compaction-config`），读取 `compaction-config` 行的真实生效配置与写入能力，并通过宿主 `configEditor.edit()` 校验、持久化并热重载该行配置。
- **FR-004**: 校验规则 MUST 与宿主 `@deepseek-ai/dsh-compaction-basic` 一致：`thresholdRatio` 与 `retainRatio` 均为有限数字且处于 `(0, 1]`，且严格满足 `retainRatio < thresholdRatio`。
- **FR-005**: 本包前端 MUST 为 `dsh-plugin-practical-tool-bundle#compaction-config` 注册 `plugins.row.config` 槽位面板，标题与中文文案呈现「配置压缩参数」（英文 `Compaction settings`），支持查看默认值（`0.4` / `0.05`）与当前生效值、修改、保存与恢复默认，并支持只读提示与错误提示。
- **FR-006**: 根行状态路由与前端 `startRowWatch` MUST 纳管 `compactionConfig` 行状态，仅在该行启用时挂载对应配置面板，停用时卸载。
- **FR-007**: 变更 MUST 同步更新单元测试、打包回归测试、中英文字典及归属文档，并在浏览器上完成实机验证。

### Key Entities

- **压缩配置行（`compaction-config`）**：`cordis.patch.yml` 中声明的自定义 ID 行，指向官方 `@deepseek-ai/dsh-compaction-basic`，默认配置 `{ thresholdRatio: 0.4, retainRatio: 0.05 }`。
- **压缩阈值配置**：`{ thresholdRatio: number, retainRatio: number }`，默认值 `0.4` 与 `0.05`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 本包 `cordis.patch.yml` 包含 `id: compaction-config`、`name: '@deepseek-ai/dsh-compaction-basic'`、`config: { thresholdRatio: 0.4, retainRatio: 0.05 }`；`official-features` 保持零改动。
- **SC-002**: 浏览器中打开 Plugins 页本包详情，能看到 `compaction-config` 行并打开配置页；页面显示「配置压缩参数」及默认值 `0.4` / `0.05`。
- **SC-003**: 在浏览器修改 `thresholdRatio` / `retainRatio` 并保存后，刷新页面仍保持新值，profile `cordis.patch.yml` 与宿主运行中 `compaction-config` 实例的 `config` 同步更新生效。
- **SC-004**: `pnpm format && pnpm check`、`pnpm build` 与浏览器端实测全部通过，零控制台报错。

## Assumptions

- 宿主已自带 `@deepseek-ai/dsh-compaction-basic`（0.2.2-rc.5）且 `dsh-web-app` 默认停用了 `dsh-base` 的 `compaction-basic` 行，因此新增自定义 ID 行 `compaction-config` 不会产生 `id` 冲突或重复全局服务冲突。
- 行 `compaction-config` 的 `name` 为官方包名而非本包子路径，宿主会自动读取官方包的元数据，不要求在 `rows/` 下新增子路径目录；`tests/metadata.test.ts` 中只校验本包自有子路径，天然兼容。
