# Research: 引用右侧文件文本并点击跳转

**Feature**: `058-quote-file-text` | **Date**: 2026-12-17

## Decision 1: 浮窗视觉与定位对齐 DSH 正文引用浮窗

- **Decision**: 复用宿主 `dsh-message-quotes` 的圆角胶囊按钮样式令牌（`--dsw-alias-button-floating-fill`、`--dsw-alias-button-floating-hover`、`--dsw-alias-border-l3`、`--dsw-elevation-panel`、`--dsw-alias-label-primary`、`--dsw-font-xs-13`、`border-radius: 999px; padding: 5px 10px`），文案固定为中文「引用文本」与英文「Quote text」；定位逻辑对齐宿主 `dsh-client-ui-chat` 的 `text-interaction`，相对首个可见选区矩形水平居中、优先上方 8px 偏移，顶部受限时回落至下方 8px，并限制在右侧文档正文可视区域内。
- **Rationale**: 严格满足宪章原则 VI 与规格 FR-003，明暗主题自动跟随宿主。
- **Alternatives Considered**: 使用自定义工具条或浏览器原生右键菜单，视觉不一致且无法在选中后一键触发。

## Decision 2: 输入框引用芯片与已发送消息引用芯片集成方式

- **Decision**:
  1. 通过宿主 `ctx.inputTriggers.registerSource` 注册专用非键盘触发源（`name: 'dsh-sft-text-quote'`，使用非 `/` 非 `@` 哨兵 `trigger`，不影响 `/` 与 `@` 补全菜单），提供 `openReference` 与 `codec.serialize` / `codec.clipboardText`。
  2. 点击「引用文本」时通过 `conversation.input.for(binding.ctx).addReferences` 写入 `appearance: 'file'` 的原生原子引用芯片，标签为 `<路径> <起始行>:<起始列>-<结束行>:<结束列>`，序列化值为 `[<路径> <起始行>:<起始列>-<结束行>:<结束列>](<转义后的选中文本>)`。
  3. 通过宿主 `ctx.uiConversation.userText.register` 注册 `UserTextRule`（`id: 'dsh-sft-text-quote'`，`order: 20` 优先于 `@file` 的 `30`），并通过 `ctx.slots.register({ name: 'conversation.user.text.node', key: 'dsh-sft-text-quote', priority: 100 })` 复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `ReferenceChip` 渲染已发送消息中的引用芯片并绑定 `onActivate`。
- **Rationale**: 输入框与已发送消息均 100% 复用宿主原生芯片组件、交互热区、删除语义与点击路由，零额外平台包依赖。
- **Alternatives Considered**: 仅靠 DOM 监听劫持已发送消息链接或仅插入纯文本，无法获得原子芯片体验且易与宿主重渲染冲突。

## Decision 3: 文本引用序列化与转义语法

- **Decision**:
  - 序列化格式：`[<path> <startLine>:<startCol>-<endLine>:<endCol>](<escapedBody>)`。
  - 转义规则：正文中的 `\` 转义为 `\\`，`)` 转义为 `\)`；换行 `\n`、空格、中文、`[`、`]`、`(` 保持原样。
  - 解析规则：扫描 `[` 后向后定位首个满足 ` <d>:<d>-<d>:<d>](` 的闭合头（允许路径含空格），再从 `(` 后按转义状态扫描直至遇到未转义的 `)`，提取并反转义正文；不依赖复杂回溯正则，避免超长文本卡顿。
- **Rationale**: 兼顾人类与模型直接可读性、无损往返解析以及单行/多行/含括号文本安全边界。
- **Alternatives Considered**: URL 百分号编码正文（模型可读性差）；JSON 编码载荷（背离用户指定的 Markdown 链接风格）。

## Decision 4: Markdown 渲染态源码行列反查策略

- **Decision**: 当文件无未保存修改且处于宿主 Markdown 渲染态（`[data-document-markdown]`）时，读取 `sidebarDraftStore` 缓存或通过文件读取路由获取磁盘源码，结合 DOM 选区文本、前后文片段及选区在渲染文本中的相对偏移比例，按两阶段反查源码起止偏移：
  1. 精确子串匹配：找出源码中全部匹配，按上下文字符相似度与相对位置接近度选出最佳匹配；
  2. 跨内联语法容错匹配：精确匹配失败时，按可见字符序列在源码中跳过常见 Markdown 语法标记（`*`、`_`、`` ` ``、`~`、`#`、`>`、`[`、`]`、`(...)` 与空白/换行差异）搜索最短连续源码区间。
  将最终源码 `[from, to]` 偏移换算为 1-based 起止行列。
- **Rationale**: 覆盖普通文本、重复片段与含粗体/行内代码/链接的 Markdown 选区，且始终基于已保存磁盘源码保证与代码态一致。
- **Alternatives Considered**: 仅在代码态支持或依赖第三方 AST 同步映射（后者会增加额外打包体积且仍需与宿主 `MarkdownText` DOM 对齐）。

## Decision 5: 点击跳转切代码模式与行列选中协调

- **Decision**:
  1. 新增模块级轻量跳转协调存储 `textQuoteJumpStore`，保存待处理的 `{ id, address, path, startLine, startCol, endLine, endCol }`。
  2. 点击引用芯片时，按与宿主 `fileAddressFor` 一致的规则构造 `dsh-resource://file/...` 地址，写入 `textQuoteJumpStore` 后调用 `sidebarRight.openResource(address, { revealIfOpened: true })`。
  3. 同步确保目标 Tab 处于代码模式：若目标 Tab 正处于未保存草稿预览态则派发事件退回编辑态；若正处于宿主富渲染预览态（如 MarkdownBody）则通过 `[data-document-viewer-menu]` 触发一键静默切回零 loading 源码编辑器。
  4. `EditableDocumentBody` 订阅 `textQuoteJumpStore`，待当前地址草稿 `loaded === true` 且文档已同步到 CodeMirror 后，调用 `EditableCodeEditor.selectLineColRange(startLine, startCol, endLine, endCol)` 将 1-based 行列钳制到有效边界、居中滚动并设置选中范围与焦点。
- **Rationale**: 无论文件未打开、在后台 Tab、在 Markdown 渲染态还是已在代码态，单次点击即可可靠完成打开、切模式、滚动与选中。
- **Alternatives Considered**: 依赖宿主 `navigation.params.line` 跳转（宿主仅支持行级高亮闪烁，不支持切至代码模式或列级范围选中）。
