# Feature Specification: 侧栏 Shell 卡片 Ctrl+C/V 快捷键增强与功能行更名

**Feature Branch**: `feat/086-shell-card-shortcuts`

**Created**: 2026-12-21

**Status**: Approved

**Input**: User description: "优化一下shell 卡片
行名称 文件能力增强->侧栏能力增强 英文也改
要求是对于ctrl+c ctrl+v ctrl+z ctrl+A进行增强"

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-21

- [Exploration] DSH `0.3.0-rc.2` 右侧栏 Shell 卡片由 `@deepseek-ai/dsh-client-ui-sidebar-terminal` 在 `[data-sidebar-terminal]` 容器内挂载 `@xterm/xterm` 呈现，未附带自定义剪贴板快捷键；DSH 快捷键系统保留系统编辑键位，默认将 `Ctrl+C` 直接发往终端中断、将 `Ctrl+V` 作为控制符处理。
- [Exploration] 宿主终端在只读或已退出状态通过 `disableStdin = true` 禁用输入，允许用户选中并复制终端文本。
- [D-001] Q: `Ctrl+C` 与 `Ctrl+V` 在右侧栏 Shell 卡片中的增强行为及跨平台规则是什么？ -> A: 采纳推荐方案。Windows/Linux 下 `Ctrl+C` 有非空选区时复制到系统剪贴板并清除选区、无选区时发送中断信号 `^C`；`Ctrl+V` 直接从系统剪贴板粘贴文本到终端；同时兼容 `Ctrl+Shift+C` 复制与 `Ctrl+Shift+V` 粘贴；macOS 下 `Cmd+C`/`Cmd+V` 负责复制粘贴，`Ctrl+C` 保持终端中断。
- [D-002] Q: `Ctrl+Z` 在 Shell 卡片中的具体增强目标是什么？ -> A: 移出本次范围，保持终端原生行为。
- [D-003] Q: `Ctrl+A` 在 Shell 卡片中的具体增强目标是什么？ -> A: 移出本次范围，保持终端原生行为。
- [D-004] Q: 功能行「侧栏能力增强」对应的英文名称选哪一个？ -> A: 采纳推荐方案 `Sidebar tools`。
- [D-005] Q: 只读或已退出终端卡片及作用范围边界如何界定？ -> A: 仅作用于右侧栏终端卡片；只读或已退出状态下允许复制已选文本，禁止粘贴写入。

## Review Record

- 2026-12-21 | Decision: Approved | Scope: current full document | Open items: none | Risks: 插件需在不改动宿主源码的前提下与宿主 `@xterm/xterm` 终端卡片协同读取选区、清除选区与单次粘贴，将在 plan 与隔离实机阶段验证

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Shell 卡片增强 `Ctrl+C` 与 `Ctrl+V` 剪贴板交互 (Priority: P1)

用户在右侧栏 Shell 卡片中查看命令输出或输入命令时，使用 `Ctrl+C` 与 `Ctrl+V` 完成符合桌面终端直觉的复制、中断与粘贴操作。

**Why this priority**: 复制输出与粘贴命令是终端卡片最高频的操作，有选区时一键复制、无选区时发送中断以及直接粘贴剪贴板文本是核心需求。

