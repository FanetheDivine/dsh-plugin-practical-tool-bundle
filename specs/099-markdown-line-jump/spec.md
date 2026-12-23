# Feature Specification: Markdown 文件行号跳转高亮修复与提示词标签标识

**Feature Branch**: `fix/099-markdown-line-jump`

**Created**: 2026-12-23

**Status**: Updated (I-001)

**Input**: User description: "修复启用「侧栏能力增强」时点击对话区带行号的 Markdown 文件链接无法正确滚动定位与高亮目标行的缺陷；支持 Markdown 文件（`.md`/`.markdown`）在渲染态下按源码行号滚动至视口顶部并高亮（处于源码编辑态时自动切回渲染态）；代码可编辑视图行定位同步滚动至视口顶部；保持简洁模式提示词中的 GitHub `#L` 链接格式，并在示例的链接标签中增加 `:行号` / `:起始行-结束行` 行号标识。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 代码/文本文件点击行号链接精准定位至顶部并高亮 (Priority: P1)

用户在启用「侧栏能力增强」的情况下，点击聊天消息中指向代码或纯文本文件的带行号 Markdown 链接（例如 `[editable-document.tsx:782-795](path#L782-L795)` 或 `[editor-engine.ts:486](path#L486)`）。右侧栏打开或聚焦该文件的可编辑代码视图，待正文加载完成后将目标行滚动至视口顶部，并以与宿主原版一致的 2 秒渐隐背景高亮该行。

**Why this priority**: 核心缺陷修复，直接决定从对话区点击代码文件行号引用时的定位准确度与视觉反馈。

**Independent Test**: 纯 Node 运行行导航状态机单测覆盖全部边界；在隔离实机 DSH 验证首次打开、重复点击同行号/不同行号、越界钳制与切 Tab 防误闪。

**Acceptance Scenarios**:

1. **[Real-Device: DSH] Given** 启用「侧栏能力增强」且目标代码文件尚未打开，**When** 点击聊天区带 `#L<n>` 或 `#L<n>-L<m>` 片段的 Markdown 文件链接，**Then** 右侧栏以可编辑视图打开该文件，正文加载完成后将第 `<n>` 行滚动至视口顶部，且该行呈现 2 秒主题色渐隐高亮。
2. **[Real-Device: DSH] Given** 目标代码文件已打开且用户已滚动到其他位置，**When** 再次点击相同行号或不同行号的链接，**Then** 复用已有 Tab，重新将目标行滚动至视口顶部并重新触发渐隐高亮动画（2 秒内连击同行号立即重启淡出动画）。
3. **[Real-Device: DSH] Given** 已通过行号链接打开文件 A 并完成高亮，**When** 切换到其他 Tab 后再切回文件 A，**Then** 不重复滚动或重新闪烁高亮。
4. **[Unit: Function I/O] Given** 行导航协调逻辑收到带 `revision` 与 `line` 的导航输入，**When** 文档未加载、加载完成、同 `revision` 重挂或递增 `revision` 同行到达时，**Then** 分别返回等待、执行定位、跳过重复定位与重新定位。

---

### User Story 2 - Markdown 文件点击行号链接在渲染态滚动至顶部并高亮 (Priority: P1)

用户点击聊天消息中指向 `.md` / `.markdown` 文件的带行号链接（例如 `[guide.md:60-70](path#L60-L70)` 或 `[guide.md:95](path#L95)`）。无论该文件尚未打开、已处于渲染态，还是当前处于源码编辑态，右侧栏均呈现 Markdown 渲染态，将目标源码行对应的渲染元素（标题、段落、列表项、表格行、代码块内对应行、引用块或 frontmatter）滚动至视口顶部，并以 2 秒主题色渐隐高亮展示。

**Why this priority**: 用户明确提出的核心体验要求（I-001），使 `.md` 文档既保留易读的渲染视图，又能获得精确的行级定位与高亮反馈。

