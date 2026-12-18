# Feature Specification: 按 README 调整功能行顺序

**Feature Branch**: `feat/077-reorder-row-descriptions`

**Created**: 2026-12-19

**Status**: Approved

**Input**: User description: "我改了readme 行的顺序按readme调一下就行 其他不动"

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-19

- 范围确认：按 `README.md` 章节顺序调整功能行声明顺序（将 `agent-tools` 移至 `official-features` 之后、`sidebar-file-tools` 之前），保留用户对 `README.md` 的修改，其余标题、描述、图标与功能代码保持不变。

## Review Record

- 2026-12-19 | Decision: Approved | Scope: current full document | Open items: none | Risks: none

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 插件功能行顺序与 README 一致 (Priority: P1)

用户在 Plugins 页查看本插件展开后的功能行列表，各功能行按照 `README.md` 的章节先后顺序展示：`official-features` 之后紧接 `agent-tools`，随后依次为 `sidebar-file-tools`、`preset-lite`、`perf-optimization`、`claude-skills`、`restart-button`、`session-sweeper`、`reasoning-reset`、`mobile-touch-ui`。

**Why this priority**: 功能行顺序是本次唯一请求的目标。

**Independent Test**: 读取插件配置清单与元数据测试，确认功能行 id 顺序与 `README.md` 一致且全部原有功能行均保留启用状态。

**Acceptance Scenarios**:

1. **Given** 插件已安装并加载，**When** 查看功能行声明顺序，**Then** 根行 `dsh-plugin-practical-tool-bundle` 之后依次为 `official-features`、`agent-tools`、`sidebar-file-tools`、`preset-lite`、`perf-optimization`、`claude-skills`、`restart-button`、`session-sweeper`、`reasoning-reset`、`mobile-touch-ui`。
2. **Given** 用户已修改 `README.md`，**When** 应用本变更，**Then** `README.md` 与所有 `rows/*/locale/*.json` 的标题和描述内容保持原样不改动。

### Edge Cases

- 功能行顺序调整后，原有每行的 `id`、`name` 与 `config` 字段保持完整，不影响各行激活顺序或配置读取。
- `tests/metadata.test.ts` 对功能行顺序的断言同步更新，避免顺序变更导致测试失败。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `cordis.patch.yml` 中的 `- insert:` 功能行声明顺序 MUST 与 `README.md` 一致：根行 `dsh-plugin-practical-tool-bundle` 之后依次为 `official-features`、`agent-tools`、`sidebar-file-tools`、`preset-lite`、`perf-optimization`、`claude-skills`、`restart-button`、`session-sweeper`、`reasoning-reset`、`mobile-touch-ui`。
- **FR-002**: 除顺序调整所需的声明位置变化与对应顺序断言更新外，MUST 保留用户当前对 `README.md` 的修改，并保持 `rows/*/locale/*.json`、`locale/*.json` 与所有业务代码不变。
- **FR-003**: `tests/metadata.test.ts` MUST 更新顺序断言以校验新顺序，并确保现有构建与质量检查通过。

### Key Entities

- **Feature Row Order**: `cordis.patch.yml` 中 `- insert:` 列表声明的功能行排列顺序。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `cordis.patch.yml` 中全部 11 个条目的顺序与 `README.md` 一致。
- **SC-002**: `pnpm format && pnpm run full-check` 全部通过且退出码为 `0`，实机 GUI 热更新后仍正常运行。

## Assumptions

- 根行 `dsh-plugin-practical-tool-bundle` 维持在 `- insert:` 列表首位，对应包级标题「DSH 实用工具组合包」。
- `rows/*/locale/*.json` 的标题与描述按用户指示保持当前版本，不随 `README.md` 文案同步改写。
