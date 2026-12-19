# Implementation Plan: 迁移插件模板测试体系、隔离实机脚本、轮询脚本与宪章 v3.0.0

**Branch**: `refactor/084-tests-scripts-constitution` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/084-tests-scripts-constitution/spec.md`

**Status**: Waived

## Open Decisions

无未决项。实现细节与模板 commit `3658e9f` 及当前仓库结构逐一对齐。

## Clarifications

### Session 2026-12-20

- [Exploration] `src/client/status.ts` 的 `startRowWatch` 增加可选 `env?: RowWatchEnv` 依赖注入参数（默认使用浏览器全局对象），用于 `tests/client-status.test.ts` 在纯 Node 环境脱离 `document`/`window` 全局桩确定性运行。
- [Exploration] `package.json` `exports` 中 10 个子路径 `types` 字段（`./sweeper`、`./reasoning-reset`、`./claude-skills`、`./restart`、`./mobile`、`./official-features`、`./codex-behavior`、`./lite-send-message`、`./sidebar-file-tools`、`./perf-optimization`）修正为 `./dist/<name>/index.d.ts`，与 `tsc -p tsconfig.build.json` 实际生成路径对齐。
- [Exploration] `setup-env.sh` 在独立 `test-workspace` 中预置 `README.md`、`src/sample.ts` 与 `notes/hello.txt`，满足本组合包 `browser-test.mjs` C5–C8 用例对文件树条目的定位需求。

## Review Record

- 2026-12-20 | Decision: Waived | Scope: current full document | Open items: none | Risks: 移除伪 DOM 与静态渲染单测后，前端 DOM 挂载与交互回归依赖四重隔离实机端到端验证；用户自主派发指令明确要求直接推进至合并 PR。

## Summary

将插件模板 `dsh-plugin-template` commit `3658e9f` 的全部优化迁移到 `dsh-plugin-practical-tool-bundle`：导出 `tsdown.config.ts` 单一事实源并修复 `package.json` `exports` 10 个错位 `types` 声明；按宪章 v3.0.0 原则 II 彻底清理非插件脚本、静态元数据、产物虚拟机模拟、假 DOM、`renderToStaticMarkup`、CSS 字面值、宿主机探测与真实短延时测试，保留并补强纯函数输入输出与边界单测；新增 `.specify/scripts/wait-*.sh` 克制输出轮询脚本并修复 `package.json` `release` 顺序；将 `.dsh/skills/real-device-test/` 升级为四重隔离并保持组合包全量端到端验证通过；将 `.specify/constitution.md` 升级至 v3.0.0 并同步模板、技能与文档。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9 / Bash（`.specify/scripts/` 与 `.dsh/skills/real-device-test/scripts/`）

**Primary Dependencies**: Vitest 4.1（纯 Node 环境，零 DOM 模拟）、Playwright 1.65（隔离实机端到端）、`yaml` ^2.9.1、`@deepseek-ai/dsh-*` `0.3.0-rc.2`、`gh` CLI

**Storage**: 单元测试使用按用例隔离的临时目录并在 `afterEach` 清理；实机测试使用隔离临时 `DSH_HOME` 与独立 `test-workspace`

**Testing**:
- `pnpm test:code`：纯 Node 函数输入输出与边界单元测试 + `dependency-versions.test.ts`
- `pnpm test:dist`：`package-pack.test.ts` + 单一事实源 `dist-freshness.ts`
- `.dsh/skills/real-device-test/`：四重隔离同版本 `@deepseek-ai/dsh` 端到端实机验证
- 非 TTY 轮询脚本验证：以模拟 `WORKTREE_GH` 校验 `wait-pr-checks.sh`、`wait-pr-merge.sh`、`wait-ci-run.sh`

**Target Platform**: 跨平台（Windows Git Bash / Linux / macOS）

**Project Type**: DSH 多行组合包插件（13 个宿主 ESM 入口 + 23 个浏览器产物）

**Constraints**:
- 不更改 `@deepseek-ai/dsh-*` 锁定版本（保持 `0.3.0-rc.2`）
- 保持 `README.md`、`locale/`、`rows/`、`cordis.patch.yml` 及全部功能行行为完整可用
- 实机测试强制四重隔离，严禁触碰 `~/.dsh` 或将仓库/worktree 作为工作区

## Constitution Check

| 原则 / 条款 | Phase 0 前核查 | Phase 1 设计后复核 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | PASS | PASS | 保持全部 `@deepseek-ai/dsh-*` 锁定 `0.3.0-rc.2`、`peerDependencies` 为 `>=0.3.0-rc.2`、`minimumReleaseAgeExclude` 一致 |
| II. 测试原则（2.5.0 → 3.0.0） | DEVIATION（见 Complexity Tracking） | DEVIATION（见 Complexity Tracking） | 移除 7 个废弃测试文件及保留文件中全部伪 DOM/`renderToStaticMarkup`/CSS/静态文案/宿主机探测/真实延时断言，仅测纯函数 I/O 与最小发布防线，同步修订宪章至 v3.0.0 |
| III. 文档结构 | PASS | PASS | 按 `data-model.md` 第 5 节单一归属映射更新 `docs/` 与技能，并维护 `CHANGELOG.md` |
| IV. 质量门禁 | PASS | PASS | 交付前执行 `pnpm format && pnpm run full-check`；同步升级原则 IV 为 `full-check` |
| V. 公开引用 | PASS | PASS | 全部跟踪文件仅使用公网 URL、仓库相对路径、占位符或 `127.0.0.1:<port>` |
| VI. 前端 UI 风格 | N/A | N/A | 不改变前端 UI 视觉或交互实现 |
| VII. 脚本输出克制（本次新增） | PASS | PASS | 轮询脚本与 `setup-env.sh` 遵守非 TTY 安全输出与日志隔离契约 |

## Project Structure

### Documentation (this feature)

```text
specs/084-tests-scripts-constitution/
├── spec.md
├── checklists/requirements.md
├── research.md
├── data-model.md
├── quickstart.md
├── plan.md
└── tasks.md
```

### Source Code & Governance Files (repository root)

```text
package.json                                 # 修复 10 个 exports.types 路径；修复 release 脚本顺序
tsdown.config.ts                             # 导出 HOST_ENTRIES 与 CLIENT_BUNDLE_FILES 单一事实源
vitest.config.ts                             # DIST_TESTS 仅保留 package-pack.test.ts；开启 clearMocks/restoreMocks
src/client/status.ts                         # startRowWatch 支持可选 RowWatchEnv 显式 DI

