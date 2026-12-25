# Feature Specification: 调整后台任务等待提示词

**Feature Branch**: `fix/107-job-wait-prompt`

**Created**: 2026-12-25

**Status**: Confirmed

**Input**: User description: "调整 background jobs 相关的提示词。当前问题：遇到需要轮询或卡点等待的场景时，总是写一个脚本（如后台 sleep 任务）在后台等待、反复醒来轮询。请定位并调整相应提示词。"

## Clarifications

### Session 2026-12-25

- Q: 轮询结果与固定延迟/卡点等待两类场景是否属于需要保留支持的真实场景？ → A: 轮询结果和等待指定时间的场景都是存在的，提示词需保留对两类场景的可行指引。
- Q: 在同时支持「轮询结果」与「等待指定时间」的前提下，希望 `## Background jobs` 提示词如何引导模型处理这两类场景？ → A: 采用 Option A（单次唤醒原则）：固定延迟运行单个全时长后台 `sleep` 并结束回合；可通过 shell 检查的条件等待运行单个后台命令直到条件满足或到达终态再退出并结束回合；仅在检查需要非 shell 工具时采用间隔较长的后台 `sleep` 回合。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 按单次唤醒原则重构后台任务等待提示词 (Priority: P1)

用户在可见后台任务工具的会话（标准模式、简洁模式、PTC 模式及自定义预设）中与模型协作。系统提示词中的 `## Background jobs` 规则段区分三类等待场景并统一遵循单次唤醒原则：慢命令后台启动并结束回合；固定时间延迟运行一次全时长后台 `sleep` 并结束回合；可通过 shell 检查的条件等待放入单个后台命令等待至条件满足或终态再退出并结束回合；仅在检查依赖非 shell 工具时使用间隔较长的后台 `sleep` 回合。

**Why this priority**: 该提示词段直接决定全部可见后台任务工具的会话行为，精准区分固定延迟、shell 条件等待与非 shell 工具检查即可根除反复后台 `sleep` 醒来轮询的问题。

**Independent Test**: `[Unit: Function I/O]` 在可见后台任务工具的装配上下文中运行提示词替换函数，验证 `tool:jobs` 段被替换为更新后的 `JOB_WAIT_RULE`，段落名称、数量与位置保持不变且宿主原文缺席。

**Acceptance Scenarios**:

1. **Given** `agent-optimization` 行的 `jobBackgroundWait` 启用且会话可见任一后台任务工具（`job_output`、`job_list`、`job_kill`），**When** 装配系统提示词，**Then** `[Unit: Function I/O]` `tool:jobs` 段文本替换为更新后的 `JOB_WAIT_RULE`，段名、数量与位置保持不变。
2. **Given** PTC 预设会话仅在 `tools:sdk` 段声明后台任务工具，**When** 装配系统提示词，**Then** `[Unit: Function I/O]` `tool:jobs` 段文本同样替换为更新后的 `JOB_WAIT_RULE`。
3. **Given** 模型面临固定延迟、shell 可查条件轮询或非 shell 工具检查场景，**When** 模型读取发往模型的 `## Background jobs` 规则段，**Then** 规则明确给出单次全时长后台 `sleep`、单个后台命令等待至终态、以及仅在非 shell 检查时采用稀疏后台 `sleep` 回合的清晰指引。

---

### User Story 2 - 既有注入边界、job_output 裁剪与停用回退保持稳定 (Priority: P2)

除本次提示词更新外，后台任务等待规范的其余能力保持稳定：不可见后台任务工具的会话保持宿主原文，`job_output` 工具的参数裁剪、描述替换与执行前参数剥离继续对原生与 PTC 预设生效，停用开关后提示词与工具定义无损恢复宿主原样。

**Why this priority**: 提示词调整仅更新规则文案与对应测试，需确保既有注入隔离、PTC 兼容与 `job_output` 影子裁剪零回归。

**Independent Test**: `[Unit: Function I/O]` 运行后台任务等待单元测试，验证不可见工具会话原样返回、停用后监听与 `job_output` 影子完整释放、越界 `wait`/`timeout_ms` 参数继续被剥离。

**Acceptance Scenarios**:

1. **Given** 会话不可见任何后台任务工具或缺少 `toolStep`，**When** 装配系统提示词，**Then** `[Unit: Function I/O]` `tool:jobs` 段保持宿主原文不变。
2. **Given** `jobBackgroundWait` 启用且会话可见 `job_output`（含原生与 PTC 预设），**When** 生成工具定义或执行带 `wait`/`timeout_ms` 的调用，**Then** `[Unit: Function I/O]` `job_output` 参数仅保留 `job_id`、描述保持 `JOB_OUTPUT_DESCRIPTION` 并在执行与展示前剥离 `wait`/`timeout_ms`。
3. **Given** `jobBackgroundWait` 开关由启用切换为关闭，**When** 后续装配系统提示词并检查工具表，**Then** `[Unit: Function I/O]` 提示词恢复宿主原文且 `job_output` 影子完全释放。

