---
description: "Task list for change_workdir tool, bash/pwsh workdir removal, and Worktree config removal"
---

# Tasks: change_workdir 工具、bash/pwsh workdir 移除与 Worktree 配置清理

**Input**: Design documents from `specs/076-change-workdir-tool/`

**Prerequisites**: `plan.md` (`Approved`), `spec.md` (`Approved`), `research.md`, `data-model.md`, `contracts/change-workdir-tool.md`, `quickstart.md`

**Tests**: 按宪章原则 II（测试同步），新增 `tests/change-workdir.test.ts` 并同步更新/清理相关源码测试与产物测试。

**Organization**: 按独立可验证的用户故事与阶段组织，每个阶段完成后统一勾选 `[X]` 并形成独立实施 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成依赖）
- **[Story]**: 对应用户故事（`US1`～`US6`）

---

## Phase 1: Setup & Foundational（工作树环境与路径解析基座）

**Purpose**: 准备 worktree 依赖环境并实现工作区根目录与宽松子路径规范化、真实路径包含校验模块。

- [X] T001 确认 `worktrees/076-change-workdir-tool` 依赖就绪（执行 `pnpm install --frozen-lockfile` 并验证基础命令可用）
- [X] T002 实现工作区路径解析与边界校验模块 `src/change-workdir/path.ts`：以 `session.header.cwd ?? defaultDirectory` 为工作区根，将 `undefined`、空串、空白串、`'.'`、`'./'` 及纯 `'/'` 段解析为根目录；其余非 `\0` 字符串按工作区基准宽松解析（含单前导 `/` 子路径与工作区内绝对路径），优先经 `ctx.fs.resolve`/`contains`/`stat`/`processPath`（并带本地 `realpath`/`within` 回退）校验规范真实路径位于工作区之内且为目录

**Checkpoint**: `src/change-workdir/path.ts` 独立就绪，无外部未决依赖。

---

## Phase 2: `change_workdir` 核心工具与路径校验（US1, US2, US4）🎯 MVP

**Goal**: 实现 `change_workdir` 工具定义、工作目录提交与越界/无效路径拦截，并在单元测试中覆盖所有路径与边界用例。

**Independent Test**: 运行 `pnpm vitest run tests/change-workdir.test.ts`，验证子目录切换、根目录复位、越界与外指符号链接拒绝、重复切同目录不冗余提交以及 `{ cwd, workspace }` 返回值。

- [X] T003 [US1] [US2] [US4] 实现 `src/change-workdir/index.ts` 中的 `change_workdir` 工具注册与执行器：校验 `exec.agent` 与 `ctx.workingDirectory`，调用 `path.ts` 解析与校验目标，经 `ctx.workingDirectory.set()` 提交变更并返回 `{ cwd, workspace }`（`render` 输出 `JSON.stringify(value)`），同时遵循 `contracts/change-workdir-tool.md` 错误语义
- [X] T004 [US1] [US2] [US4] 新建 `tests/change-workdir.test.ts` 覆盖：省略/`undefined`/`""`/空白/`"/"`/`"///"`/`"."`/`"./"` 复位、相对子路径与 `/sub` 切换、二次切换基于初始工作区、处于 worktree 时基准不变、`../` 与外指符号链接拒绝、不存在目录与普通文件拒绝、`\0` 与无 Agent 报错、同目录无重复提交

**Checkpoint**: `change_workdir` 核心工具行为与测试全部通过。

---

## Phase 3: 跨预设可用、`agent-tools` 配置开关与前端面板（US3）

**Goal**: 将 `changeWorkdir` 接入 `agent-tools` 行第四个默认开启开关，支持热切换与 Plugins 页配置面板编辑。

**Independent Test**: 运行 `pnpm vitest run tests/agent-tools.test.ts tests/client-agent-tools.test.ts`，验证 `changeWorkdir` 默认开启、volatile 热切换、原生与 PTC 预设注册/注销以及配置面板 4 个开关渲染与差异写入。

- [X] T005 [US3] 更新 `src/agent-tools/index.ts` 与 `cordis.patch.yml`：在 `AgentToolsConfig` 与 `Config`（volatile）新增默认开启的 `changeWorkdir` 字段，在 `mountFeature` 接入 `changeWorkdir` 子插件，并在 `cordis.patch.yml` 写入 `changeWorkdir: true`
- [X] T006 [P] [US3] 更新 `src/client/agent-tools.tsx` 与 `src/client/locales.ts`：在 `AgentToolsConfigDraft`、差异操作与表单中增加 `changeWorkdir` 原生 `Switch`，补齐中英文字典键 `agentTools.changeWorkdir.label` 与 `agentTools.changeWorkdir.hint`
- [X] T007 [US3] 更新 `tests/agent-tools.test.ts` 与 `tests/client-agent-tools.test.ts`：覆盖 `changeWorkdir` 默认值、热开关子插件挂载/释放、原生与 PTC 预设发现以及 4 开关配置面板渲染与 `set` 差异操作