**Independent Test**: 在右侧栏打开终端卡片，分别在有选区与无选区状态按下 `Ctrl+C`，以及复制文本后在终端内按下 `Ctrl+V`，验证复制、中断与粘贴均按约定生效。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** Windows/Linux 平台下的终端 `Ctrl+C` 按键事件且存在非空选中文本，**When** 执行快捷键决策函数，**Then** 返回复制动作并指示清除选区、阻止发送中断信号。
2. `[Unit: Function I/O]` **Given** Windows/Linux 平台下的终端 `Ctrl+C` 按键事件且无选中文本，**When** 执行快捷键决策函数，**Then** 返回放行结果以向终端发送中断信号 `^C`。
3. `[Unit: Function I/O]` **Given** Windows/Linux 平台下可写终端的 `Ctrl+V` 或 `Ctrl+Shift+V` 按键事件，**When** 执行快捷键决策函数，**Then** 返回粘贴动作并阻止向终端发送 `^V` 控制字符。
4. `[Unit: Function I/O]` **Given** Windows/Linux 平台下的 `Ctrl+Shift+C` 按键事件且存在非空选中文本，**When** 执行快捷键决策函数，**Then** 返回复制动作并指示清除选区。
5. `[Unit: Function I/O]` **Given** macOS 平台下的终端按键事件，**When** 分别按下 `Cmd+C`（有选区）、`Cmd+V`（可写）与 `Ctrl+C`（无论有无选区），**Then** `Cmd+C` 执行复制、`Cmd+V` 执行粘贴、`Ctrl+C` 放行中断信号。
6. `[Real-Device: DSH]` **Given** 在隔离实机 DSH 右侧栏打开终端卡片并选中命令输出文本，**When** 按下 `Ctrl+C`，**Then** 选中文本写入系统剪贴板、选区被清除且终端进程继续运行；随后无选区状态下按下 `Ctrl+C`，终端收到中断信号。
7. `[Real-Device: DSH]` **Given** 系统剪贴板包含命令文本且焦点位于隔离实机 DSH 可写终端卡片，**When** 按下 `Ctrl+V`，**Then** 文本单次粘贴到终端输入行且不出现 `^V` 控制字符或重复粘贴。

---

### User Story 2 - 功能行更名为「侧栏能力增强」及中英文同步 (Priority: P2)

用户在 DSH 插件管理详情页查看插件功能行，以及阅读 `README.md` 与项目文档时，看到该功能行以中文「侧栏能力增强」和英文 `Sidebar tools` 展示，并包含 Shell 卡片快捷键增强说明。

**Why this priority**: 该功能行同时承载右侧栏文件增强与右侧栏 Shell 卡片快捷键增强，名称与说明需准确反映其职责范围。

**Independent Test**: 检查功能行中英文元数据、`README.md` 与归属文档，确认中文标题为「侧栏能力增强」、英文标题为 `Sidebar tools`，且描述涵盖 Shell 卡片 `Ctrl+C`/`Ctrl+V` 增强能力。

**Acceptance Scenarios**:

1. `[Unit: Function I/O]` **Given** 读取 `rows/sidebar-file-tools/locale/zh.json` 与 `en.json`，**When** 校验功能行元数据，**Then** 中文标题为「侧栏能力增强」，英文标题为 `Sidebar tools`，中英文描述均包含终端卡片 `Ctrl+C`/`Ctrl+V` 增强说明。
2. `[Real-Device: DSH]` **Given** 在隔离实机 DSH 打开插件管理详情页并切换中英文语言，**When** 查看功能行列表，**Then** 原位置展示「侧栏能力增强」与 `Sidebar tools`；停用该功能行后，终端卡片恢复宿主默认行为。

---

### Edge Cases

