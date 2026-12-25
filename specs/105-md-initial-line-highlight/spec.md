# Feature Specification: 修复多会话与重开标签页首次点击行号引用未滚动高亮

**Feature Branch**: `fix/105-md-initial-line-highlight`

**Created**: 2026-12-25

**Status**: Draft

**Input**: User description: "引用 Markdown 文件的 60-70 行，理论上应在侧边栏展示 Markdown 渲染态并滚动高亮；实际首次打开标签页时仅展示渲染态，再次点击后才出现滚动高亮。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 跨会话首次点击 Markdown 行号链接立即滚动并高亮 (Priority: P1)

用户在已有其他会话打开过右侧栏文件标签页的前提下，在另一会话中首次点击聊天消息里指向 `.md` 或 `.markdown` 文件特定行区间（例如 60-70 行）的引用链接。右侧栏以 Markdown 渲染态打开该文件，并立即将目标行对应的渲染元素滚动至视口顶部，同时施加 2 秒主题色渐隐高亮。

**Why this priority**: 用户在多会话切换时最常触发同序号 `tabId` 碰撞，导致首次跳转完全丢失滚动与高亮反馈。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证导航键对会话与资源地址的隔离以及生命周期清理；在隔离实机 DSH 中于会话 1 打开任意文件后切至会话 2，首次点击 Markdown 带行号链接验证直接滚动高亮。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** 两个不同会话的 `resourceAddress`（含不同 `sessionId`）传入相同的 `tabId`（例如 `tab2`），**When** 调用 `resolveNavigationKey` 并通过同一 `LineNavigationTracker` 实例规划 `revision: 1` 的导航，**Then** 两者生成互不相同的导航键，会话 1 提交 `revision: 1` 后会话 2 首次规划仍返回 `reveal`。
2. **[Unit: Function I/O] Given** 同一会话中对同一文件打开两个副本标签页（不同 `tabId`、相同 `resourceAddress`），**When** 调用 `resolveNavigationKey`，**Then** 两者生成互不相同的导航键，导航状态彼此独立。
3. **[Real-Device: DSH] Given** 会话 1 已在右侧栏打开过任意文件标签页（占用 `tab2`、`revision = 1`），**When** 切换至会话 2 并首次点击聊天区 Markdown 第 60-70 行引用链接，**Then** 右侧栏以宿主 Markdown 渲染态打开新标签页，首次打开即完成滚动至目标元素顶部并展示 2 秒渐隐高亮。

---

### User Story 2 - 跨会话代码文件与关闭恢复标签页的首次行号定位准确触发 (Priority: P1)

用户在多会话环境首次点击代码/纯文本文件的行号链接，或在同会话关闭标签页后通过撤销恢复并再次通过行号链接导航。系统在首次打开与恢复后的首次导航中均准确滚动至目标行并触发 2 秒高亮，同时保持普通切换标签页重挂时不重复闪烁。

**Why this priority**: 代码编辑器（`EditableDocumentBody`）与 Markdown 渲染高亮控制器共用 `LineNavigationTracker`，同步修复会话隔离与关闭生命周期清理可彻底消除同类失效与状态残留。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证 `AbortSignal` 触发后自动清理已消费记录与重复绑定幂等；在隔离实机 DSH 中验证跨会话代码文件首次行号跳转及关闭标签页后再次点击 Markdown 行号链接均首次高亮。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** 某个导航键已提交 `revision: 1` 并绑定了该标签页生命周期的 `AbortSignal`，**When** 该 `AbortSignal` 中止（标签页关闭）且同一 `(tabId, resourceAddress)` 以新生命周期重新规划 `revision: 1`，**Then** 清理旧记录并重新返回 `reveal`。
2. **[Unit: Function I/O] Given** 已中止的 `AbortSignal` 传入绑定方法或同一 `(key, signal)` 重复绑定多次，**When** 执行绑定并随后触发状态规划，**Then** 行为幂等且在 `signal` 中止时安全清理对应键。
3. **[Real-Device: DSH] Given** 会话 1 已在右侧栏打开过文件标签页，**When** 切至会话 2 首次点击代码文件行号引用，以及关闭 Markdown 标签页后再次点击行号引用，**Then** 两次首次打开均立即滚动至目标行并展示 2 秒渐隐高亮；切至其他标签页再切回原标签页时不重复触发高亮。

