# Feature Specification: 路径栏按会话当前工作目录解析跳转

**Feature Branch**: `fix/064-path-bar-session-cwd`

**Created**: 2026-12-18

**Status**: Approved

**Input**: User description: "工作区处于 worktrees/063-terminal-tab-retention 时，调整上方路径栏删除该路径后没有打开新 Tab。"

## Open Decisions

无。

## Clarifications

### Session 2026-12-18

- [Exploration] 宿主会话列表的 `byId.<sessionId>.cwd` 保存会话初始项目目录；会话经工作树切换目录后，当前目录保存在 `workingDirectory` 投影中。路径栏与文件能力当前只读取初始目录，导致把实际当前目录的祖先目录误判为工作区根目录。
- [D-001] 范围决策（来自代码探索）：路径栏跳转、工作区根目录保护、删除联动 Tab、文本引用跳转与目录浏览统一读取宿主当前 `workingDirectory` 投影，投影不可用时回退会话初始 `cwd`。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主 `sessions` 服务的 `workingDirectory` 投影结构

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 会话切换目录后路径栏仍能打开新 Tab (Priority: P1)

会话当前工作目录位于工作树等子目录时，用户在右侧栏顶部路径栏把路径改为其他有效目录并回车，系统按会话当前工作目录判断目标位置；目标为其他目录时打开新的目录浏览 Tab，目标等于当前工作目录时切回原生「文件」Tab。

**Why this priority**: 当前实现把会话初始项目目录当作工作区根目录，导致跳转到该目录时静默聚焦原「文件」Tab，用户无法打开新 Tab 浏览目标目录。

**Independent Test**: 在会话当前工作目录为仓库子目录时，于「文件」Tab 路径栏提交仓库根目录，确认打开新的目录浏览 Tab 且原「文件」Tab 保留；提交会话当前工作目录时切回原生「文件」Tab。

**Acceptance Scenarios**:

1. **Given** 会话初始项目目录为仓库根目录且当前工作目录为 `worktrees/<feature>`，**When** 用户在顶部路径栏删除 `worktrees/<feature>` 后提交仓库根目录，**Then** 右侧栏打开新的目录浏览 Tab 显示仓库根目录，原「文件」Tab 保留。
2. **Given** 会话当前工作目录为 `worktrees/<feature>`，**When** 用户在顶部路径栏提交该目录，**Then** 聚焦或切回原生「文件」Tab，不新建重复的目录浏览 Tab。
3. **Given** 会话当前工作目录为目录 A，**When** 用户尝试删除或重命名目录 A，**Then** 系统按工作区根目录保护规则拦截。

### Edge Cases

- 宿主未提供 `workingDirectory` 投影或投影值为空时，回退到会话初始 `cwd`。
- 会话当前工作目录与初始项目目录相同，行为保持现状。
- 路径输入为文件时仍打开文件资源 Tab，不受本次修复影响。
- 其他会话通过工作树切换目录后，同样按其当前目录判断根目录与相对路径。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 路径栏跳转与工作区根目录判断 MUST 读取宿主会话当前的 `workingDirectory` 投影，并在投影缺失时回退到会话初始 `cwd`。
- **FR-002**: 从「文件」Tab 或目录浏览 Tab 的路径栏提交有效目录时，仅当目标等于当前会话工作目录才切至原生 `files` Tab；其他有效目录 MUST 打开新的目录浏览 Tab 并保留原 Tab。
- **FR-003**: 依赖当前会话工作目录的其他文件能力（工作区根目录保护、删除与重命名联动 Tab、文本引用跳转、目录浏览） MUST 使用同一当前目录口径。

### Key Entities

- **会话当前工作目录**: 宿主 `workingDirectory` 投影给出的会话目录；缺失时使用会话头部记录的项目 `cwd`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 会话当前工作目录为仓库子目录时，在路径栏提交仓库根目录会新增一个目录浏览 Tab，原「文件」Tab 仍在。
- **SC-002**: 路径栏提交当前会话工作目录时切回原生 `files` Tab，不产生重复目录浏览 Tab。
- **SC-003**: 会话当前工作目录受根目录保护，删除与重命名请求被拦截。
- **SC-004**: `pnpm format && pnpm check` 全部通过。

## Assumptions

- 宿主的 `sessions` 服务暴露列表投影与会话绑定的 `workingDirectory` 投影，结构与当前 DSH 0.3.0-rc.2 一致。
- 路径栏编辑与目录浏览继续复用现有插件实现与宿主组件。