.specify/
├── constitution.md                          # 升级至 v3.0.0
├── templates/tasks-template.md              # 移除 Tests are OPTIONAL 冲突表述
└── scripts/
    ├── wait-pr-checks.sh                    # 新增：克制输出等待 PR CI 检查
    ├── wait-pr-merge.sh                     # 新增：克制输出等待 PR 合并或反馈
    └── wait-ci-run.sh                       # 新增：克制输出等待 Actions run

.dsh/skills/
├── speckit-tasks/SKILL.md                   # 移除按需写测试冲突表述
├── speckit-worktree-finish/SKILL.md         # 门禁改 full-check；轮询改调 wait-pr-*.sh
├── release/SKILL.md                         # 门禁改 full-check；轮询改调 wait-ci-run.sh
└── real-device-test/
    ├── SKILL.md                             # 更新四重隔离流程与组合包实机用例
    ├── references/cases.md                  # 同步隔离环境字段与用例矩阵
    ├── references/pitfalls.md               # 同步四重隔离排障项
    └── scripts/
        ├── setup-env.sh                     # 四重隔离、--export、日志隔离、预置样本 test-workspace
        ├── register-workspace.mjs           # 硬校验拒绝 ~/.dsh 与仓库/worktree 重叠
        ├── gui-up.sh                        # Node detached 启动隔离 dsh、精确 PID、ANSI 剥离、失败清理
        ├── gui-down.sh                      # 新增：按 gui.pid 精确停止隔离 GUI 进程树
        ├── mock-provider.mjs                # 强制 RDT_DSH_PKG，禁止回退全局 dsh
        ├── run-test.mjs                     # 强制隔离校验、宿主版本校验、组合包行装载校验
        └── browser-test.mjs                 # 隔离校验、组合包全量用例 + console.error/pageerror 零报错

tests/                                       # 删除 7 个废弃测试文件，精简 helpers/primitives，重构发布防线与单测
docs/                                        # 同步 development.md、i18n.md、known-risks.md
CHANGELOG.md                                 # 补充 Unreleased 条目
```

**Structure Decision**: 保持现有目录结构，仅新增 `.specify/scripts/wait-*.sh` 与 `.dsh/skills/real-device-test/scripts/gui-down.sh`，按 `data-model.md` 收敛测试与文档归属。

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| 偏离现行宪章 2.5.0 原则 II「单元测试 MUST 使用 `tests/helpers.ts` 的模拟 `ctx`」 | 迁移模板 commit `3658e9f` 并按五项测试原则重构测试套件，移除 `makeClientCtx` 等失真模拟与低价值测试，同步将宪章升级至 v3.0.0 | 保留前端假 `ctx` 与假 DOM 测试将继续制造伪信号并阻碍宪章升级 |
