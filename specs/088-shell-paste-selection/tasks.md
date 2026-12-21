---

description: "侧栏 Shell 卡片粘贴后清除内容选中态实施任务清单"
---

# Tasks: 侧栏 Shell 卡片粘贴后清除内容选中态

**Input**: Design documents from `specs/088-shell-paste-selection/`

**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 任务按用户故事与收尾门禁分阶段组织；每个实施阶段结束后形成独立 commit，包含本阶段产出与对应 `[X]` 勾选。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 不同文件且无未完成前置依赖，可并行执行
- **[Story]**: 对应用户故事 `[US1]`

---

## Phase 1: User Story 1 - 粘贴后内容保持普通输入状态 (Priority: P1) 🎯 MVP

**Goal**: 修复右侧栏 Shell 卡片 `Ctrl+V` 粘贴后内容保持选中高亮的问题，保留原生粘贴优先、剪贴板回退与括号粘贴多行输入语义，并适配未启用括号粘贴的终端。

**Independent Test**: 纯函数单测覆盖粘贴完成计划全部分支；隔离实机 DSH 中 Git Bash 单行与多行粘贴无选中高亮，`cmd.exe` 与 Windows PowerShell 无额外输入。

### Tests for User Story 1

> **NOTE**: 遵循宪章原则 II，先编写纯 Node 环境 `planTerminalPasteCompletion` 边界单测，确认实现前失败，实现后全通。

- [X] T001 [US1] 编写粘贴完成计划纯函数单测，覆盖 `Paste Completion Plan Input.nativePasteSeen`、`Paste Completion Plan Input.clipboardText`、`Paste Completion Plan Input.targetReady` 组合与 `Paste Completion Step` 输出顺序（不可用目标、原生已粘贴、非空单行/多行/空白文本、空字符串与 `null`） in `tests/client-terminal-shortcuts.test.ts`

### Implementation for User Story 1

- [X] T002 [US1] 实现 `planTerminalPasteCompletion` 纯函数，并将 `terminal-shortcuts.ts` 粘贴完成流程改为可信原生 `paste` 观测、剪辑板回退读取与按计划顺序派发文本/空 `paste` 事件（兼容空文本合成 `paste` 并清空隐藏输入框残留） in `src/client/sidebar-file-tools/terminal-shortcuts.ts`

**Checkpoint**: `pnpm run check` 通过，新增 `planTerminalPasteCompletion` 单测全绿，Shell 卡片粘贴完成流程完成。

---

## Phase 2: 文档、元数据与变更日志同步

**Goal**: 同步用户可见行为说明、实现机制文档、风险记录与变更日志。

**Independent Test**: 核对 `README.md`、`rows/sidebar-file-tools/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/known-risks.md` 与 `CHANGELOG.md` 描述与实现一致且无重复归属。

- [X] T003 [P] 在 Shell 卡片说明中补充粘贴后内容保持普通输入状态 in `README.md`
- [X] T004 [P] 在功能行双语描述中补充粘贴后保持普通输入状态 in `rows/sidebar-file-tools/locale/zh.json` and `rows/sidebar-file-tools/locale/en.json`
- [X] T005 [P] 更新 Shell 卡片快捷键机制说明，补充空 `paste` 自门控清除 readline 活动选区与隐藏输入框清空逻辑 in `docs/how-it-works.md`
- [X] T006 [P] 记录空 `paste` 事件与括号粘贴模式契约的宿主升级风险 in `docs/known-risks.md`
- [X] T007 [P] 在 `CHANGELOG.md` 新增本次 Shell 卡片粘贴后选中高亮修复条目 in `CHANGELOG.md`
- [X] T008 [P] 更新 `Spec` 检查清单与 `Review Record` 状态 in `specs/088-shell-paste-selection/checklists/requirements.md`

**Checkpoint**: 全部用户文档、技术文档、元数据与变更日志同步完成。

---

## Phase 3: Polish, Quality Gates & Isolated Real-Device Verification

**Purpose**: 审查测试与宪章合规性，执行完整构建与产物检查，并在四重隔离同版本 DSH 宿主上端到端验证。

- [ ] T009 审查新增代码与测试是否满足宪章原则 II（零假 DOM、纯函数边界完整）、原则 III（注释与文档单源同步）与原则 V（无本机绝对路径），并运行 `pnpm format && pnpm run full-check` 验证退出码为 0
- [ ] T010 按 `.dsh/skills/real-device-test/SKILL.md` 与 `specs/088-shell-paste-selection/quickstart.md` 执行四重隔离实机验证（Git Bash 单行与多行粘贴无高亮且多行不逐行执行、`cmd.exe` 与 Windows PowerShell 无额外转义输入、只读/退出态与非终端区域回归、停用恢复与控制台零报错），清理全部隔离目录并记录实机结论

---

## Dependencies & Execution Order

- **Phase 1 (US1)**: T001（单测先失败）→ T002（实现）→ 通过 `pnpm run check`。
- **Phase 2**: T003–T008 为不同文件，可在 Phase 1 后并行执行。
- **Phase 3**: 依赖 Phase 1 与 Phase 2 全部完成；先通过 `pnpm format && pnpm run full-check` 生成新鲜 `dist/`，再执行四重隔离实机验证。

## Parallel Example

```text
# Phase 2 并行文档与元数据同步：
T003 README.md
T004 rows/sidebar-file-tools/locale/zh.json + en.json
T005 docs/how-it-works.md
T006 docs/known-risks.md
T007 CHANGELOG.md
T008 specs/088-shell-paste-selection/checklists/requirements.md
```

## Implementation Strategy

1. **Commit 1（Phase 1 - US1 MVP）**: 完成 T001–T002 与 `tasks.md` 勾选后提交。
2. **Commit 2（Phase 2）**: 完成 T003–T008 与 `tasks.md` 勾选后提交。
3. **Commit 3（Phase 3）**: 完成 T009–T010、全量检查与四重隔离实机验证后提交；若实机验证暴露问题则通过 `speckit-intake` 跟踪修复。
