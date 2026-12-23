# Feature Specification: 右侧栏 Shell 卡片复制保留选区与粘贴/撤销连按

**Feature Branch**: `feat/093-shell-copy-repeat`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "改shell的几个功能：1. ctrl+c 复制后 文本的选中不消失 2. ctrl+v ctrl+z可以连按"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 复制终端选区后保留选中状态 (Priority: P1)

用户在右侧栏 Shell 卡片中选中终端文本并按下复制快捷键后，文本写入系统剪贴板，选区高亮保持不变，便于连续复制、确认复制范围或继续对同一片段操作。

**Why this priority**: 复制后选区消失迫使用户重新拖选，影响查看与重复复制，是本次反馈的直接问题。

**Independent Test**: 在隔离实机 DSH 右侧栏 Shell 卡片中拖选一段终端文本，按 `Ctrl+C`（macOS `Cmd+C`），验证剪贴板写入选中文本且选区高亮仍保留；再按一次复制仍复制同一片段且不误发中断。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** Windows/Linux 可写或只读终端存在选区，**When** 按下 `Ctrl+C` 或 `Ctrl+Shift+C`，**Then** 快捷键决策返回复制动作且不要求清除选区。
2. `[Unit: Function I/O]` **Given** macOS 终端存在选区，**When** 按下 `Cmd+C`，**Then** 快捷键决策返回复制动作且不要求清除选区。
3. `[Real-Device: DSH]` **Given** 隔离实机 DSH 右侧栏 Shell 卡片存在文本选区，**When** 按下复制快捷键，**Then** 选中文本进入剪贴板，选区高亮保持可见，连续再次复制仍成功。
4. `[Real-Device: DSH]` **Given** 复制后选区仍保留，**When** 用户点击终端其他位置、键入字符、按删除键或粘贴，**Then** 选区按既有编辑与清除规则消失，不改变原有删除/替换行为。

---

### User Story 2 - 粘贴与撤销支持连续按键 (Priority: P1)

用户在右侧栏 Shell 卡片中按住或快速连续按下 `Ctrl+V` / `Cmd+V` 时，每次按键都粘贴一次剪贴板文本；按住或快速连续按下 `Ctrl+Z` / `Cmd+Z` 时，每次按键都撤销一步命令编辑，直到撤销历史耗尽。

**Why this priority**: 当前按键重复事件被抑制，按住或连按时只有第一次生效，无法快速连续粘贴或连续撤销。

**Independent Test**: 在隔离实机 DSH 右侧栏 Shell 卡片中准备多段剪贴板文本并连按粘贴快捷键，验证文本按次数依次插入；输入多步编辑后按住或连按撤销快捷键，验证逐级回退到每一步历史状态且无多余字符或提示符损坏。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** 可写终端与粘贴快捷键 `Ctrl+V`/`Ctrl+Shift+V`/`Cmd+V`，**When** 按键事件带重复标记 `repeat`，**Then** 快捷键判定仍返回粘贴动作；只读态仍抑制。
2. `[Unit: Function I/O]` **Given** 可写命令行存在撤销历史，**When** 连续触发带重复标记的 `Ctrl+Z`/`Cmd+Z`，**Then** 每次按键均执行一步撤销直至栈空；栈空后按键被抑制且不向终端发送挂起信号。
3. `[Unit: Function I/O]` **Given** 连续撤销请求到达速度快于终端回显，**When** 多次请求排队执行，**Then** 每个撤销步骤基于上一请求的目标状态依次计算并发送，最终状态等于逐个手动撤销相同次数。
4. `[Real-Device: DSH]` **Given** 隔离实机 DSH 右侧栏 Shell 卡片可写提示符，**When** 按住或快速连按粘贴快捷键 3 次，**Then** 剪贴板文本按 3 次依次插入，每次粘贴无选中高亮，多行内容不逐行执行。
5. `[Real-Device: DSH]` **Given** 隔离实机 DSH 右侧栏 Shell 卡片输入多步可撤销编辑，**When** 按住或快速连按撤销快捷键，**Then** 每一步编辑按顺序撤销，撤销历史耗尽后无副作用，提示符 `$ ` 保持完整。
6. `[Real-Device: DSH]` **Given** 终端处于只读状态、前台阻塞进程或全屏 TUI，**When** 按住或连按粘贴或撤销快捷键，**Then** 保持既有只读抑制与原生行为放行规则。

---

### Edge Cases

