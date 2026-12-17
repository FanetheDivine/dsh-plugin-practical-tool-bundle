# Research: 编辑态快捷键切换注释

## R1. 快捷键接管方式

**Decision**: 在 `EditableCodeEditor` 已有的 CodeMirror `keymap.of` 中，把注释命令绑定到 `Mod-/`、`Mod-?`、`Mod-Shift-/`，放在 `defaultKeymap` 之前。

**Rationale**:

- CodeMirror 键位仅在编辑器聚焦且可编辑时触发，预览态不挂载编辑器，Diff 左侧只读态由命令检查 `state.readOnly` 后返回 false。
- `Mod-?` 覆盖 Shift 后 `event.key` 为 `?` 的情况，`Mod-Shift-/` 覆盖按物理斜杠键回退的情况，`Mod-/` 覆盖无 Shift 情况；`Mod` 在 macOS 映射为 `Cmd`。
- 放在 `defaultKeymap` 之前可覆盖其内置 `Mod-/` 的 `toggleComment`，保证所有已配置后缀使用同一套规则。

**Alternatives Considered**:

- 全局 `window.keydown` 监听：会在预览态、输入框或非编辑区域误触发，也无法自然复用编辑器选区与撤销事务。
- 只绑定 `Mod-/`：在 US 键盘 Shift 状态下可能匹配不到 `Mod-?`。

## R2. 注释语法解析

**Decision**: 新增 `resolveCommentTokens(filePath)` 维护全部已知可编辑后缀、隐藏配置文件与无通用后缀文件的注释语法；同时通过 `EditorState.languageData.of` 在语言扩展之后追加回退 `commentTokens`。切换时优先读取当前位置的 `commentTokens`，从而复用 HTML、CSS、JSX、Vue 等语言扩展的语法区域信息，语言扩展缺失时使用路径回退。

**Rationale**:

- 现有编辑器只加载部分语言扩展，`Go`、`Rust`、`Shell`、`Dockerfile`、`.env` 等没有语言扩展；仅依赖 CodeMirror 内置 `commentTokens` 无法覆盖规格要求。
- 回退提供者放在 `this.language.of(...)` 之后，`languageDataAt` 先返回语言扩展数据，JSX 与 Vue 的嵌套区域注释仍按语法树选择。
- JSON、JSONC 等没有语言注释数据的文件由回退提供者给出 `//`。

**Alternatives Considered**:

- 只使用 CodeMirror 语言扩展：无法覆盖无扩展后缀与隐藏配置文件。
- 只在路径表中选择语法：实现简单，但会丢失 JSX `{/* */}` 与 Vue 模板、脚本区域的差异。

## R3. 行注释切换规则

**Decision**: 自行实现行注释变更计划，不直接调用 CodeMirror `toggleLineComment`。

**Rationale**:

- 规格要求每个光标或选区独立判断全部已注释或存在未注释行；CodeMirror 内置命令把所有选区合并后统一判断。
- 规格要求保留每行自身缩进；CodeMirror 内置命令按选区最小缩进对齐注释符号。
- 行范围确定沿用常见规则：光标所在行、选区覆盖的整行、选区终点恰好位于下一行行首时不计入下一行；空行跳过，全空选区不做修改。
- 全部非空行已注释时移除注释标记及紧随的一个空格；否则在全部非空行缩进处插入 `token + ' '`。
- 所有修改合并为一次事务，并映射选区，保证一次 `Ctrl/Cmd+Z` 撤销整次切换。

**Alternatives Considered**:

- 复用 `toggleLineComment`：代码少，但与多选区独立判断、逐行缩进两条已批准要求不符。

## R4. 块注释切换规则

**Decision**: 自行实现块注释变更计划，检测逻辑沿用 CodeMirror `findBlockComment` 的标记与空白边距规则。

**Rationale**:

- 无选区时以当前行首个非空白字符到行尾为目标，包裹当前行内容；有选区时以实际选中文本为目标。
- 已包裹的目标移除起止标记及相邻空白边距；未包裹目标在两侧插入 `open + ' '` 与 `' ' + close`。
- 每个选区独立切换并合并为一次事务，适配多光标与撤销要求。
- HTML、XML、CSS、Markdown 等语言扩展提供块注释标记；JSX 区域由语言扩展提供 `{/* */}`。

**Alternatives Considered**:

- `toggleBlockCommentByLine`：包裹整行而不是实际选中文本，与规格不符。
- `toggleBlockComment`：空选区时在光标处插入标记，不会包裹当前行。

## R5. 测试与验证

**Decision**: 新增 `tests/client-editor-comment.test.ts`，在 Node 环境直接构造 `EditorState` 调用纯规划函数与命令，覆盖解析表、全部选区规则、多光标、块注释、只读、空文档、撤销与键位列表。

**Rationale**:

- 现有测试环境为 `node`，没有 jsdom；CodeMirror `EditorState` 与事务不依赖 DOM，可直接验证真实文档变化。
- 通过带 `history()` 的状态执行命令与 `undo`，可验证一次切换作为一个撤销步骤。
- 键位列表作为常量导出，断言包含三个绑定名称，降低无法在 Node 中模拟键盘事件的缺口。
- 实施后执行 `pnpm format && pnpm check` 与 `pnpm build`，并在真实宿主中人工验证快捷键。

**Alternatives Considered**:

- 引入 jsdom 模拟键盘：新增测试依赖与配置，收益有限。

## R6. 文档与元数据同步

**Decision**: 更新 `README.md` 功能简介、`docs/how-it-works.md` 文件能力增强小节、`rows/sidebar-file-tools/locale/zh.json` 与 `en.json` 描述，并在 `CHANGELOG.md` 的 `## Unreleased` 新增条目。

**Rationale**: 宪章原则 III 要求用户可见行为变化同步用户文档、行元数据与变更日志。本次不新增界面按钮或提示文案，不需要修改前端字典。

**Alternatives Considered**:

- 仅改代码：违反宪章原则 III。
