# Tasks: Git Bash Execution Backend for `bash-instead-of-pwsh`

**Input**: Design documents from `/specs/041-gitbash-backend/`

**Prerequisites**: plan.md (Approved), spec.md (Approved), research.md, data-model.md, quickstart.md

**Tests**: Required by Constitution Principle II (every code change MUST have synchronized tests).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Maps to user stories in `spec.md` (`US1`, `US2`, `US3`, `US4`)

---

## Phase 1: Setup (Dependency & Package Configuration)

**Purpose**: Remove `dsh-bash-native` dependency and refresh lockfile/environment in the worktree.

- [X] T001 Remove `dsh-bash-native` from `package.json` dependencies and `dsh-bash-native@0.3.8` from `pnpm-workspace.yaml`
- [X] T002 Run `pnpm install` to update `pnpm-lock.yaml` and ensure worktree dependencies are installed cleanly

**Checkpoint**: `dsh-bash-native` is completely removed from dependencies and workspace config; `pnpm-lock.yaml` is clean.

---

## Phase 2: Foundational (Core Git Bash Discovery, Executor & Host Plugin Loader)

**Purpose**: Build the local Git Bash discovery probe, `LocalBashExecutor`-based `GitBashExecutor`, and runtime loader for `@deepseek-ai/dsh-bash-local` + `@deepseek-ai/dsh-tool-bash`.

- [X] T003 [P] Rewrite local Git Bash discovery and verification probe in `src/bash-instead-of-pwsh/probe.ts` (priority: `config.bashPath` -> `DSH_GIT_BASH_PATH` -> registry `GitForWindows` -> `PATH` `git.exe` -> common install paths; prefer `bin\bash.exe`; exclude WSL and rubash shims; verify via `--version`)
- [X] T004 [P] Create `GitBashExecutor` class factory in `src/bash-instead-of-pwsh/executor.ts` extending host `LocalBashExecutor` to execute `[bashPath, '-c', spec.command]` with `sandboxMode = undefined`
- [X] T005 Update `src/bash-instead-of-pwsh/host-plugins.ts` to resolve `@deepseek-ai/dsh-bash-local` and `@deepseek-ai/dsh-tool-bash` from running DSH install and assemble `ShellPlugins` with `createGitBashExecutor(LocalBashExecutor, bashPath)`
- [X] T006 [P] Rewrite `tests/bash-instead-of-pwsh-probe.test.ts` to cover all discovery sources, override priority, WSL/rubash exclusion, `--version` validation, and live Windows Git Bash detection

**Checkpoint**: Local Git Bash probe and executor factory are implemented and verified by unit tests.

---

## Phase 3: User Story 1 - `danger-full-access` Local Git Bash Execution & Dynamic Mode Sync (Priority: P1) 🎯 MVP

**Goal**: Replace `pwsh` with local Git Bash `bash` only for `danger-full-access` (or sandboxless) sessions on Windows, dynamically syncing on `sandbox/mode` events and restoring `pwsh` on restricted modes or unload.

**Independent Test**: Verify via unit tests in `tests/bash-instead-of-pwsh.test.ts` that `danger-full-access` mounts Git Bash, `read-only`/`workspace-write` keeps `pwsh`, `session/event` (`sandbox/mode`) dynamically mounts/releases, unavailable Git Bash warns and keeps `pwsh`, and non-Windows skips silently.

- [X] T007 [US1] Update `src/bash-instead-of-pwsh/compose.ts` with `SandboxMode`, `isSandboxModeEligible`, `shouldSwap`, `unavailableWarning`, and `HOST_PLUGINS_WARNING`
- [X] T008 [US1] Update `src/bash-instead-of-pwsh/index.ts` and `src/bash-instead-of-pwsh.ts` to support optional `Config` (`bashPath`), query `sandboxPolicy.resolve({ session })`, restrict swap to eligible modes, listen to `session/event` (`sandbox/mode`) with `{ global: true }` for live mount/unmount, and re-verify eligibility after async mount
- [X] T009 [US1] Update `tests/bash-instead-of-pwsh.test.ts` to test `GitBashExecutor` execution, `danger-full-access` vs restricted mode gating, absent `sandboxPolicy`, live `sandbox/mode` transitions, concurrent mount race rollback, and unload restoration

**Checkpoint**: User Story 1 works independently and passes all unit tests.

---

