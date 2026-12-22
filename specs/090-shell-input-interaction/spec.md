# Feature Specification: 右侧栏 Shell 卡片输入与选区交互增强

**Feature Branch**: `feat/090-shell-input-interaction`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "调整shell的交互 1. 选中文本可以直接删除 2. 按上下会先改变行 到顶行才切换命令 3.ctrl+z功能"

## Open Questions

- **Q1**: 选中文本后除 `Backspace` / `Delete` 外，直接输入字符或 `Ctrl+V` 粘贴是否也先删除选区再替换输入？（待用户确认）
- **Q2**: 「选中文本」仅覆盖现有 xterm 选区（鼠标拖拽/双击/三击），还是同时需要支持 `Shift+方向键` 等键盘选区？（待用户确认）
- **Q3**: 选区覆盖历史输出或命令行提示符等不可编辑区域时，按下删除键应如何处理？（待用户确认）
- **Q4**: `Ctrl+Z` 的具体交互语义：是否为命令行编辑撤销（Undo），以及是否包含重做（`Ctrl+Y`/`Ctrl+Shift+Z`）、macOS `Cmd+Z` 与运行中前台进程放行规则？（待用户确认）

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 选中命令行文本后直接删除 (Priority: P1)

用户在右侧栏 Shell 卡片中编辑命令时，选中当前命令中的一段文本后按删除键，可直接将选中片段从当前输入中移除，符合常见文本编辑器直觉。

**Why this priority**: 目前在终端内选中命令片段后按退格或删除键只会删除光标旁的单个字符，修改较长命令的局部内容效率低。

**Independent Test**: 在可写终端提示符中输入一条命令，选中其中一段字符后按下 `Backspace` 或 `Delete`，验证选中片段被整体删除且选区清除。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** 终端处于可写状态且当前命令行存在有效选区，**When** 按下 `Backspace` 或 `Delete`，**Then** 快捷键决策函数返回删除选区动作并阻止默认单字符退格。
2. `[Real-Device: DSH]` **Given** 在隔离实机 DSH 右侧栏 Shell 卡片中输入命令文本并选中其中连续片段，**When** 按下 `Backspace` 或 `Delete`，**Then** 仅选中片段被删除、选区清除，其余未选中命令字符保留且光标落在正确位置。

---

### User Story 2 - 多行或折行命令内按上下键先换行、到边界再切换历史命令 (Priority: P2)

用户在右侧栏 Shell 卡片中编辑跨越多行（自动折行或含换行的多行命令）的命令时，按 `↑` 或 `↓` 优先在当前命令的行间移动光标；只有光标已经位于命令首行再按 `↑`，或位于命令末行再按 `↓` 时，才切换上一条或下一条历史命令。

**Why this priority**: 在 Git Bash 等 shell 中编辑多行或长命令时，按上下键会直接整条跳走并丢失当前编辑位置。

**Independent Test**: 在终端中输入跨越两行以上的命令并将光标置于非首行/非末行，分别按 `↑` 和 `↓`，验证先切换光标所在行；到达首行/末行后再按才切换历史命令。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** 可写非全屏终端中光标处于多行命令的中间行，**When** 执行上下键决策函数，**Then** `↑` 返回向上移一行动作、`↓` 返回向下移一行动作，而不直接发送历史切换指令。
2. `[Unit: Function I/O]` **Given** 光标处于当前命令首行（按 `↑`）或末行（按 `↓`），或终端处于单行命令 / 全屏交互程序模式，**When** 执行上下键决策函数，**Then** 放行原生方向键以切换历史命令或交给前台程序处理。
3. `[Real-Device: DSH]` **Given** 在隔离实机 DSH 右侧栏 Shell 卡片（Git Bash）输入跨越 3 行的长命令或粘贴 3 行命令，光标位于第 2 行，**When** 连续按 `↑`，**Then** 第 1 次移动到第 1 行，第 2 次到达顶部边界后切换上一条历史命令。

---

### User Story 3 - Shell 卡片 `Ctrl+Z` 交互增强 (Priority: P3)

用户在右侧栏 Shell 卡片中使用 `Ctrl+Z`（具体撤销/重做及运行态边界待澄清）完成符合预期的工作流操作。

**Why this priority**: 补齐桌面式命令行编辑快捷键体验，减少误操作恢复成本。

