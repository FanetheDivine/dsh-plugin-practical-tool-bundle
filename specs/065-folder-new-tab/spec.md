# Feature Specification: 文件夹在新 Tab 打开

**Feature Branch**: `065-folder-new-tab`

**Created**: 2026-12-18

**Status**: Approved

**Input**: User description: "给文件夹的交互加个行为 右键菜单增加“在新tab打开” ctrl/cmd+左键点击 两者都可以在新的tab打开此文件夹"

## Open Decisions

无。

## Clarifications

### Session 2026-12-18

- [Exploration] 右侧文件栏增强已提供目录浏览 Tab，可展示任意目录并复用宿主原生文件树；路径栏提交有效目录时会打开新的目录浏览 Tab。
- [D-001] Q: 工作区根目录（文件页顶部路径标签与文件树空白区域）是否也提供「在新tab打开」？ -> A: 不支持，仅子文件夹行提供。
- [D-002] Q: 目标文件夹已有目录浏览 Tab 时，再次触发「在新tab打开」如何处理？ -> A: 聚焦已有 Tab。
- [D-003] Q: Ctrl/Cmd+左键点击文件行时如何处理？ -> A: 保持宿主默认行为。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主文件树行 DOM 属性与右侧栏 Tab 聚焦接口，宿主升级时需同步核对；需在真实 DSH 宿主验证并保留现场供用户审查

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 通过右键菜单打开文件夹 (Priority: P1)

用户在右侧文件树的子文件夹行上右键，在上下文菜单中选择「在新tab打开」。若该文件夹尚无目录浏览 Tab，右侧栏新增一个以该文件夹为根的目录浏览 Tab，当前 Tab 与其他已打开 Tab 保持不变；若已有对应 Tab，则直接聚焦该 Tab。

**Why this priority**: 右键菜单是文件夹上下文交互的主要入口，让用户在不丢失当前浏览位置的前提下并行查看另一个文件夹。

**Independent Test**: 在右侧文件树对任意子文件夹右键并选择「在新tab打开」，验证出现或聚焦以该文件夹为根的目录浏览 Tab、原 Tab 保持不变。

**Acceptance Scenarios**:

1. **Given** 右侧文件树显示文件夹 `src` 且没有对应的目录浏览 Tab，**When** 用户在 `src` 行右键并选择「在新tab打开」，**Then** 右侧栏新增标题为 `src` 的目录浏览 Tab 并展示 `src` 下的内容，原 Tab 保持不变。
2. **Given** 当前位于文件浏览页，**When** 用户对一个嵌套文件夹执行「在新tab打开」，**Then** 新目录浏览 Tab 以该嵌套文件夹为根展示内容。
3. **Given** 目录 `src` 已有目录浏览 Tab，**When** 用户在另一位置对 `src` 选择「在新tab打开」，**Then** 系统聚焦已有 Tab，不新增重复 Tab。
4. **Given** 文件行右键菜单，**When** 用户查看菜单，**Then** 菜单不出现「在新tab打开」。
5. **Given** 文件页顶部路径标签或文件树空白区域右键菜单，**When** 用户查看菜单，**Then** 菜单不出现「在新tab打开」。

---

### User Story 2 - 通过 Ctrl/Cmd+左键打开文件夹 (Priority: P1)

用户在右侧文件树中按住 Ctrl（Windows/Linux）或 Cmd（macOS）并左键点击子文件夹行，按与右键菜单相同的规则打开或聚焦该文件夹的目录浏览 Tab，同时阻止该次点击触发展开或折叠。

**Why this priority**: 修饰键点击提供无需经过菜单的快速入口，与右键菜单入口共同覆盖用户提出的两种触发方式。

**Independent Test**: 分别在 Ctrl 与 Cmd 修饰键下点击文件夹行，验证新 Tab 打开或已有 Tab 被聚焦，且文件夹展开状态不变。

**Acceptance Scenarios**:

1. **Given** 右侧文件树显示文件夹 `docs` 且没有对应的目录浏览 Tab，**When** 用户按住 Ctrl 或 Cmd 左键点击 `docs` 行，**Then** 右侧栏新增以 `docs` 为根的目录浏览 Tab。
2. **Given** 文件夹 `docs` 处于折叠状态，**When** 用户按住 Ctrl 或 Cmd 左键点击 `docs` 行，**Then** 目标 Tab 打开或聚焦，且 `docs` 在原文件树中保持折叠。
3. **Given** 目录 `docs` 已有目录浏览 Tab，**When** 用户按住 Ctrl 或 Cmd 左键点击 `docs` 行，**Then** 系统聚焦已有 Tab，不新增重复 Tab。
4. **Given** 用户对文件夹行执行普通左键点击，**When** 未按 Ctrl 或 Cmd，**Then** 文件夹仍按宿主默认行为展开或折叠，不打开新 Tab。
5. **Given** 用户对文件行执行 Ctrl/Cmd+左键点击，**When** 点击发生，**Then** 文件行保持宿主默认行为。

---

### User Story 3 - 在任意文件树位置打开文件夹 (Priority: P2)

