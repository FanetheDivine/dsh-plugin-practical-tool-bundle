# Feature Specification: 规避后台任务卡住导致会话无限等待

**Feature Branch**: `fix/110-job-hang-timeout`

**Created**: 2026-12-26

**Status**: Confirmed

**Input**: User description: "修改 Background jobs 的系统提示词，规避后台任务卡住后会话一直等待、没有通知的情况。"

## Clarifications

### Session 2026-12-26

- Q: 希望 `## Background jobs` 提示词采用哪种策略来避免后台任务卡住后会话一直等待、没有通知？ → A: 调整规则顺序并合并后三项等待场景：`For a fixed delay` 置为第一条；将慢命令等待与 shell 可查条件等待合并为第二条（运行单个后台命令并结束回合）；新增第三条提醒后台命令可能一直不结束，需在命令中设置正确的停止条件，或运行后台 `sleep` 唤起会话以检查后台命令。
- Q: 本次修改是否只调整 `JOB_WAIT_RULE` 及其注释、文档与测试，保持 `job_output` 与 shell 工具描述不变？ → A: 仅调整 `JOB_WAIT_RULE` 及相关注释、测试与文档口径，保持 `JOB_OUTPUT_DESCRIPTION` 与其他工具描述不变。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 重构 Background jobs 规则顺序并增加防卡死引导 (Priority: P1)

用户在可见后台任务工具的会话（标准模式、简洁模式、PTC 模式及自定义预设）中与模型协作。系统提示词中的 `## Background jobs` 规则段按固定顺序给出等待规范：第一条明确固定延迟时运行一次全时长后台 `sleep` 并结束回合；第二条将慢命令等待与 shell 可查条件等待合并为运行单个后台命令并结束回合；第三条明确提示后台命令可能一直不结束，要求在命令中提供正确的停止条件，或通过后台 `sleep` 唤起会话以检查后台命令；后三条保留任务 id 跟踪与通知等待约束、独立步骤并行推进及收尾收集清理规范。

**Why this priority**: `run_in_background` 无内置超时上限，明确固定延迟、合并后台命令等待，并提醒为后台命令设置停止条件或用 `sleep` 唤起检查，可直接避免后台任务卡住导致会话一直等待而收不到通知。

**Independent Test**: `[Unit: Function I/O]` 在可见后台任务工具的装配上下文中运行 `replaceJobRule`，验证 `tool:jobs` 段被替换为更新后的 `JOB_WAIT_RULE`，段落名称、数量与位置保持不变且宿主原文缺席。

**Acceptance Scenarios**:

1. **Given** `agent-optimization` 行的 `jobBackgroundWait` 启用且会话可见任一后台任务工具（`job_output`、`job_list`、`job_kill`），**When** 装配系统提示词，**Then** `[Unit: Function I/O]` `tool:jobs` 段文本替换为更新后的 `JOB_WAIT_RULE`，段落名称、数量与位置保持不变。
2. **Given** PTC 预设会话仅在 `tools:sdk` 段声明后台任务工具，**When** 装配系统提示词，**Then** `[Unit: Function I/O]` `tool:jobs` 段文本替换为更新后的 `JOB_WAIT_RULE`。
3. **Given** 模型面临固定延迟、慢命令、shell 可查条件或可能无限挂起的后台命令场景，**When** 模型读取发往模型的 `## Background jobs` 规则段，**Then** 规则依次覆盖全时长后台 `sleep`、单后台命令结束回合，以及设置停止条件或用后台 `sleep` 唤起检查。

---

### User Story 2 - 既有注入隔离、job_output 裁剪与停用回退保持稳定 (Priority: P2)

除本次 `## Background jobs` 提示词规则更新外，不可见后台任务工具的会话继续保持宿主原文，`job_output` 的参数裁剪、描述替换与执行前参数剥离对原生与 PTC 预设保持生效，停用开关后提示词与工具定义无损恢复宿主原样。

**Why this priority**: 提示词调整仅更新规则文案与注释，需保证现有注入边界与 `job_output` 影子能力零回归。

**Independent Test**: `[Unit: Function I/O]` 运行后台任务等待单元测试，验证不可见工具会话原样返回、停用后监听与 `job_output` 影子完整释放、越界 `wait`/`timeout_ms` 参数继续被剥离。

**Acceptance Scenarios**:

1. **Given** 会话不可见任何后台任务工具或缺少 `toolStep`，**When** 装配系统提示词，**Then** `[Unit: Function I/O]` `tool:jobs` 段保持宿主原文不变。
2. **Given** `jobBackgroundWait` 启用且会话可见 `job_output`（含原生与 PTC 预设），**When** 生成工具定义或执行带 `wait`/`timeout_ms` 的调用，**Then** `[Unit: Function I/O]` `job_output` 参数仅保留 `job_id`、描述保持 `JOB_OUTPUT_DESCRIPTION` 并在执行与展示前剥离 `wait`/`timeout_ms`。
3. **Given** `jobBackgroundWait` 开关由启用切换为关闭，**When** 后续装配系统提示词并检查工具表，**Then** `[Unit: Function I/O]` 提示词恢复宿主原文且 `job_output` 影子完全释放。