- 焦点位于对话输入框、右侧文件树、代码编辑器或模态弹窗内时，终端快捷键增强完全放行，不影响其他区域的 `Ctrl/Cmd+C` 与 `Ctrl/Cmd+V` 原生行为。
- 输入法组合态（IME composition）进行中按下修饰键或字符键时，不拦截事件。
- 终端处于只读状态（如 Agent 独占未接管）或进程已退出时，允许复制已选文本，阻止粘贴写入且不产生报错。
- 系统剪贴板为空、包含非文本内容或读取剪贴板权限受限时，按下粘贴快捷键静默降级，控制台零报错。
- 粘贴包含多行换行符（`\r\n` / `\n`）的文本时，按终端单次输入语义正确粘贴，不触发双次粘贴。
- 按键长按触发 `repeat` 时，不重复触发多次复制或粘贴动作。
- `sidebar-file-tools` 功能行停用或热重载时，所有监听器与状态完整清理，恢复宿主原生终端快捷键行为。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 当焦点位于右侧栏终端卡片且当前存在非空选中文本时，系统 MUST 在 Windows/Linux 下响应 `Ctrl+C` 与 `Ctrl+Shift+C`（macOS 下响应 `Cmd+C`），将选中文本写入系统剪贴板、清除当前选区，并阻止向终端发送 `^C` 中断信号。
- **FR-002**: 当焦点位于右侧栏终端卡片且无选中文本时，系统 MUST 在 Windows/Linux 下放行 `Ctrl+C` 作为终端中断信号；在 macOS 下始终放行 `Ctrl+C` 作为终端中断信号。
- **FR-003**: 当焦点位于可写右侧栏终端卡片时，系统 MUST 在 Windows/Linux 下响应 `Ctrl+V` 与 `Ctrl+Shift+V`（macOS 下响应 `Cmd+V`），读取系统剪贴板文本并单次粘贴到终端，阻止向终端发送 `^V` 控制字符与重复粘贴。
- **FR-004**: 当右侧栏终端卡片处于只读或已退出状态时，系统 MUST 允许执行 FR-001 的复制动作，并禁止执行 FR-003 的粘贴写入。
- **FR-005**: 快捷键增强 MUST 严格限定在右侧栏终端卡片内生效；焦点位于终端卡片外、处于输入法组合态或按键重复触发时保持原样放行。
- **FR-006**: 快捷键增强 MUST 随 `sidebar-file-tools` 功能行热启用与热卸载，卸载后不残留事件监听或状态。
- **FR-007**: 功能行 `sidebar-file-tools` 的中文标题 MUST 更新为「侧栏能力增强」，英文标题 MUST 更新为 `Sidebar tools`，中英文描述 MUST 同步包含右侧栏 Shell 卡片 `Ctrl+C`/`Ctrl+V` 增强说明。
- **FR-008**: `README.md`、`AGENTS.md`、`cordis.patch.yml` 注释及 `docs/` 下对应归属文档 MUST 同步更新功能行名称与实现机制说明。

### Key Entities

- **Terminal Clipboard Shortcut Decision**: 描述一次终端按键事件的判定结果，包括动作类型（`copy`、`paste`、`passthrough`）、是否清除选区与是否阻止默认行为，依赖平台类型、修饰键状态、按键码、选区非空状态、可写状态与组合态。
- **Sidebar Row Metadata**: `sidebar-file-tools` 功能行的中英文标题与描述，标识右侧栏文件与 Shell 卡片增强的统一入口。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 终端剪贴板快捷键纯逻辑判定函数通过全部单元测试，覆盖 Windows/Linux 与 macOS 平台、有/无选区、`Shift` 组合、只读态、IME 组合态、按键重复与非法修饰键组合。
- **SC-002**: 隔离实机 DSH 右侧栏终端卡片中，有选区 `Ctrl+C` 准确复制文本并清除选区且不中断进程，无选区 `Ctrl+C` 正常中断，`Ctrl+V` 单次准确粘贴剪贴板文本，且控制台零报错。
- **SC-003**: 隔离实机插件管理详情页在中文与英文界面分别显示「侧栏能力增强」与 `Sidebar tools`，停用该功能行后终端卡片完整恢复宿主原生行为。
- **SC-004**: `pnpm format && pnpm run full-check` 退出码为 0，全部单测、构建与产物校验通过。

## Assumptions

- 保留内部功能行标识 `sidebar-file-tools` 及 `package.json` 导出路径 `./sidebar-file-tools`，确保已安装用户的 profile 配置与开关状态兼容。
- `Ctrl+Z` 与 `Ctrl+A` 按用户确认不纳入本次变更，维持终端卡片原生行为。
- 单元测试遵循宪章原则 II，只测试纯逻辑函数、打包内容与元数据；真实 DOM、剪贴板与 xterm 交互由隔离实机测试验证。
