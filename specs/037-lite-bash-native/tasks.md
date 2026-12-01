# Tasks: 简洁模式在 Windows 使用 dsh-bash-native 的 bash

**Input**: Design documents from `/specs/037-lite-bash-native/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/lite-preset.md, quickstart.md

**Tests**: 规格 FR-014 要求单元与真机测试，本任务清单包含测试任务。

**Organization**: 按用户故事分阶段；每个阶段对应一个 commit。

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup（commit 1）

**Purpose**: 依赖、导出与预设行的接线。

- [X] T001 在 `package.json` 的 `dependencies` 加入精确 `dsh-bash-native: 0.3.8`，运行 `pnpm install` 更新 `pnpm-lock.yaml`；如安装被 `minimumReleaseAge` 拒绝，把 `dsh-bash-native@0.3.8` 加入 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`
- [X] T002 在 `package.json` 新增 `./lite-bash-executor` 导出，并在 `tsdown.config.ts` 的 host 入口加入 `'lite-preset'` 与 `'lite-bash-executor'`
- [X] T003 新增 `src/lite-bash-executor.ts`：`export { default } from 'dsh-bash-native';`
- [X] T004 修改 `cordis.patch.yml` 的 `preset-lite` 行 `name` 为 `dsh-plugin-practical-tool-bundle/lite-preset`，`config` 保持不变

---

## Phase 2: Foundational（commit 2）

**Purpose**: 探测、组合与注册的共享实现；阻塞全部用户故事。

- [X] T005 新增 `src/lite-preset/compose.ts`：纯函数 `composeLitePlugins(config, platform, ready)`，Windows 就绪时把 `tool-pwsh` 行 `disabled` 置为 `true` 并插入 `lite-bash-shell` 组；未就绪与非 Windows 原样返回
- [X] T006 新增 `src/lite-preset/probe.ts`：`probeBashEngine()` 用 `createRequire` 定位 dsh-bash-native 包根，校验 `engine.lock.json.artifact` 的 `bytes`/`sha256`，以 10 秒超时同步执行引擎 `--version`；失败返回 `{ready:false, enginePath, reason}`，不抛异常
- [X] T007 新增 `src/lite-preset/index.ts`：导出 `name`、`inject: ['agentPresets']`、`apply`，在 `apply` 上设置 `Symbol.for('cordis.group')`；Windows 探测并组合，`ctx.agentPresets.register(definition)`，`ctx.effect` 注销；未就绪时 `ctx.logger.warn` 一条
- [X] T008 在 `src/lite-preset/index.ts` 处理 `Duplicate agent preset: lite`：记录 warning，保留旧注册
- [X] T009 运行 `pnpm typecheck` 与 `pnpm lint --diagnostic-level=error`，修正类型与 lint 问题

---

## Phase 3: User Story 1 - Windows 提供 bash（P1，commit 3）

**Goal**: Windows 引擎就绪时，简洁模式只提供 `bash`，16 个可见工具。

**Independent Test**: 组合单元测试 + Windows 真机执行 POSIX 命令。

- [X] T010 [P] [US1] 新增 `tests/lite-preset.test.ts`：Windows 就绪组合的 `tool-pwsh` 停用、`lite-bash-shell` 组结构、执行器行 `confine:true`/`requireEngineOnLoad:false`、组内 `tool-bash`、工具名恰为 16
- [X] T011 [P] [US1] 新增 `tests/lite-preset-probe.test.ts`：临时目录伪造锁与引擎，覆盖缺锁、缺文件、大小不符、哈希不符、启动失败、启动成功
- [X] T012 [P] [US1] 更新 `tests/package-pack.test.ts`：断言 `./lite-bash-executor` 导出与 `dist/lite-bash-executor.mjs`、`dist/lite-preset.mjs` 进入发布内容
- [X] T013 [US1] 更新 `tests/lite-preset.test.ts` 中既有断言：`preset-lite` 行模块名改为本包模块、`plugins` 仍含 16 工具
- [X] T014 [US1] 运行 `pnpm test:code`，全部通过

---

## Phase 4: User Story 4 - 引擎失败回退（P1，commit 4）

**Goal**: 引擎不可用时保持 `pwsh`、16 工具与 warning。

**Independent Test**: 单元模拟未就绪 + Windows 真机移除引擎。

