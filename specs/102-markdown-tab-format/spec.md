# Feature Specification: Markdown 行引用保留已打开标签页格式

**Feature Branch**: `fix/102-markdown-tab-format`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "现在点击markdown引用到行时 会强制切换到渲染页 改为仅在没有打开tab的时候切渲染页 如果已打开 沿用之前的格式"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 未打开标签页时点击 Markdown 行引用在渲染页打开并高亮 (Priority: P1)

用户点击聊天消息中指向 `.md` 或 `.markdown` 文件的带行号链接。当右侧栏尚未打开该文件的标签页时，系统以 Markdown 渲染页打开该文件，将目标源码行对应的渲染元素滚动至视口顶部并施加 2 秒主题色渐隐高亮。

**Why this priority**: 新建打开场景保留默认渲染阅读体验与行定位能力。

**Independent Test**: 在隔离实机 DSH 中关闭目标 Markdown 标签页后点击聊天消息中的 `#L<n>` 链接，确认新标签页以宿主渲染态打开并滚动高亮目标行。

**Acceptance Scenarios**:

1. **[Real-Device: DSH] Given** 右侧栏未打开 `guide.md` 标签页，**When** 点击聊天区 `[guide.md:60](path#L60)` 链接，**Then** 右侧栏以宿主 Markdown 渲染态打开该文件，第 60 行对应的渲染元素滚动至视口顶部并展示 2 秒渐隐高亮。

---

### User Story 2 - 已打开标签页时点击 Markdown 行引用沿用当前展示格式 (Priority: P1)

用户已在右侧栏打开 `.md` 或 `.markdown` 文件，并处于宿主渲染态、源码编辑态（干净态或含未保存草稿）或草稿渲染预览态。此时点击聊天消息中的带行号链接，系统复用已有标签页并保持其当前格式，在当前格式内将目标行滚动至视口顶部并高亮。

**Why this priority**: 核心行为修正，防止用户停留在源码编辑态查看或编辑 Markdown 时被强制切走。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证保留预览与代码态导航状态迁移；在隔离实机 DSH 分别验证源码编辑态、未保存源码编辑态、草稿渲染预览态与宿主渲染态下的点击行为。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** 行导航状态机收到 `previewDraft: true` 且 `preservePreview: true` 的 Markdown 草稿渲染导航输入，**When** 正文尚未就绪或已就绪，**Then** 状态机分别返回 `wait` 与 `reveal` 并跳过 `exit-preview` 分支。
2. **[Unit: Function I/O] Given** 行导航状态机收到 `previewDraft: false` 的源码编辑态导航输入，**When** 正文或编辑器尚未就绪与两者均就绪时，**Then** 状态机分别返回 `wait` 与 `reveal`，并在相同 `revision` 重挂时返回 `noop`。
3. **[Real-Device: DSH] Given** `guide.md` 已在右侧栏打开并处于源码编辑态，**When** 点击聊天区 `[guide.md:60](path#L60)` 链接，**Then** 标签页保持在源码编辑态，CodeMirror 编辑器将第 60 行滚动至视口顶部并显示 2 秒渐隐高亮。
4. **[Real-Device: DSH] Given** `guide.md` 已在右侧栏打开且存在未保存修改并处于源码编辑态，**When** 点击聊天区 `[guide.md:60](path#L60)` 链接，**Then** 标签页保持在源码编辑态且保留未保存内容，第 60 行滚动至视口顶部并高亮。
5. **[Real-Device: DSH] Given** `guide.md` 已在右侧栏打开且处于草稿渲染预览态，**When** 点击聊天区 `[guide.md:60](path#L60)` 链接，**Then** 标签页保持在草稿渲染预览态，第 60 行对应的渲染元素滚动至视口顶部并高亮。
6. **[Real-Device: DSH] Given** `guide.md` 已在右侧栏打开并处于宿主 Markdown 渲染态，**When** 点击聊天区 `[guide.md:60](path#L60)` 链接，**Then** 标签页保持在宿主 Markdown 渲染态，第 60 行对应的渲染元素滚动至视口顶部并高亮。

---

### User Story 3 - 插件文件夹 Tab 中 `.` 开头的文件与文件夹保持与宿主一致的原色样式 (Priority: P2)

用户在右侧栏同时打开宿主原生 `files` Tab 与插件自定义文件夹 Tab（`dsh-sft-dir-browser`）浏览工作区或子目录。当开启显示隐藏项后查看目录树或目录内搜索结果时，以 `.` 开头的文件与文件夹全部使用与宿主 `files` Tab 一致的主前景色展示。