## Phase 4: User Story 2 & User Story 3 - Git Bash Description, Error Hint Decorator & `slim-tool-schema` Cleanup (Priority: P1/P2)

**Goal**: Update `bash` tool `description` with Git Bash argv & MSYS path conversion caveats; append English Git Bash troubleshooting hint on foreground failures/timeouts/non-abort errors while preserving `parseExitStatus` trailing markers; remove `bash`/`pwsh` description overwrite from `slim-tool-schema`.

**Independent Test**: Verify `BASH_DESCRIPTION`, `decorateBashTool` (foreground non-zero exit, signal, timeout, exit 0, aborted, background/promoted, execute errors, idempotency, `parseExitStatus` compatibility), and `slim-tool-schema` preserving original descriptions.

- [X] T010 [P] [US2] [US3] Update `src/bash-instead-of-pwsh/description.ts` with updated `BASH_DESCRIPTION`, `GIT_BASH_ERROR_HINT`, `appendGitBashHint`, `decorateErrorWithGitBashHint`, and `decorateBashTool` (idempotent wrapper preserving trailing `[exit code: N]` / `[killed by signal: X]` for `parseExitStatus`)
- [X] T011 [P] [US2] Remove `SLIM_BASH_DESCRIPTION`, `SLIM_PWSH_DESCRIPTION`, and description overwrite in `src/slim-tool-schema/transform.ts` and update comments in `src/slim-tool-schema/index.ts`
- [X] T012 [US2] [US3] Wire `decorateBashTool` into `src/bash-instead-of-pwsh/index.ts` (initial mount and `tools/change` re-registration) and export public helpers from `src/bash-instead-of-pwsh.ts`
- [X] T013 [P] [US2] Update `tests/slim-tool-schema.test.ts` to verify only `sandbox_permissions` and `justification` are stripped while top-level `description` of `bash`, `pwsh`, `edit`, and `write` stays unchanged
- [X] T014 [P] [US2] [US3] Add comprehensive tests in `tests/bash-instead-of-pwsh.test.ts` covering Git Bash description clauses, `appendGitBashHint` + `parseExitStatus` compatibility, foreground failure/timeout/signal/exit-0/abort/background/promoted cases, and infrastructure error decoration

**Checkpoint**: User Stories 1, 2, and 3 are fully implemented and passing tests.

---

## Phase 5: User Story 4 - User-Focused Text & Documentation Rewrite (Priority: P2)

**Goal**: Rewrite and simplify `README.md` and plugin/row metadata from a concise user perspective (capabilities + key limitations), and update developer docs (`docs/`, `AGENTS.md`, `cordis.patch.yml`, `CHANGELOG.md`).

**Independent Test**: Review all updated Markdown and JSON metadata files; run `tests/metadata.test.ts` and `tests/dependency-versions.test.ts`.

- [X] T015 [P] [US4] Rewrite `README.md` into a concise, readable user-perspective guide covering each tool's functionality and limitations
- [X] T016 [P] [US4] Update `locale/zh.json`, `locale/en.json`, `rows/bash-instead-of-pwsh/locale/zh.json`, `rows/bash-instead-of-pwsh/locale/en.json`, `rows/slim-tool-schema/locale/zh.json`, `rows/slim-tool-schema/locale/en.json`, and `package.json` description
- [X] T017 [P] [US4] Update `cordis.patch.yml`, `AGENTS.md`, `docs/how-it-works.md`, `docs/known-risks.md`, `docs/development.md`, and `CHANGELOG.md`

**Checkpoint**: All user-facing texts, metadata, and developer docs are synchronized and follow Constitution Principle III & V.

---

## Phase 6: Polish & Verification

**Purpose**: Full formatting, linting, typecheck, code tests, build, dist tests, and commit hygiene before PR & release.

- [X] T018 Run `pnpm format && pnpm check && pnpm build` and verify zero errors across typecheck, biome, code tests, dist build, and dist/package-pack tests
- [X] T019 Review `git diff origin/main` for Constitution Principle V (no local paths or secrets) and mark all completed tasks `[X]`

---

## Dependencies & Execution Order

- **Phase 1 (Setup)** → **Phase 2 (Foundational)** → **Phase 3 (US1)** → **Phase 4 (US2 & US3)** → **Phase 5 (US4)** → **Phase 6 (Polish)**.
- Per `AGENTS.md`, each phase produces a dedicated commit.
- Tasks marked `[P]` within a phase operate on disjoint files and can be edited together.