- 复制后选区保留期间再次按复制快捷键：继续复制同一选区，不发送中断信号，选区仍保留。
- 复制后用户点击其他区域、切换会话或窗口失焦：选区与按住状态按终端既有行为清理。
- 连按粘贴时剪贴板为空、读取失败或终端只读：不插入文本且不产生错误。
- 连按粘贴包含多行文本：每次粘贴按单次括号粘贴插入当前命令，不逐行执行。
- 连按撤销超过历史深度：多余的撤销按键被消费且不发送原生 `^Z` 挂起信号，命令与提示符保持不变。
- 撤销请求尚未回显时继续连按：请求按顺序排队，不基于过期屏幕快照重复删除或覆盖内容。
- 连按撤销尚未回显时用户输入新字符、提交命令、中断或切换历史命令：清除上一请求的预期状态，后续操作基于最新实际命令状态计算。
- 撤销历史为空或前台阻塞进程运行中按撤销：按既有规则放行或抑制，不拦截前台原生行为。
- 焦点位于终端卡片外、输入法组合态或终端已卸载：快捷键增强不拦截，热卸载后无残留监听与定时器。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 当用户在右侧栏 Shell 卡片存在选区时触发复制快捷键（Windows/Linux `Ctrl+C`/`Ctrl+Shift+C`，macOS `Cmd+C`），系统 MUST 将选中文本写入剪贴板并保留终端选区高亮。
- **FR-002**: 复制快捷键决策 MUST 表达保留选区语义，不触发选区清除；选区仅在用户显式点击、编辑、删除、粘贴或终端状态变化时按既有规则清除。
- **FR-003**: 当粘贴快捷键（Windows/Linux `Ctrl+V`/`Ctrl+Shift+V`，macOS `Cmd+V`）按键事件带重复标记时，系统 MUST 执行一次完整粘贴流程，与首次按键行为一致；只读态、IME 组合态与终端外区域维持既有抑制或放行规则。
- **FR-004**: 当撤销/重做快捷键（Windows/Linux `Ctrl+Z`/`Ctrl+Y`/`Ctrl+Shift+Z`，macOS `Cmd+Z`/`Cmd+Shift+Z`）按键事件带重复标记时，系统 MUST 每次触发一步撤销或重做，直至历史栈空；空栈时的重复按键 MUST 被消费且不发送原生控制信号。
- **FR-005**: 连续撤销或重做请求到达速度快于终端回显时，系统 MUST 按请求顺序基于上一请求的预期结果推进历史栈并发送差分步骤，不得基于过期屏幕快照计算导致多删、少删或重复插入。
- **FR-006**: 连续粘贴请求 MUST 各自完成单次粘贴、保持粘贴内容无选中高亮，并保持多行内容单次插入语义。
- **FR-007**: 连按撤销或重做尚未回显时发生新的用户编辑、命令提交、中断或历史切换时，系统 MUST 丢弃上一请求的预期命令状态，后续操作基于最新实际命令状态计算。
- **FR-008**: 上述增强 MUST 仅作用于右侧栏 Shell 卡片（`[data-sidebar-terminal]` 内 `.xterm`）的活动终端，并随 `sidebar-file-tools` 功能行热装卸完整清理监听与定时器。
- **FR-009**: 既有复制/中断判定、粘贴后高亮清除、选区删除替换、多行上下换行、提示符边界保护与只读/TUI 放行行为 MUST 保持兼容。

### Key Entities

- **Clipboard Shortcut Decision**: 描述复制或粘贴快捷键判定结果，复制动作不再携带清除选区语义，粘贴动作允许重复事件触发。
- **Pending Undo Expectation**: 描述连续撤销/重做尚未回显时的预期命令快照，用于计算下一次撤销/重做的当前状态；新编辑或命令状态切换时失效清空。
- **Paste Completion Plan**: 沿用既有粘贴完成计划，保证每次连按粘贴独立完成文本插入与高亮清除。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 复制快捷键决策、粘贴重复按键决策与连续撤销预期推进纯逻辑通过全部纯 Node 单元测试。
- **SC-002**: 隔离实机 DSH 中，复制后选区保持可见且可重复复制；按住或快速连按粘贴与撤销均按次数逐步生效，无多余输入、无提示符损坏、控制台报错为 0。
- **SC-003**: 停用「侧栏能力增强」功能行后 Shell 卡片恢复宿主原生行为；既有 Shell 快捷键用例全部通过。
- **SC-004**: `pnpm format && pnpm run full-check` 退出码为 0。

## Assumptions

- 「连按」覆盖按住按键产生的自动重复事件与快速连续独立按键两种方式，每次按键均生效一次。
- 撤销连按包含同组重做快捷键（`Ctrl+Y`、`Ctrl+Shift+Z`、`Cmd+Shift+Z`），与撤销共享排队与历史栈逻辑。
- 复制后选区保留至用户后续显式操作，不设置自动淡出或定时清除。
- 延续 `sidebar-file-tools` 功能行现有 `terminal-shortcuts.ts` 与 `terminal-input-model.ts` 模块归属，不新增功能行或宿主依赖。