用户在原生文件页、任意目录浏览 Tab 或文档预览旁的文件树中对子文件夹触发上述任一入口，都按统一规则打开或聚焦该文件夹的目录浏览 Tab。

**Why this priority**: 文件树出现在多个右侧栏视图，入口在各处行为一致才能避免用户在自定义目录浏览 Tab 中无法继续深入打开子文件夹。

**Independent Test**: 分别在原生文件页与目录浏览 Tab 中对子文件夹右键和 Ctrl/Cmd+左键，验证两处行为一致。

**Acceptance Scenarios**:

1. **Given** 当前位于目录浏览 Tab `packages`，**When** 用户对其子文件夹 `packages/ui` 选择「在新tab打开」，**Then** 新增或聚焦以 `packages/ui` 为根的目录浏览 Tab，`packages` Tab 保持不变。
2. **Given** 当前位于文档预览旁的文件树，**When** 用户对子文件夹执行 Ctrl/Cmd+左键或菜单操作，**Then** 新增或聚焦以该文件夹为根的目录浏览 Tab。

---

### Edge Cases

- 目标文件夹为空时仍可打开目录浏览 Tab，并显示空目录状态。
- 目标文件夹在触发瞬间已被删除或无法访问时，系统给出错误提示并保持当前 Tab 不变。
- 在行内新建、重命名输入框或编辑器内操作时，Ctrl/Cmd+左键不误触发文件夹打开。
- 文件夹名称包含中文、空格或点号前缀时正常打开，目录浏览 Tab 标题显示文件夹名。
- 停用「右侧文件栏增强」行或卸载插件后，上下文菜单项与点击监听全部移除，宿主文件夹交互恢复原样。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 全部新增能力 MUST 归属现有「右侧文件栏增强」功能行，并随该功能行启用与停用实时装卸。
- **FR-002**: 系统 MUST 在右侧文件树子文件夹行的右键菜单中提供「在新tab打开」操作，英文界面显示对应英文文案。
- **FR-003**: 系统 MUST 在右侧文件树子文件夹行上支持 Ctrl/Cmd+左键点击触发同样的打开行为，Windows/Linux 使用 Ctrl，macOS 使用 Cmd。
- **FR-004**: 触发打开时，若当前会话右侧栏尚无以该文件夹为根的目录浏览 Tab，系统 MUST 新增该 Tab 并保留当前 Tab 与其他已打开 Tab。
- **FR-005**: 触发打开时，若当前会话右侧栏已有以该文件夹为根的目录浏览 Tab，系统 MUST 聚焦该已有 Tab，不再新增重复 Tab。
- **FR-006**: 文件夹行普通左键点击 MUST 保持宿主默认的展开或折叠行为；Ctrl/Cmd+左键点击 MUST 阻止该次点击切换展开状态。
- **FR-007**: 文件行 MUST 不提供「在新tab打开」菜单项，Ctrl/Cmd+左键点击文件行 MUST 保持宿主默认行为。
- **FR-008**: 工作区根目录入口（文件页顶部路径标签与文件树空白区域右键菜单）MUST 不提供「在新tab打开」，工作区根目录 MUST 不作为该操作目标。
- **FR-009**: 两个入口 MUST 在原生文件页、目录浏览 Tab 与文档预览旁文件树中的子文件夹行一致生效，且对任意嵌套层级的子文件夹可用。
- **FR-010**: 目标文件夹为空时 MUST 正常打开目录浏览 Tab；目标不可访问或已不存在时 MUST 提示错误且不破坏当前界面。
- **FR-011**: 停用「右侧文件栏增强」功能行或卸载插件后 MUST 移除新增菜单项与事件监听，不残留副作用。
- **FR-012**: 新增用户可见文案 MUST 同步提供中文与英文。

### Key Entities

- **文件夹行（Folder Row）**：右侧文件树中代表子目录的条目行，具有会话、绝对路径与所在文件树视图。
- **目录浏览 Tab（Directory Browser Tab）**：右侧栏中展示指定目录内容与原生文件树的扩展 Tab，同一会话与目录最多对应一个。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 通过右键菜单或 Ctrl/Cmd+左键打开尚无对应 Tab 的文件夹时，100% 在右侧栏新增根目录为目标文件夹的目录浏览 Tab，原 Tab 不变。
- **SC-002**: 对已有目录浏览 Tab 的文件夹再次触发任一入口时，100% 聚焦已有 Tab，重复 Tab 数量为 0。
- **SC-003**: 普通左键点击文件夹保持默认展开/折叠，Ctrl/Cmd+左键点击 0 次改变原文件树展开状态。
- **SC-004**: 文件行与工作区根目录入口 0 次出现「在新tab打开」或触发目录浏览 Tab。
- **SC-005**: 停用功能行后，新增菜单项与点击拦截 100% 移除，宿主原有交互正常。
- **SC-006**: `pnpm check` 全部通过，并在真实 DSH 宿主上验证两种入口。

## Assumptions

- 新增能力与既有路径栏目录跳转共用目录浏览 Tab 呈现方式。
- 文件夹树包含原生文件页、目录浏览 Tab 与文档预览旁的文件树。
- 目录浏览 Tab 的「已有」判定基于当前会话右侧栏内已打开 Tab 的目标目录路径。