---

### Edge Cases

- 完整自定义系统提示词预设（如 `minimal`）保持预设原文，不受本规则段影响。
- 装配结果不含 `tool:jobs` 段时保持原样返回，不新增段落。
- 规则段继续保持与 `JOB_OUTPUT_DESCRIPTION` 职责分离，不重复描述非阻塞读取语义。
- 测试套件遵循宪章原则 II，只验证替换行为、可见性过滤、`job_output` 裁剪与停用回退，不编写提示词原文静态断言。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `jobBackgroundWait` 启用且会话可见任一后台任务工具（`job_output`、`job_list`、`job_kill`）时，系统提示词 MUST 将宿主 `tool:jobs` 段替换为更新后的英文 `## Background jobs` 规则段，保持段名、位置与唯一性。
- **FR-002**: `## Background jobs` 规则段 MUST 依次表达以下六项行为规范：
  1. 固定时间延迟时，运行一次全时长的后台 `sleep` 并结束本轮；
  2. 下一步依赖慢命令，或等待可通过 shell 检查的条件时，运行单个后台命令并结束本轮；
  3. 后台命令可能一直不结束，确保命令中包含正确的停止条件，或运行后台 `sleep` 唤起会话以检查该后台命令；
  4. 记录启动的每一个后台任务 id，任务结束时在会话内收到通知，避免轮询任务本身、前台 `sleep` 或提前获取结果；
  5. 继续推进独立步骤，避免重复运行中任务的工作；
  6. 给出最终回答前，在收到通知后用 `job_output` 收集仍相关的任务，并用 `job_kill` 结束不再相关的任务。
- **FR-003**: `src/job-background-wait/rule.ts` 导出的 `JOB_WAIT_RULE` MUST 为以下精炼英文定稿，与 `JOB_OUTPUT_DESCRIPTION` 无语义重复：
  ```markdown
  ## Background jobs

  - For a fixed delay, run one background `sleep` for the full duration and end the turn.
  - When the next step depends on a slow command, or when waiting on a condition checkable from the shell, run one background command and end the turn.
  - A background command may never finish. Ensure it has a proper stop condition, or run a background `sleep` to wake the session and check on it.
  - Track every background job id you start. You are notified in-session when a job finishes — do not poll it, sleep in the foreground, or fetch its result early.
  - Keep working on independent steps, and do not duplicate a running job's work.
  - Before giving a final answer, collect every still-relevant job with `job_output` once notified, and `job_kill` jobs that stopped mattering.
  ```
- **FR-004**: `job_output` 作用域影子裁剪（移除 `wait` 与 `timeout_ms` 参数、保留 `JOB_OUTPUT_DESCRIPTION` 及执行前剥离越界参数）与停用无损回退行为 MUST 保持不变。
- **FR-005**: 单元测试 MUST 覆盖 `tool:jobs` 替换、段落位置与数量保持、原生与 PTC 可见性判定、不可见会话豁免、`job_output` 影子裁剪与停用回退，且遵循宪章原则 II。

### Key Entities

- **`## Background jobs` 规则段（`JOB_WAIT_RULE`）**: 替换宿主 `tool:jobs` 段的英文系统提示词常量，定义固定延迟、慢命令与 shell 条件单后台等待、停止条件与 `sleep` 唤起检查、通知驱动收集与收尾清理规范。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在全部可见后台任务工具的预设会话中，系统提示词包含恰好 1 处更新后的 `## Background jobs` 段，且宿主自带 `tool:jobs` 原文出现 0 次。
- **SC-002**: `JOB_WAIT_RULE` 完整覆盖用户确认的六条规则顺序与防卡死检查约束，并同步更新 `src/job-background-wait/rule.ts` 注释。
- **SC-003**: `pnpm format && pnpm run full-check` 退出码为 0，且 `tests/job-background-wait.test.ts` 满足宪章原则 II。

## Assumptions

- 本次变更仅调整 `JOB_WAIT_RULE` 提示词常量及其注释，保持 `JOB_OUTPUT_DESCRIPTION`、`src/job-background-wait/index.ts` 与 `src/job-background-wait/shadow.ts` 不变。
- 规则段继续采用英文，与宿主其他系统提示词段落语言风格一致。
- 本次变更仅涉及后端静态提示词常量与纯函数单元测试，不改动前端 UI、DOM、宿主装载机制或前后端 HTTP 通信，按宪章原则 II 无需新增隔离实机测试任务。
