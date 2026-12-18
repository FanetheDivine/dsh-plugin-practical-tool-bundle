# Feature Specification: 同步自定义文件 Tab UI 至官方文件 Tab

**Feature Branch**: `fix/066-sync-file-tab-ui`

**Created**: 2026-12-18

**Status**: Approved

**Input**: User description: "官方的文件 Tab 和插件自定义的文件 Tab 两个 UI 不一致，希望同步到官方的文件 Tab。需要做实际测试，覆盖无插件和有插件两种情况；有插件情况还要区分：额外打开的文件夹、工作区的文件夹。保留现场供我实测。"

## Open Decisions

无。

## Clarifications

### Session 2026-12-18

- [Exploration] 官方 `files` Tab（`@deepseek-ai/dsh-client-ui-sidebar-files`）包含：`FilesTitle`（`FileTypeIcon kind="folder"` 16px + 标题直接渲染于宿主 `.tabTitle`）、`FilesBody`（`.page` 排版令牌、38px `.header`、`PathLabel`、`28×28` `.tool` 按钮含 15px 图标）及 `FileNavigator`（`.content` 与 `.navigator.wholePage` 容器、`.body` 内边距 `8px 0 8px 8px`、`margin-right: 2px`、`scrollbar-gutter: stable`、滚动条轨道 `2px` 边距）。插件自定义文件 Tab（`dsh-sft-dir-browser`）当前在 Tab 芯片图标与排版、页面字号与行高、顶栏按钮尺寸（26×26）以及文件树区域容器/内边距（`padding: 4px 0`）上与官方存在差异。
- [D-001] Q: 自定义文件 Tab（额外打开的文件夹）是否同步补齐官方文件 Tab 的搜索切换按钮、搜索栏（含搜索过滤与显示隐藏项按钮）与外部操作槽位？ -> A: 选 B，仅同步文件树及页面的外观与样式（Tab 图标排版、顶栏尺寸与按钮样式、页面与文件树容器排版、内边距及滚动条留白），不新增搜索栏、隐藏项开关与外部操作槽位。
- [D-002] Q: 自定义文件 Tab 顶栏现有的「返回工作区」按钮是否保留？ -> A: 选 A，保留「返回工作区」按钮，并统一对齐官方 `28×28` `.tool` 按钮样式与 `15px` 图标尺寸。
- [D-003] Q: 有插件时工作区文件夹 Tab 的路径栏静止态是否严格对齐无插件官方文件 Tab？ -> A: 选 B，保持现有 `path-bar-edit` 样式不变。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: CSS 与容器结构对齐当前锁定的 `@deepseek-ai/dsh` `0.3.0-rc.2` 样式实现，宿主升级若调整 `.header`/`.body` 样式令牌需同步核对；须完成三场景实机测试并保留现场

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 额外打开的文件夹 Tab 文件树与外观对齐官方文件 Tab (Priority: P1)

用户在右侧栏通过「在新tab打开」、Ctrl/Cmd+左键或路径栏跳转打开额外文件夹时，自定义文件 Tab 的标签芯片、顶栏工具按钮、文件树外层容器与树体滚动区视觉表现和官方文件 Tab 保持一致，同时保留「返回工作区」与「刷新目录」按钮。

**Why this priority**: 用户明确指出官方文件 Tab 与插件自定义文件 Tab（尤其文件树部分）UI 不一致，是本次变更的核心交付。

**Independent Test**: 在同一右侧栏中分别打开官方工作区文件 Tab 与额外文件夹目录浏览 Tab，对比 Tab 标签芯片图标与排版、顶栏高度与内边距、工具按钮尺寸与悬停态、文件树区域字号行高、内边距与滚动条表现。

**Acceptance Scenarios**:

1. **Given** 已启用插件并打开额外文件夹 Tab，**When** 查看 Tab 标签芯片，**Then** 芯片显示官方文件夹文件类型图标与文件夹名称，排版间距与边缘渐隐效果与官方文件 Tab 一致。
2. **Given** 已打开额外文件夹 Tab，**When** 查看顶栏与工具按钮，**Then** 顶栏高度（38px）、左右内边距、分隔线与「返回工作区」「刷新目录」按钮尺寸（28×28px、15px 图标、悬停态）和官方文件 Tab 一致。
3. **Given** 已打开额外文件夹 Tab，**When** 查看文件树区域，**Then** 容器背景、字号、行高、内边距（`8px 0 8px 8px`）、右侧留白（`margin-right: 2px`、`scrollbar-gutter: stable`）与滚动条轨道边距和官方文件 Tab 一致。
4. **Given** 已打开额外文件夹 Tab，**When** 观察顶栏控件集合，**Then** 仅包含路径标签、「返回工作区」（仅非工作区根目录时）与「刷新目录」，不新增搜索栏、隐藏项开关或外部操作槽位。

---

### User Story 2 - 有插件时工作区文件夹 Tab 对比验证 (Priority: P1)

用户启用插件后打开会话工作区文件 Tab，验证其文件树与顶栏 UI 及既有路径栏编辑、右键菜单、悬停 `@` 交互正常工作，并与无插件官方文件 Tab 进行对比记录。

**Why this priority**: 需求明确要求实际测试覆盖无插件与有插件两种情况，且有插件情况需区分工作区文件夹与额外打开的文件夹。

**Independent Test**: 分别在无插件 Profile 与有插件 Profile 中打开工作区文件 Tab，对比顶栏、路径栏与文件树布局和交互表现。

**Acceptance Scenarios**:

