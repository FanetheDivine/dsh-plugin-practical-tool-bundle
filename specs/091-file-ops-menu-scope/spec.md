# Feature Specification: 限定右侧文件树上下文菜单作用域

**Feature Branch**: `fix/091-file-ops-menu-scope`

**Created**: 2026-12-22

**Status**: Approved

**Input**: User description: "汇报一个bug：<button type=\"button\" class=\"GRA1Wq_fileMention GRA1Wq_fileLink\" title=\"<workspace>/session-...-logs.json\" ...> 模型输出的markdown 被渲染在页面上 右键点击 竟然出现了“新建文件夹”“删除”等"

## Clarifications

### Session 2026-12-22

- [User Authorization] 用户回复「自行推进」，确认规格范围并授权继续规划、实施与隔离实机测试。

## Review Record

- 2026-12-22 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主文件树 `li[data-files-entry][data-files-path]`、`[data-files-page]` 与 `[data-files-path]:not([data-files-entry])` 属性约定，宿主改版时需同步核对并通过隔离实机测试回归

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 非文件树区域右键不显示文件树操作菜单 (Priority: P1)

用户在模型输出的 Markdown 正文中右键点击渲染出的文件链接按钮，或在工具调用行、交付物、引用芯片、文档预览顶栏等非右侧文件树区域右键点击文件或目录引用时，上下文菜单只展示宿主原有操作，不出现「新建文件」「新建文件夹」「复制」「粘贴」「重命名」「删除」「在新tab打开」等右侧文件树管理菜单项。

**Why this priority**: 在对话正文等非文件树区域误暴露「删除」「重命名」「新建文件夹」等文件管理操作会干扰阅读与引用交互，并带来误删或误改风险，是本缺陷的直接原因。

**Independent Test**: 在隔离实机 DSH 的对话页面中让模型输出包含文件路径的 Markdown 链接并右键点击，验证弹出菜单不包含插件注册的任何文件树操作项；同时验证工具调用行或文档预览顶栏右键同样不出现这些操作项。

**Acceptance Scenarios**:

1. **Given** 对话消息渲染了模型输出的 Markdown 文件链接按钮（`.GRA1Wq_fileMention.GRA1Wq_fileLink`），**When** 用户右键点击或通过菜单键触发该元素的上下文菜单，**Then** 弹出的上下文菜单仅保留宿主原生动作，不包含插件的任何文件树操作项。
2. **Given** 非右侧文件树区域的文件或目录引用（消息末尾文件提及、工具调用行、交付物列表、引用芯片或文档预览顶栏路径标签），**When** 用户触发其上下文菜单，**Then** 插件的文件树菜单贡献返回空动作列表，不追加任何文件树操作项。

---

### User Story 2 - 右侧文件树内右键操作菜单保持完整可用 (Priority: P1)

用户在右侧文件栏（原生文件页或目录浏览扩展 Tab）中的文件行、子文件夹行、根目录路径栏或文件树下方空白区域右键或使用菜单键触发上下文菜单时，原有的文件树操作菜单项仍按既有规则完整展示并可执行。

**Why this priority**: 限定作用域后必须保证右侧文件栏自身的文件树操作不受影响，避免破坏已有工作流。

**Independent Test**: 在原生文件页与目录浏览 Tab 中分别对文件行、子文件夹行、根目录路径栏与空白区域触发上下文菜单，验证所有合法操作项正常显示且受根目录保护约束。

**Acceptance Scenarios**:

1. **Given** 用户在右侧文件树的文件行上右键或按菜单键，**When** 上下文菜单解析完成，**Then** 菜单正常展示「新建文件」「新建文件夹」「复制」「粘贴」「重命名」「删除」。
2. **Given** 用户在右侧文件树的子文件夹行上右键或按菜单键，**When** 上下文菜单解析完成，**Then** 菜单正常展示「在新tab打开」以及「新建文件」「新建文件夹」「复制」「粘贴」「重命名」「删除」（工作区根目录除外）。
3. **Given** 用户在文件页或目录浏览 Tab 的根目录路径栏或文件树下方空白区域右键，**When** 上下文菜单解析完成，**Then** 菜单正常展示针对该根目录的操作项（工作区根目录仅展示「新建文件」「新建文件夹」「粘贴」，非工作区根目录保留既有规则，且均不展示「在新tab打开」）。

