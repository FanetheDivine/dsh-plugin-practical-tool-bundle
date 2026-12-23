# Research: Markdown 文件行号跳转高亮修复与提示词标签标识

## Repository Findings

- `src/client/sidebar-file-tools/index.tsx` 向宿主 `ctx.documentPreviews` 注册了 `EDITABLE_TEXT_RENDERER_ID`（`priority: 'extension'`, `loading: 'renderer'`, `sourceLines: true`）与 `EDITABLE_RICH_SOURCE_RENDERER_ID`（`priority: 'builtin'`, `loading: 'renderer'`, `sourceLines: true`），并用 `EditableDocumentBody` 覆盖 `sidebar.right.tab.document` 槽位。
- 宿主 `TextPreview` 仅对 `loading: 'text-pages'` 渲染器执行宿主侧行滚动与高亮；`loading: 'renderer'` 渲染器需自行读取 `tab.navigation.params.line` 与 `tab.navigation.revision` 完成行定位与高亮。
- `src/client/sidebar-file-tools/editor-engine.ts` 的 `EditableCodeEditor.revealLine` 已通过 `lineMark` 状态字段为目标行写入 `data-textpreview-mark="<line>"` 属性并滚动居中，2000ms 后清除属性；但连续重复调用同一行时若前一次标记尚未清除，相同属性值不会主动重启 CSS 动画。
- `src/client/sidebar-file-tools/editable-document.tsx` 存在三处导致跳转与高亮失效的缺陷：
  1. `EDITOR_STYLE_CSS` 缺少 `.dsh-sft-cm-host [data-textpreview-mark]` 高亮规则与 `@keyframes` 渐隐动画，导致属性写入后无任何视觉高亮。
  2. 首次打开未缓存文件时，`EditableDocumentBody` 在磁盘内容异步到达前即对 1 行空文档调用 `revealLine(targetLine)`，行号被钳制到第 1 行；后续 `editor.setDoc(draft.draftText)` 写入正文后未再触发 `revealLine`。
  3. 仅依赖 `tab.navigation.params.line` 而未读取 `tab.navigation.revision`，导致重复点击同一文件同行号链接时不会再次触发定位与高亮，且 Tab 切换重挂时可能重复触发旧导航。
- `src/codex-behavior/prompts.ts` 的 `COMMUNICATION` 段落规定文件引用使用标准 Markdown 链接、无 `file://` 前缀的绝对路径及 GitHub `#L<n>`/`#L<n>-L<m>` 片段；当前示例标签为泛化的 `[label]`，未展示 `:行号` / `:起始行-结束行` 行号标识。
- `tests/codex-behavior.test.ts` 校验五段提示词的注册名、段序、非空、无模板占位与总词数区间（`> 500` 且 `<= 700`）。
- 宪章约束：
  - 原则 II：单测仅在纯 Node 环境验证纯逻辑函数输入输出与边界情况，禁止测试 CSS 字面值、提示词原文、假 DOM 与自指 mock；涉及前端 UI、DOM 与宿主交互的变更须完成隔离实机测试。
  - 原则 V：全部跟踪文件仅包含仓库内相对路径或公网 URL，不含本机绝对路径。
  - 原则 VI：行高亮背景复刻宿主原版样式并复用 `--dsw-alias-interactive-bg-hover-accent` 主题令牌，自动适配宿主明暗主题。

## Technical Decisions

### Decision 1: 独立纯函数行导航协调器 `line-navigation.ts`

- **Decision**: 新增 `src/client/sidebar-file-tools/line-navigation.ts`，提供 `normalizeNavigationLine`、`clampLineNumber`、`resolveNavigationKey` 与 `LineNavigationTracker`（及单例 `lineNavigationTracker`），将行号规范化、等待正文就绪、退出草稿渲染态、按 `navigation.revision` 去重与错误结算全部收敛为无 DOM / 无 React 的纯逻辑状态机。
- **Rationale**: 使行导航状态迁移在纯 Node 环境下可直接按函数输入输出完整测试（满足宪章原则 II），同时避免 `EditableDocumentBody` 散落多处 `useRef` 竞态判断。
- **Alternatives considered**: 直接在 `EditableDocumentBody` 内联多个 `useRef` 与 `useEffect`——难以在纯 Node 环境单测且容易与 `setDoc` 产生竞态。

