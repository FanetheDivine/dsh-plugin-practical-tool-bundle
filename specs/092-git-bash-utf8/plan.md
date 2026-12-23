# Implementation Plan: Windows Git Bash UTF-8 环境变量注入

**Branch**: `feat/092-git-bash-utf8` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

在 Windows 平台上由插件统一为 DSH 拉起的终端进程与 Git Bash 执行器补全 `LANG=C.UTF-8`：在 `src/git-bash-utf8.ts` 实现纯环境变量合并函数与可逆 `ctx.subprocess.spawnTerminal` 包装器，在 `src/sidebar-file-tools/index.ts` 通过 `ctx.inject(['subprocess'], ...)` + `ctx.effect` 挂载并在停用时还原，在 `src/bash-instead-of-pwsh/executor.ts` 的 `GitBashExecutor.execute` 中为每次 Agent `bash` 执行合并 `LANG=C.UTF-8`。保留调用方、受管 `dshEnv` 与宿主中已有非 `C`/`POSIX` 区域配置及显式 `undefined` 墓碑，非 Windows 平台透传不动。

## Technical Context

**Language/Version**: TypeScript 5.x（`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`），Node.js 24+

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/dsh-subprocess`、`@deepseek-ai/dsh-bash-local`（全部仅作 type-only 或既有运行时宿主契约）

**Storage**: N/A（纯内存运行态副作用，不写盘、不改写用户 `~/.bashrc`）

**Testing**: Vitest（`pnpm test:code` 纯 Node 环境，依赖注入 `platform` 与 `baseEnv`，零本机探测）、`tsdown` 产物校验（`pnpm test:dist`）与四重隔离 DSH `0.3.0-rc.2` 实机 Playwright / PTY 验证

**Target Platform**: Windows 宿主端（`process.platform === 'win32'` 生效；macOS / Linux 透传保持原样）

**Project Type**: DSH 宿主端插件（`sidebar-file-tools` 与 `agent-optimization` / `bash-instead-of-pwsh`）

**Performance Goals**: 环境变量检查与注入为纯对象扫描（单次调用 < 0.05 ms），不引入额外子进程探测或同步 I/O

**Constraints**: 严格大小写无关匹配 Windows 环境变量名；不覆盖已有非 `C`/`POSIX` 区域设置与显式 `undefined` 墓碑；停用功能行必须精准还原 `ctx.subprocess.spawnTerminal`

**Scale/Scope**: 新增 1 个共享模块 `src/git-bash-utf8.ts`、2 处接入（`src/sidebar-file-tools/index.ts`、`src/bash-instead-of-pwsh/executor.ts`）、1 个纯函数单测文件 `tests/git-bash-utf8.test.ts`（并补充 `tests/bash-instead-of-pwsh.test.ts` 用例）与文档同步

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **原则 I（宿主依赖版本）**：不新增任何第三方或 `@deepseek-ai/*` 依赖，`package.json` 与锁文件不变。✅
- **原则 II（测试原则）**：
  - 纯 Node 单测覆盖正常输出与全部分支：Windows/非 Windows 平台、大小写无关 `LANG`/`LC_ALL`/`LC_CTYPE`、`C`/`POSIX` 提升、显式 `undefined` 墓碑保留、`spawnTerminal` 包装/透传/还原/不可写/被二层改写降级、`GitBashExecutor` 合并与保留；零本机探测与假 DOM。✅
  - 涉及宿主装载与交互终端行为，按 `.dsh/skills/real-device-test/SKILL.md` 在隔离 DSH `0.3.0-rc.2`（无 `~/.bashrc` 的临时 `USERPROFILE`/`HOME` 或隔离环境）实机验证侧栏 `bash -i` `LANG=C.UTF-8` 生效、中文粘贴退格与热停用还原。✅
- **原则 III（文档结构）**：同步更新 `README.md`、`rows/sidebar-file-tools/locale/{zh,en}.json`、`rows/agent-optimization/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md`、`CHANGELOG.md`（写入 `## Unreleased`），文件/函数/常量注释完整。✅
- **原则 IV（质量门禁）**：收口运行 `pnpm format && pnpm run full-check` 退出码为 `0`。✅
- **原则 V（公开引用）**：全部跟踪文件仅含仓库内相对路径或公网 URL，无本机绝对路径。✅
- **原则 VI（前端 UI 风格）**：不涉及前端 UI 组件变更（不适用）。✅
- **原则 VII（脚本输出克制）**：不新增或修改工作流/skill 轮询脚本（不适用）。✅

## Project Structure

### Documentation (this feature)

```text
specs/092-git-bash-utf8/
├── spec.md              # 需求规格
├── research.md          # 宿主源码调研与技术决策
├── plan.md              # 本实现计划
├── data-model.md        # 环境变量解析输入/输出与桥接状态模型
├── quickstart.md        # 隔离实机端到端验证步骤
└── tasks.md             # 任务拆分（/speckit-tasks 生成）
```

### Source Code (repository root)

```text
src/
├── git-bash-utf8.ts                     # 新增：resolveGitBashUtf8Env 纯函数与 installTerminalUtf8Bridge 可逆包装器
├── sidebar-file-tools/
│   └── index.ts                         # 修改：ctx.inject(['subprocess']) 挂载 TerminalUtf8Bridge
└── bash-instead-of-pwsh/
    └── executor.ts                      # 修改：GitBashExecutor.execute 注入 LANG=C.UTF-8

tests/
├── git-bash-utf8.test.ts                # 新增：纯函数与桥接器全边界单测
└── bash-instead-of-pwsh.test.ts         # 修改：补充 GitBashExecutor UTF-8 env 注入断言
```

**Structure Decision**: 将纯环境变量判定与 `spawnTerminal` 可逆包装集中在 `src/git-bash-utf8.ts`，供 `sidebar-file-tools` 与 `bash-instead-of-pwsh` 共同复用，`tsdown` 会自动打包进宿主入口而不新增 `exports` 或外部依赖。

## Complexity Tracking

无偏离宪章条款。
