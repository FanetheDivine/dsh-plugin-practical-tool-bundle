# Feature Specification: 调整功能行顺序、合并官方插件配置与美化配置界面

**Feature Branch**: `feat/055-reorganize-rows-ui`

**Created**: 2026-12-16

**Status**: Waived

**Input**: User description: "调整一下当前的行：1. 顺序调整 主包 右侧文件栏增强 上下文压缩 官方功能开关 简洁模式 其余顺序不变；2. 右侧文件栏增强->文件能力增强，上下文压缩+官方功能开关->官方插件配置；3. 删除文件栏配置中的重复标题说明、所有恢复默认按钮以及正文字号输入框两侧加减号；4. 官方插件配置增加一行配置 @deepseek-ai/dsh-experimental-worktree 的 directory，默认值为 worktrees；5. 官方插件配置中顺序为 上下文压缩配置、worktree 配置、关闭的插件配置；6. 确认最新 dsh 包中 workspace-dependencies 是否存在，若已移除则删除；7. 美化官方插件配置和文件能力增强的 UI，尽量使用 DSH 自带前端组件并符合原有风格。自行推进"

## Open Decisions

*全部需求已结合代码库与 `@deepseek-ai/dsh@0.3.0-rc.3` 实证核实，无未决项。*

## Clarifications

### Session 2026-12-16

- [D-001] Q: 最新 DSH 包中 `workspace-dependencies` 是否已经删除？ -> A: 实证核查 `@deepseek-ai/dsh@0.3.0-rc.3` 与 `@deepseek-ai/dsh-web-app@0.3.0-rc.3/cordis.patch.yml` 第 355-360 行，确认 `workspace-dependencies`（`@deepseek-ai/dsh-tool-workspace-dependencies`）依然存在，仅在非 desktop 或未设置 `DSH_PRIMARY_RUNTIME` 时条件停用，因此保留该项。
- [D-002] Q: 「上下文压缩 + 官方功能开关 -> 官方插件配置」合并后的行标识如何处理？ -> A: 保留 `official-features` 行标识以兼容现有 profile 配置，删除独立的 `compaction-config` 行；`official-features` 行同时承载上下文压缩引擎挂载与配置、worktree 目录配置及官方宿主行开关。
- [D-003] Q: `@deepseek-ai/dsh-experimental-worktree` 的 `directory` 默认值 `worktrees` 如何生效？ -> A: `official-features` 行默认声明 `worktree.directory: worktrees`。当宿主存在运行中的 `@deepseek-ai/dsh-experimental-worktree` 行且未显式配置 `directory` 时自动写入该配置值；面板保存时同步写入宿主 `worktree` 行与本行配置并热重载生效。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户明确要求自行推进，免除中途人工审批；若宿主未安装或未启用 worktree 插件，worktree 配置仅保存在本行配置中并在启用后生效。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 调整插件行顺序、命名与合并入口 (Priority: P1)

用户在 DSH 插件详情页查看本插件的功能行时，看到最常用的核心能力排在最前面，且「右侧文件栏增强」已更名为「文件能力增强」，原「上下文压缩」与「官方功能开关」合并为统一的「官方插件配置」行。

**Why this priority**: 行顺序与合并结构是整个调整的骨架，决定后续所有配置面板的入口位置。

**Independent Test**: 打开插件详情页或解析 `cordis.patch.yml` 与元数据文件，确认行顺序、标题与数量完全一致。

**Acceptance Scenarios**:

1. **Given** 插件包已安装并加载，**When** 查看插件详情页功能行列表，**Then** 顶部顺序依次为主包、文件能力增强、官方插件配置、简洁模式，其余行保持原有相对顺序。
2. **Given** 独立的 `compaction-config` 行已移除，**When** `official-features` 行处于启用状态，**Then** 上下文压缩引擎以默认阈值 `0.4` 和保留比例 `0.05` 正常运行。

---

### User Story 2 - 在「官方插件配置」中统一管理压缩、Worktree 与宿主行开关 (Priority: P1)

用户打开「官方插件配置」行配置页，按从上到下的固定顺序依次看到「上下文压缩配置」、「Worktree 配置」和「关闭的插件配置」三个清晰分区，可直接编辑压缩比例、修改 `@deepseek-ai/dsh-experimental-worktree` 的 `directory`（默认 `worktrees`），以及开关受管官方宿主行。

**Why this priority**: 集中配置官方插件参数与开关是本次重构的核心功能交付。

**Independent Test**: 分别通过宿主路由单测与客户端组件单测验证三段配置的读取、校验、保存与状态反馈，并确认区块渲染顺序固定。

**Acceptance Scenarios**:

1. **Given** 用户打开「官方插件配置」面板，**When** 页面加载完成，**Then** 依次渲染「上下文压缩配置」、「Worktree 配置」、「关闭的插件配置」，且全页不存在「恢复默认」按钮。
2. **Given** 宿主运行中存在 `@deepseek-ai/dsh-experimental-worktree` 行且未配置自定义目录，**When** 「官方插件配置」启用并打开面板，**Then** 默认生效并展示 `worktrees` 而非 `.agents/worktrees`。
3. **Given** 用户在 Worktree 配置中输入合法相对路径如 `custom/worktrees` 并点击保存，**When** 写入成功，**Then** 持久化到当前 profile 并热重载生效。
4. **Given** 用户在 Worktree 配置中输入非法路径如 `../escape` 或含反斜杠/冒号的路径，**When** 输入变化或尝试保存，**Then** 校验拦截并显示错误提示，不发起写入。

---

### User Story 3 - 精简「文件能力增强」配置页并统一美化两页 UI (Priority: P2)

