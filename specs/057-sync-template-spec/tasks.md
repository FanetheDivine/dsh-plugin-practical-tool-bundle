# Tasks: 同步模板 Spec Kit 与前端风格约束变更

**Input**: Design documents from `/specs/057-sync-template-spec/`
**Prerequisites**: plan.md (required), spec.md (required), research.md, quickstart.md

**Organization**: Tasks are grouped into 5 phases; each phase produces one implementation commit including its deliverables and `[X]` checkbox updates.

## Phase 1: `.specify/` 打薄、脚本与 `.gitignore` (US2, US4)

**Goal**: 移除 `.specify/` 上游外壳，将配置与 6 个 worktree 脚本迁至扁平布局并同步 `--abandon` PR/远程清理，清理 `.gitignore`。

- [X] T001 [US2] 删除 `.specify/` 上游外壳文件：`.specify/.gitignore`、`.specify/extensions.yml`、`.specify/extensions/`、`.specify/init-options.json`、`.specify/integration.json`、`.specify/integrations/`、`.specify/memory/.constitution-template.json`、`.specify/scripts/bash/` 与 `.specify/workflows/`
- [X] T002 [US2] 将 `.specify/memory/constitution.md` 移动至 `.specify/constitution.md`，并清理空的 `.specify/memory/`
- [X] T003 [US4] 从模板同步 `.specify/worktree-config.yml` 与 `.specify/scripts/` 下 6 个脚本（含 `finish-worktree.sh --abandon` PR 关闭与远程清理及 `create-worktree.sh` 新路径校验）
- [X] T004 [P] [US2] 更新根目录 `.gitignore`，移除 `.specify/extensions/*/.specify-dev/` 条目

**Checkpoint**: `git ls-files .specify`（或工作区文件）仅含 13 个目标文件；Phase 1 单独 commit。

---

## Phase 2: 宪章升级至 `2.5.0` 并纳入原则 VI (US1)

**Goal**: 在 `.specify/constitution.md` 保留既有原则 I/II、对齐原则 III 并新增原则 VI（前端 UI 风格）。

- [X] T005 [US1] 更新 `.specify/constitution.md`：保留 `2.4.0` 原则 I 与原则 II，在原则 III 对齐用户文档/README 规则并保留 `locale/`、`rows/` 元数据同步要求，新增原则 VI（前端 UI 风格），版本号升至 `2.5.0` 并同步 Sync Impact Report 与 `Last Amended`

**Checkpoint**: 宪章包含原则 I–VI 与完整 Sync Impact Report；Phase 2 单独 commit。

---

## Phase 3: 全量同步 `.dsh/skills/speckit-*` (US3)

**Goal**: 同步模板全部 12 个 `speckit-*` skill，消除上游 hook 与脚本调用并引入 `speckit-intake`。

- [X] T006 [P] [US3] 新增 `.dsh/skills/speckit-intake/SKILL.md` 并同步 `speckit-specify`、`speckit-clarify`、`speckit-plan`、`speckit-tasks`
- [X] T007 [P] [US3] 同步 `.dsh/skills/speckit-implement/SKILL.md`、`speckit-analyze`、`speckit-checklist`、`speckit-constitution`、`speckit-converge`
- [X] T008 [P] [US3] 同步 `.dsh/skills/speckit-worktree-create/SKILL.md` 与 `.dsh/skills/speckit-worktree-finish/SKILL.md`（使用新脚本路径与 `--abandon` 新输出字段），并确保全部 12 个 skill `author` 为 `dsh-plugin-practical-tool-bundle`

**Checkpoint**: `.dsh/skills/` 搜索 `extensions.yml` 与 `hooks.` 为 0 处；Phase 3 单独 commit。

---

## Phase 4: 同步 `AGENTS.md` 与 `docs/` (US1, US3)

**Goal**: 更新 `AGENTS.md` 主流程与提交规则、在 `docs/development.md` 链接原则 VI 并更新流程与文件地图、更新 `docs/known-risks.md` 宪章链接。

- [ ] T009 [P] [US3] 更新 `AGENTS.md`：同步模板 `# 开发流程`（`speckit-worktree-create` 为步骤 1、新增 `## 关于 speckit-intake 的说明` 与 `## 提交规则`），将 `# 发布前检查` 的宪章链接更新为 `./.specify/constitution.md`
- [ ] T010 [P] [US1] 更新 `docs/development.md`：在「构建」节增加原则 VI 链接，更新「测试」宪章链接与 `worktree-extension.test.ts` 说明，同步「Spec Kit 流程」、维护说明与「文件地图」
- [ ] T011 [P] [US3] 更新 `docs/known-risks.md` 中的宪章链接为 `../.specify/constitution.md`

**Checkpoint**: 文档与宪章链接全部指向新路径且遵守单一归属；Phase 4 单独 commit。

---

## Phase 5: 同步测试、`CHANGELOG.md` 与全量验收 (US4)

**Goal**: 同步 `tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts`，更新 `CHANGELOG.md`，并完成全部门禁与成功标准检查。

- [ ] T012 [P] [US4] 从模板同步 `tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts`
- [ ] T013 [P] [US4] 更新 `CHANGELOG.md` 的 `## Unreleased`，保留既有待发布条目并新增本次同步模板变更条目
- [ ] T014 [US4] 运行 `pnpm format && pnpm full-check`、校验 `git ls-files .specify`（13 个文件）、检查旧路径残留为 0 处与 `git diff origin/main -- src/` 为空

**Checkpoint**: 全部测试与构建门禁通过；Phase 5 单独 commit。
