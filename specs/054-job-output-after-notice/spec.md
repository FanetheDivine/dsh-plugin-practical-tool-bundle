# Feature Specification: 优化后台任务等待提示词并精简 job_output 工具定义

**Feature Branch**: `fix/054-job-output-after-notice`

**Created**: 2026-12-16

**Status**: Waived

**Input**: User description: "我注意到仍然有会话视图用job_output取得结果。我想调整一下提示词 说明仅在通知后再用job_output获取结果"

## Open Decisions

- none

## Clarifications

### Session 2026-12-16

- [D-001] Q: `## Background jobs` 规则是否统一禁止在收到完成通知之前调用 `job_output`（包含首次调用与 `wait: true` 阻塞等待），还是保留“流式任务运行期间中途读取增量输出”的例外？ -> A: 收到任务完成通知前无需获取最终结果，不用轮询或前台 `sleep`；允许用 `job_output` 获取最新输出（相关说明与 `job_output` 描述去重）；新增“需要在指定时间后继续工作时，在后台 `sleep` 然后结束本轮”；保留记录每个后台任务 id、继续处理独立步骤且不重复运行中任务的工作，以及最终回答前收尾规则。
- [D-002] Q: 最终回答前的收尾规则应如何表述仍在运行的相关后台任务？ -> A: 纳入用户给定的整体英文改写与去重方案：给出最终回答前，用 `job_output` 收集每个仍然相关的任务（与“完成通知前无需获取结果”保持一致），并用 `job_kill` 结束不再重要的任务（逐字表述合并至 `D-004` 定稿）。
- [D-003] Q: 本次调整是否仅修改 `## Background jobs` 系统提示词段落，还是同时改造 `job_output` 的工具 Schema / 描述？ -> A: 同时修改 `job_output` 的 Schema 与描述：直接移除 `wait` 和 `timeout_ms` 两个参数，仅保留 `job_id`；改写 `job_output` 的描述并与 `## Background jobs` 系统提示词相互去重。
- [D-004] Q: 确认 `job_output` 描述与 `## Background jobs` 英文文案定稿？ -> A: `job_output` 描述定稿为 `Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.`（去掉 `without waiting`）；`## Background jobs` 系统提示词按 5 条成对去重稿定稿。
- [D-005] Q: `job_output` 的 Schema 与描述改写归属到哪一个功能行，以及是否同时覆盖 PTC 模式？ -> A: 归属 `job-background-wait` 行，同时覆盖原生预设与 PTC 预设。
- [D-006] Q: 若模型忽略裁剪后的 Schema，调用 `job_output` 时仍传入 `wait` 或 `timeout_ms` 参数，运行时应如何处理？ -> A: 剥离并忽略 `wait` 与 `timeout_ms`，仅透传 `job_id` 执行非阻塞读取。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full document | Open items: none | Risks: 宿主升级调整 `tool:jobs` 段名、`job_output` 参数结构或 `tools.registered()` / `agent/created` / `tools/change` 契约时可能失效；完整自定义提示词预设（如 `minimal`）不注入 `## Background jobs` 段。用户已确认全部决策并要求自行推进实现与实机验证。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 精简 job_output 工具定义并移除阻塞等待参数 (Priority: P1)

用户在可见 `job_output` 的会话中与模型协作（覆盖原生预设与 PTC 预设）。模型看到的 `job_output` 工具 Schema 仅保留 `job_id` 参数，`wait` 与 `timeout_ms` 参数已移除；`job_output` 的顶层描述明确说明其读取流式任务自上次读取以来的最新输出或已完成任务的结果，与 `## Background jobs` 规则不重复。模型即使越界传入 `wait` 或 `timeout_ms`，运行时也会剥离并忽略这两个参数，仅透传 `job_id` 执行非阻塞读取。

**Why this priority**: 移除 `wait` 与 `timeout_ms` 参数、改写描述并在执行层剥离等待参数，从工具面彻底消除模型调用 `job_output` 阻塞等待的入口。

**Independent Test**: 在原生预设（如简洁模式、标准模式）与 PTC 预设会话中检查发往模型的 `job_output` 工具 Schema 与 `tools:sdk` 声明，核对参数仅含 `job_id`、不含 `wait` 与 `timeout_ms`，且 `description` 与定稿文案逐字一致；以 `{ job_id, wait: true, timeout_ms: 5000 }` 调用时验证底层仅收到 `{ job_id }` 且不阻塞等待。

**Acceptance Scenarios**:

