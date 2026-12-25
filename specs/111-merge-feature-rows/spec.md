# Feature Specification: 合并功能行并调整行顺序

**Feature Branch**: `refactor/111-merge-feature-rows`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "合并插件中的若干功能行：
- 「侧栏能力优化」「性能优化」「加载项目 claude 技能」「推理报错自动重试」合并为一行「体验优化」，放一些外观不明显的优化。里面包含多个 switch（侧栏能力增强、shell 保持连接、禁止过度动画，以及原属于这些行的其他开关）。
- 「重启按钮」「清理按钮」合并为一行「小工具」，放一些有独立明显 UI 的功能。里面有两个 switch 分别控制两个按钮。
- 行顺序改为：简洁模式 - agent优化 - 体验优化 - 小工具 - 官方插件配置。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 「体验优化」合并行与独立开关控制 (Priority: P1)

用户在 Plugins 页看到一个「体验优化」功能行，集中管理无明显独立入口的体验与性能优化能力。展开该行配置面板后，用户可以通过 5 个独立开关分别启停侧栏能力增强、Shell 保持连接、禁止过渡动画、加载项目 Claude 技能与推理报错自动重试，保存后实时生效且无需重启 DSH。

**Why this priority**: 「体验优化」合并了四个原有独立行并把性能优化细分为两个独立开关，是本次重构改动面最大的核心功能行。

**Independent Test**: 独立验证「体验优化」行配置规范化、子能力热切换与前端分包按开关装卸，并在隔离真实 DSH 宿主中核对配置面板与 5 项能力启停效果。

**Acceptance Scenarios**:

1. **Given** 「体验优化」行已启用且使用默认配置，**When** 插件装载完成，**Then** `[Unit: Function I/O]` 全部 5 个开关默认解析为 `true`，侧栏文件路由、终端 UTF-8 桥接、Claude 技能 provider 与推理报错重试监听均处于挂载状态，状态路由报告对应前端能力均可用。
2. **Given** 「体验优化」行处于运行状态，**When** 分别将任意单个开关保存为 `false` 再恢复为 `true`，**Then** `[Unit: Function I/O]` 仅关闭对应的子能力并释放其路由、监听、样式或标签页补丁，其余 4 项能力不受影响；重新开启后该能力立即恢复挂载。
3. **Given** 「体验优化」行处于运行状态，**When** 关闭「禁止过渡动画」同时保持「Shell 保持连接」开启，**Then** `[Unit: Function I/O]` 状态路由与前端分包仅移除侧栏动画样式，继续保持终端标签页 `keepMounted: true`；反之亦然。
4. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 在 Plugins 页打开「体验优化」配置面板并切换开关保存，**Then** `[Real-Device: DSH]` 面板展示 5 个开关且使用 DSH 原生控件；关闭「禁止过渡动画」后侧栏动画样式立即卸载，关闭「侧栏能力增强」后侧栏增强路由与前端交互立即停用，重新开启后均即时恢复，页面控制台报错数为 0。

---

### User Story 2 - 「小工具」合并行与按钮开关控制 (Priority: P1)

用户在 Plugins 页看到一个「小工具」功能行，集中管理具有独立可见界面的工具按钮。展开该行配置面板后，用户可以通过 2 个开关分别控制重启按钮与清理会话按钮的显示与后端路由启停，保存后实时生效。

**Why this priority**: 「小工具」承载侧栏底部两个高频可视化按钮，需要清晰的独立开关与即时装卸体验。

**Independent Test**: 独立验证「小工具」行配置规范化、路由热切换与按钮分包装卸，并在隔离真实 DSH 宿主中核对两个按钮的显示与隐藏切换。

**Acceptance Scenarios**:

1. **Given** 「小工具」行已启用且使用默认配置，**When** 插件装载完成，**Then** `[Unit: Function I/O]` 重启按钮与清理会话两个开关默认解析为 `true`，`/restart/info`、`/restart` 与 `/sweep` 路由均已注册，状态路由报告两项前端能力可用。
2. **Given** 「小工具」行处于运行状态，**When** 仅关闭其中一个按钮开关并保存，**Then** `[Unit: Function I/O]` 被关闭项的后端路由注销且状态路由报告为 `false`，前端卸载对应按钮分包；另一按钮及其路由照常工作。
3. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 在 Plugins 页打开「小工具」配置面板并分别关闭再开启重启按钮与清理会话开关，**Then** `[Real-Device: DSH]` 侧栏底部对应按钮随之隐藏与重新出现，且停用整行「小工具」时两个按钮同时隐藏，页面控制台报错数为 0。