**Independent Test**: 纯 Node 运行 Markdown 源码行号到结构块索引映射单测；在隔离实机 DSH 验证首次打开 `.md#L<n>`、渲染态重复点击同行/不同行、从源码编辑态点击 `.md#L<n>` 自动切回渲染态高亮以及切 Tab 防误闪。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** 包含 frontmatter、ATX/Setext 标题、段落、有序/无序/嵌套列表、GFM 表格、围栏代码块、引用块、分割线与空行的 Markdown 源码，**When** 按任意 1-based 行号查询目标定位描述，**Then** 返回精确的块路径与子项索引（列表项索引、表格行索引或代码块行偏移），对空行回落至最近有效块，对越界行号钳制至首尾有效块。
2. **[Real-Device: DSH] Given** `.md` 文件尚未打开，**When** 点击聊天区 `[guide.md:60-70](...#L60-L70)`，**Then** 右侧栏以 Markdown 渲染态打开，第 60 行对应的渲染元素滚动至视口顶部并显示 2 秒主题色渐隐高亮。
3. **[Real-Device: DSH] Given** `.md` 文件当前处于可编辑源码态（干净态或存在未保存草稿），**When** 点击聊天区 `[guide.md:95](...#L95)`，**Then** 自动切回 Markdown 渲染态（干净态切至宿主渲染视图，未保存态切至草稿渲染预览态），将第 95 行对应渲染元素滚动至视口顶部并触发 2 秒渐隐高亮。
4. **[Real-Device: DSH] Given** `.md` 文件已在渲染态完成高亮，**When** 滚动离开后再次点击同行号链接、或切换 Tab 返回该文件，**Then** 再次点击重新滚动至顶部并重启高亮动画，切换 Tab 返回不误触发旧导航高亮。

---

### User Story 3 - 简洁模式文件引用提示词示例包含行号标签标识 (Priority: P2)

使用「简洁模式」预设时，系统提示词中的文件引用指导继续使用 GitHub `#L<n>` / `#L<n>-L<m>` 链接目标格式，同时在示例标签中明确展示 `文件名:行号` 与 `文件名:起始行-结束行` 的写法（`[file.ts:10](/abs/path#L10)`、`[file.ts:10-20](/abs/path#L10-L20)`、`[file.ts:10](C:/path#L10)`）。

**Why this priority**: 与行号跳转能力配套，提升简洁模式下模型输出文件引用的可读性与一致性。

**Independent Test**: 运行 `pnpm test:code tests/codex-behavior.test.ts` 验证五段注册名、段序、非空校验、无模板占位符与词数预算。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** 加载 `codex-behavior` 子行，**When** 注册五段系统提示词，**Then** 段名、段序（100–140）、非空、无模板占位符与总词数预算均通过校验。

---

### Edge Cases