---

### User Story 3 - Markdown 渲染正文延迟挂载时的可靠重试与提交 (Priority: P2)

当宿主 Markdown 渲染正文在首帧尚未完成 DOM 挂载或布局时，`MarkdownLineHighlighter` 在有限帧窗口内等待 `[data-document-markdown]` 就绪并成功执行滚动高亮后再提交当前 `revision`，避免提前吞掉导航或静默放弃。

**Why this priority**: 防止首次打开标签页时因渲染正文晚一帧挂载导致首次高亮丢失且后续无法恢复。

**Independent Test**: 在隔离实机 DSH 中验证首次打开未缓存的 Markdown 文件与长 Markdown 文件（需滚动分页或包含表格/列表结构）时，首次点击行号链接即滚动定位并施加高亮。

**Acceptance Scenarios**:

1. **[Real-Device: DSH] Given** 右侧栏尚未打开含标题、列表与表格的多节 Markdown 文件，**When** 点击聊天区第 60-70 行链接，**Then** 目标行对应渲染元素在正文就绪后被标记 `data-dsh-sft-md-mark` 并滚动至视口顶部，2 秒后高亮自动清除，再次点击同一链接可重新触发高亮动画。

---

### User Story 4 - Windows 顶部路径栏打开文件与目录时直接展示原生反斜杠路径（Issue I-001） (Priority: P2)

在 Windows 环境下，用户打开文档预览标签页或自定义目录浏览标签页时，右侧栏顶部常驻路径输入框自首次挂载起统一以反斜杠（``）展示 Windows 盘符路径与 UNC 路径，在宿主文件 `stat` 返回前后保持文本一致，消除先展示 `/` 后跳变为 `` 的视觉闪烁；POSIX 路径与相对路径保持 `/` 原样展示。

