# Feature Specification: 侧栏 Shell 卡片粘贴后清除内容选中态

**Feature Branch**: `fix/088-shell-paste-selection`

**Created**: 2026-12-22

**Status**: Approved

**Input**: User description: "shell里ctrl+v后 粘贴的内容会被选中，粘贴的内容处于被选中的状态，不该如此"

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-22

- [Exploration] DSH `0.3.0-rc.2` 右侧栏 Shell 卡片在 Git Bash 等 readline 交互式 shell 中，`Ctrl+V` 通过 `@xterm/xterm` 括号粘贴发送文本；readline 默认启用 `enable-active-region`，将括号粘贴插入的文本显示为反显的选中区域，直到用户按键才清除。
- [Exploration] `cmd.exe` 与 Windows PowerShell 5.1 未启用括号粘贴，粘贴内容不出现选中高亮。
- [Exploration] xterm 在启用括号粘贴模式时，空粘贴只发送空的括号粘贴帧；在未启用括号粘贴模式时，空粘贴不向终端交付任何字节。在粘贴完成后补发一次空粘贴可清除 readline 的活动选区高亮，且不会在未启用括号粘贴的终端产生额外输入。
- [D-001] Q: 期望的粘贴后状态是什么？ -> A: 粘贴内容作为普通终端输入展示，不处于选中或高亮状态；多行粘贴仍按单次输入插入当前命令缓冲区，不逐行执行。

## Review Record

- 2026-12-22 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主 `@xterm/xterm` 的空粘贴事件与括号粘贴模式契约，将在隔离实机阶段分别验证 Git Bash、`cmd.exe` 与 Windows PowerShell
- 2026-12-22 | Decision: Approved | Scope: user confirmed continue implementation autonomously

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 粘贴后内容保持普通输入状态 (Priority: P1)

用户在右侧栏 Shell 卡片中通过 `Ctrl+V` 粘贴命令后，粘贴内容以普通终端文本显示，不出现整段被选中的高亮效果，可以继续编辑或回车执行。

**Why this priority**: 粘贴后内容被整段高亮会被误认为处于选中状态，直接影响命令核对与后续编辑，是本次缺陷的核心。

**Independent Test**: 在隔离实机 DSH 的右侧栏 Shell 卡片中以 Git Bash 为当前 shell，粘贴单行与多行文本，检查粘贴内容无选中高亮、文本只出现一次且多行未逐行执行。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** 终端可写且原生粘贴事件已发生，**When** 执行粘贴完成计划函数，**Then** 返回仅清除高亮的步骤，不再重复写入剪贴板文本。
2. `[Unit: Function I/O]` **Given** 终端可写且原生粘贴事件未发生、剪贴板包含文本，**When** 执行粘贴完成计划函数，**Then** 返回先写入文本再清除高亮的步骤。
3. `[Unit: Function I/O]` **Given** 原生粘贴事件未发生且剪贴板为空或读取失败，**When** 执行粘贴完成计划函数，**Then** 不返回任何粘贴或清除步骤。
4. `[Real-Device: DSH]` **Given** 隔离实机 DSH 右侧栏 Shell 卡片运行 Git Bash 且焦点位于终端，**When** 按下 `Ctrl+V` 粘贴单行命令，**Then** 命令单次出现在提示符后且处于普通文本状态，无选中高亮与 `^V` 控制字符。
5. `[Real-Device: DSH]` **Given** 隔离实机 DSH 右侧栏 Shell 卡片运行 Git Bash 且焦点位于终端，**When** 按下 `Ctrl+V` 粘贴多行文本，**Then** 多行文本作为单个命令缓冲区内容插入且不逐行执行，插入后无选中高亮。
6. `[Real-Device: DSH]` **Given** 隔离实机 DSH 右侧栏 Shell 卡片运行 `cmd.exe` 或 Windows PowerShell，**When** 按下 `Ctrl+V` 粘贴文本，**Then** 文本单次粘贴且不出现额外转义序列、控制字符或选中高亮。

---