1. **Given** `job-background-wait` 行启用且会话可见 `job_output`（原生或 PTC 预设），**When** 读取发往模型的 `job_output` 工具声明或 `tools:sdk` 绑定，**Then** 参数仅包含必填项 `job_id`，不包含 `wait` 与 `timeout_ms`。
2. **Given** `job-background-wait` 行启用且会话可见 `job_output`，**When** 读取 `job_output` 工具描述，**Then** 描述为 `Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.`，不重复 `## Background jobs` 系统提示词中的等待编排规则。
3. **Given** 模型调用 `job_output` 仅传入 `job_id`，**When** 工具执行，**Then** 正常返回该后台任务的最新输出或最终结果，结果格式、状态行与截断契约保持宿主原样。
4. **Given** 模型调用 `job_output` 越界传入 `wait: true` 或 `timeout_ms`，**When** 工具执行，**Then** 剥离并忽略 `wait` 与 `timeout_ms`，仅透传 `job_id` 给底层执行非阻塞读取。

---

### User Story 2 - 系统提示词按精炼英文规则指导后台任务编排 (Priority: P1)

在可见后台任务工具的会话中，发往模型的系统提示词将宿主 `tool:jobs` 段替换为精炼英文的 `## Background jobs` 规则段。规则覆盖：慢命令后台启动并结束本轮、延迟恢复时后台 `sleep` 并结束本轮、记录每个后台任务 id、等待会话内完成通知且避免轮询/前台 `sleep`/提前取最终结果、并行处理独立步骤且不重复运行中任务的工作，以及最终回答前在收到通知后用 `job_output` 收集仍相关的任务并用 `job_kill` 结束不再重要的任务。规则段内部无重复表述，也不与 `job_output` 工具描述重复。

**Why this priority**: 清晰、无冗余的英文系统提示词与精简后的 `job_output` 工具描述配合，确保模型遵循“后台执行—结束本轮—等待通知”的协作节奏。

**Independent Test**: 在可见 job 工具的会话中检查发往模型的系统提示词，核对 `## Background jobs` 段落出现一次、全文与定稿逐字一致、不含宿主 `tool:jobs` 原文。

**Acceptance Scenarios**:

1. **Given** `job-background-wait` 行启用且会话可见任一后台任务工具（`job_output`、`job_list`、`job_kill`），**When** 读取发往模型的系统提示词，**Then** 系统提示词包含 1 处 `## Background jobs` 段，全文与定稿文本逐字一致。
2. **Given** 会话需要延迟指定时间后再继续工作，**When** 模型参考 `## Background jobs` 规则，**Then** 规则明确引导在后台运行 `sleep` 并结束本轮。
3. **Given** 后台任务尚未收到完成通知，**When** 模型推进任务，**Then** 规则引导继续处理不依赖该结果的独立步骤，并在无独立步骤时结束本轮等待通知。

---

### User Story 3 - 停用回退与隔离边界保持完整 (Priority: P2)

用户停用 `job-background-wait` 行后，系统提示词恢复宿主自带的 `tool:jobs` 原文，同时 `job_output` 的工具 Schema 与描述立即恢复宿主原样（含 `wait`、`timeout_ms` 参数与原始描述）；不可见 job 工具的会话不受影响。

**Why this priority**: 所有修改均需支持无损回退，确保停用后不留任何影子工具或提示词残留。

**Independent Test**: 启用行后核对提示词与 `job_output` Schema 均已生效；停用行后在同一会话及新建会话中验证提示词与 `job_output` Schema 均恢复宿主原样。

**Acceptance Scenarios**:

1. **Given** `job-background-wait` 行处于启用状态，**When** 用户停用该行，**Then** 系统提示词恢复宿主 `tool:jobs` 原文，`job_output` 恢复包含 `wait` 与 `timeout_ms` 的宿主原始 Schema 与描述。
2. **Given** 会话不可见任何 job 工具，**When** 检查系统提示词与工具列表，**Then** 系统提示词不含 `## Background jobs` 段，工具列表不新增 `job_output`。
3. **Given** 预设声明完整自定义系统提示词（如 `minimal`），**When** 会话运行，**Then** 系统提示词保持预设原文不变。

---

### Edge Cases

- 模型忽略裁剪后的 Schema 仍传入 `wait: true` 或 `timeout_ms` 时，执行层剥离这两个字段并仅透传 `job_id`，确保不会阻塞等待也不因多余参数报错。
- PTC 预设通过 `tools:sdk` 暴露 `job_output` 绑定时，影子定义同步覆盖 PTC 的 `job_output` 绑定 Schema、描述与执行包装。
- 后台任务完成通知内联短输出或提示读取长输出时，调用 `job_output({ job_id })` 均保持宿主原有的结果渲染、截断与通知清理语义。
- 工具表发生动态变更（如 `tools/change` 或宿主重载 `tool-jobs`）时，影子定义先释放旧影子再重读底层定义，避免读回自身覆盖结果或产生重复注册冲突。
- 后台任务不再相关时，模型可直接调用 `job_kill` 结束任务。
- 宿主升级调整 `tool:jobs` 段名或 `job_output` 参数结构时，保持安全降级并通过测试暴露漂移。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 当 `job-background-wait` 行启用且会话可见任一后台任务工具（`job_output`、`job_list`、`job_kill`）时，系统提示词 MUST 将宿主 `tool:jobs` 段替换为英文定稿的 `## Background jobs` 规则段，保持段名、位置与唯一性。
- **FR-002**: `## Background jobs` 规则段 MUST 准确传达以下全部行为规则：
  1. 下一步依赖慢命令时，以后台任务启动并结束本轮；
  2. 需要在指定时间后继续工作时，在后台运行 `sleep` 并结束本轮；
  3. 记录启动的每一个后台任务 id；
  4. 任务完成时在会话内收到通知，通知前无需获取最终结果，不使用轮询或前台 `sleep`；
  5. 任务运行期间继续处理独立步骤，不重复运行中任务的工作；
  6. 给出最终回答前，在收到通知后用 `job_output` 收集每个仍相关的任务，并用 `job_kill` 结束不再重要的任务。
