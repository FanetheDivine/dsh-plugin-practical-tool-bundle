# Tasks: 统一后台任务等待规范

**Input**: Design documents from `/specs/039-job-background-wait/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: 必需（宪章原则 II 要求代码变更同步测试）。

**Organization**: 每个用户故事一个阶段；每阶段对应一个 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件、无未完成依赖）
- **[Story]**: 所属用户故事

## Phase 1: Setup（行元数据与规则文本）

- [X] T001 [P] 新建 `rows/job-background-wait/icon.svg`：24×24 时钟暂停图标，`title` 为「Background job wait rule」，描边 `#4c6ef5`，风格与 `rows/slim-tool-schema/icon.svg` 一致
- [X] T002 [P] 新建行元数据 `rows/job-background-wait/locale/en.json` 与 `zh.json`：英文 `title`「Background job wait rule」、中文「后台任务等待规范」，描述写清楚「替换宿主后台任务提示段」与「停用后恢复官方原文」，单行标题
- [X] T003 [P] 新建 `src/job-background-wait/rule.ts`：导出 `JOB_WAIT_RULE` 常量与 `JOB_TOOL_NAMES`（`job_output`、`job_list`、`job_kill`），文本逐字采用 [research.md](../research.md#r7-规则文本) R7 草案，不含 `{{`

**Checkpoint**: 行资源与规则文本就位。

## Phase 2: Foundational（宿主可装载本行）

**⚠️ 阻塞后续全部阶段**

- [X] T004 [P] 在 `cordis.patch.yml` 的 insert 列表新增行：`id: job-background-wait`、`name: dsh-plugin-practical-tool-bundle/job-background-wait`，默认启用，无 `config`，注释说明替换宿主 `tool:jobs` 段
- [X] T005 [P] 在 `tsdown.config.ts` 的 host 入口表新增 `'job-background-wait': 'src/job-background-wait/index.ts'`，并把顶部注释的入口数量表述改成不依赖具体数字
- [X] T006 [P] 在 `package.json` 的 `exports` 新增 `./job-background-wait`，指向 `./dist/job-background-wait.mjs` 与 `./dist/job-background-wait.d.ts`

**Checkpoint**: 宿主加载本行不会因缺入口或导出而失败。

## Phase 3: User Story 1 - 任一预设在等待结果时改用后台任务 (P1) 🎯 MVP

**Goal**: 可见 job 工具的会话拿到等待规则，且按会话工具面生效。

**Independent Test**: 单元测试中以不同 `scope` 值驱动同一监听，替换结果一致。

### Tests for User Story 1

- [X] T007 [US1] 新建 `tests/job-background-wait.test.ts`：用 `tests/helpers.ts` 的 `makeCtx` 加假 `systemPrompt` 服务，断言 `name`、`inject`、`apply` 注册瀑布监听；先写失败用例（可见 job 工具时段落文本等于 `JOB_WAIT_RULE`）

### Implementation for User Story 1

- [X] T008 [US1] 实现 `src/job-background-wait/index.ts`：`name`、`inject = ['systemPrompt']`、`apply` 用 `ctx.effect` 注册 `system-prompt/assemble` 监听，`next()` 之后调用纯函数 `replaceJobRule(assembly, context)`
- [X] T009 [US1] 在 `src/job-background-wait/index.ts` 实现可见性判定：`context.toolSet?.view(context.scope)` 命中 `JOB_TOOL_NAMES` 任一才替换；缺 `toolSet`、不可见、无 `tool:jobs` 段时原样返回
- [X] T010 [US1] 运行 `pnpm test:code -- tests/job-background-wait.test.ts`，确认 T007 用例通过

**Checkpoint**: 任一预设的会话都可以得到规则。

## Phase 4: User Story 2 - 会话里只有一种后台任务说法 (P1)

**Goal**: 宿主原文被替换，段落计数为 1；不满足判定时不注入。

**Independent Test**: 同一装配中断言 `tool:jobs` 段恰好 1 段且文本等于规则常量，宿主原文短语出现 0 次。

- [X] T011 [P] [US2] 在 `tests/job-background-wait.test.ts` 增加用例：段计数与位置不变、宿主原文短语 `Track every background job id you start` 缺席、无 job 工具时不注入、缺 `toolSet` 时不注入、段不存在时不新增
- [X] T012 [US2] 在 `tests/job-background-wait.test.ts` 增加 `complete` 段场景用例：宿主恢复完整提示词后本行修改被丢弃，装配结果等于完整段
- [X] T013 [US2] 运行 `pnpm test:code -- tests/job-background-wait.test.ts`，确认全部用例通过

**Checkpoint**: 会话内后台任务指引只有一段。

## Phase 5: User Story 3 - 停用该行恢复宿主原样 (P2)

**Goal**: 停用释放监听，装配回到宿主原文；重新启用恢复规则。

**Independent Test**: `ctx._dispose()` 后同一装配保持原文本。

- [X] T014 [US3] 在 `tests/job-background-wait.test.ts` 增加用例：`_dispose()` 后监听释放、装配原样；再次 `apply` 后恢复替换
- [X] T015 [US3] 运行 `pnpm test:code -- tests/job-background-wait.test.ts`，确认通过

**Checkpoint**: 停用即可回退。

## Phase 6: User Story 4 - 规则之外的行为不变 (P2)

**Goal**: 只改段落文本，其余装配与工具契约不动。

**Independent Test**: 断言 `contexts`、`variables` 原样返回，行内无工具注册调用。

- [X] T016 [US4] 在 `tests/job-background-wait.test.ts` 增加用例：`contexts` 与 `variables` 不被改写、`ctx._registeredTools` 为空、重复经过同一装配结果幂等
- [X] T017 [US4] 运行 `pnpm test:code -- tests/job-background-wait.test.ts`，确认通过

**Checkpoint**: 规则生效路径之外没有副作用。

## Phase 7: Polish & 文档

- [X] T018 [P] `README.md` 新增「后台任务等待规范」一节，说明替换行为与停用回退；顶部简介不写死行数
- [X] T019 [P] `locale/en.json`、`locale/zh.json` 与 `package.json` 的 `description` 改为列出功能，去掉「七个」
- [X] T020 [P] `docs/how-it-works.md`：包结构句去掉行数、行表新增 `dist/job-background-wait.mjs`、新增本行机制小节
- [X] T021 [P] `docs/known-risks.md`：新增「后台任务等待规范」小节，写明 `minimal` 不生效、`tool:jobs` 段名漂移、装配缺 `toolSet` 时保持原文
- [X] T022 [P] `tests/package-pack.test.ts`：`REQUIRED` 新增 `dist/job-background-wait.mjs` 与 `rows/job-background-wait` 的三份资源，更新文件头注释的入口表述
- [X] T023 运行 `pnpm format && pnpm check`，再运行 `pnpm build` 确认打包与 `test:dist` 通过
- [X] T024 [P] `CHANGELOG.md` 新增本分支条目
- [ ] T025 真机验证：按 [quickstart.md](../quickstart.md#真机验证) 在 `standard`、`ptc`、`lite`、自建预设与 `minimal` 上验证，记录到 `specs/039-job-background-wait/real-device-report.md`

---

## Dependencies & Execution Order

- Phase 1 无依赖，三条任务可并行。
- Phase 2 依赖 Phase 1（入口指向已建文件）；三条接线任务可并行。
- Phase 3 依赖 Phase 2；T007 先写并确认失败，再 T008、T009，最后 T010。
- Phase 4 依赖 Phase 3 的实现。
- Phase 5、Phase 6 依赖 Phase 3，彼此可并行。
- Phase 7 依赖全部实现；T018..T022 可并行，T023 汇总检查，T025 真机。

## Parallel Example

```text
T001 / T002 / T003  同批并行
T004 / T005 / T006  同批并行
T018 / T019 / T020 / T021 / T022  同批并行
```

## Implementation Strategy

1. Phase 1 + Phase 2 完成后，宿主已能装载一个空行。
2. Phase 3 是 MVP：规则在任一预设生效。
3. Phase 4 收紧「单一说法」，Phase 5、6 补齐回退与副作用边界。
4. Phase 7 收尾文档、打包断言与真机验证。