用户打开「文件能力增强」与「官方插件配置」两个行配置页，界面干净无冗余标题和重复描述，没有「恢复默认」按钮和字号加减步进按钮，且输入框、按钮、开关与状态徽章均采用 DSH 原生前端组件与视觉规范。

**Why this priority**: 去除重复元素并复用宿主原语能显著提升视觉一致性与维护质量。

**Independent Test**: 渲染两个配置面板，断言不存在重复标题/提示文案、不存在恢复默认按钮与加减按钮，且使用宿主原生组件完成交互。

**Acceptance Scenarios**:

1. **Given** 用户打开「文件能力增强」配置页，**When** 面板渲染完成，**Then** 不再显示重复的「右侧文件栏增强」标题与说明文字，不显示「恢复默认」按钮，正文字号输入框两侧没有 `-` 与 `+` 按钮。
2. **Given** 用户在「文件能力增强」或「官方插件配置」中操作输入框、开关和保存按钮，**When** 查看组件样式与交互状态，**Then** 控件使用 DSH `@deepseek-ai/dsh-client-ui-primitives` 提供的 `Input`、`Button`、`Switch`、`Tag`，视觉风格与宿主插件管理页一致。

---

### Edge Cases

- 宿主未安装或未启用 `@deepseek-ai/dsh-experimental-worktree` 行时，Worktree 配置区仍可展示并保存期望值到本行配置，同时给出当前未检测到运行中 Worktree 行的状态说明。
- 宿主处于只读环境（无 `configEditor` 或 `pluginManager`）时，各区块自动降级为只读展示，控件禁用并给出明确提示。
- 宿主已为 `worktree` 行配置过非默认 `directory` 时，启用「官方插件配置」保留用户已有配置，不覆盖为 `worktrees`。
- 单个区块读取或保存失败时，仅在对应区块显示错误与重试按钮，不阻塞其余区块的读取和操作。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `cordis.patch.yml` 的功能行顺序 MUST 为：主包、`sidebar-file-tools`、`official-features`、`preset-lite`，随后保持原有其余行的相对顺序不变。
- **FR-002**: `sidebar-file-tools` 行元数据标题 MUST 更新为「文件能力增强」（英文 `File tools`）；原 `compaction-config` 行 MUST 合并进 `official-features` 行，标题更新为「官方插件配置」（英文 `Official plugin settings`）。
- **FR-003**: 「文件能力增强」配置面板 MUST 移除顶部的重复标题与说明文本、移除「恢复默认」按钮、移除正文字号输入框两侧的 `-` 和 `+` 步进按钮。
- **FR-004**: 全部配置面板 MUST 移除「恢复默认」按钮及相关界面入口。
- **FR-005**: 「官方插件配置」行与面板 MUST 承载上下文压缩配置，默认 `thresholdRatio: 0.4`、`retainRatio: 0.05`，保留 `(0, 1]` 与 `retainRatio < thresholdRatio` 校验及 `configEditor` 持久化热重载。
- **FR-006**: 「官方插件配置」行与面板 MUST 增加 `@deepseek-ai/dsh-experimental-worktree` 的 `directory` 配置，默认值为 `worktrees`，校验规则与宿主一致（非空相对路径，不含 `\` 与 `:`，分段不含空段、`.` 或 `..`）。
- **FR-007**: 「官方插件配置」面板内三个区块的渲染顺序 MUST 为：上下文压缩配置、Worktree 配置、关闭的插件配置。
- **FR-008**: 受管官方宿主行清单 MUST 保留经核实仍存在于 `@deepseek-ai/dsh@0.3.0-rc.3` 中的 `workspace-dependencies`（及其他五项官方功能）。
- **FR-009**: 「官方插件配置」与「文件能力增强」配置面板 MUST 使用 `@deepseek-ai/dsh-client-ui-primitives` 提供的原生控件（`Input`、`Button`、`Switch`、`Tag`）及宿主 `--dsw-*` 设计令牌重构布局与样式。
- **FR-010**: 所有用户可见文案（中英文元数据、`README.md`、前端字典）MUST 保持双语键集一致且不含括号与破折号。

### Key Entities

- **官方插件配置行（`official-features`）**: 承载上下文压缩默认配置、Worktree 目录默认配置及受管官方宿主行开关服务的单一功能行。
- **Worktree 目录配置（`WorktreeConfig`）**: 对应 `@deepseek-ai/dsh-experimental-worktree` 的相对目录路径 `directory`，默认值 `worktrees`。
- **上下文压缩配置（`CompactionThresholds`）**: 对应 `@deepseek-ai/dsh-compaction-basic` 的 `thresholdRatio` 与 `retainRatio`，默认值 `0.4` 与 `0.05`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `cordis.patch.yml` 与元数据测试 100% 验证新行顺序、合并后行数量及「文件能力增强」「官方插件配置」双语元数据。
- **SC-002**: 单元测试完整覆盖上下文压缩配置、Worktree 目录配置（含默认同步与非法路径校验）、官方宿主行开关及文件能力增强配置页的精简 UI 断言。
- **SC-003**: 两个配置面板零手写开关/主按钮/输入框样式覆盖，核心交互控件全部来自 `@deepseek-ai/dsh-client-ui-primitives`，且打包产物保持该平台模块为 external。
- **SC-004**: `pnpm format && pnpm check && pnpm build` 全部以退出码 0 通过。

## Assumptions

- 宿主运行环境为 `@deepseek-ai/dsh` 0.3.0 系列，浏览器模块表冻结提供 `@deepseek-ai/dsh-client-ui-primitives`。
- 停用「官方插件配置」行时，保留用户已写入 profile 的宿主行禁用状态与 worktree 目录覆写，仅释放路由与子插件挂载。
