# Research: 编辑态展示选中文本信息

## Decision 1: 选区数据来源与更新时机

**Decision**: 复用 `EditableCodeEditor` 现有的 `onSelectionChange` 回调，在 `EditableDocumentBody` 中新增 `SelectionSummary | null` 状态；回调入口先更新选区信息，再执行原有文本引用逻辑。

**Rationale**: 编辑器已在选区变化、文档变化与焦点变化时上报主选区的 1-based 行列与原文，直接复用可保证与选区同步，且无需新增 CodeMirror 扩展或事件监听。原有回调在脏草稿、文本引用跳转与跳转抑制时会提前返回，若把选区信息更新放在这些分支之后会漏掉未保存草稿和点击引用跳转后的选区，因此必须先更新选区信息。

**Alternatives considered**:
- 在 DOM 层监听 `selectionchange`：无法准确换算 CodeMirror 文档行列，且与编辑器内部状态可能不同步。
- 在编辑器扩展中新增状态字段并渲染到工具栏：需要跨分包传递 DOM 或状态，复杂度更高。

## Decision 2: 纯逻辑模块与 Unicode 码点统计

**Decision**: 新建 `src/client/sidebar-file-tools/selection-info.ts`，提供 `countSelectionChars`、`formatSelectionRange` 与 `summarizeSelection`。字数使用 `for...of` 迭代字符串按 Unicode 码点计数；行列范围格式化为 `L<startLine>:C<startCol>-L<endLine>:C<endCol>`。文件仅以 `import type` 引用 `CodeEditorSelection`。

**Rationale**: 纯逻辑便于单元测试；按 Unicode 码点统计使 Emoji 计 1，符合澄清结论；仅类型引用避免主前端分包引入 CodeMirror 运行时代码，保持现有分包体积约束。

**Alternatives considered**:
- 使用 `String.prototype.length`：Emoji 等代理对会计 2，不符合已确认口径。
- 使用 `Intl.Segmenter` 按字素统计：用户已选择码点口径，且无需引入额外运行环境要求。
- 把逻辑直接写在 `editable-document.tsx`：测试需导入整个组件模块，且职责混杂。

## Decision 3: 文案与语言切换

**Decision**: 在 `src/client/locales.ts` 增加 `sidebarFileTools.editor.selectionInfo` 键：中文 `'{count}字, {range}'`，英文 `'{count} chars, {range}'`（[I-001] 将中文分隔符改为英文逗号并保留一个空格）。组件状态保存 `SelectionSummary`，渲染时调用 `t('sidebarFileTools.editor.selectionInfo', { count, range })`。

**Rationale**: 沿用宿主 `t(key, params)` 插值机制，避免手写字符串拼接；保存结构化状态而非最终字符串，宿主语言切换时组件重渲染自动更新文案。

**Alternatives considered**:
- 在组件内按语言硬编码格式：绕开字典规范，无法随宿主语言切换。
- 只保存格式化后的字符串：语言切换后仍显示旧语言文案。

## Decision 4: 布局与样式

**Decision**: 在 `.dsh-sft-toolbar` 内增加 `.dsh-sft-toolbar-main` 容器包裹 `.dsh-sft-lang` 与新增 `.dsh-sft-selection-info`；`.dsh-sft-toolbar-main` 占据剩余空间并允许收缩，`.dsh-sft-lang` 不收缩，`.dsh-sft-selection-info` 使用 `--dsw-alias-label-primary` 与 `font-weight: 600` 并单行省略溢出，`.dsh-sft-actions` 保持不收缩。

**Rationale**: 选区信息紧邻语言标签右侧并位于操作按钮左侧，符合用户指定位置；窄宽度下优先保留语言标签与操作按钮，选区信息以省略号截断，不挤压或遮挡其他控件。主文本颜色与较重字重使选区信息比语言标签更醒目，且继续使用宿主主题令牌适配明暗主题。

**Alternatives considered**:
- 绝对定位或悬浮层：会遮挡正文或操作按钮，且脱离工具栏布局。
- 放入右侧操作按钮区：不符合「markdown 右侧」紧邻语义，且会挤压按钮。

## Decision 5: 隐藏与生命周期

**Decision**: 主选区为空、切换文件、编辑器卸载或处于临时草稿渲染态时隐藏选区信息；切换文件时重置状态；渲染态通过条件渲染与工具栏隐藏共同保证不展示。

**Rationale**: 与规格的显示生命周期一致，确保不残留旧文件或预览态的过期信息。

**Alternatives considered**:
- 在渲染预览时保留信息：渲染态无编辑选区，展示会造成误解。
- 在文件切换时依赖组件重挂：宿主可能复用组件实例，显式重置更稳妥。

## Decision 6: 验证与文档

**Decision**: 新增 `tests/client-selection-info.test.ts`，覆盖码点计数、行列格式、中英文插值输出、组件徽标渲染、工具栏样式与编辑器 `onSelectionChange` 回调。同步更新 `README.md`、行元数据、`docs/how-it-works.md` 与 `docs/development.md`。

**Rationale**: 满足宪章原则 II 与 III；测试既覆盖纯逻辑，也覆盖真实编辑器选区回调与真实 React 服务端渲染输出。

**Alternatives considered**:
- 只测试纯函数：无法证明编辑器回调与 UI 输出接线正确。
- 不更新技术文档：新增模块与测试文件会破坏文档归属与文件地图。