- **行号越界**：链接中的目标行号大于文件总行数时，代码视图钳制至最后一行，Markdown 渲染态钳制至最后一个可定位渲染元素。
- **非法行号参数**：`navigation.params.line` 为 `undefined`、非数字、`NaN`、`Infinity`、`0` 或负数时，忽略行定位并结算该次导航。
- **Markdown 空行或定义行**：目标行落在空行或不可见的链接引用定义行时，回落至最近的后续可见渲染块（若位于文末则回落至最后一个可见渲染块）。
- **超长 Markdown 分页加载**：宿主对 `.md` 按页读取且目标行尚未落入已加载页时，触发滚动分页加载直到覆盖目标行或到达 `eof` 后再执行定位与高亮。
- **干净态手动切到源码态**：`.md` 在渲染态完成一次导航高亮后，用户手动点顶栏切到「源码」编辑态时，因 `revision` 已消费，保持在源码态而不弹回渲染态。
- **与选中文本引用跳转兼容**：点击用户消息中的选中文本引用芯片（不携带 `params.line`，经 `textQuoteJumpStore` 协调）仍按原机制切入代码态并选中行列区间。
- **短时间连续点击同行号**：上一次 2 秒高亮动画尚未结束时再次点击同一行号，通过交替动画相位立即重启淡出动画。
- **文件加载失败**：首次打开文件但读取失败时及时结算挂起导航。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 「侧栏能力增强」的可编辑代码视图与 Markdown 渲染态 MUST 为行定位目标提供 2 秒渐隐高亮样式，使用宿主主题令牌 `--dsw-alias-interactive-bg-hover-accent`，自动适配明暗主题，并支持交替相位重启连续同行点击动画。
- **FR-002**: 代码/文本可编辑视图在首次打开未加载完成的文件且带有效行号时，MUST 等待正文加载并同步入编辑器后再将目标行滚动至视口顶部（`y: 'start'`）并高亮。
- **FR-003**: 「侧栏能力增强」MUST 通过 `tab.navigation.revision` 跟踪每次标签页导航，使重复点击同行号链接可重新滚动至顶部并重新高亮，无新导航的组件重挂与 Tab 切换不误触发。
- **FR-004**: 对于 `.md` / `.markdown` 文件，点击带有效行号的新链接 MUST 在 Markdown 渲染态完成定位与高亮：若当前在干净源码态则切换至宿主 Markdown 渲染态；若当前在未保存源码态则切换至草稿渲染预览态；随后将对应渲染元素滚动至视口顶部并高亮 2 秒。
- **FR-005**: Markdown 源码行号映射纯函数 MUST 支持 frontmatter、标题、段落、有序/无序/嵌套列表项、GFM 表格行、围栏代码块及块内行、引用块与分割线，并对空行与越界行号提供确定性回落。
- **FR-006**: 宿主按页读取超长 `.md` 文件且目标行超出已加载行数且未达 `eof` 时，渲染态定位控制器 MUST 驱动滚动加载下一页后再定位。
- **FR-007**: 非法行号参数与文件加载失败时 MUST 结算导航不留挂起状态；非 Markdown 文件处于临时草稿渲染预览态收到带行号新导航时仍退回代码编辑态完成定位。
- **FR-008**: `codex-behavior` 的 `codex:communication` 提示词 MUST 保留无 `file://` 前缀绝对路径与 GitHub `#L<n>` / `#L<n>-L<m>` 链接目标格式，示例标签包含 `:行号` / `:起始行-结束行` 并满足词数预算。
- **FR-009**: 同步更新 `docs/how-it-works.md`、`docs/development.md` 与 `docs/known-risks.md` 中的机制、测试索引与宿主 DOM 依赖说明。

### Key Entities

- **行导航请求（Line Navigation Request）**：宿主 `tab.navigation` 传入的跳转意图，包含导航键、版本号 `revision` 与可选行号 `line`。
- **Markdown 结构行映射（Markdown Line Target）**：由纯函数从 Markdown 源码解析出的 1-based 行号与渲染树定位路径（顶层块索引、嵌套路径、列表项/表格行/代码行子索引）。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在隔离实机 DSH 环境中，代码文件与 `.md` 文件的首次打开带行号链接、渲染态/编辑态重复点击同行号与不同行号、以及从 `.md` 源码态点击行号链接自动切回渲染态均 100% 将目标滚动至视口顶部并展示 2 秒渐隐高亮。
- **SC-002**: 切换 Tab 返回或从 `.md` 渲染态手动切换至「源码」编辑态时，0 次误触发回弹或重复高亮。
- **SC-003**: `line-navigation.ts` 与 `markdown-line-map.ts` 纯函数单元测试覆盖全部正常与边界分支，`pnpm format && pnpm run full-check` 退出码为 0。
- **SC-004**: `codex-behavior` 词数与结构测试全部通过。

## Assumptions

- 宿主 `openFile` 仅传递起始行号 `line`（不传递结束行与列号），因此 `#L60-L70` 在代码视图与 Markdown 渲染态均以起始行 `60` 为目标定位并高亮。
- `.md` 文件在宿主渲染态下的 DOM 渲染结构遵循 `@deepseek-ai/dsh-client-ui-primitives` 的 `MarkdownText` 与 `MarkdownBody` 约定（`[data-document-markdown]`、可选 `[data-document-frontmatter]`、`[data-textpreview-body]`）。
