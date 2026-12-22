---

description: "右侧栏 Shell 卡片输入与选区交互增强实施任务清单"
---

# Tasks: 右侧栏 Shell 卡片输入与选区交互增强

**Input**: Design documents from `specs/090-shell-input-interaction/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 任务按基础模型、用户故事（P1 → P2 → P3）、文档同步与终验门禁分阶段组织；每个实施阶段结束后形成独立 commit，包含本阶段产出与对应 `[X]` 勾选。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 不同文件且无未完成前置依赖，可并行执行
- **[Story]**: 对应用户故事 `[US1]`、`[US2]`、`[US3]`、`[US4]`

---

## Phase 1: Setup & Foundational Pure Screen Model

**Purpose**: 建立共享的纯函数字符列宽映射与 Shell 提示符边界解析模型，作为 US1–US4 的共同基础。

### Tests for Foundational Model

> **NOTE**: 遵循宪章原则 II，先在纯 Node 环境编写边界测试，确认实现前失败。

- [X] T001 编写 Unicode 显示宽度与 Shell 提示符边界解析纯函数单测（覆盖 `TerminalCursorSnapshot.row`、`TerminalCursorSnapshot.col`、`TerminalCursorSnapshot.visible`、`TerminalPromptInfo.startRow`、`TerminalPromptInfo.endRow`、`TerminalPromptInfo.promptEndCol`、`TerminalPromptInfo.shellKind`、宽字符/零宽组合符、Git Bash/PowerShell/`cmd.exe`/POSIX 提示符、含 `$` 变量命令、次级 `> ` 排除与运行态/隐藏光标 `undefined`） in `tests/client-terminal-shortcuts.test.ts`

### Implementation for Foundational Model

- [X] T002 实现 Unicode 显示宽度与提示符边界解析纯函数（`charDisplayWidth`、`stringDisplayWidth`、`displayColToCharIndex`、`charIndexToDisplayCol`、`sliceByDisplayCols`、`matchShellPromptPrefix`、`detectTerminalPrompt`、`extractCommandTextAndCursor`），严格约束 `data-model.md` 中 `TerminalPromptInfo.promptEndCol`（`>= 1`）与 `TerminalCursorSnapshot.visible` 语义 in `src/client/sidebar-file-tools/terminal-input-model.ts`

**Checkpoint**: 基础列宽与提示符模型单测全通，`pnpm run check` 通过。

---

## Phase 2: User Story 4 - 粘贴后保护命令行提示符不被退格删除 (Priority: P1)

**Goal**: 保护可写、非全屏命令行下提示符边界（`promptEndCol`），防止粘贴英文或中文等多字节 UTF-8 文本后连续退格误删 `$ ` 等提示符。

**Independent Test**: 纯函数单测覆盖边界阻断与放行；隔离实机 DSH Git Bash 粘贴英文与中文后连按 `Backspace`，`$ ` 完整保留。

### Tests for User Story 4

- [X] T003 [US4] 编写退格提示符边界保护纯函数单测（覆盖 `TerminalPromptInfo.startRow`、`TerminalPromptInfo.promptEndCol` 边界阻断、`cursorCol > promptEndCol` 放行、跨行退格与只读/无提示符放行） in `tests/client-terminal-shortcuts.test.ts`

### Implementation for User Story 4

- [X] T004 [US4] 在纯函数决策与 `terminal-shortcuts.ts` 捕获阶段 `onKeyDown` 中实现提示符起点边界退格保护（`decideBackspaceGuard` + `readTerminalDomSnapshot` 读取 `DomRenderer` 行文本与光标坐标） in `src/client/sidebar-file-tools/terminal-input-model.ts` and `src/client/sidebar-file-tools/terminal-shortcuts.ts`

**Checkpoint**: US4 纯函数单测与 `pnpm run check` 通过。

---

## Phase 3: User Story 1 - 选中命令行文本后直接删除与替换 (Priority: P1) 🎯 MVP

**Goal**: 鼠标选中当前可编辑命令中的文本后，支持 `Backspace`/`Delete` 直接删除，以及键入可打印字符或 `Ctrl+V`/`Cmd+V` 粘贴时先删除选区再插入新内容；选区命中历史输出或提示符时仅清除选区不误删。

**Independent Test**: 纯函数单测覆盖可编辑选区校验与删除序列规划全部分支；隔离实机验证选中删除、键入替换、粘贴替换与不可编辑选区保护。

### Tests for User Story 1

- [ ] T005 [US1] 编写选区可编辑性校验与删除序列规划纯函数单测（覆盖 `TerminalSelectionRange.startRow`、`TerminalSelectionRange.startCol`、`TerminalSelectionRange.endRow`、`TerminalSelectionRange.endCol`、`TerminalTextStep` 输出、单行/多行/宽字符选区、光标位于选区前/中/后、提示符与历史输出越界拒绝） in `tests/client-terminal-shortcuts.test.ts`

### Implementation for User Story 1

- [ ] T006 [US1] 实现 `validateEditableSelection`、`planSelectionDeleteSequence` 与 `decideSelectionKeyInteraction` 纯函数（按 `data-model.md` 的 `TerminalSelectionRange` 与 `TerminalTextStep` 约束生成左右移动与退格步骤） in `src/client/sidebar-file-tools/terminal-input-model.ts`
- [ ] T007 [US1] 在 `terminal-shortcuts.ts` 中扩展 `.xterm-selection` 几何读取、重入守卫与合成 `KeyboardEvent`/`InputEvent` 派发器，接入选中文本的 `Backspace`/`Delete` 删除、可打印字符替换与 `Ctrl+V` 替换流程 in `src/client/sidebar-file-tools/terminal-shortcuts.ts`

**Checkpoint**: US1 纯函数单测全绿，`pnpm run check` 通过，MVP 选区删除与替换可用。

---

## Phase 4: User Story 2 - 多行或折行命令内按上下键先换行、到边界再切换历史命令 (Priority: P2)

**Goal**: 在自动折行或含换行的多行命令内按 `↑`/`↓` 时优先行内上下移动光标（保持粘性列号），到达首行再按 `↑` 或到达末行再按 `↓` 时放行切换历史命令。

**Independent Test**: 纯函数单测覆盖多行换行步数、首末行边界放行、PowerShell `>> ` 放行与单行/TUI 放行；隔离实机验证长折行与 3 行粘贴命令上下键行为。

### Tests for User Story 2

- [ ] T008 [US2] 编写多行上下键行内移动规划纯函数单测（覆盖 `TerminalPromptInfo.startRow`、`TerminalPromptInfo.endRow`、`TerminalTextStep` 步数、软折行与含 `\n` 硬换行、粘性列号钳制、首行按 `↑` 与末行按 `↓` 放行、PowerShell `>> ` 与单行/隐藏光标放行） in `tests/client-terminal-shortcuts.test.ts`

### Implementation for User Story 2

- [ ] T009 [US2] 实现 `planLineNavigation` 纯函数（区分软折行与 `\n` 硬换行并输出 `TerminalTextStep` 左右移动步数） in `src/client/sidebar-file-tools/terminal-input-model.ts`
- [ ] T010 [US2] 在 `terminal-shortcuts.ts` 中按终端实例维护 `preferredNavigationCol` 状态（上下移动保留列号、其他按键或点击清空）并拦截 `ArrowUp`/`ArrowDown` 执行行内移动或放行历史切换 in `src/client/sidebar-file-tools/terminal-shortcuts.ts`

**Checkpoint**: US2 纯函数单测与 `pnpm run check` 通过。

---

## Phase 5: User Story 3 - 命令行 `Ctrl+Z` 撤销与重做 (Priority: P3)

**Goal**: 在可写非全屏命令行空闲编辑态支持 `Ctrl+Z` 撤销与 `Ctrl+Y`/`Ctrl+Shift+Z` 重做（macOS 对应 `Cmd+Z` / `Cmd+Shift+Z`），覆盖键入、退格/删除、粘贴与选区删除，并在提交/中断/切换历史后同步重置基准，前台运行态放行原生 `^Z`。

**Independent Test**: 纯函数单测覆盖 `TerminalUndoStack` 与 `planTextDiffSequence`；隔离实机验证键入/粘贴/选区删除后的撤销重做以及 `sleep` 运行中 `Ctrl+Z` 放行。

### Tests for User Story 3

- [ ] T011 [US3] 编写 `TerminalUndoStack` 与差分序列规划 `planTextDiffSequence` 纯函数单测（覆盖 `TerminalEditSnapshot.text`、`TerminalEditSnapshot.cursorOffset`、`TerminalUndoStack.undoEntries`、`TerminalUndoStack.redoEntries`、上限 100 条裁剪、连续键入合并、粘贴与选区删除原子快照、多行 `\n` 括号粘贴恢复与运行态快捷键放行） in `tests/client-terminal-shortcuts.test.ts`

### Implementation for User Story 3

- [ ] T012 [US3] 实现 `TerminalUndoStack`、`planTextDiffSequence` 与 `decideTerminalUndoShortcut` 纯函数（按 `data-model.md` 字段约束处理快照压栈、差分计算与跨平台快捷键判定） in `src/client/sidebar-file-tools/terminal-input-model.ts`
- [ ] T013 [US3] 在 `terminal-shortcuts.ts` 中维护按 `.xterm` 实例隔离的运行时编辑态（提交/中断后等待新提示符检测、键入/退格/粘贴/选区删除检查点记录、`Ctrl+Z`/`Ctrl+Y`/`Ctrl+Shift+Z` 执行恢复） in `src/client/sidebar-file-tools/terminal-shortcuts.ts`

**Checkpoint**: US1–US4 全部纯函数单测与 `pnpm run check` 通过。

---

## Phase 6: 文档、元数据与变更日志同步

**Purpose**: 按宪章原则 III 同步用户文档、功能行双语元数据、实现机制文档、风险说明与变更日志。

- [ ] T014 [P] 在 Shell 卡片说明中补充选中文本删除/替换、多行上下换行、`Ctrl+Z` 撤销重做与粘贴后提示符保护 in `README.md`
- [ ] T015 [P] 更新功能行双语描述以涵盖 Shell 卡片最新输入与选区交互能力 in `rows/sidebar-file-tools/locale/zh.json` and `rows/sidebar-file-tools/locale/en.json`
- [ ] T016 [P] 更新 Shell 卡片快捷键机制说明，记录 `terminal-input-model.ts`、`DomRenderer` 快照解析、上下换行、撤销栈与提示符保护逻辑 in `docs/how-it-works.md`
- [ ] T017 [P] 更新测试文件地图说明与 `DomRenderer`/提示符识别边界风险记录 in `docs/development.md` and `docs/known-risks.md`
- [ ] T018 [P] 在 `CHANGELOG.md` 新增本次 Shell 卡片交互增强与 `$` 提示符保护修复条目 in `CHANGELOG.md`

**Checkpoint**: 文档、元数据与变更日志单源同步完成。

---

## Phase 7: Polish, Quality Gates & Isolated Real-Device Verification

**Purpose**: 审查测试与宪章合规性，完成全量构建检查，并在四重隔离同版本 DSH 宿主上执行端到端实机验证。

- [ ] T019 审查全部新增源码、注释与单元测试是否符合宪章原则 II（零假 DOM、边界覆盖完整）、原则 III（文件/函数注释与文档同步）与原则 V（无本机绝对路径），并运行 `pnpm format && pnpm run full-check` 验证退出码为 `0`
- [ ] T020 按 `.dsh/skills/real-device-test/SKILL.md` 与 `specs/090-shell-input-interaction/quickstart.md` 执行四重隔离实机验证（场景 A 选区删除与输入/粘贴替换、场景 B 多行与折行上下键换行再切历史、场景 C `Ctrl+Z`/`Ctrl+Y`/`Ctrl+Shift+Z` 撤销重做与阻塞命令放行、场景 D 粘贴英文与中文后 `$ ` 提示符保护、场景 E 基准回归与功能行停用恢复及控制台零报错），清理全部隔离目录并记录实机结论

---

## Dependencies & Execution Order

- **Phase 1 (Foundational)**: T001 → T002（阻塞所有 User Story）。
- **Phase 2 (US4 - Prompt Guard)**: 依赖 Phase 1；T003 → T004。
- **Phase 3 (US1 - Selection Delete/Replace)**: 依赖 Phase 1–2；T005 → T006 → T007。
- **Phase 4 (US2 - Line Navigation)**: 依赖 Phase 1；T008 → T009 → T010。
- **Phase 5 (US3 - Undo/Redo)**: 依赖 Phase 1–4；T011 → T012 → T013。
- **Phase 6 (Docs)**: T014–T018 互相独立，可在代码完成后并行执行。
- **Phase 7 (Verification)**: 依赖 Phase 1–6 全部完成；T019 生成新鲜 `dist/` 后执行 T020 隔离实机验证。

## Parallel Example

```text
# Phase 6 并行更新不同文档与元数据文件：
T014 README.md
T015 rows/sidebar-file-tools/locale/zh.json + en.json
T016 docs/how-it-works.md
T017 docs/development.md + docs/known-risks.md
T018 CHANGELOG.md
```

## Implementation Strategy

1. **Commit 1（Phase 1）**: 完成基础列宽与提示符纯模型（T001–T002）并提交。
2. **Commit 2（Phase 2 - US4）**: 完成粘贴后 `$ ` 提示符边界保护（T003–T004）并提交。
3. **Commit 3（Phase 3 - US1）**: 完成选中文本直接删除与替换（T005–T007）并提交。
4. **Commit 4（Phase 4 - US2）**: 完成多行/折行上下键先换行再切历史（T008–T010）并提交。
5. **Commit 5（Phase 5 - US3）**: 完成命令行 `Ctrl+Z` 撤销与重做（T011–T013）并提交。
6. **Commit 6（Phase 6）**: 完成文档、元数据与 CHANGELOG 同步（T014–T018）并提交。
7. **Commit 7（Phase 7）**: 完成合规审查、`pnpm format && pnpm run full-check` 与四重隔离实机验证（T019–T020）并提交。
