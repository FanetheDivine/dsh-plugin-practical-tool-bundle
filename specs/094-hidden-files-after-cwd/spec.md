# Feature Specification: change_workdir 后侧边栏保持显示隐藏文件

**Feature Branch**: `fix/094-hidden-files-after-cwd`

**Created**: 2026-12-23

**Status**: Approved

**Input**: User description: "首次进入工作区后 侧边栏会显示隐藏文件 但是change_workdir后 就不显示了"

## Review Record

- 2026-12-23 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主 `sessions.list` 订阅与 `workingDirectory` 投影结构 — 用户明确指示「自行实现」。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 切换工作目录后默认显示隐藏文件 (Priority: P1)

用户在会话首次进入工作区时，右侧文件栏显示隐藏文件与隐藏目录。会话通过 `change_workdir` 切换到工作区内的子目录或切换回工作区根目录后，只要用户未在该目录手动关闭隐藏项显示，右侧文件栏继续默认显示隐藏文件与隐藏目录。

**Why this priority**: 用户在工作树或子项目目录中工作时，`.dsh`、`.specify`、`.env` 等隐藏项是高频查看与编辑目标，目录切换后隐藏项消失会直接中断浏览。

**Independent Test**: 在工作区根目录与子目录均包含隐藏文件时，进入工作区后调用 `change_workdir` 切换到子目录，确认子目录文件树默认开启显示隐藏项。

**Acceptance Scenarios**:

1. **Given** 会话在工作区根目录运行，列表快照与会话绑定记录了 `workingDirectory` 投影为工作区子目录，**When** `[Unit: Function I/O]` 收集已知目录并同步默认显示隐藏项，**Then** 返回目录集合同时包含初始目录与 `workingDirectory` 投影目录，且未手动关闭的子目录调用 `setShowHidden(subDir, true)`。
2. **Given** 宿主仅在 `byId.<id>.projectionValues.workingDirectory` 或 `projectionsBySession.<id>.values.workingDirectory` 或 `sessions.binding(id)` 中提供当前目录，**When** `[Unit: Function I/O]` 收集已知目录，**Then** 上述全部非空 `workingDirectory` 均被纳入结果且自动去重。
3. **Given** 会话在工作区根目录首次打开并显示隐藏文件，**When** `[Real-Device: DSH]` 调用 `change_workdir` 切换到工作区子目录，**Then** 宿主更新 `sessions.list` 与侧栏当前目录后，右侧文件栏立即显示该子目录下的隐藏文件，且 `[data-files-show-hidden]` 按钮处于开启状态。

---

### User Story 2 - 保留各工作目录的手动关闭选择 (Priority: P2)

用户在当前工作目录手动点击显示隐藏项按钮关闭隐藏项后，系统记住该目录的手动关闭选择。后续目录切换与状态同步尊重该目录的关闭状态，并继续为其他未手动关闭的目录自动开启隐藏项显示。

**Why this priority**: 自动开启能力必须保留用户对单个目录显式关闭隐藏项的控制权。

**Independent Test**: 在子目录手动点击关闭隐藏项按钮后，触发工作区或会话列表更新，确认该子目录保持隐藏状态而其他未手动关闭目录仍自动开启。

**Acceptance Scenarios**:

1. **Given** 用户已对子目录手动关闭显示隐藏项，**When** `[Unit: Function I/O]` 再次触发已知目录同步，**Then** 跳过该子目录，仅对未手动关闭的其他目录调用 `setShowHidden(..., true)`。
2. **Given** 用户在子目录手动关闭显示隐藏项并切换到工作区根目录后再切回该子目录，**When** `[Real-Device: DSH]` 在侧栏查看两个目录，**Then** 工作区根目录仍显示隐藏项，手动关闭过的子目录保持隐藏状态。

---

### Edge Cases

- `workingDirectory` 投影为空串、仅空白字符或未定义时，忽略该投影值并保留有效初始 `cwd` 与工作区路径。
- 会话先通过 `change_workdir` 切换到子目录后，插件才完成挂载或热启用时，初始同步读取当前投影目录并开启 `showHidden`。
- 同一会话多次连续切换不同子目录时，每次切换均触发已知目录同步并为新目录开启 `showHidden`。
- 工作区目录、初始 `cwd` 与 `workingDirectory` 指向同一路径或带尾部斜杠差异时，去重后按统一键规范化处理。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 已知工作区目录收集逻辑 MUST 读取宿主 `sessions` 服务的 `workingDirectory` 投影，覆盖 `projectionsBySession`、`byId.<id>.projectionValues` 与实时会话绑定 `sessions.binding(id)`。
- **FR-002**: 已知工作区目录收集逻辑 MUST 继续保留工作区服务快照、会话列表项的初始 `cwd` 及其他已有路径字段，并对收集结果去重与过滤空白值。
- **FR-003**: 会话通过 `change_workdir` 更新 `workingDirectory` 投影并触发宿主 `sessions` 订阅更新时，隐藏项增强控制器 MUST 同步为新的有效目录调用 `setShowHidden(cwd, true)`。
- **FR-004**: 对于已在 `dsh.practical-tools.sft.manual-hidden-off.v1` 中记录手动关闭的目录，隐藏项增强控制器 MUST 跳过自动开启并保留用户关闭状态。

### Key Entities

- **已知工作区目录集合**: 由宿主工作区列表、会话初始 `cwd` 与会话当前 `workingDirectory` 投影汇总而成的非空路径集合。
- **工作区隐藏项偏好**: 宿主按规范化路径键分别维护的 `showHidden` 状态，以及插件本地记录的用户手动关闭目录集合。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `change_workdir` 切换到任意未手动关闭的工作区子目录后，侧边栏文件树与搜索偏好中该子目录的 `showHidden` 为 `true`，隐藏文件即时可见。
- **SC-002**: 手动关闭过隐藏项的目录在后续同步与切回后保持关闭状态，未手动关闭的同工作区其他目录正常开启。
- **SC-003**: 覆盖投影收集、多目录同步与手动关闭保留的纯逻辑单元测试全部通过，且 `pnpm format && pnpm run full-check` 退出码为 0。
- **SC-004**: 在隔离真实 DSH 宿主上验证首次进入工作区、执行 `change_workdir` 切换目录后侧栏显示隐藏文件以及控制台零报错。

## Assumptions

- 宿主 `@deepseek-ai/dsh-api-session-controller` 在 `workingDirectory` 投影更新时继续触发 `sessions.list` 订阅通知。
- 宿主 `@deepseek-ai/dsh-client-ui-sidebar-files` 继续按 `workspaceKey(cwd)` 分开管理各目录的 `showHidden` 偏好。
- 会话目录读取优先级与 `src/client/sidebar-file-tools/session-cwd.ts` 保持一致。
