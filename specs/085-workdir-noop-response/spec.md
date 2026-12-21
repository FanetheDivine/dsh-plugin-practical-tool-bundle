# Feature Specification: change_workdir 无变化提示

**Feature Branch**: `fix/085-workdir-noop-response`

**Created**: 2026-12-21

**Status**: Approved

**Input**: User description: "change_workdir 以path"."调用 虽然working_directory没变 但是还是返回了workspace changed 改为返回 “You are still in xx.The workspace root is xx”"

## Open Decisions

无。

## Clarifications

### Session 2026-12-21

- [D-001] Q: 无变化文案的精确格式？ -> A: `You are still in <cwd>. The workspace root is <workspace>.`，第一句句号后加空格，末尾加句号。
- [D-002] Q: 无变化提示的触发范围？ -> A: 解析后的目标目录等于当前工作目录时一律返回新文案，包含 `path: "."`、指向当前目录的绝对路径，以及当前已在工作区根目录时省略 `path` 或传入空串的复位调用。

## Review Record

- 2026-12-21 | Decision: Approved | Scope: current full document | Open items: none | Risks: none

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 目录未变化时获得准确反馈 (Priority: P1)

Agent 调用 `change_workdir` 把工作目录切换到当前已所在的目录时，工具返回明确的「仍在该目录」提示并附上工作区根目录，让模型知道当前目录与工作区边界。

**Why this priority**: 旧提示错误地宣称目录已变更，容易让模型误判后续命令与文件操作的基准目录。

**Independent Test**: 在包含子目录的临时工作区中，将当前工作目录置于该子目录并调用 `change_workdir` 传入 `path: "."`，验证返回消息、`cwd`、`workspace` 且宿主目录未变化。

**Acceptance Scenarios**:

1. **Given** 当前工作目录为工作区子目录 `packages/app`，**When** 调用 `change_workdir` 传入 `path: "."`，**Then** `[Unit: change_workdir execute]` 返回消息 `You are still in <workspace>/packages/app. The workspace root is <workspace>.`，`cwd` 为 `packages/app`，`workspace` 为工作区根目录，且不产生目录变更通知。
2. **Given** 当前工作目录为工作区根目录，**When** 调用 `change_workdir` 传入 `path: "."` 或省略 `path`，**Then** `[Unit: change_workdir execute]` 返回同一格式的「仍在该目录」提示，`cwd` 与 `workspace` 均为工作区根目录，且不产生目录变更通知。
3. **Given** 当前工作目录为工作区子目录 `packages/app`，**When** 调用 `change_workdir` 传入与当前目录等价的绝对路径，**Then** `[Unit: change_workdir execute]` 返回同一格式的「仍在该目录」提示。

---

### User Story 2 - 实际切换目录时保留原有反馈 (Priority: P2)

Agent 将工作目录切换到不同目录时，工具继续返回原有的变更或复位提示。

**Why this priority**: 新文案只覆盖目录未变化的场景，实际变更场景的既有语义需要保持稳定。

**Independent Test**: 从工作区根目录切换到子目录，再切回工作区根目录，分别验证原有消息文案。

**Acceptance Scenarios**:

1. **Given** 当前工作目录为工作区根目录，**When** 调用 `change_workdir` 切换到子目录 `packages/app`，**Then** `[Unit: change_workdir execute]` 返回 `Working directory changed`，`cwd` 更新为子目录规范路径。
2. **Given** 当前工作目录为工作区子目录，**When** 调用 `change_workdir` 省略 `path` 或传入空串回到工作区根目录，**Then** `[Unit: change_workdir execute]` 返回 `Working directory reset to workspace root`，`cwd` 更新为工作区根目录。

### Edge Cases

- 工作目录以符号链接或不同大小写、正反斜杠写法表示时，通过与当前目录相同的规范路径比较判定是否变化。
- 工作区根目录不可用、目标越界、目标不存在或非目录时，继续返回既有错误，不进入无变化提示。
- 传入 `path: "."` 且当前目录已不在工作区内时，按现有基准回退规则解析后再判定。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 解析后的目标目录与会话当前工作目录一致时，`change_workdir` MUST 返回包含当前目录与工作区根目录的「仍在该目录」提示，格式为 `You are still in <cwd>. The workspace root is <workspace>.`。
- **FR-002**: 无变化提示 MUST 覆盖所有等价到达当前目录的调用，包括 `path: "."`、相对路径、绝对路径，以及当前已在工作区根目录时的省略或空串复位调用。
- **FR-003**: 无变化调用 MUST 保持当前工作目录不变，且不产生重复的目录变更事件或通知。
- **FR-004**: 目标目录与当前工作目录不同时，切换到子目录 MUST 继续返回 `Working directory changed`，切换到工作区根目录 MUST 继续返回 `Working directory reset to workspace root`。
- **FR-005**: 工具返回载荷 MUST 继续包含 `message`、`cwd` 与 `workspace`，其中 `cwd` 为当前目录规范绝对路径，`workspace` 为工作区根目录规范绝对路径。
- **FR-006**: 所有既有参数校验、路径解析、工作区边界校验与错误语义 MUST 保持不变。

### Key Entities

- **会话当前工作目录**: 会话当前生效的目录规范绝对路径，用于判定切换是否实际发生。
- **工作区根目录**: 会话初始项目目录的规范绝对路径，作为合法目录范围的边界。
- **工具返回消息**: 模型可见的文本反馈，区分目录变化、复位与未变化三种结果。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 所有目录未变化的调用场景均返回统一的「仍在该目录」提示，且提示中包含当前目录和工作区根目录。
- **SC-002**: 实际切换目录的调用继续返回既有两条文案，既有错误场景行为不变。
- **SC-003**: 覆盖无变化提示、实际切换与复位场景的单元测试全部通过。

## Assumptions

- 提示中的目录使用规范化后的绝对路径。
- 仅调整 `change_workdir` 的返回消息，不改变目录切换、持久化与文件工具行为。
- 不新增前端界面或多语言文案。
