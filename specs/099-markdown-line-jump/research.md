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