**Independent Test**: 在可写终端输入并修改命令后按下 `Ctrl+Z`，验证行为符合澄清后的撤销或信号规则。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** 终端输入 `Ctrl+Z` 按键快照，**When** 执行快捷键决策函数，**Then** 按澄清后的平台与状态规则返回对应动作。
2. `[Real-Device: DSH]` **Given** 在隔离实机 DSH 右侧栏 Shell 卡片编辑命令后按下 `Ctrl+Z`，**When** 观察终端缓冲区与提示符状态，**Then** 执行预期交互且控制台零报错。

---

### Edge Cases

- 焦点位于对话输入框、右侧文件树、代码编辑器或模态弹窗内时，Shell 交互增强完全放行，不影响其他区域原生行为。
- 终端处于只读状态、已退出状态或正在执行全屏/交互式 TUI 程序（如 `vim`、`less`、`htop`、方向键菜单）时，不改写删除、上下方向键与快捷键的原生行为。
- 输入法组合态（IME composition）进行中按下方向键、删除键或修饰键时，不拦截事件。
- 选中历史命令输出、提示符前缀或跨命令区域后按删除键时，按确认规则安全处理，不误删当前命令其他内容。
- `sidebar-file-tools` 功能行停用或热重载时，所有监听器与状态完整清理，终端恢复宿主默认交互。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 当焦点位于可写右侧栏 Shell 卡片且存在有效文本选区时，按下删除键（及待确认的输入替换场景）MUST 按确认规则删除当前命令中对应的选中文本并清除选区。
- **FR-002**: 当焦点位于可写右侧栏 Shell 卡片且当前命令在终端视口中跨越多个行时，按下 `↑` / `↓` MUST 优先在当前命令内向上/向下移动一行；当光标位于命令首行按 `↑` 或位于命令末行按 `↓` 时，MUST 放行原生历史命令切换行为。
- **FR-003**: 当焦点位于右侧栏 Shell 卡片并按下 `Ctrl+Z`（及待确认的相关修饰键组合）时，系统 MUST 按澄清后的目标语义执行操作。
- **FR-004**: 上述交互增强 MUST 仅作用于右侧栏 Shell 卡片（`[data-sidebar-terminal]` 内 `.xterm`）的非全屏命令行输入场景；只读/已退出终端、交互式 TUI 程序、输入法组合态及终端卡片外区域 MUST 保持原生行为。
- **FR-005**: 全部交互增强 MUST 随 `sidebar-file-tools`（「侧栏能力增强」/ `Sidebar tools`）功能行热启用与热卸载，卸载后不残留监听或状态。

### Key Entities

- **Terminal Selection Geometry**: 描述当前终端视口内选区起止行列、光标位置与选区文本的快照，用于判定选区是否可删除及应向终端发送的移动与删除序列。
- **Terminal Line Navigation Decision**: 描述当前命令行的视觉行分布、光标所在行位置以及按 `↑`/`↓` 时的决策（行内跨行移动或放行切换历史命令）。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 新增的终端选区删除、上下换行边界及 `Ctrl+Z` 纯逻辑判定与序列规划函数全部通过纯 Node 单元测试。
- **SC-002**: 在四重隔离实机 DSH 右侧栏 Shell 卡片中，选中当前命令文本直接删除、多行命令按上下键先换行再切命令、`Ctrl+Z` 交互与既有 `Ctrl+C`/`Ctrl+V` 均按规格工作，且控制台零报错。
- **SC-003**: 停用「侧栏能力增强」功能行后，Shell 卡片完整恢复宿主原生行为；`pnpm format && pnpm run full-check` 退出码为 0。

## Assumptions

- 延续 `086-shell-card-shortcuts` 与 `088-shell-paste-selection` 的架构归属，本次交互调整仍承载在 `sidebar-file-tools` 功能行的 `terminal-shortcuts.ts`（或拆分同目录纯逻辑模块）中，不新增独立功能行。
- 不修改宿主源码或用户本机 shell 配置文件，通过插件捕获阶段事件与终端标准输入控制序列实现。
- 终端内进入全屏或交互式程序（如 `vim`、`less`、`top`、交互式 CLI 选择菜单）或输入法组合态时，保持原生按键语义。
