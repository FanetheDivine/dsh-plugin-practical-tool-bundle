# Feature Specification: Markdown 文件行号跳转高亮修复与提示词标签标识

**Feature Branch**: `fix/099-markdown-line-jump`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "修复启用「侧栏能力增强」时点击对话区带行号的 Markdown 文件链接无法正确滚动定位与高亮目标行的缺陷；保持简洁模式提示词中的 GitHub `#L` 链接格式，并在示例的链接标签中增加 `:行号` / `:起始行-结束行` 行号标识。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 点击对话区 Markdown 文件行号链接精准定位并高亮 (Priority: P1)

用户在启用「侧栏能力增强」的情况下，点击聊天消息中带行号的 Markdown 文件链接（例如 `[editable-document.tsx:782-795](path#L782-L795)` 或 `[editor-engine.ts:486](path#L486)`）。右侧栏打开或聚焦该文件的可编辑代码视图，待正文加载完成后滚动至目标行，并以与宿主原版一致的渐隐背景高亮该行。

**Why this priority**: 这是本次反馈的核心缺陷，直接影响用户从对话区跳转定位代码的阅读与排查体验。

**Independent Test**: 在隔离实机 DSH 环境中启用「侧栏能力增强」，点击指向未打开文件与已打开文件的带行号 Markdown 链接，验证可编辑视图滚动到目标行并展示约 2 秒的渐隐高亮；纯逻辑层通过行导航状态协调函数单测独立验证。

**Acceptance Scenarios**:

1. **[Real-Device: DSH] Given** 启用「侧栏能力增强」且目标文件尚未在右侧栏打开，**When** 点击聊天区带 `#L<n>` 或 `#L<n>-L<m>` 片段的 Markdown 文件链接，**Then** 右侧栏以可编辑视图打开该文件，正文加载完成后视口滚动使第 `<n>` 行可见，且该行呈现与宿主一致的主题色渐隐高亮并在约 2 秒后淡出。
2. **[Real-Device: DSH] Given** 目标文件已在右侧栏打开且用户已滚动到其他位置，**When** 再次点击聊天区指向该文件相同行号或不同行号的 Markdown 链接，**Then** 复用已有 Tab，重新滚动到目标行并再次触发渐隐高亮动画。
3. **[Real-Device: DSH] Given** 已通过行号链接打开文件 A 并完成高亮，**When** 切换到其他 Tab 后再切回文件 A，**Then** 保持原有阅读状态，不会因旧导航记录重复跳转或重新闪烁高亮。
4. **[Unit: Function I/O] Given** 行导航协调逻辑收到带 `revision` 与 `line` 的导航输入，**When** 文档尚未加载完成、随后加载完成、收到相同 `line` 的新 `revision` 或同 `revision` 重挂时，**Then** 分别返回等待、执行定位并记录已消费 `revision`、重新执行定位、跳过重复定位。

---

### User Story 2 - 简洁模式文件引用提示词示例包含行号标签标识 (Priority: P2)

使用「简洁模式」预设时，系统提示词中的文件引用指导继续使用 GitHub `#L<n>` / `#L<n>-L<m>` 链接目标格式，同时在示例标签中明确展示 `文件名:行号` 与 `文件名:起始行-结束行` 的写法（例如 `[file.ts:10](/abs/path#L10)`、`[file.ts:10-20](/abs/path#L10-L20)`、`[file.ts:10](C:/path#L10)`），引导模型输出更清晰可读的文件引用。

**Why this priority**: 与行号跳转能力配套，提升模型在简洁模式下输出文件引用的可读性与一致性，改动集中且风险低。

**Independent Test**: 运行 `pnpm test:code` 验证 `codex-behavior` 的五段注册结构、段序与词数预算仍满足约束，并检查 `src/codex-behavior/prompts.ts` 与 `docs/how-it-works.md` 表述一致。

**Acceptance Scenarios**:

1. **[Unit: Function I/O] Given** 加载 `codex-behavior` 子行，**When** 注册五段系统提示词，**Then** 段名、段序（100–140）、非空校验、无模板占位符与总词数预算均通过校验。
2. **[Real-Device: DSH] Given** 新建「简洁模式」会话并启用「侧栏能力增强」，**When** 对话区出现按提示词格式输出的文件链接 `[<文件名>:<行号>](<绝对路径>#L<行号>)` 并被点击，**Then** 链接可正常点击跳转并高亮目标行。

---

### Edge Cases