### Decision 2: 双关键帧交替重启行高亮动画

- **Decision**: `EditableCodeEditor.revealLine` 保留 `data-textpreview-mark="<line>"` 属性并新增 `data-dsh-sft-mark-phase="a" | "b"` 交替切换，配合 `EDITOR_STYLE_CSS` 中引用 `--dsw-alias-interactive-bg-hover-accent` 的两条等价 2 秒渐隐 `@keyframes`。
- **Rationale**: 即使在 2 秒动画尚未结束时再次点击同一行号，属性变化可由浏览器原生立刻重启 CSS 动画，无需强制同步回流（forced reflow），并完整对齐宿主原版视觉与明暗主题。
- **Alternatives considered**: 先清除再 `requestAnimationFrame` 重新设置属性——跨帧闪烁且增加定时器/帧取消状态复杂度。

### Decision 3: 简洁模式提示词行号标签写法

- **Decision**: 在 `src/codex-behavior/prompts.ts` 的 `COMMUNICATION` 中保持 GitHub `#L<n>` / `#L<n>-L<m>` 链接目标格式，补充 `:line` / `:start-end` 标签规则及 `[file.ts:10](/abs/path#L10)`、`[file.ts:10-20](/abs/path#L10-L20)`、`[file.ts:10](C:/path#L10)` 示例。
- **Rationale**: 兼顾标准 Markdown 链接跨平台兼容性与界面展示可读性，与 DSH 原生解析器及用户明确要求一致。
- **Alternatives considered**: 改为目标使用冒号后缀 `:10-20`——与用户要求不符且在通用 Markdown 渲染器中兼容性不如 `#L`。

### Decision 4: Markdown 渲染态行号定位采用 `sidebar.right.tab.document.action` 零 UI 控制器 + 纯函数源码结构映射

- **Decision**:
  1. 在宿主 `sidebar.right.tab.document.action` 槽位下为 `key: '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/markdown'` 注册零 UI 控制器 `MarkdownLineHighlighter`，直接消费宿主传入的 `content`（`{ kind: 'text', text, eof }`）与 `useTabInfo()`（`tab.id`、`tab.navigation.revision`、`tab.navigation.params.line`），无需覆盖或复刻宿主 `MarkdownBody`。
  2. 新增零依赖纯函数模块 `src/client/sidebar-file-tools/markdown-line-map.ts`，将 Markdown 源码按 1-based 行号解析为与 `MarkdownText` 顶层及嵌套 DOM 一一对应的块索引路径（支持 frontmatter、标题、段落、嵌套列表项、GFM 表格行、围栏代码块及块内行、引用块、分割线，空行回落至最近有效块），在 DOM 中定位具体元素、滚动至 `[data-textpreview-body]` 顶部并写入 `data-dsh-sft-md-mark` 与交替 `data-dsh-sft-mark-phase`。
  3. 当 `.md` / `.markdown` 处于 `EditableDocumentBody` 且收到新 `navigation.revision` 的有效行号时：干净态经顶栏 `[data-document-viewer-menu]` 切换至宿主渲染态（不提前提交 `revision`），未保存态切换至 `previewDraft = true` 并在草稿渲染容器中复用同一映射与滚动高亮逻辑。
  4. 代码视图 `EditableCodeEditor.revealLine` 同步改为 `EditorView.scrollIntoView(from, { y: 'start' })`，与宿主原版 `SourcePreview` 及 Markdown 渲染态统一为滚动至视口顶部。
- **Rationale**: 既完全保留宿主 `MarkdownBody` 的 frontmatter 卡片、本地图片、KaTeX 与主题能力，又把行号映射与状态机沉淀为 100% 纯 Node 可测逻辑，且与 `textQuoteJumpStore` 零冲突。
- **Alternatives considered**:
  - 覆盖 `MARKDOWN_BODY_ID` 重写整套 `MarkdownBody`——需重复维护 frontmatter、本地图片解析与宿主布局样式，维护成本与宿主漂移风险过高。
  - 纯文本子串搜索匹配 DOM——面对重复文本、标题/列表语法剥离或代码块时极易误匹配。