- [X] T015 [US4] 在 `tests/lite-preset.test.ts` 增加 Windows 未就绪用例：`tool-pwsh` 原样启用、无 shell 组、工具名 16
- [X] T016 [US4] 在 `tests/lite-preset.test.ts` 增加注册模块用例：未就绪时调用一次 warning，内容含引擎路径与原因；注册抛错时不吞异常
- [X] T017 [US4] 在 `tests/lite-preset.test.ts` 增加重复 id 用例：`Duplicate agent preset: lite` 被降级为 warning
- [X] T018 [US4] 运行 `pnpm test:code` 与 `pnpm typecheck`

---

## Phase 5: User Story 2 - 权限、工作目录与后台（P1，commit 5）

**Goal**: bash 遵守宿主工具契约。

**Independent Test**: Windows 真机三种权限模式 + 后台任务。

- [X] T019 [US2] 核对 `@deepseek-ai/dsh-tool-bash` 的参数与 `jobs` 注入未被执行器桥接改变；在 `tests/lite-preset.test.ts` 固定组内 `tool-bash` 行只含 `id`/`name`
- [X] T020 [US2] Windows 真机：`workspace-write` 工作区外写入被拒并带沙箱标记，`danger-full-access` 写入成功
- [X] T021 [US2] Windows 真机：`workdir` 执行 `pwd`、`run_in_background` + `job_output`、长输出截断

---

## Phase 6: User Story 3 - 非 Windows 与其它预设（P2，commit 6）

**Goal**: 平台与他人预设不变。

**Independent Test**: 组合单元测试与既有预设断言。

- [X] T022 [P] [US3] 在 `tests/lite-preset.test.ts` 增加非 Windows 用例：配置原样、无组、无 warning、不探测
- [X] T023 [P] [US3] 断言 `standard`、`ptc`、`minimal`、`cordis` 预设声明未被修改（复用既有测试或新增只读快照）
- [X] T024 [US3] 运行 `pnpm test:code`

---

## Phase 7: Polish（commit 7）

**Purpose**: 文档、元数据、完整检查与真机报告。

- [X] T025 [P] 更新 `README.md`：简洁模式在 Windows 使用 dsh-bash-native 的 bash、回退 pwsh、依赖体积
- [X] T026 [P] 更新 `docs/how-it-works.md` 与 `docs/known-risks.md`：注册模块、探针、回退、修复需重启、预设编辑限制
- [X] T027 [P] 更新 `locale/zh.json`、`locale/en.json` 与 `CHANGELOG.md` 分支条目
- [X] T028 运行 `pnpm format && pnpm check && pnpm build`
- [X] T029 运行 Windows 真机端到端（工具面、命令、权限、后台、回退、其它预设），写 `specs/037-lite-bash-native/real-device-report.md`
- [X] T030 清理临时 profile 与 GUI 进程，确认仓库无临时文件

---

## Phase 8: Release（commit 8 及远端操作）

**Purpose**: 合并 PR、发版并验证 npm 发布。

- [ ] T031 提交全部变更，推送 `feat/037-lite-bash-native`，创建 PR
- [ ] T032 等待 CI 通过；修复失败并重跑
- [ ] T033 合并 PR，删除分支与 worktree
- [ ] T034 从最新 `main` 建发布分支，`npm version patch --no-git-tag-version`，运行 `node scripts/release-archive.mjs`，提交并发起发布 PR
- [ ] T035 合并发布 PR；在合并提交上打 `v<version>` 标签并推送，触发 npm trusted publishing
- [ ] T036 验证 CI publish job 成功、npm 上版本可见、tag 与包版本一致

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → Phase 3；Phase 4 依赖 Phase 2/3 的组合与注册实现。
- Phase 5、6 依赖 Phase 2；文档与真机在实现稳定后执行。
- Phase 8 依赖全部检查与真机通过。

## Parallel Opportunities

- T001/T002/T003 可并行（不同文件）。
- T010/T011/T012 可并行（不同测试文件）。
- T025/T026/T027 可并行（不同文档）。
- 真机用例 T020/T021 可同轮执行。

## Implementation Strategy

先完成 Phase 1-2 得到可注册的 lite；Phase 3 验证 Windows 正常路径，Phase 4 验证回退；随后补齐平台边界、文档与真机，最后合并与发版。