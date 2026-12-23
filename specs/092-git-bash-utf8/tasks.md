# Tasks: Windows Git Bash UTF-8 环境变量注入

**Input**: Design documents from `/specs/092-git-bash-utf8/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Belongs to a User Story (`US1`, `US2`)

---

## Phase 1: Foundational (Pure UTF-8 Env Resolver & Terminal Bridge)

**Purpose**: 建立共享纯环境变量判定函数 `resolveGitBashUtf8Env` 与可逆宿主终端包装器 `installTerminalUtf8Bridge`。

### Tests for Phase 1

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T001 编写 `resolveGitBashUtf8Env` 与 `installTerminalUtf8Bridge` 纯函数单测（覆盖 `GitBashUtf8EnvInput.platform`、`GitBashUtf8EnvInput.explicitEnv`、`GitBashUtf8EnvInput.dshEnv`、`GitBashUtf8EnvInput.baseEnv`、大小写无关匹配、`C`/`POSIX` 提升、显式 `undefined` 墓碑保留、非 Windows 透传及 `TerminalUtf8Bridge` 包装/不可写降级/链式改写不破坏还原） in `tests/git-bash-utf8.test.ts`

### Implementation for Phase 1

- [X] T002 实现 `resolveGitBashUtf8Env` 与 `installTerminalUtf8Bridge`（严格按 `data-model.md` 的 `GitBashEnvMap`、`GitBashUtf8EnvInput` 与 `TerminalSubprocessLike` 约束实现） in `src/git-bash-utf8.ts`

**Checkpoint**: 纯函数单测全部通过。

---

## Phase 2: User Story 1 - 侧栏终端自动注入 `LANG=C.UTF-8` (Priority: P1) 🎯 MVP

**Goal**: 在 Windows 启用 `sidebar-file-tools` 时自动包装 `ctx.subprocess.spawnTerminal` 注入 `LANG=C.UTF-8`，并在功能行停用或卸载时还原宿主原方法。

**Independent Test**: 单测验证 `sidebar-file-tools` 宿主 `apply()` 对 `ctx.subprocess.spawnTerminal` 的挂载、卸载还原与缺失 `subprocess` 安全降级；隔离实机验证侧栏 `bash -i` 的 `LANG=C.UTF-8` 与中文粘贴退格。

### Tests for User Story 1

- [X] T003 [US1] 在 `sidebar-file-tools-host.test.ts` 补充 `ctx.subprocess.spawnTerminal` 挂载注入、保留调用方 `LANG` 与 `_dispose()` 还原的单元测试 in `tests/sidebar-file-tools-host.test.ts`

### Implementation for User Story 1

- [X] T004 [US1] 在 `sidebar-file-tools` 宿主入口新增独立的 `ctx.inject(['subprocess'], ...)` 副作用挂载 `installTerminalUtf8Bridge`（不影响现有 `connection` 路由注入且安全处理缺失 `subprocess`） in `src/sidebar-file-tools/index.ts`

**Checkpoint**: US1 全部单测与 `pnpm format && pnpm check` 通过，MVP 侧栏终端 UTF-8 自动注入完成。

---

## Phase 3: User Story 2 - Agent `bash` 工具执行器自动注入 `LANG=C.UTF-8` (Priority: P2)

**Goal**: 在 Windows `bash-instead-of-pwsh` 的 `GitBashExecutor.execute` 中为每次 Agent `bash` 命令执行补全 `LANG=C.UTF-8`，尊重调用方、`dshEnv` 与宿主已有区域设置。

**Independent Test**: 纯单测验证 `GitBashExecutor.execute` 对 `spec.env` 的补全与大小写无关保留逻辑。

### Tests for User Story 2

- [X] T005 [US2] 在 `bash-instead-of-pwsh.test.ts` 补充 `GitBashExecutor` 自动补全 `LANG=C.UTF-8` 及尊重显式 `env`/`dshEnv` 与非 Windows 透传的单元测试 in `tests/bash-instead-of-pwsh.test.ts`

### Implementation for User Story 2

- [X] T006 [US2] 在 `GitBashExecutor.execute` 中调用 `resolveGitBashUtf8Env` 合并目标 `spec.env` 后再传给 `executeArgv` in `src/bash-instead-of-pwsh/executor.ts`

**Checkpoint**: US1 与 US2 单测全部通过，`pnpm format && pnpm check` 通过。

---

## Phase 4: 文档、元数据与变更日志同步

**Purpose**: 按宪章原则 III 同步用户文档、元数据、工作机制、风险说明与 `CHANGELOG.md`。

- [X] T007 [P] 在终端与 pwsh 替换说明中补充自动注入 `LANG=C.UTF-8` 解决 Git Bash 中文粘贴与路径显示异常 in `README.md`
- [X] T008 [P] 更新 `sidebar-file-tools` 与 `agent-optimization` 双语行描述以说明自动注入 UTF-8 环境 in `rows/sidebar-file-tools/locale/zh.json`, `rows/sidebar-file-tools/locale/en.json`, `rows/agent-optimization/locale/zh.json`, `rows/agent-optimization/locale/en.json`
- [X] T009 [P] 更新机制说明、文件测试地图与已知风险文档，记录 `ctx.subprocess.spawnTerminal` 包装与 `GitBashExecutor` 的 `LANG=C.UTF-8` 注入逻辑及兼容性边界 in `docs/how-it-works.md`, `docs/development.md`, `docs/known-risks.md`
- [X] T010 [P] 在 `CHANGELOG.md` 的 `## Unreleased` 下新增本次 Windows Git Bash UTF-8 注入条目 in `CHANGELOG.md`