**Why this priority**: 消除 Windows 下每次打开文件预览顶部路径栏肉眼可见的分隔符跳变，并统一文件预览与目录浏览的路径栏展示风格。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-path-bar-edit.test.ts` 验证 `normalizePathBarDisplayPath` 对 Windows 盘符路径、UNC 路径、混合分隔符、POSIX 路径与相对路径的处理；在隔离实机 DSH 中监控打开文档预览标签页全过程，确认路径栏输入值从未出现 `/` 形式的 Windows 盘符路径。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** Windows 盘符路径（含 `/`、混合分隔符或驱动器根路径）与 UNC 路径，**When** 调用 `normalizePathBarDisplayPath`，**Then** 统一转换为反斜杠 ``；POSIX 绝对路径、相对路径与空字符串保持原样返回。
2. **[Real-Device: DSH] Given** Windows 隔离实机 DSH 点击打开新的 Markdown 或代码文件预览标签页，**When** 从标签页首次渲染到文件 `stat` 返回完成期间持续观测顶部 `[data-dsh-sft-path-input]` 的 `value`，**Then** 每次观测值均以反斜杠 `` 分隔，不出现先 `/` 后 `` 的跳变。

---

### Edge Cases

- **空白或缺失 `tabId`**：`tabId` 为 `undefined` 或全空白字符串时，`resolveNavigationKey` 回退使用 `resourceAddress`，保持向后兼容。
- **空白或缺失 `resourceAddress`**：`resourceAddress` 为空字符串且 `tabId` 有效时，`resolveNavigationKey` 仍返回稳定的 `tab:<tabId>` 键。
- **重复点击同一行号链接**：`navigation.revision` 递增后即使目标行号不变，仍重新滚动并交替切换动画相位重启 2 秒渐隐高亮。
- **同 `revision` 切换标签页重挂**：同一标签页生命周期内切换到其他标签页再切回，`tab.signal` 未中止且 `revision` 不变，保持当前滚动位置且跳过重复高亮。
- **插件卸载清理**：插件停用或卸载时调用 `lineNavigationTracker.reset()`，同时移除尚未触发的 `AbortSignal` 监听器并清空所有跟踪记录。
- **超出已加载分页的目标行**：文件未达 `eof` 且目标行大于当前已加载行数时，先滚动到底部触发宿主分页加载，待包含目标行的新正文到达后再定位高亮与提交 `revision`。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `resolveNavigationKey(tabId, resourceAddress)` MUST 同时纳入非空 `tabId` 与非空 `resourceAddress`，保证不同会话中相同 `tabId` 及同一会话中同一文件的副本标签页均生成唯一导航键。
- **FR-002**: `LineNavigationTracker` MUST 支持将导航键与标签页生命周期 `AbortSignal`（`tab.signal`）关联，在 `signal` 中止时自动清理该导航键的已消费状态，并在 `clear` / `reset` 时解除监听防止泄漏。
- **FR-003**: `MarkdownLineHighlighter` 与 `EditableDocumentBody` MUST 向 `useTabInfo()` 读取 `tab.id`、`tab.contentId` / `resourceAddress` 与 `tab.signal`，使用会话隔离的导航键并绑定生命周期清理。
- **FR-004**: `MarkdownLineHighlighter` MUST 在目标渲染容器 `[data-document-markdown]` 就绪且 `revealMarkdownRenderedLine` 返回成功后才调用 `lineNavigationTracker.commit`，在容器尚未挂载时于有限动画帧内重试。
- **FR-005**: 保持单会话内同 `revision` 切标签页重挂不重复高亮、重复点击同行号立即重启渐隐动画以及既有 Markdown 格式保留语义不变。
- **FR-006**: 同步更新 `tests/client-sidebar-line-navigation.test.ts`、`tests/client-path-bar-edit.test.ts` 与 `docs/how-it-works.md` 中关于跨会话导航键隔离、生命周期清理与路径栏分隔符归一化的说明。
- **FR-007**: `path-bar-edit.tsx` MUST 提供纯函数 `normalizePathBarDisplayPath(rawPath)` 并在 `resolvePathBarLabelText` 中调用，将 Windows 盘符路径与 UNC 路径的分隔符统一规范为 ``，POSIX 路径、相对路径与空字符串保持原样，消除宿主 `stat` 返回前后顶部路径栏的斜杠跳变。

### Key Entities

- **Navigation Key**：标识单个右侧栏标签页实例的复合键，由归一化后的 `tabId` 与 `resourceAddress` 组合而成，兼顾跨会话隔离与同文件多标签页隔离。
- **Tab Lifecycle Signal**：宿主 `useTabInfo().tab.signal` 提供的 `AbortSignal`，标识一次标签页打开生命周期，在标签页关闭时中止。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在隔离实机 DSH 中，先在会话 1 打开任意文件占用 `tab2`，再切至会话 2 首次点击 Markdown 第 60-70 行引用链接，首次点击即 100% 在渲染态展示、滚动至目标元素顶部并施加 2 秒渐隐高亮。
- **SC-002**: 在隔离实机 DSH 中，跨会话首次点击代码文件行号引用、关闭后重开 Markdown 标签页点击行号引用均首次生效，同标签页切换重挂 0 次误触发高亮。
- **SC-003**: `tests/client-sidebar-line-navigation.test.ts` 与 `tests/client-path-bar-edit.test.ts` 完整覆盖全部新增纯函数正常与边界分支，`pnpm format && pnpm run full-check` 退出码为 0。
- **SC-004**: 在 Windows 隔离实机 DSH 中打开文档预览标签页全过程，顶部路径输入框 `[data-dsh-sft-path-input]` 首次挂载即展示 `` 分隔的原生路径，0 次出现从 `/` 跳变为 ``。

## Assumptions

- 宿主 `dsh-client-ui-sidebar-right` 的 `tab.contentId` 对工作区文件稳定采用 `dsh-resource://file/session/<sessionId>/<path>` 格式，天然携带会话标识与文件路径。
- 宿主 `useTabInfo().tab.signal` 在标签页关闭或卸载时触发 `abort` 事件，未提供 `signal` 的场景下跳过信号绑定仍依赖复合导航键正常工作。