---

### User Story 3 - 统一 5 个功能行与展示顺序 (Priority: P1)

用户在 Plugins 页展开「DSH 实用工具组合包」时，仅看到 5 个清晰分类的功能行，并严格按照「简洁模式 → Agent 优化 → 体验优化 → 小工具 → 官方插件配置」的顺序排列。原有 6 个被合并的独立行不再单独出现。

**Why this priority**: 精简行数量与调整排序是用户组织插件结构的直接目标，也是发布包一致性的门禁要求。

**Independent Test**: 检查配置清单、打包内容与隔离真实 DSH 宿主 Plugins 页，确认仅存在目标 5 个功能行且顺序与元数据一致。

**Acceptance Scenarios**:

1. **Given** 插件完成构建，**When** 运行包内容与产物测试，**Then** `[Unit: Function I/O]` `cordis.patch.yml` 在根行之后按顺序声明 `preset-lite`、`agent-optimization`、`experience-optimization`、`widgets` 与 `official-features` 共 5 个功能行，每个行均具备匹配的包导出、构建产物、中英文元数据与独立图标，且全部进入发布 tarball。
2. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 在中英文界面打开 Plugins 页展开本插件，**Then** `[Real-Device: DSH]` 功能行列表按「简洁模式、Agent 优化、体验优化、小工具、官方插件配置」顺序展示，每行均显示对应标题、简短描述与独立图标，停用状态下照常显示。

---

### Edge Cases

- 停用「体验优化」或「小工具」整行时，该行下全部子能力的后端路由、provider、监听与前端界面块全部卸载，配置面板随之卸载；重新启用整行时按已保存的开关配置恢复各子能力。
- 状态路由遇到宿主 loader 不可用时，所有能力字段返回 `null`，前端保持当前挂载状态，避免误卸载界面块。
- 配置文件中缺失部分开关字段或包含非法非布尔值时，对应开关回落为默认开启 `true`。
- 配置表单处于只读状态时，展示只读提示并禁用所有开关与保存按钮。
- 用户保存配置后，前端界面块应尽快响应最新状态，避免长时间停留在旧界面状态。
- 「体验优化」关闭「推理报错自动重试」开关后，仅释放其事件监听与投影；「加载项目 Claude 技能」关闭后，释放技能 provider 与目录监听。
- 「小工具」中关闭某按钮后，向对应已停用后端路由发起请求返回 404，不影响另一按钮的路由响应。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `cordis.patch.yml` MUST 在根行 `dsh-plugin-practical-tool-bundle` 之后严格按以下顺序声明 5 个功能行：

| 顺序 | 行 id | 中文标题 | 英文标题 |
| --- | --- | --- | --- |
| 1 | `preset-lite` | 简洁模式 | Concise mode |
| 2 | `agent-optimization` | Agent 优化 | Agent optimization |
| 3 | `experience-optimization` | 体验优化 | Experience optimization |
| 4 | `widgets` | 小工具 | Widgets |
| 5 | `official-features` | 官方插件配置 | Official plugin settings |

- **FR-002**: 原有 6 个独立功能行 `sidebar-file-tools`、`perf-optimization`、`claude-skills`、`reasoning-reset`、`restart-button`、`session-sweeper` MUST 从 `cordis.patch.yml`、`package.json` 导出、宿主入口清单与 `rows/` 目录中移除。
- **FR-003**: 「体验优化」行 `experience-optimization` MUST 提供 5 个默认开启且支持热更新的布尔配置项，并在 `plugins.row.config` 槽位提供符合 DSH 原生视觉风格的配置面板：
  - `sidebarFileTools`：侧栏能力增强
  - `keepTerminalMounted`：Shell 保持连接
  - `disableTransitions`：禁止过渡动画
  - `claudeSkills`：加载项目 Claude 技能
  - `reasoningReset`：推理报错自动重试
- **FR-004**: 「体验优化」行的每项开关 MUST 独立控制对应能力的生命周期：
  - `sidebarFileTools` 控制侧栏文件读写与文件操作路由、Windows 终端 UTF-8 桥接及侧栏前端增强分包。
  - `keepTerminalMounted` 控制终端标签页 `keepMounted` 补丁及其恢复。
  - `disableTransitions` 控制侧栏过渡与渐显动画禁用样式 `<style id="dsh-perf-optimization-style">` 的注入与移除。
  - `claudeSkills` 控制 `.claude/skills` 技能 provider 与目录监听。
  - `reasoningReset` 控制历史推理块错误重试监听与消息投影。