### Edge Cases

- 粘贴内容为空或仅包含空白时，不触发重复粘贴或可见副作用。
- 系统剪贴板读取被拒绝或剪贴板非文本时，粘贴完成流程静默结束，控制台零报错。
- 终端处于只读或已退出状态时，不执行粘贴与后续清除步骤。
- 连续多次粘贴时，每次粘贴均只出现一次且不残留高亮；粘贴后键入字符不产生重复输入。
- 原生粘贴事件缺失时通过剪贴板回退完成单次粘贴；原生粘贴已发生时不得再次写入同一文本。
- 前台程序未启用括号粘贴时，清除步骤不得向终端写入任何可见字节或转义序列。
- 停用「侧栏能力增强」功能行或热卸载时，移除全部事件监听与待执行定时器，终端恢复宿主原生行为。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 当用户在可写右侧栏 Shell 卡片中通过粘贴快捷键粘贴文本时，系统 MUST 将文本单次写入终端输入，并使粘贴内容在粘贴完成后保持普通文本状态，不处于选中或高亮状态。
- **FR-002**: 在启用括号粘贴的 shell 中粘贴多行文本时，系统 MUST 保留单次插入语义，将多行内容插入当前命令缓冲区，不逐行执行。
- **FR-003**: 粘贴完成后的高亮清除 MUST 适配终端当前括号粘贴模式；未启用括号粘贴的终端 MUST NOT 收到额外字节、控制字符或转义序列。
- **FR-004**: 粘贴流程 MUST 保持原生粘贴优先；原生粘贴已发生时 MUST NOT 再次写入剪贴板文本；仅在原生粘贴未发生时使用剪贴板回退。
- **FR-005**: 右侧栏 Shell 卡片只读或已退出时，粘贴 MUST 被抑制且不产生错误；焦点位于终端卡片外、输入法组合态或按键重复触发时保持既有放行与抑制规则。
- **FR-006**: 粘贴完成流程 MUST 仅作用于右侧栏 Shell 卡片，不影响对话输入框、文件树与其他区域的粘贴行为，并随 `sidebar-file-tools` 功能行热装卸完整清理。
- **FR-007**: 现有 `Ctrl+C`/`Ctrl+Shift+C` 复制与中断、`Ctrl+V`/`Ctrl+Shift+V` 粘贴及 macOS `Cmd+C`/`Cmd+V` 行为 MUST 保持兼容。

### Key Entities

- **Paste Completion Plan**: 描述一次终端粘贴完成后的待执行步骤，包含是否写入剪贴板文本与是否清除粘贴内容高亮，依赖原生粘贴是否已发生、剪贴板读取结果与终端是否可用。
- **Terminal Paste State**: 一次粘贴手势内的运行状态，包含原生粘贴事件观测结果、剪贴板文本与目标输入框可写性。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 粘贴完成计划纯函数通过全部单元测试，覆盖原生粘贴已发生、回退粘贴、空剪贴板、不可用目标与平台组合。
- **SC-002**: 隔离实机 DSH 中 Git Bash 终端粘贴单行与多行文本均无选中高亮、单次插入、多行不逐行执行；`cmd.exe` 与 Windows PowerShell 终端无额外转义序列或控制字符；全流程控制台报错为 0。
- **SC-003**: 既有 Shell 卡片 `Ctrl+C`/`Ctrl+V` 快捷键用例与功能行停用恢复行为全部通过。
- **SC-004**: `pnpm format && pnpm run full-check` 退出码为 0。

## Assumptions

- 选中高亮来自 Git Bash 等 readline 交互式 shell 对括号粘贴文本的活动选区显示；通过终端自身括号粘贴协议清除，不修改用户 shell 配置。
- Windows/Linux `Ctrl+V` 与 `Ctrl+Shift+V`、macOS `Cmd+V` 沿用既有快捷键判定；只读与按键重复规则不变。
- 依赖宿主 `@xterm/xterm` 的空粘贴事件与括号粘贴模式行为，宿主升级后按隔离实机验证回归。
