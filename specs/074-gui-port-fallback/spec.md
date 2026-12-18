# Feature Specification: GUI 端口占用时的系统分配回退

**Feature Branch**: `fix/074-gui-port-fallback`

**Created**: 2026-12-18

**Status**: Approved

**Input**: User description: "同步 dsh-plugin-template 提交 f7572fb 关于真机测试的变更：期望端口被占用时改由系统选择空闲端口，保留占用进程，实际端口以导出的 RDT_GUI_PORT 为准。"

## Open Decisions

- 无待确认决策

## Clarifications

### Session 2026-12-18

- [D-001] Q: 指定端口与系统分配的优先级？ -> A: 指定端口空闲时优先使用；仅在指定端口被占用时回退到系统分配。
- [D-002] Q: 端口被占用时是否终止占用进程？ -> A: 保持占用进程运行，GUI 改用系统分配的空闲端口启动。
- [D-003] Q: 实际端口如何告知后续步骤？ -> A: 脚本将实际端口写入导出的 `RDT_GUI_PORT`，并据此生成 `RDT_GUI_URL`。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 同端口遗留 GUI 进程会继续运行，清理阶段需按导出的 `RDT_GUI_PORT` 定位进程

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 端口占用时 GUI 正常启动 (Priority: P1)

测试者运行 `gui-up.sh` 启动 GUI 时，期望端口已被其他进程监听。脚本保持占用进程运行，改由系统为 GUI 分配空闲端口，并将实际端口与访问地址导出给后续浏览器测试与清理步骤。

**Why this priority**: 保留占用进程可避免误杀并行测试或其他服务，回退系统分配端口能让多轮真机测试稳定启动。

**Independent Test**: 占用目标端口后运行 `gui-up.sh`，确认占用进程未被终止，GUI 以 `--port 0` 启动并导出实际端口与访问地址。

**Acceptance Scenarios**:

1. **Given** 目标端口空闲，**When** 运行 `gui-up.sh <profile名> <端口>`，**Then** GUI 监听该端口。
2. **Given** 目标端口已被其他进程监听，**When** 运行 `gui-up.sh <profile名> <端口>`，**Then** 占用进程继续运行，GUI 使用系统分配的空闲端口。
3. **Given** GUI 已启动，**When** 脚本输出环境变量，**Then** `RDT_GUI_PORT` 为实际监听端口，`RDT_GUI_URL` 使用该端口。

### Edge Cases

- 命令行未传端口时，依次取 `RDT_GUI_PORT`、默认端口 `3210`。
- 期望端口为 `0` 时，跳过占用检测，直接以 `--port 0` 启动并从日志解析实际端口。
- 宿主日志缺少访问地址与 token 时，脚本以非零码退出并提示 `gui-run.log` 路径。
- 以系统分配端口启动且日志缺少访问地址时，脚本无法确定实际端口，以非零码退出并提示 `gui-run.log` 路径。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `gui-up.sh` MUST 按命令行端口参数、`RDT_GUI_PORT`、默认端口 `3210` 的顺序确定期望端口。
- **FR-002**: 期望端口空闲时，`gui-up.sh` MUST 使用该端口启动 GUI。
- **FR-003**: 期望端口非 `0` 且已被监听时，`gui-up.sh` MUST 改用 `--port 0` 启动 GUI，并保持占用进程运行。
- **FR-004**: `gui-up.sh` MUST 从 `gui-run.log` 的访问地址解析实际端口并导出为 `RDT_GUI_PORT`；仅在期望端口非 `0` 且日志无访问地址时回退期望端口；`RDT_GUI_URL` MUST 与实际端口一致。
- **FR-005**: 宿主日志无法确定实际端口或同时缺少地址与 token 时，`gui-up.sh` MUST 以非零退出码退出并提示日志位置。
- **FR-006**: `real-device-test` skill 的 `SKILL.md` 与 `references/pitfalls.md` MUST 同步端口占用时的系统分配行为与 `$RDT_GUI_PORT` 使用方式。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 目标端口被占用时运行 `gui-up.sh`，脚本传 `--port 0` 且零次调用 `taskkill`，GUI 启动成功。
- **SC-002**: 端口空闲与端口占用两种场景下，`RDT_GUI_PORT` 与 `RDT_GUI_URL` 均指向 GUI 实际监听端口。

## Assumptions

- DSH 宿主支持 `--port 0` 由系统分配空闲端口并把实际地址写入启动日志（`run-test.mjs` 已采用该参数）。
- 本次变更限于真机测试 skill、启动脚本、配套测试与文档，不影响插件构建产物与对外发布包内容。
