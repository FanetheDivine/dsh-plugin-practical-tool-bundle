# Feature Specification: 顶部路径栏常驻输入与选区复制

**Feature Branch**: `fix/081-path-bar-copy`

**Created**: 2026-12-20

**Status**: Approved

**Input**: User description: "修复组合包（practical tool bundle）的一个缺陷：顶部 path 输入框选中文本后想复制，但变成 input 后无法复制。要求：样式保持不变，但始终展示 input；交互逻辑改为在 enter in focus（或其他合适时机）时将 input 的值重置为 path。"

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-20

- [Exploration] 文件浏览页 `[data-files-path]:not([data-files-entry])`（含宿主原生 `files` 页与插件 `dsh-sft-dir-browser` 页）与文档预览页 `[data-textpreview-path]` 由 `src/client/sidebar-file-tools/path-bar-edit.tsx` 的 `installPathBarEdit` 统一增强。
- [Exploration] 既有实现只在 `click` 时隐藏原 `PathLabel`、挂载 `Input` 并将光标移到末尾，用户拖拽选中路径文本松开鼠标时触发 `click`，导致选区在切换瞬间丢失，无法复制。
- [Exploration] `file-shortcuts.ts`、`hidden-files.ts` 与 `inline-tree-input.tsx` 通过 `[data-files-path]:not([data-files-entry])` 读取 `title` 属性与转发空白处右键菜单，因此原路径标签节点保留在 DOM 中并隐藏，输入框紧邻其前挂载。
- [Clarification] 视觉样式保持原有两态一致：未聚焦时呈无边框透明背景文本外观并在悬停时显示背景高亮，聚焦时呈现主题主色边框与输入框层背景。
- [Clarification] 交互与重置时机：始终渲染可编辑 `Input`，不在挂载或聚焦时覆盖文本选区；按下 `Enter` 提交完成、`Escape` 取消、失焦、以及宿主路径变化时将输入框的值重置为当前路径（进入聚焦时若输入框与当前路径不一致也同步重置，一致时不打断鼠标拖选）。

## Review Record

- 2026-12-20 | Decision: Approved | Scope: current full document | Open items: none | Risks: 真实宿主鼠标拖选与快捷键复制链路待实机或人工确认

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 顶部路径栏可直接选中文本并复制 (Priority: P1)

用户在文件浏览页（含工作区文件 Tab 与任意目录浏览 Tab）或文档预览页顶部路径栏拖拽、双击、三击或使用 `Ctrl/Cmd+A` 选中路径文本后，选区完整保留，可直接通过 `Ctrl/Cmd+C` 或右键菜单复制选中路径片段。

**Why this priority**: 顶部路径栏无法选中复制是本次报告的核心缺陷。

**Independent Test**: 挂载含 `[data-files-path]` 与 `[data-textpreview-path]` 的右侧栏 DOM，验证插件启用后即直接渲染 `<input>` 且无 `click` 拦截切换；选中部分文本后触发复制快捷键，选区保持有效且不被文件树快捷键劫持。

**Acceptance Scenarios**:

1. **Given** 已打开文件浏览页或文档预览页，**When** 页面顶部路径栏完成挂载，**Then** 顶部路径栏直接展示为可编辑 `<input>`，其值等于当前路径且保留原路径悬浮提示。
2. **Given** 用户在顶部路径栏拖拽选中部分路径文本并松开鼠标，**When** 释放鼠标左键，**Then** 输入框保持所选文本区间不变，不将光标重置到末尾。
3. **Given** 用户已在顶部路径栏选中一段路径文本，**When** 按下 `Ctrl/Cmd+C`，**Then** 事件由输入框原生处理以完成复制，不被文件树快捷键逻辑拦截。

---

### User Story 2 - 保持原路径栏视觉外观并按合适时机重置路径值 (Priority: P1)

顶部路径栏在未聚焦时保持原有紧凑无边框外观与悬停反馈，在聚焦时展示原有焦点边框；用户编辑路径并按 `Enter` 提交跳转、`Escape` 取消或移出焦点后，输入框的值恢复为当前页路径。

**Why this priority**: 常驻展示 `<input>` 时，视觉与值重置行为必须与既有路径栏约定一致。

**Independent Test**: 验证注入样式在未聚焦态使用透明边框与背景、悬停使用交互高亮、聚焦态使用焦点边框；验证 `Enter` 提交成功/失败、`Escape`、失焦及当前路径变更后输入框值重置为当前路径。

**Acceptance Scenarios**:

