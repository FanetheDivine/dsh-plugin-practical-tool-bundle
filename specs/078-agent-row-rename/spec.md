# Feature Specification: 重命名 Agent 优化功能行

**Feature Branch**: `chore/078-agent-row-rename`

**Created**: 2026-12-19

**Status**: Waived

**Input**: User description: "rows/agent-tools/locale/zh.json 中「优化Agent工具」改为「Agent优化」；「agent-tools」这一行的名字也改一下"

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-19

- [D-001] Q: 「agent-tools」这一行的新标识用什么名称？ -> A: `agent-optimization`
- [D-002] Q: 行标识的改名范围覆盖哪些引用？ -> A: 全部统一改名，覆盖配置清单、包导出、源码与产物文件、探针路由、状态键、测试与文档，历史规格与归档变更记录除外
- [D-003] Q: 该行英文标题 `Agent tool optimizations` 是否同步修改？ -> A: 改为 `Agent optimizations`

## Review Record

- 2026-12-19 | Decision: Waived | Scope: current full document | Open items: none | Risks: none

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 中文功能行标题显示为「Agent优化」 (Priority: P1)

用户在 Plugins 页查看本插件的功能行列表时，该行的中文标题显示为「Agent优化」。

**Why this priority**: 标题文案是用户直接要求的可见变化。

**Independent Test**: 读取该行中文元数据并运行元数据测试，确认标题为「Agent优化」。

**Acceptance Scenarios**:

1. **Given** 插件已安装并加载，**When** 查看 Plugins 页功能行列表，**Then** 该行中文标题为「Agent优化」。

---

### User Story 2 - 功能行标识统一为 `agent-optimization` (Priority: P2)

开发者在配置清单、包导出、构建产物、路由、状态键与文档中引用该功能行时，使用同一个新标识 `agent-optimization`。

**Why this priority**: 用户要求同步修改行名，避免标题与标识不一致。

**Independent Test**: 在仓库全量搜索旧标识无残留，运行元数据、打包、构建与全量测试通过。

**Acceptance Scenarios**:

1. **Given** 行标识已完成重命名，**When** 在仓库搜索 `agent-tools`，**Then** 除历史规格与归档变更记录外无残留引用。
2. **Given** 插件已构建，**When** 运行 `pnpm check`，**Then** 构建产物、包导出、测试与文档一致通过。

### Edge Cases

- 历史规格目录与归档变更记录中的旧标识保持原样。
- 旧标识对应的探针路由、状态键与客户端分包名需要与新标识保持一致。
- `package.json` 导出的子路径与 `rows/` 目录名保持对应。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 该行中文元数据标题 MUST 为「Agent优化」。
- **FR-002**: 该行英文元数据标题 MUST 为 `Agent optimizations`。
- **FR-003**: 该行标识 MUST 在配置清单、包导出、构建产物、探针路由、状态键、源码、测试、文档与 README 中统一改为 `agent-optimization`，旧标识除历史规格与归档变更记录外无残留。
- **FR-004**: 历史规格目录与归档变更记录 MUST 保留原有旧标识。
- **FR-005**: 元数据、打包与全量检查测试 MUST 同步更新并通过。
- **FR-006**: 该行的能力、配置项与默认值 MUST 保持不变。

### Key Entities

- **Agent 优化功能行**: 合并精简工具 Schema、后台任务等待规范、pwsh 替换与 `change_workdir` 能力的宿主功能行，标识为 `agent-optimization`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Plugins 页该行中文标题显示「Agent优化」，英文标题显示 `Agent optimizations`。
- **SC-002**: 当前代码、配置、测试与文档中 `agent-tools` 零残留，历史规格与归档变更记录除外。
- **SC-003**: `pnpm format && pnpm check` 全部通过。

## Assumptions

- 功能行现有能力与配置项保持不变。
- README 中该功能章节标题同步改为「Agent优化」。
- 历史规格目录与归档变更记录中的旧标识不回改。
