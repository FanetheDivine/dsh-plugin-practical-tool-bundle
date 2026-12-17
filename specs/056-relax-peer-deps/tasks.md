---

description: "Task list for relaxing host peerDependencies range and documenting API drift risk"
---

# Tasks: 放宽宿主 peerDependencies 范围并记录版本漂移风险

**Input**: Design documents from `specs/056-relax-peer-deps/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/plugin-manifest.md`, `quickstart.md`

**Tests**: 按宪章原则 II 与规格 FR-003、FR-004 要求，更新依赖版本测试并在真实宿主验证装载。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成依赖）
- **[Story]**: 对应用户故事（`US1`、`US2`、`US3`）
- 每个阶段完成后对应一次独立 commit。

---

## Phase 1: User Story 1 & User Story 2 - 放宽 peerDependencies 并更新依赖版本测试 (Priority: P1) 🎯 MVP

**Goal**: 将 5 个 `@deepseek-ai/dsh-*` 的 `peerDependencies` 放宽为 `>=0.3.0-rc.2`，保持开发依赖精确锁定，并让依赖版本测试分别校验两类声明与 `minimumReleaseAgeExclude`。

**Independent Test**: 运行 `pnpm test:code -- tests/dependency-versions.test.ts`，确认开发依赖精确版本、peer 下界与排除清单校验全部通过。

- [X] T001 [US1] 更新 `package.json` 的 `peerDependencies`：`@deepseek-ai/dsh-home-paths`、`dsh-llm`、`dsh-session`、`dsh-session-store`、`dsh-skill` 改为 `>=0.3.0-rc.2`；保持 `devDependencies` 中对应包为 `0.3.0-rc.2`，保持 `@deepseek-ai/cordis` 为 `~4.2.0`，不添加 `engines.dsh`
- [X] T002 [US2] 重构 `tests/dependency-versions.test.ts`：拆分 `devDependencies` 精确版本一致断言、`peerDependencies` 每个 dsh 子包均有对应锁定依赖且范围等于 `>=<锁定版本>` 的断言、`minimumReleaseAgeExclude` 仅按确切开发依赖版本校验，并保留锁文件与旧版本残留校验
- [X] T003 [US1] 运行 `pnpm test:code -- tests/dependency-versions.test.ts` 验证通过，并在阶段检查点提交本阶段 commit

**Checkpoint**: `package.json` 与依赖版本测试同步通过，可独立验证宿主兼容声明。

---

## Phase 2: User Story 3 - 文档、宪章与变更记录 (Priority: P2)

**Goal**: 在归属文档记录放宽后的兼容边界与 API 不匹配风险，同步测试地图、CHANGELOG 与宪章原则 I。

**Independent Test**: 审阅 `docs/known-risks.md`、`docs/development.md`、`.specify/memory/constitution.md` 与 `CHANGELOG.md`，确认内容与 `package.json` 当前声明一致。

- [X] T004 [P] [US3] 更新 `docs/known-risks.md` 的「宿主版本」节：记录 peer `>=0.3.0-rc.2` 下界、开发依赖对齐 `0.3.0-rc.2`、宿主接受更新版本后 API 不匹配的可能表现与升级后实机验证要求，并保留 Node.js 运行时要求说明
- [X] T005 [P] [US3] 更新 `docs/development.md` 测试文件地图中 `tests/dependency-versions.test.ts` 的职责说明，并在 `CHANGELOG.md` 增加本次变更条目
- [X] T006 [US3] 按 `speckit-constitution` 流程修订 `.specify/memory/constitution.md` 到 `2.4.0`：原则 I 区分 `devDependencies` 精确锁定与 `peerDependencies` `>=<锁定版本>` 下界范围，保留 cordis、传递 peer 与 `minimumReleaseAgeExclude` 规则，更新 Sync Impact Report 与日期并在提交前移除临时报告
- [X] T007 [US3] 运行 `pnpm format && pnpm check` 验证文档与测试变更，并在阶段检查点提交本阶段 commit

**Checkpoint**: 文档、宪章与变更记录完成，单测与 lint 全部通过。

---

## Phase 3: Polish & Cross-Cutting Concerns

**Purpose**: 完成构建门禁与真实宿主验证，记录报告并提交。

- [X] T008 执行 `pnpm format && pnpm check && pnpm build` 完成全部质量门禁
- [X] T009 按 `quickstart.md` 使用 `RDT_DSH_VERSION=0.3.0-rc.3` 搭建隔离 profile，确认 `dsh plugin add` 无兼容性报错且 `run-test.mjs` 装载用例通过，并运行浏览器路由回归
- [X] T010 写入 `specs/056-relax-peer-deps/real-device-report.md` 记录宿主版本、验证命令、结果与残留风险，清理测试 profile 并提交最终阶段 commit

---

## Dependencies & Execution Order

- **Phase 1** 无前置依赖，完成 `package.json` 与测试更新后进入 **Phase 2**。
- **Phase 2** 的 T004、T005、T006 涉及不同文件，可并行执行；T007 依赖前三项完成后运行门禁。
- **Phase 3** 依赖 Phase 1、Phase 2 完成；T008 先于 T009，T010 依赖实机结果。

## Parallel Example: Phase 2

```text
Task: 更新 docs/known-risks.md 的宿主版本风险
Task: 更新 docs/development.md 与 CHANGELOG.md
Task: 修订 .specify/memory/constitution.md 原则 I
```

## Implementation Strategy

1. 完成 Phase 1 后运行依赖版本测试验证兼容声明与测试同步。
2. 完成 Phase 2 后运行 `pnpm format && pnpm check` 验证文档与宪章变更不破坏门禁。
3. 完成 Phase 3 的构建与 `0.3.0-rc.3` 真实宿主装载验证，保留实机报告。