- **FR-003**: `## Background jobs` 规则段英文全文 MUST 为以下定稿内容，段内与 `job_output` 工具描述无重复：
  ```markdown
  ## Background jobs

  - When the next step depends on a slow command, start it in the background and end the turn.
  - When you need to resume after a delay, run `sleep` in the background and end the turn.
  - Track every background job id you start. You are notified in-session when a job finishes — do not poll, sleep in the foreground, or fetch its result early.
  - Keep working on independent steps, and do not duplicate a running job's work.
  - Before giving a final answer, collect every still-relevant job with `job_output` once notified, and `job_kill` jobs that stopped mattering.
  ```
- **FR-004**: 当 `job-background-wait` 行启用且会话可见 `job_output`（含原生预设与 PTC 预设）时，发往模型的 `job_output` 工具 Schema MUST 移除 `wait` 与 `timeout_ms` 参数，仅保留 `job_id` 参数；同时 MUST 将 `job_output` 顶层描述替换为 `Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.`。
- **FR-005**: 覆盖后的 `job_output` 工具 MUST 保留宿主原有执行结果、输出格式、截断上限（`finalizeContent`）与前端卡片呈现（`presentCall` 等）行为；当调用参数包含 `wait` 或 `timeout_ms` 时，执行包装 MUST 剥离并忽略这两个字段，仅透传其余有效参数（含 `job_id`）调用底层 `execute`。
- **FR-006**: 停用 `job-background-wait` 行时，系统提示词 MUST 恢复宿主 `tool:jobs` 原文，`job_output` 工具 Schema、描述与执行行为 MUST 无损恢复宿主原样；重新启用后立即重新生效。
- **FR-007**: 不可见 `job_output` 的会话 MUST NOT 注册或暴露 `job_output` 影子工具；不可见任何 job 工具的会话 MUST NOT 注入 `## Background jobs` 规则段。

### Key Entities

- **`## Background jobs` 规则段**: 替换宿主 `tool:jobs` 段的英文系统提示词文本，规定后台任务的启动、延迟等待、通知响应、并行分工与最终收尾行为。
- **精简后的 `job_output` 工具定义**: 归属 `job-background-wait` 行的作用域影子定义，仅保留 `job_id` 参数、移除 `wait` 与 `timeout_ms` 参数、更新顶层描述并在执行时剥离 `wait`/`timeout_ms`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在简洁模式、标准模式与 PTC 模式会话中，发往模型的系统提示词包含 1 处 `## Background jobs` 段，全文与 FR-003 定稿逐字一致，宿主自带 `tool:jobs` 原文出现 0 次。
- **SC-002**: 在简洁模式、标准模式与 PTC 模式会话中，发往模型的 `job_output` 工具声明（原生工具表及 PTC `tools:sdk` 绑定）仅含 `job_id` 参数，`wait` 与 `timeout_ms` 出现 0 次，`description` 与 FR-004 定稿逐字一致。
- **SC-003**: 模型调用 `job_output` 传入 `{ job_id, wait: true, timeout_ms: 5000 }` 时，底层 `execute` 仅收到剥离 `wait` 与 `timeout_ms` 后的参数对象，不触发阻塞等待。
- **SC-004**: 停用 `job-background-wait` 行后，系统提示词恢复宿主 `tool:jobs` 原文，`job_output` 恢复包含 `wait` 与 `timeout_ms` 的宿主原始定义。
- **SC-005**: 单元测试与实机验证均确认提示词替换、`job_output` Schema 与描述改写、正常读取结果以及停用回退全部通过，`pnpm check` 零报错。

## Assumptions

- 系统提示词与工具描述均采用简洁英文编写，与 DSH 宿主其余提示词及工具声明语言保持一致。
- `job_list` 与 `job_kill` 的工具 Schema、描述与执行行为保持宿主原样。
- 本次变更同步更新对应单元测试、归属文档（`docs/how-it-works.md`、`docs/known-risks.md`、`README.md` 与 `rows/job-background-wait/locale/` 元数据）与 `CHANGELOG.md`。