---

### Edge Cases

- 在右侧文件树行内新建或行内重命名输入框（`[data-dsh-sft-inline-host]`）内右键或按菜单键时，不触发文件树上下文菜单项。
- 在对话 Markdown 文件链接上先右键，随后切换到右侧文件树行上右键（或反向切换）时，菜单来源状态实时更新，不发生跨表面残留或串扰。
- 通过键盘 `ContextMenu` 或 `Shift+F10` 在聚焦的文件树行或文件树根目录路径栏上打开菜单时，与鼠标右键行为一致；在聚焦的对话 Markdown 链接上按菜单键时不出现文件树菜单项。
- 仅依据菜单目标路径相等但触发元素不在右侧文件树内时（例如对话中渲染的文件路径与右侧文件树某个文件同路径），仍不得展示文件树操作菜单项。
- 停用「右侧文件栏增强」功能行或卸载插件后，清理全部菜单来源监听与瞬时状态，不残留副作用。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 插件的 `file` 上下文菜单贡献 MUST 仅在触发来源为右侧文件树文件行时返回操作项，其他来源返回空动作列表。
- **FR-002**: 插件的 `directory` 上下文菜单贡献 MUST 仅在触发来源为右侧文件树目录行、文件浏览页根目录路径栏或目录浏览 Tab 根目录路径栏（含空白区域转发）时返回操作项，其他来源返回空动作列表。
- **FR-003**: 当用户在原生文件页或目录浏览 Tab 的文件行、目录行、根目录路径栏或文件树下方空白区域通过鼠标右键或键盘菜单键（`ContextMenu`、`Shift+F10`）打开上下文菜单时，插件 MUST 按既有权限与根目录保护规则正常返回对应文件树菜单项。
- **FR-004**: 右侧文件树行内编辑输入框内部触发的菜单手势 MUST NOT 匹配为有效文件树菜单来源。
- **FR-005**: 当非文件树触发元素所指文件路径与右侧文件树内某条目路径相同时，系统 MUST 仍判定其为非文件树来源并隐藏全部文件树操作项。
- **FR-006**: 来源跟踪状态 MUST 随功能行停用或插件卸载完整清理，并在每次合法或非法的菜单触发手势时刷新，避免跨次菜单残留。

### Key Entities

- **文件树菜单来源（File Tree Menu Source）**：一次上下文菜单打开手势对应的 DOM 来源分类与规范化路径，用于区分右侧文件树条目行/根目录触发器与对话正文等非文件树区域。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在对话渲染的 Markdown 文件链接及所有非文件树区域触发 `file` 或 `directory` 上下文菜单时，插件返回的文件树操作项数量为 0。
- **SC-002**: 在原生文件页与目录浏览 Tab 的文件行、子文件夹行、根目录路径栏与空白区域触发上下文菜单时，100% 返回与既有规则一致的操作项。
- **SC-003**: 来源识别与过滤纯逻辑通过新增与更新的单元测试，`pnpm format && pnpm run full-check` 退出码为 0。
- **SC-004**: 在隔离实机 DSH 中验证：右键点击对话区模型输出的 Markdown 文件链接不出现「新建文件夹」「删除」等文件树菜单项，右键点击右侧文件树行正常展示并可执行文件树操作。

## Assumptions

- 宿主 `ctx.contextMenus` 仅向贡献的 `resolve` 传入 `{ sessionId, path, ... }` 目标对象，不附带触发 DOM 元素标识，需要沿用捕获阶段 `contextmenu` 与 `keydown`（`ContextMenu`、`Shift+F10`）手势识别来源。
- 右侧文件树与目录浏览 Tab 继续使用 `[data-files-page]`、`[data-dsh-sft-dir-page]`、`li[data-files-entry][data-files-path]` 与 `[data-files-path]:not([data-files-entry])` 属性约定。