---

### Edge Cases

- 完整自定义系统提示词预设（如 `minimal`）在瀑布后保持预设原文，不受本规则段影响。
- 装配结果不含 `tool:jobs` 段时保持原样返回，不会新增段落。
- 规则段中关于后台任务的通知等待约束指向运行中的后台任务本身（`do not poll it`），与条件等待条款互不冲突。
- 规则段与 `job_output` 顶层描述保持职责分离，避免重复描述非阻塞读取语义。
- 测试套件遵循宪章原则 II，专注验证替换行为、可见性过滤、`job_output` 裁剪与停用回退，不包含逐字比对提示词原文的静态文案断言。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `jobBackgroundWait` 启用且会话可见任一后台任务工具（`job_output`、`job_list`、`job_kill`）时，系统提示词 MUST 将宿主 `tool:jobs` 段替换为更新后的英文 `## Background jobs` 规则段，保持段名、位置与唯一性。
- **FR-002**: `## Background jobs` 规则段 MUST 完整表达以下六项行为规范：
  1. 下一步依赖慢命令时，在后台启动该命令并结束本轮；
  2. 固定时间延迟时，运行一次全时长的后台 `sleep` 并结束本轮；
  3. 等待可通过 shell 检查的条件时，运行单个后台命令直到条件满足或到达终态再退出并结束本轮；仅在检查需要非 shell 工具时，才采用间隔较长的后台 `sleep` 回合；
  4. 记录启动的每一个后台任务 id，任务结束时在会话内收到通知，避免轮询任务本身、前台 `sleep` 或提前获取结果；
  5. 继续推进独立步骤，避免重复运行中任务的工作；
  6. 给出最终回答前，在收到通知后用 `job_output` 收集仍相关的任务，并用 `job_kill` 结束不再相关的任务。
- **FR-003**: `src/job-background-wait/rule.ts` 导出的 `JOB_WAIT_RULE` MUST 为以下精炼英文定稿，与 `JOB_OUTPUT_DESCRIPTION` 无语义重复：
  ```markdown
  ## Background jobs

  - When the next step depends on a slow command, start it in the background and end the turn.
  - For a fixed delay, run one background `sleep` for the full duration and end the turn.
  - When waiting on a condition checkable from the shell, run one background command that waits until the condition is met or reaches a terminal state and end the turn; use spaced background `sleep` turns only when checking requires non-shell tools.
  - Track every background job id you start. You are notified in-session when a job finishes — do not poll it, sleep in the foreground, or fetch its result early.
  - Keep working on independent steps, and do not duplicate a running job's work.
  - Before giving a final answer, collect every still-relevant job with `job_output` once notified, and `job_kill` jobs that stopped mattering.
  ```
- **FR-004**: `job_output` 作用域影子裁剪（移除 `wait` 与 `timeout_ms` 参数、保留 `JOB_OUTPUT_DESCRIPTION` 及执行前剥离越界参数）与停用无损回退行为 MUST 保持不变。
- **FR-005**: 单元测试 MUST 覆盖 `tool:jobs` 替换、段落位置与数量保持、原生与 PTC 可见性判定、不可见会话豁免、`job_output` 影子裁剪与停用回退，且 MUST 遵循宪章原则 II，移除对提示词与描述原文的逐字静态文案断言。

### Key Entities

- **`## Background jobs` 规则段（`JOB_WAIT_RULE`）**: 替换宿主 `tool:jobs` 段的英文系统提示词常量，定义慢命令后台执行、固定延迟单次 `sleep`、shell 条件单次后台等待、非 shell 检查稀疏延迟、通知驱动收集与收尾清理规范。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在全部可见后台任务工具的预设会话中，系统提示词包含恰好 1 处更新后的 `## Background jobs` 段，且宿主自带 `tool:jobs` 原文出现 0 次。
- **SC-002**: `JOB_WAIT_RULE` 完整覆盖 Option A 单次唤醒原则，并同步更新文件顶部与常量注释；相关技术文档口径保持一致。
- **SC-003**: `pnpm format && pnpm run full-check` 退出码为 0，且 `tests/job-background-wait.test.ts` 满足宪章原则 II（无提示词与静态文案原文断言）。

## Assumptions

- 本次变更仅调整 `## Background jobs` 提示词常量与对应测试/注释，保持 `job_output` 工具参数裁剪与顶层描述不变。
- 规则段继续采用英文，与宿主其他系统提示词段落语言风格一致。
- 本次变更仅修改后端静态提示词常量与单元测试，不涉及前端 UI、DOM、宿主装载机制或前后端 HTTP 通信，按宪章原则 II 无需新增隔离实机测试任务。
