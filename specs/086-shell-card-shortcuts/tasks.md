---

description: "侧栏 Shell 卡片 Ctrl+C/V 快捷键增强与功能行更名实施任务清单"
---

# Tasks: 侧栏 Shell 卡片 Ctrl+C/V 快捷键增强与功能行更名

**Input**: Design documents from `specs/086-shell-card-shortcuts/`

**Prerequisites**: `plan.md` (Waived), `spec.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 任务按用户故事与收尾门禁分阶段组织；每个实施阶段结束后形成独立 commit，包含该阶段产出与对应 `[X]` 勾选。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 不同文件且无未完成前置依赖，可并行执行
- **[Story]**: 对应用户故事（`[US1]`、`[US2]`）

---

## Phase 1: User Story 1 - Shell 卡片增强 `Ctrl+C` 与 `Ctrl+V` 剪贴板交互 (Priority: P1) 🎯 MVP

**Goal**: 在 `sidebar-file-tools` 功能行内提供右侧栏 Shell 卡片（`[data-sidebar-terminal]` / `.xterm`）的跨平台 `Ctrl+C`（有选区复制并清除选区、无选区发送中断）与 `Ctrl+V`（单次粘贴且不发 `^V`，兼容 `Ctrl+Shift+C`/`Ctrl+Shift+V` 及 macOS `Cmd+C`/`Cmd+V`）增强，且随功能行热装卸。

**Independent Test**: 纯函数单测覆盖全部平台、选区、可写态、重复长按、IME 组合态与非法组合键边界；挂载在右侧栏终端卡片后，所有非终端区域快捷键与热卸载行为不受影响。

### Tests for User Story 1

> **NOTE**: 遵循宪章原则 II，先编写纯 Node 环境函数边界单测（禁止假 DOM 与自指断言），确认实现前失败，实现后全通。

- [X] T001 [US1] 编写终端剪贴板快捷键纯函数边界单测（覆盖 `detectTerminalPlatform`、`normalizeShortcutKey`、`decideTerminalClipboardShortcut` 与 `resolveClearSelectionMouseModifiers` 的 Windows/Linux 与 macOS 规则、有/无选区、`Ctrl+Shift+C/V`、只读态、`copyHoldActive` 长按防误中断、IME 组合态、AltGraph/附加修饰键与非 C/V 键放行） in `tests/client-terminal-shortcuts.test.ts`

### Implementation for User Story 1

- [X] T002 [US1] 实现 Shell 卡片剪贴板快捷键纯逻辑判定函数（`detectTerminalPlatform`、`normalizeShortcutKey`、`decideTerminalClipboardShortcut`、`resolveClearSelectionMouseModifiers`）与捕获阶段控制器 `installTerminalShortcuts`（含非冒泡 `copy` 选区探测、剪贴板写入与回退、非冒泡 `mousedown`+`mouseup` 选区清除、原生 `paste` 优先与 `clipboard.readText()` 单次降级、复制按住抑制状态、失焦重置与完整卸载清理） in `src/client/sidebar-file-tools/terminal-shortcuts.ts`
- [X] T003 [P] [US1] 在 `isTextEditingTarget` 中显式包含 `[data-sidebar-terminal], .xterm`，防止文件树 `Ctrl/Cmd+C` 与 `paste` 监听误抢占终端卡片 in `src/client/sidebar-file-tools/file-shortcuts.ts`
- [X] T004 [US1] 在功能行客户端入口注册 `ctx.effect(() => installTerminalShortcuts(), ...)` 实现随行热装卸，并更新顶部职责注释 in `src/client/sidebar-file-tools/index.tsx`

**Checkpoint**: `pnpm run check` 通过，新增 `tests/client-terminal-shortcuts.test.ts` 全绿，Shell 卡片剪贴板快捷键增强完成。

---

## Phase 2: User Story 2 - 功能行更名为「侧栏能力增强」及中英文与文档同步 (Priority: P2)

**Goal**: 将 `sidebar-file-tools` 功能行展示名称统一更名为中文「侧栏能力增强」与英文 `Sidebar tools`（保留内部行标识与导出路径兼容），并同步全部用户文档、技术文档、注释与变更日志。

**Independent Test**: 核对 `rows/sidebar-file-tools/locale/{zh,en}.json`、`README.md`、`AGENTS.md`、`cordis.patch.yml`、`docs/` 与 `CHANGELOG.md`，确保中英文标题与 Shell 卡片快捷键说明完整同步且无残留旧标题。

### Implementation for User Story 2

- [X] T005 [P] [US2] 更新中文元数据标题为「侧栏能力增强」并在描述中补充右侧栏 Shell 卡片 `Ctrl+C`/`Ctrl+V` 增强说明 in `rows/sidebar-file-tools/locale/zh.json`
- [X] T006 [P] [US2] 更新英文元数据标题为 `Sidebar tools` 并在描述中补充 sidebar terminal `Ctrl+C`/`Ctrl+V` enhancement in `rows/sidebar-file-tools/locale/en.json`
- [X] T007 [P] [US2] 更新章节标题为 `## 侧栏能力增强` 并补充 Shell 卡片 `Ctrl+C`/`Ctrl+V` 快捷键增强条目 in `README.md`
- [X] T008 [P] [US2] 更新功能行列表名称为「侧栏能力增强」 in `AGENTS.md`
- [X] T009 [P] [US2] 更新注释中的功能行名称为「侧栏能力增强」并补充终端快捷键摘要 in `cordis.patch.yml`
- [X] T010 [P] [US2] 更新章节标题为 `### 侧栏能力增强` 并补充 `terminal-shortcuts.ts` 捕获拦截、选区探测/清除与原生粘贴优先机制说明 in `docs/how-it-works.md`
- [X] T011 [P] [US2] 更新测试文件地图名称为「侧栏能力增强」并新增 `tests/client-terminal-shortcuts.test.ts` 条目 in `docs/development.md`
- [X] T012 [P] [US2] 更新文件与路由注释中的功能行名称为「侧栏能力增强」 in `src/rows.ts` and `src/client/locales.ts`
- [X] T013 [P] [US2] 在 `CHANGELOG.md` 写入本次 Shell 卡片 `Ctrl+C`/`Ctrl+V` 增强与功能行更名变更条目 in `CHANGELOG.md`

