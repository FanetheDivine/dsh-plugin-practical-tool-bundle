---
description: "简洁模式系统提示词优化（方案 A 5 段版）分阶段实现任务清单"
---

# Tasks: 优化简洁模式系统提示词

**Input**: Design documents from `/specs/044-optimize-lite-prompt/`

**Prerequisites**: `plan.md`（Approved）, `spec.md`（Approved）, `research.md`, `data-model.md`, `quickstart.md`, `prompt-drafts-comparison.md`

**Organization**: 每个阶段对应一次独立提交（commit），按用户故事与交付顺序推进。

## Phase 1: User Story 1 - 简洁模式 5 段通用行为约束实现与单测 (Priority: P1) 🎯 MVP

**Goal**: 将 `codex-behavior` 子行升级为方案 A 定稿的 5 段静态英文通用行为约束（648 词，order 100–140），并同步更新单元测试验证。

**Independent Test**: 运行 `pnpm format && pnpm run full-check`，确认 `tests/codex-behavior.test.ts` 与全部源码/产物测试通过。

- [X] T001 [US1] 更新 `src/codex-behavior/prompts.ts`，写入方案 A 定稿的 5 段静态英文常量（`SCOPE_AND_CHANGES`、`ACTIONS_AND_RISK`、`EXECUTION_AND_DECISIONS`、`VERIFICATION_AND_HONESTY`、`COMMUNICATION`），总计 648 词且不含模型名、品牌名与 `{{...}}` 插值
- [X] T002 [US1] 更新 `src/codex-behavior/index.ts`，将 `SECTIONS` 调整为 5 段注册（`codex:scope-changes` 100、`codex:actions-risk` 110、`codex:execution-decisions` 120、`codex:verification-honesty` 130、`codex:communication` 140），保持插件名 `codex-behavior` 与 `ctx.effect` 完整释放
- [X] T003 [US1] 更新 `tests/codex-behavior.test.ts`，覆盖 5 段名称、段序、逐字文本一致性、无模型名/品牌名/插值、核心约束规则（范围/最小改动/风险确认/不可信数据/两次止损/本回合真实命令输出与退出码/纠错与简洁更新）、总词数预算（<= 700 词）及卸载释放 5 次
- [X] T004 [US1] 运行 `pnpm format && pnpm run full-check` 验证类型检查、规范检查、源码测试、构建与产物测试全部通过

**Checkpoint**: `codex-behavior` 5 段提示词实现完成且全部自动化检查通过。

---

## Phase 2: User Story 3 - 文档、预设描述与变更日志同步 (Priority: P2)

**Goal**: 同步更新预设描述、归属文档与变更日志，保持全部文档准确描述当前 5 段行为约束且遵守宪章原则 III 与原则 V。

**Independent Test**: 核对 `cordis.patch.yml`、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md`、`AGENTS.md`、`CHANGELOG.md` 均准确一致，运行 `pnpm format && pnpm run full-check` 通过且无仓库外本机路径引用。

- [ ] T005 [P] [US3] 更新 `cordis.patch.yml` 中 `preset-lite` 的 `description` 文案，反映 5 段通用行为约束提示词
- [ ] T006 [P] [US3] 更新 `docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md` 与 `AGENTS.md` 中对 `codex-behavior` 的段数与段序描述
- [ ] T007 [P] [US3] 在 `CHANGELOG.md` 增加本次优化简洁模式系统提示词的变更条目
- [ ] T008 [US3] 核对全部跟踪文件无本机绝对路径与仓库外引用，并运行 `pnpm format && pnpm run full-check`

**Checkpoint**: 代码、测试、构建产物与归属文档全部同步并通过质量门禁。

---

## Phase 3: User Story 2 - 真实浏览器与 DSH 宿主端到端实测 (Priority: P1)

**Goal**: 在隔离测试 profile 中加载当前构建产物并启动真实 DSH Web GUI，通过 Playwright 浏览器端到端验证「简洁模式」新建会话、连续两轮实发系统提示词与页面零报错，并记录实测报告。

**Independent Test**: 实测报告 `specs/044-optimize-lite-prompt/real-device-report.md` 记录全部用例 PASS，且临时 profile 与 GUI 进程清理完毕。

- [ ] T009 [US2] 使用 `.dsh/skills/real-device-test/scripts/setup-env.sh` 搭建隔离 profile（`rdt-lite-prompt-044`）并运行 `run-test.mjs` 验证插件装载与产物哈希一致
- [ ] T010 [US2] 使用 `.dsh/skills/real-device-test/scripts/gui-up.sh` 启动真实 DSH Web GUI，并用 Playwright 在浏览器中打开页面、选择「简洁模式」新建会话连续发送两轮消息，读取 `requests.jsonl` 逐字核对 5 段提示词全文、段序（身份句之后、工具规则之前）、两轮静态前缀一致、无模型插值与控制台零报错
- [ ] T011 [US2] 编写 `specs/044-optimize-lite-prompt/real-device-report.md` 记录端到端实测结果（不含任何本机绝对路径），终止测试 GUI 进程并删除临时 profile 目录
- [ ] T012 [US2] 运行最终 `pnpm format && pnpm run full-check` 确认工作树干净且全部门禁通过

**Checkpoint**: 全部需求、质量门禁与真实浏览器端到端实测完成，具备推送分支、提 PR 与合并条件。

---

## Dependencies & Execution Order

- **Phase 1 (US1)** → 阻塞 Phase 2 与 Phase 3（先完成代码、单测与 `dist/` 构建）。
- **Phase 2 (US3)** → 依赖 Phase 1 完成；内部 T005、T006、T007 修改不同文件可并行执行。
- **Phase 3 (US2)** → 依赖 Phase 1 与 Phase 2 的最新构建产物；按顺序执行环境搭建 → 浏览器实测 → 报告与清理 → 最终门禁。

## Notes

- 每个 Phase 完成后立即生成 1 个对应 commit（遵循 `AGENTS.md` 实施规范）。
- 全部提交文件不得包含仓库外本机路径或私密信息（遵循宪章原则 V）。
