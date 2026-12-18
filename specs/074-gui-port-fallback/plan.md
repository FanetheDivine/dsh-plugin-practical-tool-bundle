# Implementation Plan: GUI 端口占用时的系统分配回退

**Branch**: `fix/074-gui-port-fallback` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: `/specs/074-gui-port-fallback/spec.md`

**Status**: Approved

## Open Decisions

无待确认决策。

## Clarifications

### Session 2026-12-18

- [D-001] 问：指定端口与系统分配的优先级？ -> 答：指定端口空闲时优先使用，占用时回退系统分配。
- [D-002] 问：端口被占用时是否终止占用进程？ -> 答：保持占用进程运行，GUI 改用系统分配端口。
- [D-003] 问：实际端口如何传给后续步骤？ -> 答：导出为 `RDT_GUI_PORT`，`RDT_GUI_URL` 使用实际端口。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 旧版宿主以 `--port 0` 启动且日志无访问地址时无法确定端口，脚本将失败并提示日志路径

## Summary

`gui-up.sh` 保持占用期望端口的进程运行。期望端口空闲时沿用该端口；期望端口非 `0` 且已被监听时改以 `--port 0` 启动，由宿主分配空闲端口。脚本从 `gui-run.log` 中的访问地址解析实际端口，导出为 `RDT_GUI_PORT` 并据此输出 `RDT_GUI_URL`。同步更新 `real-device-test` 的 `SKILL.md` 与 `references/pitfalls.md`，并新增 `tests/gui-up.test.ts` 以 PATH 桩命令回归验证。

## Technical Context

**Language/Version**: skill 脚本为 Bash；测试为 TypeScript + vitest。

**Primary Dependencies**: Git Bash 的 `cygpath`、`netstat`；宿主 `dsh --port` 支持 `0` 由系统分配端口（`run-test.mjs` 已使用）。

**Storage**: profile 目录下的 `gui-run.log`。

**Testing**: 仓库门禁 `pnpm format && pnpm check`；新增 `tests/gui-up.test.ts` 以 POSIX sh 桩命令 `dsh`、`netstat`、`cygpath`、`taskkill` 运行脚本。

**Target Platform**: Windows + Git Bash 为脚本运行目标环境；测试在 Windows 与 Linux CI 均可执行。

**Project Type**: DSH 插件仓库，含实机测试 skill、脚本与自动化测试。

**Constraints**: 不改动插件源码与发布包内容；占用检测沿用 `netstat -ano` 输出匹配；保留清理阶段终止本轮 GUI 进程的说明。

**Scale/Scope**: 改动 `gui-up.sh`、`SKILL.md`、`pitfalls.md` 与 `CHANGELOG.md`，新增 `tests/gui-up.test.ts`。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 结论 | 依据 |
| --- | --- | --- |
| I 宿主依赖版本 | 通过 | 无新增或变更 `@deepseek-ai/*` 依赖 |
| II 测试同步 | 通过 | 新增 `tests/gui-up.test.ts` 验证端口回退、参数顺序、导出与失败路径 |
| III 文档结构 | 通过 | 端口回退与 `RDT_GUI_PORT` 归属 `real-device-test` skill，不跨文档复述 |
| IV 质量门禁 | 通过 | 提交前执行 `pnpm format && pnpm check` |
| V 公开引用 | 通过 | 测试与文档仅使用临时目录、回环地址与仓库内路径 |
| VI 前端 UI 风格 | 通过 | 不涉及前端 UI |

结论：逐条通过，无复杂度追踪项。

## Implementation Details

### 1. 启动脚本 `.dsh/skills/real-device-test/scripts/gui-up.sh`

1. 移除按端口查找并 `taskkill` 占用进程的逻辑。
2. 当 `PORT != 0` 且 `netstat -ano | grep ":$PORT " | grep -q LISTENING` 命中时，置 `PORT=0`。
3. 启动后从 `gui-run.log` 的 `http://127.0.0.1:<端口>` 提取 `ACTUAL_PORT`：
   - 命中地址时使用解析出的端口。
   - 地址缺失且 `PORT != 0` 时回退 `PORT`，用于兼容旧版宿主仅打印 token 的日志。
   - 无法确定端口或地址与 token 均缺失时，输出日志路径到 stderr 并以退出码 `1` 退出。
4. 导出 `RDT_GUI_PORT=$ACTUAL_PORT` 与使用 `$ACTUAL_PORT` 的 `RDT_GUI_URL`。
5. 更新脚本顶部注释以反映回退语义与 `RDT_GUI_PORT` 导出行为。

### 2. 测试 `tests/gui-up.test.ts`

1. 在临时目录创建 `rdt-test` profile 目录与 POSIX sh 桩命令目录，放在 `PATH` 首位。
2. 覆盖场景：
   - 端口空闲：传递期望端口，导出期望端口与对应 URL，未调用 `taskkill`。
   - 端口被占用：传递 `--port 0`，导出系统分配端口与对应 URL，未调用 `taskkill`。
   - 端口优先级：命令行参数 > `RDT_GUI_PORT` > 默认 `3210`。
   - 日志缺少地址与 token：返回退出码 `1` 且 stderr 含 `GUI 启动失败`。
   - 系统分配端口且日志无访问地址：返回退出码 `1` 且 stderr 含 `无法从日志确定 GUI 端口`。

### 3. Skill 文档与变更记录

1. `.dsh/skills/real-device-test/SKILL.md`：
   - 阶段 2 迭代与阶段 5 清理的进程查找改为使用 `:$RDT_GUI_PORT `。
   - 阶段 3 说明期望端口被占用时改由系统分配空闲端口并保留占用进程，实际端口以导出的 `$RDT_GUI_PORT` 为准。
   - 环境变量表更新 `RDT_GUI_PORT` 说明。
2. `.dsh/skills/real-device-test/references/pitfalls.md`：
   - 更新 `EADDRINUSE` 条目的处理说明，与 `gui-up.sh` 的系统分配端口行为一致。
3. `CHANGELOG.md`：
   - 在 `## Unreleased` 下补充本次变更条目。

## Project Structure

### Documentation (this feature)

```text
specs/074-gui-port-fallback/
├── checklists/
│   └── requirements.md
├── plan.md
├── quickstart.md
├── research.md
├── spec.md
└── tasks.md
```

### Source Code (repository root)

```text
.dsh/skills/real-device-test/
├── SKILL.md
├── references/
│   └── pitfalls.md
└── scripts/
    └── gui-up.sh
tests/
└── gui-up.test.ts
CHANGELOG.md
```

**Structure Decision**: 沿用既有 `.dsh/skills/real-device-test/` 目录与 `tests/` 顶层测试布局。

## Complexity Tracking

无宪法偏离。
