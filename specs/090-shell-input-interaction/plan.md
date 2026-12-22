# Implementation Plan: 右侧栏 Shell 卡片输入与选区交互增强

**Branch**: `feat/090-shell-input-interaction` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/090-shell-input-interaction/spec.md`

**Status**: Approved

## Summary

在 `sidebar-file-tools`（「侧栏能力增强」/ `Sidebar tools`）功能行中扩展右侧栏 Shell 卡片（`[data-sidebar-terminal]` 内 `.xterm`）的输入与选区交互：抽取纯函数模块 [terminal-input-model.ts](../../src/client/sidebar-file-tools/terminal-input-model.ts) 负责提示符边界检测、Unicode 列宽与字符偏移映射、鼠标选区可编辑性判定与删除序列规划、多行/折行 `↑`/`↓` 边界切换规划及命令差分撤销/重做栈；[terminal-shortcuts.ts](../../src/client/sidebar-file-tools/terminal-shortcuts.ts) 负责读取 `DomRenderer` 实时快照、识别活动提示符与运行态、拦截目标按键并通过合成 `KeyboardEvent`/`InputEvent`/`ClipboardEvent` 有序写入 PTY，同时在退格到达提示符起点时阻断越界删除以修复粘贴（含中文多字节）后 `$ ` 被删缺陷。

## Technical Context

**Language/Version**: TypeScript (ESM, Node.js >= 24.9.0, strict mode)

**Primary Dependencies**: 无新增依赖；沿用 `@deepseek-ai/cordis` 与宿主 `@xterm/xterm` 6.0.0 `DomRenderer` DOM 契约

**Storage**: N/A（按 `.xterm` DOM 实例 `WeakMap` 维护内存编辑状态，卸载自动释放）

**Testing**: `vitest`（`pnpm test:code` 纯函数边界单测 + `pnpm test:dist` 产物/进包校验）与 Playwright 四重隔离实机测试（`real-device-test`）

**Target Platform**: DSH Web（Chrome/Chromium）与 DSH Desktop（Electron），跨 Windows / Linux / macOS

**Project Type**: DSH 插件包（后端 Cordis 插件 + 客户端按需加载分包）

**Performance Goals**: 按键拦截仅在命中目标快捷键且位于 `[data-sidebar-terminal]` 内时读取视口可见行（通常 10–40 行），非终端区域零分配早退，无后台轮询或全局高频监听

**Constraints**: 不修改宿主源码与用户 shell 配置；遵循宪章原则 II 纯函数单测与四重隔离实机验证；遵循原则 III 单源文档同步；遵循原则 V 公开引用

**Scale/Scope**: 新增 1 个纯逻辑模块 `src/client/sidebar-file-tools/terminal-input-model.ts`，更新 `src/client/sidebar-file-tools/terminal-shortcuts.ts` 与 `tests/client-terminal-shortcuts.test.ts`，同步 `README.md`、`rows/sidebar-file-tools/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md` 与 `CHANGELOG.md`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 是否新增或变动 `@deepseek-ai/*` 依赖版本 | PASS | 无依赖变更，保持全部 `0.3.0-rc.2` 锁定一致 |
| II. 测试原则 - 范围 | 代码变更同步测试，不测静态文案/README/CSS 字面值 | PASS | `tests/client-terminal-shortcuts.test.ts` 仅测纯逻辑函数输入输出与边界 |
| II. 测试原则 - 单元测试 | 纯 Node 环境测试纯逻辑函数，覆盖空值、非法输入、极值、冲突与错误分支 | PASS | 见下方「纯函数边界测试清单」 |
| II. 测试原则 - 确定性 | 脱离宿主机环境确定性运行，清理临时状态 | PASS | `terminal-input-model.ts` 与判定函数无全局副作用或真实延时依赖 |
| II. 测试原则 - 实机验证 | 涉及前端交互，执行四重隔离实机测试 | PASS | 见下方「隔离实机验证场景清单」与 [quickstart.md](./quickstart.md) |
| II. 测试原则 - 发布回归 | `package-pack` 与全量产物新鲜度校验通过 | PASS | 纳入 `pnpm format && pnpm run full-check` |
| III. 文档结构 | 同步 `README.md`、`rows/` 元数据、`docs/`、`CHANGELOG.md` 与文件/函数注释 | PASS | 纳入实施任务清单，保持单源维护 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | PASS | 纳入收尾阶段强制任务 |
| V. 公开引用 | 跟踪文件无本机绝对路径或私有链接 | PASS | 仅使用仓库内相对路径 |
| VI. 前端 UI 风格 | 不新增自绘视觉控件 | PASS | 沿用宿主终端卡片视觉呈现 |
| VII. 脚本输出克制 | 涉及脚本时满足非 TTY 克制输出 | PASS | 不修改仓库脚本 |

### 纯函数边界测试清单（`tests/client-terminal-shortcuts.test.ts`）

1. Unicode 显示宽度与偏移映射（`charDisplayWidth`、`stringDisplayWidth`、`displayColToCharIndex`、`charIndexToDisplayCol`）：
   - 覆盖 ASCII、中文/全角宽字符（width=2）、零宽组合符（width=0）、代理对 Emoji、越界列号与空串。
2. 提示符前缀识别与活动命令区域解析（`matchShellPromptPrefix`、`detectTerminalPrompt`）：
   - 覆盖 Git Bash（`$ `、`bash-5.2$ `、`user@host:~/dir$ `）、PowerShell（`PS D:\path> `、`>> `）、`cmd.exe`（`D:\path>`）、`# `/`% `/`❯ `、锁定提示符与含 `$` 变量命令（如 `$ echo $PATH`）、次级续行 `> ` 不误判、光标隐藏/等待新提示符返回 `undefined`。
3. 选区可编辑性判定与删除序列规划（`validateEditableSelection`、`planSelectionDeleteSequence`）：
   - 覆盖单行选区、多行/折行选区、选区包含宽字符、光标在选区前/中/后、选区超出末字符裁剪、选中提示符 `$ ` 或历史输出判定为不可编辑仅清选区、空选区返回无动作。
4. 多行上下移动规划（`planLineNavigation`）：
   - 覆盖多行软折行与含 `\n` 多行命令内 `ArrowUp`/`ArrowDown` 计算正确左/右移步数与粘性列号、`commandStartRow` 按 `↑` 放行、`commandEndRow` 按 `↓` 放行、单行命令放行、PowerShell `>> ` 多行放行、TUI/隐藏光标放行。
5. 退格提示符边界保护与命令行键入拦截（`decideTerminalKeyAction`）：
   - 覆盖 `(startRow, promptEndCol)` 按 `Backspace` 阻断、`cursorCol > promptEndCol` 放行、选区状态 `Backspace`/`Delete`/可打印字符替换/不可编辑选区仅清选区、IME 组合态放行、只读态放行、既有 `Ctrl+C`/`Ctrl+V` 回归。
6. 撤销/重做栈与文本差分序列规划（`TerminalUndoStack`、`planTextDiffSequence`）：
   - 覆盖初始基准、连续键入合并与空白/超时分段、粘贴与选区删除独立原子快照、连续 `undo` 到顶、多步 `undo` 后 `redo`、新编辑清空 `redo` 栈、跨多行文本替换生成带括号粘贴标记的插入段。

### 隔离实机验证场景清单（四重隔离 DSH `0.3.0-rc.2`）

1. 选中当前命令文本直接删除与替换：Git Bash 中鼠标选中命令片段后分别按 `Backspace`、`Delete`、直接键入字符及 `Ctrl+V` 粘贴，仅目标片段被删除或替换，选区清除；选中历史输出或 `$ ` 提示符按 `Backspace` 时仅清选区且命令行不变。
2. 多行/折行命令上下键切换：输入超长自动折行命令与粘贴 3 行命令，光标位于中间行时按 `↑`/`↓` 先行内上下移动，到达首行再按 `↑` 才切上一条历史命令，到达末行再按 `↓` 才切下一条历史命令。
3. `Ctrl+Z` 撤销与 `Ctrl+Y`/`Ctrl+Shift+Z` 重做：在提示符编辑、粘贴与选区删除后按 `Ctrl+Z` 逐步原子撤回并支持重做；运行阻塞进程（如 `sleep`）时按 `Ctrl+Z` 放行原生中断/挂起。
4. 粘贴后 `$ ` 提示符保护（`I-001`）：在 Git Bash 中按 `Ctrl+V` 粘贴英文命令与中文命令（如 `echo 你好`），连续长按/连按 `Backspace` 清空后 `$ ` 提示符完整保留且可继续正常输入执行命令。
5. 既有 `Ctrl+C`/`Ctrl+V`、只读/退出态、非终端区域隔离、停用功能行恢复原生行为及全程控制台零报错。

## Project Structure

### Documentation (this feature)

```text
specs/090-shell-input-interaction/
├── spec.md              # 规格文档
├── research.md          # Phase 0 宿主调研与技术决策
├── issues.md            # 中途反馈缺陷记录（I-001）
├── data-model.md        # 终端交互状态与实体模型
├── quickstart.md        # 本地单测与四重隔离实机验证步骤
├── plan.md              # 本实现计划
└── tasks.md             # 实施任务清单（由 /speckit-tasks 生成）
```

### Source Code (repository root)

```text
src/
└── client/
    └── sidebar-file-tools/
        ├── terminal-input-model.ts      # 新增：提示符边界、列宽映射、选区删除、换行与撤销栈纯逻辑
        └── terminal-shortcuts.ts        # 更新：DomRenderer 快照读取、捕获拦截、合成事件派发与状态管理

tests/
└── client-terminal-shortcuts.test.ts    # 更新：覆盖新增纯函数与边界分支

rows/
└── sidebar-file-tools/
    └── locale/
        ├── zh.json                      # 补充 Shell 卡片选区删除、上下换行与 Ctrl+Z 撤销描述
        └── en.json                      # 补充对应英文描述

README.md                                # 更新 Shell 卡片交互特性说明
docs/
├── how-it-works.md                      # 更新 Shell 卡片快捷键与输入模型机制说明
├── development.md                       # 更新测试文件说明
└── known-risks.md                       # 补充 DomRenderer / 提示符识别边界风险
CHANGELOG.md                             # 记录本次变更条目
```

**Structure Decision**: 沿用 `sidebar-file-tools` 功能行按需客户端分包，将无 DOM 依赖的纯逻辑拆分到 `terminal-input-model.ts` 以便 Node 单测全覆盖，将 DOM 快照与捕获控制器保留在 `terminal-shortcuts.ts`，不新增功能行或 `tsdown.config.ts` 分包条目。

## Complexity Tracking

无宪章偏离项。