- **行号越界**：链接中的目标行号大于文件总行数时，钳制到文件最后一行执行滚动与高亮，不抛错。
- **非法行号参数**：`navigation.params.line` 为 `undefined`、非数字、`NaN`、`Infinity`、`0` 或负数时，忽略行定位并标记该次导航已消费，保持正常打开文件。
- **文件加载失败**：首次打开文件但后端读取失败时，清除或结算挂起的行导航状态，避免错误恢复前或切换文件后误触发定位。
- **草稿渲染预览态收到行号导航**：文件存在未保存修改且当前处于临时草稿渲染预览态时，收到带有效行号的新导航应退出草稿渲染态回到代码编辑态并定位高亮目标行。
- **短时间连续点击同行号**：上一次 2 秒高亮动画尚未结束时再次点击同一行号，需重新启动高亮淡出动画，避免视觉无反馈。
- **无 `revision` 字段的降级输入**：当宿主上下文未提供数字型 `navigation.revision` 时，仍能按有效 `targetLine` 变化安全执行定位，不阻断功能。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 「侧栏能力增强」的可编辑代码视图 MUST 为标记目标行的属性提供视觉高亮与渐隐动画样式，使用宿主主题令牌 `--dsw-alias-interactive-bg-hover-accent`，在约 2 秒内平滑淡出至透明，自动适配宿主明暗主题。
- **FR-002**: 「侧栏能力增强」在首次打开未加载完成的文件并带有有效行号导航参数时，MUST 等待文件正文加载并同步写入编辑器后再执行行滚动与高亮，不得在空文档上提前消费该次导航。
- **FR-003**: 「侧栏能力增强」MUST 跟踪每次标签页导航的 `navigation.revision`，使重复点击指向同一文件相同行号的链接能够重新滚动并重新触发高亮动画，同时在无新导航的组件重挂时避免重复跳转或闪烁。
- **FR-004**: 目标行号超出当前文档行数时 MUST 钳制至 `[1, doc.lines]` 有效范围；`line` 参数缺失或非法（非正有限数值）时 MUST 忽略行定位并结算该次导航。
- **FR-005**: 当文件处于临时草稿渲染预览态且收到带有效行号的新导航时，MUST 自动退出临时草稿渲染预览态，在代码编辑视图中完成行定位与高亮。
- **FR-006**: 当文件加载失败时，挂起的行导航 MUST 及时结算，不残留到后续交互。
- **FR-007**: `codex-behavior` 的 `codex:communication` 提示词 MUST 保留无 `file://` 前缀的绝对路径与 GitHub `#L<n>` / `#L<n>-L<m>` 链接目标格式，并在单行、多行及 Windows 路径示例中为链接标签添加 `:行号` / `:起始行-结束行` 标识，同时保持整体提示词词数在既定预算内。
- **FR-008**: 同步更新技术文档中关于 `codex:communication` 与「侧栏能力增强」行号跳转高亮的说明。

### Key Entities

- **行导航请求（Line Navigation Request）**：由宿主 `tab.navigation` 传入的单次跳转意图，包含目标资源地址、可选正整数行号 `line` 与单调递增的导航版本号 `revision`。
- **导航消费记录（Handled Navigation State）**：按标签页或资源维度记录最近一次已处理的 `revision`，用于区分新导航与普通重挂。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在隔离实机 DSH 环境中，启用「侧栏能力增强」后，100% 的首次打开文件行号链接、已打开文件不同行号链接与已打开文件同行号重复点击场景均能将目标行滚动至可见区域并显示渐隐背景高亮。
- **SC-002**: 切换 Tab 后返回已通过行号链接打开的文件时，0 次出现误触发的重新滚动或高亮闪烁。
- **SC-003**: 新增的行导航协调纯函数单元测试覆盖全部正常路径与边界分支，且 `pnpm format && pnpm run full-check` 退出码为 0。
- **SC-004**: `codex-behavior` 提示词词数保持在 `tests/codex-behavior.test.ts` 既定预算区间内，且示例同时体现 `:行号`/`:起始行-结束行` 标签与 `#L` 片段格式。

## Assumptions

- 启用「侧栏能力增强」后，常规文本与代码文件默认以可编辑视图打开属于既定功能设计，本次修复保持进入可编辑视图并在该视图内还原宿主原版行定位与高亮体验。
- 宿主对于 Markdown 文档渲染预览本身未启用 `sourceLines`，本功能不改变 `.md` 默认渲染预览的宿主行定位策略；当 `.md` 文件处于可编辑源码视图（含临时草稿渲染态切换回来）时遵循本规格的行定位与高亮行为。
- 宿主 `openFile` 仅传递起始行号 `line`（不包含结束行与列号），因此 `#L782-L795` 与宿主原版一致，定位并高亮起始行 `782`。