**Checkpoint**: `agent-tools` 行完整支持 `changeWorkdir` 后端热切换与前端面板配置。

---

## Phase 4: 移除 `bash` 与 `pwsh` 的 `workdir` 参数及多能力协调（US5 / I-001）

**Goal**: 当 `changeWorkdir` 开启时，从原生、PTC 与 Git Bash 替换后的 `bash`/`pwsh` 中移除 `workdir` 参数、清理工具描述引导并剥离运行时入参，且与 `slimToolSchema`、`bashInsteadOfPwsh` 任意组合均无冲突、热卸载精确恢复。

**Independent Test**: 运行 `pnpm vitest run tests/change-workdir.test.ts tests/slim-tool-schema.test.ts tests/agent-tools.test.ts tests/bash-instead-of-pwsh.test.ts`，验证 `workdir` 移除与恢复、描述清理及多能力协调零冲突。

- [X] T008 [US5] 扩展 `src/tool-change-coordinator.ts` 与 `src/slim-tool-schema/transform.ts` / `src/slim-tool-schema/index.ts`：按 `host.agents` 维护 `slimToolSchema` 与 `changeWorkdir` 裁剪意愿状态，对继承层 `bash`/`pwsh` 合成单一 `agent.ctx.tools.register()` 影子，避免同名重复注册冲突
- [X] T009 [US5] 实现 `src/change-workdir/shell-workdir.ts` 并在 `src/change-workdir/index.ts`、`src/bash-instead-of-pwsh/description.ts`、`src/bash-instead-of-pwsh/index.ts` 接入：移除 `bash`/`pwsh` 的 `workdir` 参数、清理描述中的 `workdir` 引导句（含 Git Bash `BASH_DESCRIPTION`）、包装 `execute`/`presentCall` 剥离 `workdir`，并对 `agent.ctx` 自有层（`bashInsteadOfPwsh`）提供 `WeakMap` 可逆原地补丁与精确恢复
- [X] T010 [US5] 在 `tests/change-workdir.test.ts`、`tests/agent-tools.test.ts`、`tests/slim-tool-schema.test.ts` 补充测试：覆盖 `bash`/`pwsh` 参数与描述清理、运行时 `workdir` 入参剥离、PTC SDK 绑定同步、`slimToolSchema` + `changeWorkdir` + `bashInsteadOfPwsh` 共存及开关独立关闭/恢复

**Checkpoint**: `I-001` 全部需求与边界场景验证通过。

---

## Phase 5: 移除「Worktree 配置」（US6 / I-002）

**Goal**: 从 `official-features` 中彻底删除「Worktree 配置」后端服务、HTTP 路由、启动默认目录覆写、`cordis.patch.yml` 字段、前端区块、字典与专属测试。

**Independent Test**: 运行 `pnpm vitest run tests/official-features-route.test.ts tests/client-official-features.test.ts tests/metadata.test.ts`，确认 `official-features` 仅保留两条路由与两区块面板且无 Worktree 残留引用。

- [X] T011 [US6] 删除 `src/official-features/worktree-config.ts`、`src/client/worktree-config.tsx`、`tests/worktree-config.test.ts` 与 `tests/client-worktree-config.test.ts`
- [X] T012 [US6] 更新 `src/rows.ts`、`src/official-features/index.ts`、`cordis.patch.yml`：移除 `WORKTREE_CONFIG_PATH`、`worktreeService` 初始化、启动自动写入宿主 `worktree` 行逻辑、`/worktree-config` 路由注册与 `official-features.config.worktree` 默认字段
- [X] T013 [P] [US6] 更新 `src/client/official-config-panel.tsx`、`src/client/locales.ts`、`rows/official-features/locale/zh.json` 与 `rows/official-features/locale/en.json`：移除 `WorktreeConfigSection`、`worktreeApi`、`worktreeConfig.*` 字典键及「Worktree 目录」描述
- [X] T014 [US6] 更新 `tests/official-features-route.test.ts` 与 `tests/client-official-features.test.ts`：路由断言由 3 条改为 2 条，面板顺序验证改为「上下文压缩配置 → 关闭的插件配置」

**Checkpoint**: `I-002` 全部清理与测试更新完成。

---

## Phase 6: 文档、元数据同步与全量门禁（Polish）

**Purpose**: 同步用户文档、开发者文档与 `issues.md` 状态，运行全量代码与产物检查。

