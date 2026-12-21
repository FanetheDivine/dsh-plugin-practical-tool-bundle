# Research: 侧栏 Shell 卡片 Ctrl+C/V 快捷键增强与功能行更名

## 1. DSH 宿主右侧栏 Shell 卡片挂载结构

- **Decision**: 在文档捕获阶段拦截位于 `[data-sidebar-terminal]` 内部 `.xterm` 区域的键盘事件，利用 `@xterm/xterm` 原生 DOM 事件与状态属性完成选区读取、选区清除、粘贴与只读判定。
- **Rationale**: DSH `0.3.0-rc.2` 的 `@deepseek-ai/dsh-client-ui-sidebar-terminal` 在 `<section data-sidebar-terminal>` 下挂载 `@xterm/xterm` 6.x 实例。其关键 DOM 与事件契约如下：
  1. `xterm` 在 `.xterm-helper-textarea` 上注册捕获阶段 `keydown` 监听；在 `document` 上注册捕获阶段 `keydown` 监听必定先于 `textarea` 执行。
  2. `xterm` 将 `options.disableStdin` 实时同步到 `.xterm-helper-textarea` 的 `readOnly` 属性，并在 `CoreService.triggerDataEvent` 入口校验 `disableStdin`；因此 `!textarea.readOnly` 精确等价于终端可写状态。
  3. `xterm` 在 `.xterm` 元素上监听 `copy` 事件，有选区时执行 `e.clipboardData.setData('text/plain', selectionText)` 并调用 `e.preventDefault()`；无选区时不做任何操作。向 `.xterm` 派发非冒泡（`bubbles: false`）的 `ClipboardEvent('copy')` 可同步、无副作用地读取真实终端缓冲区选区文本（含折行与回滚区）。
  4. `xterm` 在 `.xterm` 元素上监听 `mousedown` 处理选区逻辑（而终端鼠标上报监听挂载在 `.xterm-screen` 上）。向 `.xterm` 派发非冒泡左键单击 `mousedown`（在开启 `enable-mouse-events` 类时附带平台强制选择修饰键）并紧接着向 `document` 派发 `altKey: false` 的非冒泡 `mouseup`，可立即清除选区并清理拖拽定时器，且不向 PTY 发送任何字节或鼠标转义序列。
  5. `xterm` 在 `.xterm-helper-textarea` 上监听 `paste` 事件，调用 `e.stopPropagation()` 防止 `.xterm` 重复处理，并自动完成 `\r?\n -> \r` 归一化与括号粘贴（`bracketedPasteMode`）包装；同时宿主 `TerminalScreen` 将 `'paste'` 列入 `INPUT_GESTURES`，确保粘贴同样被视作用户主动输入。
- **Alternatives Considered**:
  - 覆写宿主 `sidebar.right.pane.tab` 槽位重建终端组件：需复制宿主终端连接、主题、光标、IME 与回退逻辑，耦合度极高且易随宿主升级漂移，放弃。
  - 尝试通过 React Fiber 反射提取 `Terminal` 实例：依赖 React 内部私有字段，升级极易失效，放弃。

## 2. `Ctrl+V` 零权限弹窗粘贴与降级策略

- **Decision**: 对可写终端的 `Ctrl+V` / `Ctrl+Shift+V`（Windows/Linux）与 `Cmd+V`（macOS），在 `document` 捕获阶段调用 `event.stopPropagation()` 而不调用 `event.preventDefault()`，同时在终端容器上挂载一次性捕获 `paste` 观测标志；若当前宏任务周期内浏览器原生 `paste` 未触发（例如部分环境下的 `Ctrl+Shift+V`），则降级调用 `navigator.clipboard.readText()` 并向 `.xterm-helper-textarea` 派发合成 `ClipboardEvent('paste')`。
- **Rationale**:
  1. `stopPropagation()` 阻止 `keydown` 到达 `xterm` 的 `textarea` 监听，避免发送 `^V`（`\x16`）并避免 `xterm` 阻止默认粘贴行为。
  2. 不阻止 `keydown` 默认行为时，Chromium 与 Electron 会在已聚焦的可写 `<textarea>` 上自动触发可信原生 `paste` 事件，无需浏览器 `clipboard-read` 权限弹窗，也由 `xterm` 自身完成换行转换与括号粘贴。
  3. 仅当原生 `paste` 未触发时才启用 `navigator.clipboard.readText()` 回退，既兼容 `Ctrl+Shift+V`，又避免正常场景重复粘贴或触发权限询问；剪贴板为空或拒绝读取时静默忽略，保证控制台零报错。
- **Alternatives Considered**:
  - 所有粘贴统一 `preventDefault()` + `navigator.clipboard.readText()`：在 Web 模式下首次粘贴会弹出浏览器剪贴板读取权限确认框，拒绝后直接失效，体验不如原生 `paste` 优先方案。

## 3. 复制后长按防误中断与平台修饰键规则

- **Decision**: 纯逻辑判定函数支持 `macos` 与 `other`（Windows/Linux）平台区分；通过 `code`（`KeyC`/`KeyV`）优先、`key.toLowerCase()` 回退匹配物理按键；对粘贴快捷键与 `Ctrl+Shift+C`/`Cmd+C` 的长按重复（`repeat: true`）返回 `suppress`；对 Windows/Linux 下复制触发后尚未松开 `C` 键期间的后续 `Ctrl+C` 重复事件进行抑制（直至 `keyup` 或失焦），防止长按 `Ctrl+C` 复制时意外向终端发送 `^C` 中断前台进程。
- **Rationale**: 复制动作会立即清除选区，若用户在按键释放前触发系统键盘重复事件，此时 `hasSelection` 已变为 `false`，不加抑制会导致复制瞬间误发 SIGINT。
- **Alternatives Considered**:
  - 放行全部 `repeat` 事件：存在复制后瞬间误杀前台进程的风险，放弃。

## 4. 文件树快捷键让位与功能行更名范围

- **Decision**: 在 `file-shortcuts.ts` 的 `isTextEditingTarget` 中补充 `[data-sidebar-terminal], .xterm`，确保即使焦点停留在 `.xterm` 外层容器而非 `textarea` 时，文件树 `Ctrl+C` 与 `paste` 监听也不会误拦截终端卡片；保留内部行标识 `sidebar-file-tools` 与导出路径 `./sidebar-file-tools`，仅同步更新双语标题（中文「侧栏能力增强」、英文 `Sidebar tools`）、描述与现行文档。
- **Rationale**: 兼容既有用户 profile 中对 `sidebar-file-tools` 的启停记录，避免升级后行状态重置。
