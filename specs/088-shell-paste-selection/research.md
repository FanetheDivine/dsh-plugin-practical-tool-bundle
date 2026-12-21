# Research: 侧栏 Shell 卡片粘贴后清除内容选中态

## Repository Findings

- `src/client/sidebar-file-tools/terminal-shortcuts.ts` 在文档捕获阶段拦截右侧栏 Shell 卡片（`[data-sidebar-terminal]` 内 `.xterm`）的 `Ctrl+C`/`Ctrl+V`（macOS `Cmd+C`/`Cmd+V`）；粘贴分支停止 `keydown` 传播、聚焦 `.xterm-helper-textarea`，以浏览器原生 `paste` 优先并在同轮宏任务未观测到原生 `paste` 时读取 `navigator.clipboard.readText()` 派发合成 `paste`。
- `tests/client-terminal-shortcuts.test.ts` 覆盖终端快捷键纯函数判定与选区清除修饰键，遵循宪章原则 II 的纯函数单测约束。
- `docs/how-it-works.md` 的「侧栏能力增强」小节记录 Shell 卡片快捷键机制，机制变化需同步更新。
- DSH `0.3.0-rc.2` 的右侧栏终端在 `[data-sidebar-terminal]` 内挂载 `@xterm/xterm` 6.x；`xterm` 在 `.xterm-helper-textarea` 上监听 `paste`，调用 `e.stopPropagation()`，按 `decPrivateModes.bracketedPasteMode` 决定是否用 `ESC[200~` / `ESC[201~` 包裹文本后触发 `onData`，并把输入框值清空。
- `@xterm/xterm` 在粘贴模式开启时，对空文本的 `paste` 事件只触发空的括号粘贴帧；模式关闭时触发空数据 `onData`，DSH 的终端模型 `write('')` 直接忽略。因此完成一次粘贴后补发空 `paste` 可仅在启用括号粘贴的终端产生协议帧。
- Git Bash（readline 5.1+）默认启用 `enable-bracketed-paste` 与 `enable-active-region`，括号粘贴插入的文本以反显活动选区显示，直到后续按键移动光标才清除；`cmd.exe` 与 Windows PowerShell 5.1 未启用括号粘贴，不出现该高亮。
- 在隔离实机 DSH `0.3.0-rc.2` 中验证：原生 `paste` 后 `.xterm-helper-textarea` 残留剪贴板文本；向输入框派发空 `ClipboardEvent('paste')` 后，Git Bash 单行与多行粘贴的活动选区高亮立即清除，多行文本仍作为当前命令缓冲区内容保留且不执行；`cmd.exe` 无额外可见输出且输入框清空。

## Technical Decisions

### Decision 1: 粘贴完成后通过空 `paste` 事件清除 readline 活动选区

- **Decision**: 保留浏览器原生 `paste` 优先与剪贴板回退逻辑；粘贴完成后向 `.xterm-helper-textarea` 派发一次空 `ClipboardEvent('paste')`，由 xterm 按当前括号粘贴模式决定是否发送空括号粘贴帧。
- **Rationale**: xterm 在括号粘贴模式开启时对空文本只发送 `ESC[200~` 与 `ESC[201~`，readline 处理空括号粘贴后把选区起点与光标合并，清除活动选区高亮且保留已插入文本；模式关闭时 xterm 触发空 `onData`，DSH 终端模型忽略空数据，不产生额外字节。该方案无需访问宿主终端实例或修改用户 shell 配置。
- **Alternatives considered**: 全局禁用括号粘贴会破坏多行粘贴的单次插入语义；向终端补发 `Ctrl+E` 等按键在 vim 等前台程序中可能修改缓冲区；访问宿主 `webTerminals` 或 React Fiber 获取 xterm 实例并修改选项会增加宿主内部耦合与一次性视图创建风险。

### Decision 2: 用可信 `paste` 事件观测原生粘贴并以纯函数规划完成步骤

- **Decision**: 一次性 `paste` 观测器仅在 `event.isTrusted === true` 时记录原生粘贴已发生；同轮宏任务定时器读取状态后调用纯函数 `planTerminalPasteCompletion` 生成 `paste-clipboard` 与 `clear-selection-highlight` 步骤并顺序执行。
- **Rationale**: 浏览器原生粘贴事件与插件派发的合成事件可由 `isTrusted` 区分，避免合成空粘贴再次触发起始观测或回退；纯函数承载全部条件判断，可在纯 Node 环境单测覆盖，符合宪章原则 II。空粘贴事件同时清空 xterm 原生粘贴后残留在隐藏输入框中的文本，避免后续输入异常。
- **Alternatives considered**: 在事件处理器内散落条件分支难以单测；默认派发空粘贴虽然对当前场景有效，但无法在测试中证明目标不可用、剪贴板为空与原生粘贴已发生等分支不会重复写入。

### Decision 3: 保持现有快捷键范围与文档单源同步

- **Decision**: 仅修改 `terminal-shortcuts.ts` 的粘贴完成流程与对应纯函数测试，同步更新 `docs/how-it-works.md`、`docs/known-risks.md`、`README.md`、功能行双语描述与 `CHANGELOG.md`。
- **Rationale**: 复制与中断逻辑已满足既有规格；把改动收敛在粘贴完成后处理可避免回归。文档按宪章原则 III 归属同步，用户可见行为变化同步 README 与行元数据。
- **Alternatives considered**: 顺带改动 `Ctrl+A`/`Ctrl+Z` 或 xterm 选区清理机制超出本次缺陷范围。
