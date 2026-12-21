# Implementation Plan: 侧栏 Shell 卡片 Ctrl+C/V 快捷键增强与功能行更名

**Branch**: `feat/086-shell-card-shortcuts` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/086-shell-card-shortcuts/spec.md`

**Status**: Waived

## Open Decisions

无未决问题。技术方案已通过本地宿主源码核查收敛，详见 [research.md](./research.md)。

## Clarifications

### Session 2026-12-21

- [User Authorization] 用户明确指令「自行推进 合并pr 发布版本」，授权跳过计划阶段人工停顿并完整推进实施、隔离实机验证、PR 合并与版本发布。
- [Exploration] 通过检查 DSH `0.3.0-rc.2` 的 `@deepseek-ai/dsh-client-ui-sidebar-terminal` 与内置 `@xterm/xterm` 6.x 产物，确认 `.xterm-helper-textarea.readOnly` 实时映射 `disableStdin`、`bubbles: false` 的 `copy` 事件可无副作用读取 `selectionText`、非冒泡 `mousedown` + `mouseup` 可无副作用清除选区、`stopPropagation()` 配合一次性原生 `paste` 观测及 `clipboard.readText()` 回退可实现零权限弹窗且兼容 `Ctrl+Shift+V` 的单次粘贴。

## Review Record

- 2026-12-21 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖 `@xterm/xterm` 6.x 的 DOM 事件契约（`.xterm` `copy`/`mousedown`、`.xterm-helper-textarea` `paste`/`readOnly`），若未来 DSH 升级终端渲染器需随宿主升级回归实机验证；本次将通过四重隔离实机测试完整验证全部交互与边界

## Summary

在 `sidebar-file-tools` 功能行内新增 `src/client/sidebar-file-tools/terminal-shortcuts.ts`，在文档捕获阶段针对右侧栏 Shell 卡片（`[data-sidebar-terminal]` 内的 `.xterm`）提供桌面终端直觉的剪贴板快捷键增强：Windows/Linux 下 `Ctrl+C` 有选区复制并清选区、无选区放行中断，`Ctrl+V` 优先借浏览器原生 `paste` 单次粘贴并在未触发时回退剪贴板 API，同时兼容 `Ctrl+Shift+C`/`Ctrl+Shift+V`；macOS 下 `Cmd+C`/`Cmd+V` 负责复制粘贴并保持 `Ctrl+C` 中断。同步将功能行展示名更名为「侧栏能力增强」/ `Sidebar tools`，更新所有文档与元数据，并补齐纯逻辑单元测试与四重隔离实机端到端验证。

## Technical Context

**Language/Version**: TypeScript (ESM, Node.js >= 24.9.0, strict mode)

**Primary Dependencies**: `@deepseek-ai/cordis`, `@deepseek-ai/dsh-client-*` (`0.3.0-rc.2`), React 19（不新增任何第三方或宿主依赖）

**Storage**: N/A（无持久化存储）

**Testing**: `vitest`（`pnpm test:code` 纯函数边界单测 + `pnpm test:dist` 产物/进包校验）与 Playwright 隔离实机测试（`real-device-test`）

**Target Platform**: DSH Web（Chrome/Chromium）与 DSH Desktop（Electron），跨 Windows / Linux / macOS

**Project Type**: DSH 插件包（后端 Cordis 插件 + 客户端按需加载分包）

**Performance Goals**: 单一文档捕获阶段 `keydown` 监听，非终端目标零分配早退（< 0.1ms），不新增 `MutationObserver` 或轮询定时器

**Constraints**: 不修改宿主源码；遵循宪章原则 II 零假 DOM 单测与四重隔离实机验证；遵循宪章原则 III 单源文档同步与注释规范；遵循宪章原则 V 禁止本机绝对路径

**Scale/Scope**: 新增 1 个前端模块与 1 个单元测试文件，小幅修改现有入口与文件树目标判断，同步更新 2 个行元数据文件与 5 处现行文档/注释

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 是否新增或变动 `@deepseek-ai/*` 依赖版本 | PASS | 无依赖变更，保持全部 `0.3.0-rc.2` 锁定一致 |
| II. 测试原则 - 范围 | 代码变更同步测试，不测静态文案/README/CSS 字面值 | PASS | 新增 `tests/client-terminal-shortcuts.test.ts` 仅测纯函数 I/O 与边界；`package-pack` 负责产物与元数据校验 |
| II. 测试原则 - 单元测试 | 纯 Node 环境下测试纯逻辑函数，覆盖空值/非法输入/极值/冲突/重复调用/错误分支，禁止假 DOM 与自指断言 | PASS | 见下方「纯函数边界测试清单」 |
| II. 测试原则 - 确定性 | 脱离宿主机环境确定性运行，清理临时状态 | PASS | 判定函数与平台识别函数均为纯函数，零外部副作用 |
| II. 测试原则 - 实机验证 | 涉及前端 UI 与用户交互，必须执行四重隔离实机测试 | PASS | 见下方「隔离实机验证场景清单」与 [quickstart.md](./quickstart.md) |
| II. 测试原则 - 发布回归 | `package-pack` 与全量产物新鲜度校验通过 | PASS | 纳入 `pnpm format && pnpm run full-check` 终验 |
| III. 文档结构 | 同步更新 `README.md`、`rows/` 元数据、`AGENTS.md`、`docs/`、`CHANGELOG.md` 与文件/函数注释 | PASS | 全部归属文档纳入实施任务，单源维护无复述 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | PASS | 纳入收尾阶段强制任务 |
| V. 公开引用 | 跟踪文件无本机绝对路径或私有链接 | PASS | 全文与规格仅使用仓库内相对路径 |
| VI. 前端 UI 风格 | 不新增自绘视觉控件，沿用宿主终端原生渲染与选区样式 | PASS | 纯快捷键交互增强，零 UI 侵入 |
| VII. 脚本输出克制 | 涉及脚本时满足非 TTY 克制输出 | PASS | 不修改仓库脚本；实机验证复用既有脚本 |

### 纯函数边界测试清单（`tests/client-terminal-shortcuts.test.ts`）

1. `detectTerminalPlatform(platformText, userAgent)`:
   - 覆盖 `MacIntel`、`Macintosh`、`Darwin`、`iPhone`/`iPad`、`Win32`、`Linux x86_64`、空字符串与 `undefined` 回退。
2. `normalizeShortcutKey(code, key)`:
   - 覆盖物理键码 `KeyC`/`KeyV` 优先、CapsLock 大写 `'C'`/`'V'`、俄文/非拉丁布局下 `code: 'KeyC'` + 非 ASCII `key`、`code` 为空时按 `key` 回退、以及非法/空输入返回 `null`。
3. `decideTerminalClipboardShortcut(input)`:
   - Windows/Linux `Ctrl+C`：有选区返回 `copy(clearSelection: true)`；无选区且未处于复制按住态返回 `passthrough`；无选区但 `copyHoldActive: true` 且 `repeat: true` 返回 `suppress`；有选区且 `repeat: true` 返回 `suppress`。
   - Windows/Linux `Ctrl+Shift+C`：有选区返回 `copy`；无选区返回 `suppress`（不发送 `^C`）；`repeat: true` 返回 `suppress`。
   - Windows/Linux `Ctrl+V` 与 `Ctrl+Shift+V`：可写返回 `paste(allowNativePaste: true)`；只读返回 `suppress`；`repeat: true` 返回 `suppress`。
   - macOS：`Cmd+C` 有选区返回 `copy`、无选区返回 `suppress`；`Cmd+V` 可写返回 `paste`、只读返回 `suppress`；`Ctrl+C` 无论有无选区均返回 `passthrough`；`Ctrl+V` 与 `Cmd+Shift+C/V` 返回 `passthrough`（不误抢占）。
   - 通用边界：`isComposing: true` 放行；`altGraph: true` 放行；附加 `altKey: true`（如 `Ctrl+Alt+C`/`Ctrl+Alt+V`）放行；`Ctrl+Meta+C/V` 放行；非 C/V 按键（如 `Ctrl+Z`、`Ctrl+A`）一律返回 `passthrough`。
4. `resolveClearSelectionMouseModifiers(platform, mouseEventsActive)`:
   - 覆盖普通模式（`mouseEventsActive: false`）不带修饰键、鼠标上报模式下 Windows/Linux 带 `shiftKey: true`、macOS 带 `altKey: true`。

### 隔离实机验证场景清单（四重隔离 DSH `0.3.0-rc.2`）

1. 插件管理页中文展示「侧栏能力增强」、英文展示 `Sidebar tools`，描述准确。
2. 终端卡片有选区按 `Ctrl+C`：系统剪贴板写入准确、选区立即清除、前台进程不被中断。
3. 终端卡片无选区按 `Ctrl+C`：前台阻塞进程收到中断并回到提示符。
4. 终端卡片可写态按 `Ctrl+V` 与 `Ctrl+Shift+V`：单行与多行文本单次准确粘贴，无 `^V` 字符，无双次粘贴。
5. 终端退出后（只读态）选区按 `Ctrl+C` 仍可复制，按 `Ctrl+V` 不写入且零报错；非终端区域（对话输入、文件树）不受影响。
6. 禁用「侧栏能力增强」功能行后终端卡片恢复宿主原生行为；全流程 `console.error` 与 `pageerror` 为 0。

## Project Structure

### Documentation (this feature)

```text
specs/086-shell-card-shortcuts/
├── spec.md              # 规格文档（Approved）
├── checklists/
│   └── requirements.md  # 需求质量检查清单
├── plan.md              # 本实现计划（Waived）
├── research.md          # Phase 0 宿主机制研究
├── data-model.md        # Phase 1 实体与状态转换
├── quickstart.md        # Phase 1 本地与隔离实机验证指南
└── tasks.md             # Phase 2 任务清单（由 /speckit-tasks 生成）
```

### Source Code (repository root)

```text
src/
├── rows.ts                                          # 更新功能行注释中的名称
└── client/
    ├── locales.ts                                   # 更新顶部注释中的功能行名称
    └── sidebar-file-tools/
        ├── index.tsx                                # 装配 installTerminalShortcuts 并随行热装卸
        ├── file-shortcuts.ts                        # isTextEditingTarget 显式排除终端卡片容器
        └── terminal-shortcuts.ts                    # 新增：Shell 卡片 Ctrl+C/V 纯逻辑判定与 DOM 控制器

rows/
└── sidebar-file-tools/
    └── locale/
        ├── zh.json                                  # 标题改为「侧栏能力增强」并补充 Shell 卡片说明
        └── en.json                                  # 标题改为 Sidebar tools 并补充 Shell 卡片说明

tests/
└── client-terminal-shortcuts.test.ts                # 新增：纯函数边界与状态判定单元测试

cordis.patch.yml                                     # 注释同步更新功能行名称与能力摘要
README.md                                            # 章节更名「侧栏能力增强」并补充 Shell 卡片说明
AGENTS.md                                            # 项目功能行清单同步更名
docs/
├── how-it-works.md                                  # 章节更名并补充 terminal-shortcuts.ts 机制说明
└── development.md                                   # 更新测试文件地图与名称
CHANGELOG.md                                         # 新增本次变更条目
```

**Structure Decision**: 沿用既有 `sidebar-file-tools` 功能行按需客户端分包架构（不新增新功能行或独立分包），将 Shell 卡片快捷键纯逻辑判定与轻量 DOM 事件桥接收敛到独立模块 `src/client/sidebar-file-tools/terminal-shortcuts.ts`，挂载于 `src/client/sidebar-file-tools/index.tsx` 的 `ctx.effect` 生命周期中。

## Complexity Tracking

无宪章偏离项。