1. **Given** 顶部路径栏处于未聚焦状态，**When** 用户查看或悬停路径栏，**Then** 输入框呈现与原路径标签一致的无边框透明外观与悬停背景高亮，尺寸与间距保持不变。
2. **Given** 顶部路径栏处于聚焦状态，**When** 用户编辑路径并按下 `Enter`，**Then** 按既定解析逻辑跳转新 Tab 或提示错误，提交结束后输入框值重置为当前路径。
3. **Given** 用户在顶部路径栏输入了未提交文本，**When** 用户按下 `Escape`、点击外部失焦、或再次聚焦时输入框与当前路径不一致，**Then** 输入框值重置为当前路径。
4. **Given** 当前预览文档或目录根路径在原节点上就地更新，**When** 节点 `title` 等路径属性变化，**Then** 输入框值同步更新为最新路径。

---

### Edge Cases

- 原生 `files` 页、插件 `dsh-sft-dir-browser` 页与文档预览页动态挂载、切换或路径就地更新时，均能自动为顶部路径栏挂载常驻 `<input>` 并在节点移除后销毁 React 根节点。
- 文件树条目 `li[data-files-path][data-files-entry]` 不受顶部路径栏样式与输入框挂载逻辑影响。
- IME 输入法组合键入期间按下 `Enter` 不触发提交与重置。
- 原路径标签通过 `display: none` 隐藏但保留在 DOM 中，`title` 读取与空白处右键菜单转发继续正常工作。
- 停用或卸载 `sidebar-file-tools` 行时，全部常驻路径输入框、DOM 观察器与注入样式完整清理，原路径标签恢复显示。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `installPathBarEdit` MUST 在顶部路径栏 `[data-files-path]:not([data-files-entry])`（排除 `<li>`）与 `[data-textpreview-path]` 挂载时直接隐藏原标签并常驻渲染 DSH `Input`，支持在原生挂载、动态切换与路径属性更新时自动同步。
- **FR-002**: 顶部路径栏常驻 `<input>` MUST 保留文本选区能力：挂载与进入聚焦时不主动移动光标或覆盖选区，不拦截鼠标释放或点击事件，并让 `Ctrl/Cmd+C` 等编辑快捷键由输入框原生处理。
- **FR-003**: 顶部路径栏外观 MUST 与既有样式保持一致：未聚焦时保持 `26px` 高度、`12px` 字号、透明背景与透明边框，悬停时展示 `--dsw-alias-interactive-bg-hover` 背景，聚焦时展示 `--dsw-alias-bg-layer-1` 背景与 `--dsw-alias-state-business-primary` 边框。
- **FR-004**: 顶部路径栏输入框 MUST 在以下时机将值重置为当前路径：`Enter` 提交完成（含空输入、同路径、成功跳转与失败提示）、`Escape` 取消并失焦、输入框失焦、原路径节点路径变化，以及聚焦时当前值与路径不一致。
- **FR-005**: 路径解析与新 Tab 打开行为（`submitPathBarNavigation`）与原路径标签在 DOM 中的 `title` 读取、空白处右键转发 MUST 保持兼容；DOM 观察器范围收敛至右侧栏容器，不对 `document.body` 注册深层子树观察。
- **FR-006**: 停用插件或执行清理函数时 MUST 卸载全部路径输入框 React 根、移除注入宿主节点与样式并恢复原路径标签显示。

### Key Entities

- **常驻路径输入框（PathBarEditor）**: 紧邻隐藏的 `PathLabel` 挂载的受控 `Input`，展示并编辑当前 Tab 路径，负责选区保留、提交导航与多时机值重置。
- **路径栏观察器**: 收敛在右侧栏容器上的 DOM 同步器，负责感知新增与更新的顶部路径标签并回收已移除节点对应的输入框实例。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 自动化测试覆盖常驻渲染、选区保留、复制按键放行、`Enter`/`Escape`/`blur`/`focus` 与路径属性变化重置、样式规则及卸载清理，全部通过。
- **SC-002**: 既有 `submitPathBarNavigation` 与文件树快捷键测试全部通过，无回归。
- **SC-003**: `pnpm format && pnpm run full-check` 通过，退出码为 `0`。

## Assumptions

- 宿主继续通过 `[data-files-path]:not([data-files-entry])` 与 `[data-textpreview-path]` 暴露顶部路径标签并把完整路径写入 `title` 属性。
- `submitPathBarNavigation` 仍作为新 Tab 跳转入口，不改变当前 Tab 自身路径内容。