**Why this priority**: 消除插件自定义文件夹 Tab 与宿主原生 `files` Tab 在隐藏条目文字颜色上的视觉差异。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-dir-search-and-shortcuts.test.ts` 验证树条目映射省略 `meta.hidden`；在隔离实机 DSH 同时打开宿主 `files` Tab 与插件 `dsh-sft-dir-browser` Tab，对比 `.` 开头文件与文件夹文字颜色一致为主色。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** 目录列表项或搜索命中包含 `.env`、`.claude` 等以 `.` 开头的文件与目录，**When** 映射为传入宿主 `sidebar.files.tree` 工厂的树条目，**Then** 每条 `meta` 仅包含 `kind`，省略 `hidden` 字段，同时保留基于 `hidden` 的可见性过滤语义。
2. **[Real-Device: DSH] Given** 隔离实机 DSH 同时打开宿主 `files` Tab 与插件 `dsh-sft-dir-browser` Tab 且展示 `.` 开头的文件与文件夹，**When** 在目录浏览树与目录内搜索树中查看这些条目，**Then** 字体颜色均与宿主 `files` Tab 一致为主前景色（`--dsw-alias-label-primary`）。

---

### Edge Cases

- **同 `revision` 切换标签页或手动切换格式**：完成一次行号导航并提交 `revision` 后，切换到其他标签页再切回或手动切换源码与渲染视图，均保持当前格式且不再重复触发旧导航。
- **非 Markdown 富预览文件**：`.html`、`.svg`、`.csv`、`.tsv` 等文件处于草稿渲染预览态收到带行号新导航时，仍退出草稿预览回到源码编辑态定位目标行。
- **选中文本引用跳转**：点击输入框或用户消息中的文本引用芯片（经 `textQuoteJumpStore` 协调），仍切回代码编辑态并选中目标行列区间。
- **未保存文件在编辑器异步加载期间收到行导航**：当 `EditableDocumentBody` 处于源码编辑态且编辑器实例尚未完成异步挂载时，等待编辑器就绪后再执行 `revealLine`。
- **越界与非法行号**：目标行号超出总行数时按所在视图规则钳制至末尾，非法行号直接结算导航状态。
- **未开启显示隐藏项的目录过滤**：关闭隐藏项开关时，`.` 开头条目仍按 `item.hidden` 从目录树与搜索结果中隐藏，仅在显示时以原色绘制。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 目标 `.md` 或 `.markdown` 文件尚未打开右侧标签页时，点击带有效行号的引用链接 MUST 以 Markdown 渲染态打开标签页并将对应渲染元素滚动至视口顶部高亮 2 秒。
- **FR-002**: 目标 `.md` 或 `.markdown` 文件已在右侧标签页打开时，点击带有效行号的引用链接 MUST 沿用该标签页当前的展示格式（宿主渲染态、草稿渲染预览态或源码编辑态）。
- **FR-003**: 处于源码编辑态的 Markdown 标签页（含干净态与未保存草稿态）收到行号导航时，MUST 在 CodeMirror 编辑器中等待正文与编辑器就绪后将目标行滚动至视口顶部并触发 2 秒渐隐高亮。
- **FR-004**: 处于草稿渲染预览态的 Markdown 标签页收到行号导航时，MUST 保留草稿渲染预览态并在草稿渲染容器内将对应渲染元素滚动至视口顶部高亮 2 秒。
- **FR-005**: `LineNavigationTracker` MUST 支持 `preservePreview` 输入参数：为真时在 `previewDraft: true` 下跳过 `exit-preview` 并按正文就绪状态直接规划 `wait` 或 `reveal`；为假时保持现有退出预览行为以服务非 Markdown 富预览文件。
- **FR-006**: 插件自定义文件夹 Tab（`dsh-sft-dir-browser`）在向宿主 `sidebar.files.tree` 工厂传递目录树条目与搜索结果树条目时，MUST 仅传递 `meta: { kind }`（不传递 `hidden`），使以 `.` 开头的文件与文件夹在浅色与深色主题下均与宿主原生 `files` Tab 保持一致的原色展示。
- **FR-007**: 插件自定义文件夹 Tab 的显示/隐藏切换过滤逻辑（`showHidden` 对 `.` 开头条目的过滤与 `omitted: 'hidden'` 空态提示）MUST 保持现有行为完整。
- **FR-008**: 同步更新 `docs/how-it-works.md` 中的侧栏能力增强行号导航机制说明与文件夹 Tab 树条目样式说明。

### Key Entities

- **LineNavigationInput**：传入 `LineNavigationTracker.plan` 的渲染周期导航快照，新增可选 `preservePreview` 字段控制处于草稿渲染预览态时是否保留渲染格式。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在隔离实机 DSH 中，未打开的 `.md` 文件点击行号链接 100% 在渲染态打开并高亮；已打开的 `.md` 文件在宿主渲染态、源码编辑态、未保存源码编辑态与草稿渲染预览态点击行号链接 100% 沿用当前格式完成滚动与 2 秒渐隐高亮。
- **SC-002**: `tests/client-sidebar-line-navigation.test.ts` 覆盖 `preservePreview` 正常与边界分支，`tests/client-dir-search-and-shortcuts.test.ts` 覆盖树条目 `meta` 映射，`pnpm format && pnpm run full-check` 退出码为 0。
- **SC-003**: 在隔离实机 DSH 中，插件 `dsh-sft-dir-browser` Tab 中以 `.` 开头的文件与文件夹在浏览态与搜索态下的计算文字颜色与宿主 `files` Tab 完全一致。
