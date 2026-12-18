---
description: "Task list for 074-gui-port-fallback implementation"
---

# Tasks: GUI 端口占用时的系统分配回退

**Input**: Design documents from `/specs/074-gui-port-fallback/`

**Prerequisites**: plan.md (Approved), spec.md (Approved), research.md, quickstart.md

**Tests**: 新增 `tests/gui-up.test.ts` 覆盖端口空闲、占用回退、端口来源顺序与日志缺失失败。

**Organization**: 按实施阶段分组，每个阶段完成后勾选本阶段 `[X]` 并形成 1 个独立实施 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可在同一阶段内并行修改不同文件
- **[Story]**: 所属用户故事（US1）

## Phase 1: 端口回退脚本与行为测试（US1）

**Goal**: `gui-up.sh` 在期望端口被占用时保留占用进程并改以 `--port 0` 启动，把实际端口导出为 `RDT_GUI_PORT` 与 `RDT_GUI_URL`；新增测试覆盖 FR-001 至 FR-005。

**Independent Test**: 运行 `pnpm run test:code -- tests/gui-up.test.ts`，空闲、占用、端口顺序与两类日志失败用例全部通过。

- [X] T001 [US1] 修改 `.dsh/skills/real-device-test/scripts/gui-up.sh`：移除按端口 `taskkill` 占用进程的逻辑；期望端口非 `0` 且 `netstat -ano` 显示该端口处于 `LISTENING` 时改为 `--port 0`；从 `gui-run.log` 的访问地址解析实际端口，地址缺失且期望端口非 `0` 时回退该端口，无法确定或地址与 token 都缺失时输出日志路径并以退出码 `1` 退出；导出实际端口为 `RDT_GUI_PORT` 并据此输出 `RDT_GUI_URL`；同步顶部注释
- [X] T002 [US1] 新增 `tests/gui-up.test.ts`：在临时目录创建 profile 与 POSIX sh 桩命令（`cygpath`、`netstat`、`taskkill`、`dsh`），覆盖端口空闲、端口占用传 `--port 0` 且零次调用 `taskkill`、参数优先级（命令行 > `RDT_GUI_PORT` > `3210`）、日志缺失地址与 token 失败及系统分配端口日志缺失地址失败
- [X] T003 [US1] 运行 `pnpm format && pnpm check`，确认 `tests/gui-up.test.ts` 与既有门禁通过

**Checkpoint**: `gui-up.sh` 的端口回退与导出行为由自动化测试验证；本阶段形成 1 个实施 commit。

---

## Phase 2: skill 文档与变更记录（Polish）

**Goal**: 文档与脚本行为一致（FR-006），补齐 `CHANGELOG.md`。

**Independent Test**: 审读 `.dsh/skills/real-device-test/SKILL.md` 与 `references/pitfalls.md`，确认端口说明与导出的 `RDT_GUI_PORT` 一致。

- [ ] T004 [P] 更新 `.dsh/skills/real-device-test/SKILL.md`：阶段 2 迭代与阶段 5 清理按 `$RDT_GUI_PORT` 定位进程号；阶段 3 说明期望端口被占用时由系统分配空闲端口并保留占用进程，实际端口以 `$RDT_GUI_PORT` 为准；环境变量表更新 `RDT_GUI_PORT` 用途
- [ ] T005 [P] 更新 `.dsh/skills/real-device-test/references/pitfalls.md`：更新 `EADDRINUSE` 行的处理说明为端口占用时回退 `--port 0` 并导出实际端口
- [ ] T006 [P] 在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次变更条目
- [ ] T007 运行 `pnpm format && pnpm check`（含 `pnpm run full-check`），确认门禁通过

**Checkpoint**: 文档与脚本一致，门禁通过；本阶段形成 1 个实施 commit。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1（US1）**：无依赖，先完成脚本与测试。
- **Phase 2（Polish）**：依赖 Phase 1，文档描述最终行为。

### Within Each Phase

- T001 先于 T002、T003；T002 后运行 T003。
- T004、T005、T006 可并行修改不同文件；之后运行 T007。

### Parallel Opportunities

- Phase 2 中 T004、T005、T006 修改不同文件，可并行执行。

---

## Implementation Strategy

1. 完成 Phase 1：改脚本、写测试、跑门禁，提交实施阶段 commit。
2. 完成 Phase 2：更新 skill 文档、pitfalls 与变更记录、跑门禁，提交实施阶段 commit。
3. 按 `quickstart.md` 可选做实机确认。

## Notes

- 不改动插件源码与发布包内容，`dist` 构建与打包产物保持不变。
- 提交规则遵循 `AGENTS.md`：规划文档门禁与每个实施阶段各对应独立 commit。
