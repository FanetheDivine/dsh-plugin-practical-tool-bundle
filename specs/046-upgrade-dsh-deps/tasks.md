---

description: "升级 DSH 依赖到 0.3.0-rc.1 的任务清单"
---

# Tasks: 升级 DSH 依赖到 `0.3.0-rc.1`

**Input**: Design documents from `specs/046-upgrade-dsh-deps/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事分阶段组织；`AGENTS.md` 规定每个阶段对应一个 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行任务（不同文件、无未完成前置依赖）
- **[Story]**: 所属用户故事（`US1`、`US2`）

---

## Phase 1: User Story 1 - 对齐 DSH 0.3.0-rc.1 依赖与白名单 (Priority: P1) 🎯 MVP

**Goal**: 将 `package.json`、`pnpm-workspace.yaml` 与 `pnpm-lock.yaml` 对齐到 `@deepseek-ai/dsh@0.3.0-rc.1` 及其声明的 Cordis / React 19 版本。

**Independent Test**: `pnpm install` 退出码为 0，且 `pnpm vitest run tests/dependency-versions.test.ts` 通过。

- [X] T001 [US1] 更新 `package.json` 中的 `@deepseek-ai/dsh-*` 锁定为 `0.3.0-rc.1`、新增 `@deepseek-ai/dsh-session-store@0.3.0-rc.1`（`peerDependencies` 与 `devDependencies`）、更新 `@deepseek-ai/cordis` 为 `~4.2.0`、`@deepseek-ai/cordis-plugin-loader` 为 `~1.2.0`，并升级 `react`/`react-dom` 至 `^19.3.1` 与 `@types/react`/`@types/react-dom` 至 `~19.3.0`
- [X] T002 [P] [US1] 更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`：全部 `@deepseek-ai/dsh-*` 更新为 `@0.3.0-rc.1`，新增 `@deepseek-ai/dsh-session-store@0.3.0-rc.1` 并清除旧版本条目
- [X] T003 [US1] 运行 `pnpm install` 刷新 `pnpm-lock.yaml`，并运行 `pnpm vitest run tests/dependency-versions.test.ts` 验证依赖一致性（依赖 T001、T002）

**Checkpoint**: 依赖树安装成功，版本一致性测试通过，提交 Phase 1 commit。

---

## Phase 2: User Story 2 - 源码、预设与测试兼容适配 (Priority: P2)

**Goal**: 完成 `0.3.0-rc.1` 包拆分、工具注册表改名、React 19 与前端源码路径迁移的兼容适配，确保源码检查与测试通过。

**Independent Test**: `pnpm typecheck && pnpm test:code` 全部通过。

- [X] T004 [P] [US2] 更新 `src/reasoning-reset/host.ts`：将 `appendPluginRecord` 的导出源由 `@deepseek-ai/dsh-session` 改为 `@deepseek-ai/dsh-session-store`
- [X] T005 [P] [US2] 更新 `src/slim-tool-schema/index.ts` 的 `CUSTOM_EXECUTOR_PATTERN` 以同时匹配 `tool-executor-*` 与 `tool-registry-*`（排除 `native`），并在 `tests/slim-tool-schema.test.ts` 补充 `@deepseek-ai/dsh-tool-registry-ptc` 用例
- [X] T006 [P] [US2] 更新 `tests/support/primitives.ts` 源码映射路径至 `@deepseek-ai/dsh-client-ui-primitives/src/client/...`，并更新 `vitest.config.ts` 别名正则覆盖 `/client` 后缀
- [X] T007 [US2] 运行 `pnpm typecheck` 与 `pnpm test:code`，按实测报错修复受影响的 `src/`、`tests/`、`tsdown.config.ts` 或 `cordis.patch.yml`（依赖 T003、T004、T005、T006）

**Checkpoint**: `pnpm typecheck` 与 `pnpm test:code` 全部通过，提交 Phase 2 commit。

---

## Phase 3: Polish & Cross-Cutting Concerns (Priority: P3)

**Goal**: 同步更新受影响的开发/风险文档，完成全量构建与产物回归验证，准备就绪以等待用户通知执行串行实机测试。

**Independent Test**: `pnpm format && pnpm check && pnpm build` 全部通过，跟踪文件无本地绝对路径。

- [ ] T008 [P] 更新 `docs/known-risks.md`（同步 `tool-registry-*` 规则及 `0.3.0-rc.1` 运行环境说明）并核对 `docs/development.md`
- [ ] T009 运行 `pnpm format && pnpm check && pnpm build` 完成全量格式、静态检查、源码测试、构建与产物测试验证，并复核宪章原则 V 公开引用约束（依赖 T007、T008）

**Checkpoint**: 升级与本地验证全部完成，提交 Phase 3 commit；等待用户通知后再串行执行 `real-device-test` 与收尾合并。

---

## Dependencies & Execution Order

- **Phase 1 (US1)** → **Phase 2 (US2)** → **Phase 3 (Polish)**
- Phase 1 内 T001 与 T002 可并行，之后执行 T003。
- Phase 2 内 T004、T005、T006 可并行，之后执行 T007。
- Phase 3 内 T008 完成后执行 T009 全量验证。

## Parallel Example

```text
Phase 1: T001 (package.json) || T002 (pnpm-workspace.yaml) -> T003 (pnpm install + test)
Phase 2: T004 (reasoning-reset) || T005 (slim-tool-schema) || T006 (primitives/vitest) -> T007 (typecheck + test:code)
```

## Notes

- 本期先完成 Phase 1–3（依赖升级与本地全量验证）并在每个 Phase 完成后分别提交 commit。
- 实机测试（`real-device-test`）与 PR 合并收尾按用户要求串行等待通知后执行。