- [X] T015 [P] 更新 `rows/agent-tools/locale/zh.json`、`rows/agent-tools/locale/en.json`、`README.md`、`docs/how-it-works.md`、`docs/development.md` 与 `docs/i18n.md`：补充 `changeWorkdir` 与 `bash`/`pwsh` `workdir` 移除说明，移除「Worktree 配置」路由/字典/测试/文件地图条目
- [X] T016 [P] 在 `specs/076-change-workdir-tool/issues.md` 将 `I-001` 与 `I-002` 状态更新为 `Resolved` 并补充产物链接
- [X] T017 运行 `pnpm format && pnpm check` 与 `pnpm run full-check`，确认源码检查、构建与 `dist` 产物测试全部通过

**Checkpoint**: 全部代码、测试、文档与产物检查通过，准备进入实机验证。

---

## Phase 7: 实机缺陷修复（I-003）

- [X] T018 [US3] [US5] （I-003）修复 `src/change-workdir/shell-workdir.ts` 中 `isCustomExecutorAgent` 与 `src/change-workdir/index.ts` 对可选服务的读取：仅在 `typeof host.get !== 'function'` 时回退直接属性访问并加 `try/catch` 兜底，并在 `tests/change-workdir.test.ts` 增加 Cordis Proxy 未注入属性拦截回归测试

---

## Phase 8: 路径解析基准与返回文案修订（I-004）

- [X] T019 [US1] [US2] [US4] （I-004）更新 `src/change-workdir/path.ts`：支持多风格路径（正/反斜杠、MSYS `/c/...`、Windows/POSIX 绝对路径与前导 `/` 工作区子路径），相对路径改为基于会话当前 `workingDirectory`（`currentDirectory`）解析，目标须为 `workspaceRoot` 或其子目录，并在越界或无效目录错误中返回 `"The workspace root is <workspaceRoot>. New working directory must ..."`
- [X] T020 [US1] [US2] [US4] （I-004）更新 `src/change-workdir/index.ts` 与 `docs/how-it-works.md`：传入当前 `workingDirectory.get(agent.session)` 作为相对解析基准，工具成功返回 `{ message: "This session's working directory has changed", cwd, workspace }` 且 `output.render` 输出 `"This session's working directory has changed"`
- [X] T021 [US1] [US2] [US4] （I-004）更新 `tests/change-workdir.test.ts`：覆盖相对当前 `workingDirectory`（`../sibling`、`.`、`packages\\app`）、MSYS `/c/...` 与多风格路径、错误消息含 `The workspace root is ...` 与成功渲染文本 `"This session's working directory has changed"`

---

## Phase 9: 工具描述、绝对优先解析顺序与复位/变更文案（I-005）

- [X] T022 [US1] [US2] [US4] （I-005）更新 `src/change-workdir/path.ts`：仅在省略 `path`、`undefined`、`""` 或空白串时回到 `workspaceRoot`；其余输入先尝试按绝对路径解析（含 MSYS `/c/...`、Windows 盘符、UNC 与 POSIX 绝对路径），再尝试基于当前 `workingDirectory` 按相对路径解析，均不符合要求再报错
- [X] T023 [US1] [US2] [US4] （I-005）更新 `src/change-workdir/index.ts` 与 `docs/how-it-works.md`：更新 `CHANGE_WORKDIR_DESCRIPTION` 与 `CHANGE_WORKDIR_PATH_DESCRIPTION`，回到工作区根目录返回 `"Working directory reset to workspace root"`，切到子目录返回 `"Working directory changed"`
- [X] T024 [US1] [US2] [US4] （I-005）更新 `tests/change-workdir.test.ts`：覆盖 `"/"` 不再复位而按越界/无效绝对路径报错、先绝对后相对解析顺序、以及 `"Working directory changed"` 与 `"Working directory reset to workspace root"` 两种成功文案

---

## Phase 10: 润色工具与 `path` 参数描述（I-006）

- [ ] T025 [US1] [US2] （I-006）更新 `src/change-workdir/index.ts` 与 `tests/change-workdir.test.ts`：去掉 `path` 描述中的括号与破折号补充解释，并补充描述无括号破折号断言

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2 → Phase 3 → Phase 4**：`change_workdir` 路径解析基座（T002）→ 核心工具与测试（T003-T004）→ `agent-tools` 行集成与前端开关（T005-T007）→ `bash`/`pwsh` `workdir` 移除及三能力影子协调（T008-T010）。
- **Phase 5（US6）**：与 Phase 2-4 无文件冲突（仅修改 `official-features` 与共享 `cordis.patch.yml`/`locales.ts`），按顺序执行确保单阶段清晰提交。
- **Phase 6（Polish）**：依赖 Phase 2-5 全部完成。