- **FR-005**: 「小工具」行 `widgets` MUST 提供 2 个默认开启且支持热更新的布尔配置项，并在 `plugins.row.config` 槽位提供符合 DSH 原生视觉风格的配置面板：
  - `restart`：重启按钮
  - `sweeper`：清理会话
- **FR-006**: 「小工具」行的每项开关 MUST 独立控制对应按钮的后端路由与侧栏页脚界面块：
  - `restart` 控制 `GET /api/dsh-practical-tools/restart/info`、`POST /api/dsh-practical-tools/restart` 与重启按钮前端分包。
  - `sweeper` 控制 `POST /api/dsh-practical-tools/sweep` 与清理会话按钮前端分包。
- **FR-007**: 根行状态路由 `GET /api/dsh-practical-tools/status` MUST 准确反映全部功能行及其前端子能力的有效可用状态；行停用或对应子开关关闭时，对应前端能力状态报告 `false` 并驱动前端卸载相应分包，loader 不可用时报告 `null`。
- **FR-008**: 「体验优化」与「小工具」行配置面板 MUST 使用 DSH 原生 `Switch` 与 `Button` 控件、宿主 `props.form` 提交变更，并在保存成功后触发前端状态立即刷新，使界面变更即时可见。
- **FR-009**: 「体验优化」与「小工具」MUST 在 `rows/<row>/locale/{zh,en}.json` 提供中英文行元数据，在 `rows/<row>/icon.svg` 提供互不重复的 36×36 SVG 图标，并在 `src/client/locales.ts` 中提供完整且键集一致的中英文配置面板文案。「体验优化」中文描述为「对 DSH 的已有功能进行优化。」，英文描述为 `Optimizes existing DSH features.`；「小工具」中文描述为「增加一些改进体验的小工具。」，英文描述为 `Adds small utility widgets to improve the experience.`。
- **FR-010**: 合并后原有各功能的既有 HTTP 路由路径、工具行为、快捷键交互、保护逻辑与重启流程 MUST 保持不变。
- **FR-011**: `README.md`、`AGENTS.md`、`docs/how-it-works.md`、`docs/development.md` 与隔离实机测试脚本及用例清单 MUST 同步更新以反映合并后的 5 行结构与顺序。

### Key Entities

- **体验优化行 (`experience-optimization`)**：聚合侧栏能力增强、Shell 保持连接、禁止过渡动画、加载项目 Claude 技能与推理报错自动重试 5 项可独立开关的体验类能力。
- **小工具行 (`widgets`)**：聚合重启按钮与清理会话 2 项独立可视化侧栏工具按钮及其开关。
- **有效能力状态 (`RowStatus`)**：由根行状态路由输出给前端的布尔或 `null` 状态映射，结合行激活状态与子开关配置决定每个按需分包的挂载与卸载。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Plugins 页展开本插件后显示恰好 5 个功能行，顺序为「简洁模式、Agent 优化、体验优化、小工具、官方插件配置」，无原 6 个已合并独立行残留。
- **SC-002**: 「体验优化」的 5 个开关与「小工具」的 2 个开关均可独立启停并热生效，关闭任意一项不影响同行其余能力的运行。
- **SC-003**: `pnpm format && pnpm run full-check` 以退出码 `0` 通过，覆盖类型检查、lint、源码单元测试、构建与发布包回归校验。
- **SC-004**: 隔离真实 DSH 宿主全量实机测试全部通过，覆盖 5 行装载顺序、两处新配置面板开关热切换、前端动画与按钮装卸、既有后端路由与零控制台报错。

## Assumptions

- 「体验优化」的功能行标识为 `experience-optimization`，英文标题为 `Experience optimization`；「小工具」的功能行标识为 `widgets`，英文标题为 `Widgets`。
- 用户需求中的「禁止过度动画」在界面与文档中采用准确写法「禁止过渡动画」。
- 「体验优化」与「小工具」配置面板沿用「Agent 优化」配置面板的交互模式：拨动开关更新本地草稿，点击「保存 / Save」提交到宿主配置并热生效。
- 历史 `specs/` 目录与归档 `changelogs/` 中的旧行标识保持原样，不回改历史记录。