---

## Phase 5: Quality Gates & Isolated Real-Device Verification

**Purpose**: 审查测试与宪章合规性，运行全量构建门禁，并在无 `~/.bashrc` 干扰的隔离 DSH `0.3.0-rc.2` 宿主上完成实机验证。

- [X] T011 审查全部新增源码、注释与单元测试是否符合宪章原则 II/III/V，并运行 `pnpm format && pnpm run full-check` 验证退出码 `0`
- [X] T012 按 `.dsh/skills/real-device-test/SKILL.md` 与 `specs/092-git-bash-utf8/quickstart.md` 在隔离 DSH `0.3.0-rc.2` 宿主执行实机验证（无 `~/.bashrc` 影响下的 `bash -i` `echo "$LANG"` 为 `C.UTF-8`、粘贴 `你好世界` 后 4 次退格逐字清空且 `$ ` 完整、停用 `sidebar-file-tools` 后恢复、全量基线 `run-test.mjs` 与 `browser-test.mjs` 通过、零控制台报错）并清理隔离目录

---

## Phase 6: Issue Convergence (`I-001` — Cordis Service Proxy Unwrap)

**Purpose**: 修复 `mountSidebarTerminalUtf8` 对 Cordis `Service` Proxy 的误判，确保停用 `sidebar-file-tools` 时完整还原宿主 `spawnTerminal`。

- [X] T013 [US1] 在 `tests/sidebar-file-tools-host.test.ts` 补充基于真实 `@deepseek-ai/cordis` `Context` 与 `Service` 的挂载与 `fiber.dispose()` 还原单元测试 in `tests/sidebar-file-tools-host.test.ts`
- [X] T014 [US1] 在 `src/sidebar-file-tools/index.ts` 通过 `subCtx.get('subprocess' as never) ?? subCtx.subprocess` 解析底层真实服务实例传给 `installTerminalUtf8Bridge` in `src/sidebar-file-tools/index.ts`

---

## Dependencies & Execution Order

- **Phase 1 (Foundational)**: T001 → T002（阻塞 US1 与 US2）。
- **Phase 2 (US1 - Terminal Bridge)**: 依赖 Phase 1；T003 → T004。
- **Phase 3 (US2 - GitBashExecutor)**: 依赖 Phase 1；T005 → T006（可与 Phase 2 并行，实际顺序推进保持每阶段 1 commit）。
- **Phase 4 (Docs)**: T007–T010 互相独立，可并行编辑后合并提交。
- **Phase 5 (Verification)**: 依赖 Phase 1–4 全部完成；T011 → T012。