**Checkpoint**: 全部元数据、用户文档、技术文档与变更日志同步完成，`pnpm format && pnpm run full-check` 通过。

---

## Phase 3: Polish, Quality Gates & Isolated Real-Device Verification

**Purpose**: 审查测试与宪章合规性，执行完整构建与产物检查，并在四重隔离同版本真实 DSH 宿主上端到端验证插件装载、中英文更名、Shell 卡片 `Ctrl+C`/`Ctrl+V` 交互、只读/非终端边界与热卸载恢复。

- [ ] T014 审查新增代码与测试是否满足宪章原则 II（零假 DOM、纯函数边界完整）、原则 III（注释与文档单源同步）与原则 V（无本机绝对路径），并运行 `pnpm format && pnpm run full-check` 验证退出码为 0
- [ ] T015 按 `.dsh/skills/real-device-test/SKILL.md` 与 `specs/086-shell-card-shortcuts/quickstart.md` 执行四重隔离实机验证（含基准用例与专项验证：中英文行标题、有选区 `Ctrl+C` 复制并清选区、无选区 `Ctrl+C` 中断阻塞进程、`Ctrl+V` 与 `Ctrl+Shift+V` 单次粘贴、退出态只读复制/禁止粘贴、非终端区域隔离、热停用恢复与控制台零报错），清理全部隔离目录并记录实机结论

---

## Dependencies & Execution Order

- **Phase 1 (US1)**: 可立即启动；T001（单测）→ T002（实现）→ T004（装配）；T003 可与 T002 并行。
- **Phase 2 (US2)**: 与 US1 逻辑解耦，在 Phase 1 提交后执行；T005–T013 均为不同文件可并行编辑。
- **Phase 3 (Polish & Real-Device)**: 依赖 Phase 1 与 Phase 2 全部完成；先通过 `pnpm format && pnpm run full-check` 生成新鲜 `dist/`，再执行四重隔离实机验证。

## Parallel Example

```text
# Phase 2 并行文档与元数据同步：
T005 rows/sidebar-file-tools/locale/zh.json
T006 rows/sidebar-file-tools/locale/en.json
T007 README.md
T008 AGENTS.md
T009 cordis.patch.yml
T010 docs/how-it-works.md
T011 docs/development.md
T012 src/rows.ts & src/client/locales.ts
T013 CHANGELOG.md
```

## Implementation Strategy

1. **Commit 2（规划门禁）**: 提交 `plan.md`、`research.md`、`data-model.md`、`quickstart.md` 与 `tasks.md`。
2. **Commit 3（Phase 1 - US1 MVP）**: 完成单测、核心实现、装配与 `tasks.md` 勾选后提交。
3. **Commit 4（Phase 2 - US2）**: 完成双语元数据、文档与 `CHANGELOG.md` 同步及 `tasks.md` 勾选后提交。
4. **Commit 5（Phase 3 - 验证收尾）**: 完成全量检查与四重隔离实机验证，勾选 T014–T015 后提交；若实机验证暴露问题则通过 `speckit-intake` 跟踪修复。
