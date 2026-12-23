# Tasks: change_workdir 后侧边栏保持显示隐藏文件

**Input**: Design documents from `specs/094-hidden-files-after-cwd/`

**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2)
- Include exact file paths in descriptions

---

## Phase 1: User Story 1 - 切换工作目录后默认显示隐藏文件 (Priority: P1) 🎯 MVP

**Goal**: 让 `collectKnownCwds` 收集会话 `workingDirectory` 投影与实时会话绑定目录，使 `change_workdir` 触发 `sessions.list` 订阅更新后立即为新目录开启 `showHidden`。

**Independent Test**: 运行 `tests/client-sidebar-file-tools.test.ts`，验证 `collectKnownCwds` 正确提取 `projectionsBySession`、`byId.<id>.projectionValues`、`sessions.binding(id)` 中的 `workingDirectory` 并去重，且 `subscribeCwds` 触发后为新增子目录调用 `setShowHidden(subDir, true)`。

### Tests for User Story 1

- [ ] T001 [US1] [Unit: Function I/O] 在 `tests/client-sidebar-file-tools.test.ts` 中编写 `collectKnownCwds` 与订阅新增目录同步单元测试（覆盖空/缺省服务、`workspaces` 与 `sessions.list` 初始 `cwd`、`projectionsBySession.<id>.values.workingDirectory`、`byId.<id>.projectionValues.workingDirectory`、`sessions.binding(id)` 实时投影、空白过滤与 `workspaceKey` 去重，以及 `subscribeCwds` 触发后对未关闭子目录调用 `setShowHidden`）

### Implementation for User Story 1

- [ ] T002 [US1] 在 `src/client/sidebar-file-tools/index.tsx` 扩展并导出 `collectKnownCwds`：依据 `specs/094-hidden-files-after-cwd/data-model.md` 的 `KnownWorkspacePaths`（涵盖 `workspaces` 快照、`sessions.list` 的 `items`/`byId.cwd`/`byId.projectionValues.workingDirectory`/`projectionsBySession.<id>.values.workingDirectory` 及 `sessions.binding(id)` 调用 `readSessionDirectory`），过滤空白并使用 `workspaceKey` 去重

**Checkpoint**: User Story 1 的单元测试全部通过，切换目录后默认显示隐藏项的核心能力可独立验证。

---

## Phase 2: User Story 2 - 保留各工作目录的手动关闭选择 (Priority: P2)

**Goal**: 验证 `change_workdir` 切换目录后，对已手动关闭隐藏项的目录继续跳过自动开启，同时为未手动关闭的其他目录正常开启 `showHidden`。

**Independent Test**: 运行 `tests/client-sidebar-file-tools.test.ts`，验证子目录在 `dsh.practical-tools.sft.manual-hidden-off.v1` 记录手动关闭后，`subscribeCwds` 再次同步时跳过该子目录并保持其他目录开启。

### Tests for User Story 2

- [ ] T003 [US2] [Unit: Function I/O] 在 `tests/client-sidebar-file-tools.test.ts` 中补充多工作目录手动关闭记忆保留单元测试（子目录手动关闭后，`subscribeCwds` 同步触发时跳过该子目录且继续对未手动关闭的根目录调用 `setShowHidden(root, true)`，以及已开启目录不重复写入）

**Checkpoint**: User Story 1 与 User Story 2 均可独立通过纯函数单元测试验证。

---

## Phase 3: Polish, Real-Device Verification & 质量门禁

**Goal**: 更新机制文档与变更记录，审查测试合规性，通过全量检查与四重隔离真实宿主实机验证。

**Independent Test**: `pnpm format && pnpm run full-check` 退出码为 0，且在隔离 DSH 0.3.0-rc.2 实机上验证 `change_workdir` 前后侧栏隐藏文件显示与手动关闭记忆正常、控制台零报错。

- [ ] T004 [P] 更新 `docs/how-it-works.md`（补充已知工作区目录收集包含 `workingDirectory` 投影）并在 `CHANGELOG.md` 的 `## Unreleased` 记录本次修复
- [ ] T005 [Real-Device: DSH] 按 `.dsh/skills/real-device-test/SKILL.md` 与 `specs/094-hidden-files-after-cwd/quickstart.md` 在隔离 DSH 0.3.0-rc.2 实机执行验证（先跑通基线脚本，再验证根目录与 `change_workdir` 切换子目录后侧栏均显示隐藏文件、`[data-files-show-hidden]` 状态正确、手动关闭保留、控制台零报错），验证后清理临时目录并确认主工作区干净
- [ ] T006 审查新增测试符合 `.specify/constitution.md` 原则 II 后运行 `pnpm format && pnpm run full-check`，确认类型检查、lint、源码单测、构建与产物测试全部通过（退出码 0）

---

## Dependencies & Execution Order

- **Phase 1 (US1)**: `T001` 先行编写失败测试，`T002` 实现修复并使 `T001` 通过。
- **Phase 2 (US2)**: `T003` 依赖 `T002`（使用 `collectKnownCwds` 与 `installHiddenFilesEnhancement`）。
- **Phase 3 (Polish)**: `T004` 可在 `T002` 完成后并行更新文档；`T005` 需在构建通过后运行隔离实机验证；`T006` 在最终交付前运行全量检查。

## Implementation Strategy

1. 完成 Phase 1（`T001` -> `T002`）并提交。
2. 完成 Phase 2（`T003`）并提交。
3. 完成 Phase 3（`T004`、`T006` 预构建检查 -> `T005` 隔离实机验证 -> `T006` 最终门禁）并提交。
