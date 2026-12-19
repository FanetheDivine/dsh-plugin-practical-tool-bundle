# Research: 顶部路径栏常驻输入与选区复制

**Feature**: `081-path-bar-copy` | **Date**: 2026-12-20

## Decision 1: 保留原 PathLabel 节点并紧邻挂载常驻 Input

- **Decision**: 保持原 `[data-files-path]:not([data-files-entry])` 与 `[data-textpreview-path]` 节点存在于 DOM 中并隐藏显示，紧邻其前插入 `[data-dsh-sft-path-edit]` 挂载点并常驻渲染 `PathBarEditor`（基于 DSH `Input`）。
- **Rationale**: `file-shortcuts.ts`、`hidden-files.ts` 与 `inline-tree-input.tsx` 通过查询 `[data-files-path]:not([data-files-entry])` 读取 `title` 属性与转发右键菜单；保留隐藏原节点使现有文件树快捷键、隐藏文件同步与行内新建定位完全兼容，同时覆盖宿主 `files`、`textpreview` 与插件 `dsh-sft-dir-browser` 三类视图。
- **Alternatives Considered**: 仅在 `dir-browser-tab.tsx` 替换 `PathLabel` 为 `Input`；无法覆盖宿主原生的 `files` 与 `textpreview` 标签页，且会破坏 `file-shortcuts.ts` 的根目录右键转发。

## Decision 2: 两态 CSS 保持未聚焦与聚焦视觉不变

- **Decision**: 将 `[data-dsh-sft-path-edit] > span` 默认态设为透明背景与 `1px solid transparent` 边框，`:hover` 设为 `--dsw-alias-interactive-bg-hover`，`:focus-within` 设为 `--dsw-alias-bg-layer-1` 与 `--dsw-alias-state-business-primary` 边框，尺寸保持 `26px` 高度、`12px` 字号与 `-8px` 左外边距。
- **Rationale**: 常驻渲染 `<input>` 时，未聚焦态必须视觉上等同于原静态路径栏，避免顶部栏多出常驻表单边框；聚焦后呈现原有主色边框，保留完整视觉连贯性。
- **Alternatives Considered**: 一直显示可见边框；违背「样式保持不变」要求并增加顶部栏视觉噪声。

## Decision 3: 作用域化 DOM 观察与多时机值重置

- **Decision**: 用收敛在 `[data-rightbar-col]` 的 `MutationObserver`（及其父容器与 `document.body` 浅层等待，禁止 `body` 深层 `subtree: true`）替代 `click` 监听；`PathBarEditor` 去掉挂载 `focus()` 与 `setSelectionRange`，在 `Enter` 提交后、`Escape`、`onBlur`、`currentPath` 变化及 `onFocus` 发现值偏离时将输入值重置为 `currentPath`。
- **Rationale**: 鼠标拖选不再触发控件替换与光标跳转，浏览器原生选区与 `Ctrl/Cmd+C` 复制保持完整；`file-shortcuts.ts` 的 `isTextEditingTarget` 已识别 `<input>` 与 `[data-dsh-sft-path-edit]`，不会劫持路径栏快捷键。
- **Alternatives Considered**: 保留点击切换并仅在 `mouseup` 有选区时跳过切换；拖拽后点击选区外部或微调选区仍易误触切换，且无法支持三击/全选与在未聚焦状态下直接原生选字。
