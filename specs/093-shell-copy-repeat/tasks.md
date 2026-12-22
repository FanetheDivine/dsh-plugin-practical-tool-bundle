---
description: "右侧栏 Shell 卡片复制保留选区与粘贴/撤销连按实施任务清单"
---

# Tasks: 右侧栏 Shell 卡片复制保留选区与粘贴/撤销连按

**Input**: Design documents from `specs/093-shell-copy-repeat/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事（P1 → P1）、文档同步与终验门禁分阶段组织；每个实施阶段结束后形成独立 commit，包含本阶段产出与对应 `[X]` 勾选。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 不同文件且无未完成前置依赖，可并行执行
- **[Story]**: 对应用户故事 `[US1]`、`[US2]`

---

## Phase 1: Setup

**Purpose**: 确认工作树与现有 Shell 快捷键测试基线。

- [X] T001 在 worktree 中安装依赖并运行 `pnpm test:code -- tests/client-terminal-shortcuts.test.ts` 记录基线，涉及文件 `tests/client-terminal-shortcuts.test.ts`

---

## Phase 2: User Story 1 - 复制终端选区后保留选中状态 (Priority: P1) 🎯 MVP

**Goal**: 复制快捷键写入剪贴板后保留终端选区，后续编辑继续沿用既有选区删除/替换规则。

**Independent Test**: 纯函数单测断言复制决策不携带清除选区语义；隔离实机中复制后选区高亮保留且可重复复制。

### Tests for User Story 1

- [X] T002 [US1] 更新 `tests/client-terminal-shortcuts.test.ts` 中 `decideTerminalClipboardShortcut` 的复制决策断言（Windows/Linux `Ctrl+C`、`Ctrl+Shift+C`、只读终端与 macOS `Cmd+C` 返回 `{ kind: 'copy' }`，不含清除选区字段），覆盖 `Clipboard Shortcut Decision.kind`

### Implementation for User Story 1

- [X] T003 [US1] 从 `TerminalShortcutDecision` 复制分支移除 `clearSelection` 字段并更新 `decideTerminalClipboardShortcut` 复制返回值，在 `copyTerminalSelection` 中去除 `clearXtermSelection` 调用，覆盖 `Clipboard Shortcut Decision.kind` in `src/client/sidebar-file-tools/terminal-shortcuts.ts`

**Checkpoint**: US1 复制决策与保留选区单测通过。

---

## Phase 3: User Story 2 - 粘贴与撤销支持连续按键 (Priority: P1)

**Goal**: 粘贴与撤销/重做在 `repeat` 按键下每次生效，连续撤销基于预期命令快照顺序推进并在新编辑时失效。

**Independent Test**: 纯函数单测覆盖粘贴重复决策、`TerminalUndoDispatcher` 连续推进与失效；隔离实机中连按粘贴与撤销按次数生效。

### Tests for User Story 2

- [ ] T004 [US2] 更新并新增 `tests/client-terminal-shortcuts.test.ts` 用例：粘贴快捷键 `repeat: true` 在可写态返回 `{ kind: 'paste', allowNativePaste: true }`（Windows/Linux `Ctrl+V`/`Ctrl+Shift+V` 与 macOS `Cmd+V`），只读态仍抑制；`TerminalUndoDispatcher.plan` 在 DOM 未回显时连续撤销/重做使用 `expected` 生成顺序目标，DOM 回显一致时清除 `expected`，`invalidate` 后基于新 DOM 快照继续，覆盖 `Terminal Undo Dispatcher.expected`、`Clipboard Shortcut Decision.kind` 与 `Terminal Runtime State.undoDispatcher`

### Implementation for User Story 2

- [ ] T005 [US2] 从 `decideTerminalClipboardShortcut` 粘贴分支移除 `repeat` 抑制（Windows/Linux 与 macOS），保留 `Ctrl+C` 与 `Cmd+C` 的重复抑制，覆盖 `Clipboard Shortcut Decision.kind` in `src/client/sidebar-file-tools/terminal-shortcuts.ts`
- [ ] T006 [US2] 在 `src/client/sidebar-file-tools/terminal-input-model.ts` 新增并导出纯逻辑类 `TerminalUndoDispatcher`（`expected` 状态、`plan` 返回 `{ current, target }` 并更新 `expected`、`invalidate` 清空），覆盖 `Terminal Undo Dispatcher.expected`
- [ ] T007 [US2] 在 `src/client/sidebar-file-tools/terminal-shortcuts.ts` 的 `TerminalRuntimeState` 加入 `undoDispatcher`，撤销/重做分支移除 `event.repeat` 提前返回并改用 `plan` 的 `current`/`target` 执行 `planTextDiffSequence`，在新编辑、粘贴、方向键、鼠标点击、提交、`Ctrl+C` 中断与历史切换时调用 `invalidate`，覆盖 `Terminal Runtime State.undoDispatcher` 与 `Terminal Undo Dispatcher.expected`
- [ ] T008 [US2] 在 `src/client/sidebar-file-tools/terminal-shortcuts.ts` 中保持每次粘贴按键独立调度 `schedulePasteCompletion` 与 `Paste Completion Plan` 完成步骤，确认连续粘贴路径同步清理 `undoDispatcher`，覆盖 `Paste Completion Plan` 与 `Terminal Undo Dispatcher.expected`

**Checkpoint**: US1、US2 纯逻辑单测全部通过。

---

## Phase 4: 文档、元数据与终验门禁

**Purpose**: 同步用户文档、功能行双语元数据与机制说明，执行质量门禁。

- [ ] T009 [P] 更新 Shell 卡片功能说明为复制保留选区、粘贴与撤销支持连按 in `README.md`
- [ ] T010 [P] 更新功能行双语描述为复制保留选区、粘贴与撤销连按 in `rows/sidebar-file-tools/locale/zh.json` and `rows/sidebar-file-tools/locale/en.json`
- [ ] T011 [P] 更新 Shell 卡片快捷键机制说明，记录复制不清选区、粘贴与撤销 `repeat` 放行及 `TerminalUndoDispatcher` 预期快照推进 in `docs/how-it-works.md`
- [ ] T012 运行 `pnpm format && pnpm run full-check` 并修复失败项，涉及文件 `package.json`

**Checkpoint**: 全量质量门禁退出码 0；实机验证按 `specs/093-shell-copy-repeat/quickstart.md` 执行。