1. **Given** 未启用插件并打开工作区文件 Tab，**When** 检查官方文件 Tab UI，**Then** 获取官方基准表现与截图。
2. **Given** 已启用插件并打开工作区文件 Tab，**When** 检查工作区文件 Tab UI 与现有增强能力，**Then** 文件树渲染正常，现有 `path-bar-edit` 样式与点击编辑、右键菜单及悬停 `@` 功能工作正常。

---

### User Story 3 - 真实 DSH 宿主实测与现场保留 (Priority: P1)

完成代码与单测验证后，在真实 DSH 宿主环境执行覆盖无插件、有插件工作区文件夹、有插件额外打开文件夹三种情况的端到端实测，并保留运行中的测试现场供用户实测验收。

**Why this priority**: 用户明确要求开展覆盖三种情况的实际测试并保留现场。

**Independent Test**: 真实宿主页面可正常访问，分别在无插件与有插件环境下完成三类文件 Tab 检查并留存运行实例。

**Acceptance Scenarios**:

1. **Given** 真实 DSH 宿主已启动，**When** 分别检查无插件工作区文件 Tab、有插件工作区文件 Tab 与有插件额外文件夹 Tab，**Then** 额外文件夹 Tab 文件树 UI 与官方对齐且三类场景均无控制台报错。
2. **Given** 实测完成，**When** 向用户交付结果，**Then** 保留运行中的 GUI 现场与访问信息供用户实测。

---

### Edge Cases

- 长文件夹名在 Tab 标签芯片中应跟随宿主边缘渐隐规则，不被额外内层容器提前截断。
- 长路径在顶部路径栏中保留官方 `PathLabel` 左侧渐隐与右对齐后缀行为。
- 浅色与深色主题下，顶栏边框、路径颜色、按钮悬停底色、树体背景与滚动条颜色全部跟随官方 `--dsw-*` 与 `--dsh-*` 令牌。
- 停用「右侧文件栏增强」功能行或卸载插件后，注入样式与扩展 Tab 注册全部清理，不残留副作用。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 自定义文件 Tab 的标签芯片 MUST 使用官方 `FileTypeIcon`（`kind="folder"`、`size={16}`）直接渲染在宿主 `.tabTitle` 容器内，移除破坏宿主弹性排版与渐隐遮罩的多余外层包装节点。
- **FR-002**: 自定义文件 Tab 的页面容器 MUST 对齐官方 `.page` 布局与排版样式（弹性伸展、颜色、字号令牌 `--dsh-content-font-size-secondary` 与行高 `1.5`）。
- **FR-003**: 自定义文件 Tab 的顶栏 MUST 对齐官方 `.header` 高度（`38px`）、内边距（`0 6px 0 16px`）、分隔线（`0.5px` `--dsw-alias-border-l3`）与路径标签右侧间距（`12px`）。
- **FR-004**: 自定义文件 Tab 顶栏保留「返回工作区」（仅当前目录不等于工作区根目录时显示）与「刷新目录」按钮，按钮样式 MUST 对齐官方 `.tool`（`28×28px`、`padding: 6px`、`border-radius: var(--dsw-radius-sm)`、`15×15px` 图标与 `@media (hover: hover)` 悬停态）。
- **FR-005**: 自定义文件 Tab 的文件树区域 MUST 对齐官方 `.content`、`.navigator.wholePage` 与 `.body` 的结构、背景令牌（`--dsw-alias-bg-base`）、内边距（`8px 0 8px 8px`）、右侧边距（`margin-right: 2px`）、`scrollbar-gutter: stable` 与滚动条轨道边距（`margin: 2px`）。
- **FR-006**: 自定义文件 Tab MUST 保持现有精简控件集合，不新增搜索栏、隐藏项开关或外部操作槽位。
- **FR-007**: 插件 `path-bar-edit` 样式与现有行为保持不变。
- **FR-008**: 全部变更 MUST 归属「右侧文件栏增强」功能行，并随功能行停用同步卸载样式与组件。
- **FR-009**: 变更 MUST 同步补充或更新 `tests/` 中的自动化测试，并通过 `pnpm format && pnpm check && pnpm build`。
- **FR-010**: 变更 MUST 在真实 DSH 宿主上完成无插件、有插件工作区文件夹、有插件额外打开文件夹三类场景的实际测试，并保留运行现场供用户实测。

### Key Entities

- **官方文件 Tab（Official Files Tab）**：宿主内置的 `files` 类型右侧栏页签，展示会话工作区目录。
- **自定义文件 Tab（Custom Dir Browser Tab）**：插件提供的 `dsh-sft-dir-browser` 类型右侧栏页签，展示额外打开文件夹的独立浏览视图。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 自定义文件 Tab 与官方文件 Tab 在标签芯片图标排版、顶栏高度与内边距、工具按钮尺寸、文件树区域字号行高与内边距上的视觉及布局指标 100% 对齐。
- **SC-002**: `path-bar-edit` 现有样式与工作区文件夹 Tab 原有交互保持完整无回归。
- **SC-003**: 自动化单测与打包检查（`pnpm format && pnpm check && pnpm build`）全部通过。
- **SC-004**: 真实 DSH 宿主实测覆盖无插件、有插件工作区文件夹、有插件额外打开文件夹三种场景且全部通过，现场保留可用。

## Assumptions

- 宿主版本基准为当前仓库锁定的 `@deepseek-ai/dsh` `0.3.0-rc.2` 及其 `dsh-client-ui-sidebar-files`、`dsh-client-ui-dockkit`、`dsh-client-ui-sidebar-right` 模块。
- 实测中无插件对比可通过独立无插件 Profile 或停用本插件 Profile 完成。
