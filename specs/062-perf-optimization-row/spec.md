# Feature Specification: 性能优化行与前端性能治理

**Feature Branch**: `feat/062-perf-optimization-row`

**Created**: 2026-12-18

**Status**: Waived

**Input**: User description: "1. 当前行顺序调整：“加载项目 Claude 技能”“重启按钮”放到“一键清理”上面；2. 新增“性能优化”行放在简洁模式后面，目前只关闭宿主右侧栏 grid-template-columns 过渡动画；3. hover-mention 改为纯 CSS 伪元素展示 @ 符号，不合并观察器并将需保留的观察范围收敛至右侧栏；4. hidden-files 消除首次打开的模拟三连点，优先通过宿主 setSearchPreferences 直接同步内存与本地存储；5. 放宽 status 轮询间隔为 10s；6. claude-skills 并发读取技能文件。"

## Open Decisions

无未决项。

## Clarifications

### Session 2026-12-18

- [D-001] Q: 新增的「性能优化」功能行是否默认启用，并直接以该行的启用/停用作为唯一开关（不设额外子配置项）？ -> A: 选 A，默认启用，且行开关即唯一开关。
- [D-002] Q: `@` 引用按钮采用哪种实现，是否需要合并观察器？ -> A: 选 A，采用纯 CSS 伪元素挂在宿主行尾 `.accessory::after` 展示 `@` 符号（0 额外 DOM 节点、0 `MutationObserver`），先实现一版本看效果；不需要合并观察器，保留的监听收敛至右侧栏容器范围。
- [D-003] Q: 彻底移除模拟三连点后，新工作区的隐藏项默认开启采用哪种同步策略？ -> A: 选 A，优先通过 `ctx.slots.entries` 读取宿主 `ui-sidebar-files` 注册项并调用 `setSearchPreferences` 直接更新内存与本地存储，接口不匹配时降级为写 `localStorage` 与展开搜索栏时同步眼睛按钮。
- [I-001] 需求修订（2026-12-18）：用户进一步明确删除 `hidden-files` 的全部 `MutationObserver`、隐藏目录透明度变更以及降级兜底点击同步；只保留通过宿主 `setSearchPreferences` 默认显示隐藏项、工作区/会话订阅同步与用户手动关闭记忆，全插件仅 `editable-document` 保留右侧栏收敛监听。影响章节：`User Story 2`、`Edge Cases`、`FR-005`、`FR-006`、`SC-004`。

## Review Record

- 2026-12-18 | Decision: Waived | Scope: current full document | Open items: none | Risks: 纯 CSS 伪元素 `@` 位于行最右端且无原生 tooltip/悬停禁用态，改为点击时校验并提示；直接调用宿主 `setSearchPreferences` 依赖宿主 slot 注册项内部结构，宿主结构变动时静默跳过且不做 DOM 兜底同步。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 通过独立「性能优化」行消除右侧栏开关卡顿 (Priority: P1)

用户在插件管理界面看到独立的「性能优化」功能行，默认启用且位于「简洁模式预设」之后。启用该行时，展开或收起右侧边栏即时切换宽度，消除动画过渡期间的大规模页面重排；停用该行时，右侧边栏恢复宿主默认过渡效果。

**Why this priority**: 右侧边栏宽度过渡动画在长会话下连续触发数十次全页布局重排，提供独立功能行可让用户按需启停并随时回退。

**Independent Test**: 启用「性能优化」行后在大会话中打开与关闭右侧边栏，确认宽度即时切换且无过渡延迟；停用该行后确认恢复宿主默认过渡效果，且其余功能行保持正常。

**Acceptance Scenarios**:

1. **Given** 已安装本插件且「性能优化」行处于启用状态，**When** 用户展开或收起右侧边栏，**Then** 侧栏宽度即时切换，布局重排次数维持在极低水平。
2. **Given** 用户停用「性能优化」行，**When** 状态同步完成并再次展开或收起右侧边栏，**Then** 注入的样式被移除，侧栏恢复宿主默认过渡动画。

---

### User Story 2 - 零额外节点的文件树 `@` 引用、右侧栏收敛监听与无闪烁隐藏项同步 (Priority: P1)

用户打开右侧「文件」面板、展开多层目录或在左侧聊天区流式输出时，文件树行使用纯 CSS 伪元素在悬停时展示行尾 `@` 符号并支持点击插入路径引用；隐藏项默认开启直接通过宿主偏好接口生效，不模拟点击展开或关闭搜索栏；保留的页面变更监听收敛至右侧栏容器，隔离左侧聊天区更新。

**Why this priority**: 高频交互路径零额外 DOM 注入、零搜索栏闪烁且隔离聊天区重绘，直接改善文件树加载与日常对话流畅度。

**Independent Test**: 展开包含多个文件与目录的文件树，确认未插入任何 `@` 按钮节点，悬停任一文件或目录行右侧显示 `@` 伪元素且点击可正常插入路径引用；打开新工作区文件页时直接展示隐藏项且无搜索栏闪现；在聊天区高频增删节点时不触发右侧栏观察回调。

**Acceptance Scenarios**:

1. **Given** 用户打开右侧文件树并展开目录，**When** 检查文件树行 DOM 结构，**Then** 插件未向任何文件树行插入 `@` 按钮元素。
2. **Given** 用户悬停任意文件或目录行并点击行尾出现的 `@` 区域，**When** 当前会话输入框允许插入引用，**Then** 该路径引用插入当前会话输入框，且不误触打开文件或折叠目录。
3. **Given** 用户首次打开未记录过偏好的新工作区文件页，**When** 文件树加载完成，**Then** 隐藏文件与隐藏目录直接可见，且页面未自动展开或收起搜索栏、未抢占焦点。
4. **Given** 左侧聊天区持续高频输出消息，**When** 聊天消息容器不断增删节点，**Then** 右侧栏文件工具的观察回调保持静默。

---

### User Story 3 - 调整功能行顺序、放宽状态轮询并并发读取项目 Claude 技能 (Priority: P2)

用户在插件管理界面按调整后的顺序查看本包全部功能行；前端根模块以 10 秒间隔探测行开关状态；扫描项目 `.claude/skills` 目录时并发读取各技能文件以缩短冷扫描时间。

**Why this priority**: 提升常用功能行可见性，同时减少后台轮询噪音与多技能项目的扫描延迟。

**Independent Test**: 检查 `cordis.patch.yml` 与元数据确认行顺序符合预期；验证状态轮询定时周期为 10 秒且可见性/焦点切换立即探测；验证多技能目录并发读取结果与错误隔离行为一致。

**Acceptance Scenarios**:

1. **Given** 用户查看本包功能行列表，**When** 从上到下浏览各行，**Then** 「性能优化」紧跟「简洁模式预设」之后，「加载项目 Claude 技能」与「重启按钮」位于「一键清理会话」之上。
2. **Given** 页面处于可见空闲状态，**When** 观察状态探测定时器周期，**Then** 轮询间隔为 10 秒，切回可见或窗口获焦时立即执行一次探测。
3. **Given** 工作区 `.claude/skills` 目录包含多个技能文件，**When** 执行技能发现，**Then** 技能文件并发读取，返回候选列表与单文件错误隔离行为保持一致。

---

### Edge Cases

- 停用「性能优化」行后，注入的禁用过渡样式完整移除，不残留影响宿主布局动画。
- 点击行尾 `@` 区域时，若当前会话输入框不可插入引用或路径无效，给出明确提示且不误触发宿主的文件打开或目录展开行为。
- 行内重命名输入框（`data-dsh-sft-inline-host`）、加载中/空目录提示行以及 `other` 类型条目不展示 `@` 伪元素且不响应 `@` 点击。
- 宿主内部 slot 注册结构变更导致无法调用 `setSearchPreferences` 时，隐藏项同步安全静默跳过，不报错也不执行 DOM 点击兜底。
- 已手动关闭某工作区隐藏项显示的用户，后续刷新或重新打开文件页仍尊重该工作区的手动关闭记录。
- 单个技能文件缺失、不可读、超大小上限或格式错误时，并发发现隔离单条异常并返回其余有效技能；收到取消信号时及时中止。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `cordis.patch.yml` 的功能行声明顺序 MUST 满足：「性能优化」紧随「简洁模式预设」之后，「加载项目 Claude 技能」与「重启按钮」位于「一键清理会话」之上。
- **FR-002**: 系统 MUST 新增默认启用的独立功能行「性能优化」（id `perf-optimization`，导出路径 `./perf-optimization`），配备中英文行元数据与图标，且以该行本身的启用/停用作为唯一开关。
- **FR-003**: 启用「性能优化」行时，前端按需分包 MUST 注入样式以禁用包含 `[data-rightbar-col]` 轨道的 `[data-animating]` 容器过渡动画；停用该行时 MUST 移除该样式。
- **FR-004**: 悬停 `@` 引用功能 MUST 采用纯 CSS 伪元素挂载在宿主文件树行尾 `.accessory` 容器的 `::after` 上，0 额外 DOM 节点与 0 `MutationObserver`；点击行尾 `.accessory` 区域时阻止冒泡并插入路径引用，不可插入时提示用户。
- **FR-005**: 不建立合并观察器；全插件常驻 DOM 观察仅保留于 `editable-document` 并收敛至右侧栏容器（`[data-rightbar-col]`，文档菜单弹层仅对 `document.body` 做浅层直子监听），隔离聊天区 DOM 变更。
- **FR-006**: 隐藏项增强 MUST 移除全部 `MutationObserver`、隐藏目录透明度样式与 DOM 兜底同步，仅保留通过 `ctx.slots.entries('sidebar.right.pane.tab')` 调用宿主 `setSearchPreferences` 为未手动关闭的工作区默认开启 `showHidden`、订阅工作区/会话变动覆盖新工作区以及用户手动关闭记忆。
- **FR-007**: 前端行状态轮询间隔 `WATCH_INTERVAL` MUST 调整为 `10000` 毫秒（10 秒），保留 `visibilitychange` 与 `focus` 即时探测。
- **FR-008**: `claude-skills` 的 `discoverRoot` MUST 对目录下的技能文件采用有界并发读取，保持既有取消信号响应、单文件异常隔离与候选返回格式。
- **FR-009**: 全部涉及行结构、路由、客户端分包与用户可见功能的变更 MUST 同步更新 `README.md`、`docs/`、`locale/`、`rows/`、`package.json` 与 `tests/`。

### Key Entities *(include if feature involves data)*

- **功能行（Feature Row）**: 本包在 `cordis.patch.yml` 声明的可独立启停单元，包含行 id、展示顺序、导出入口、图标与多语言元数据。
- **性能优化行（`perf-optimization`）**: 新增独立功能行，通过前端按需分包热装卸右侧栏过渡禁用样式。
- **宿主偏好同步器**: 通过宿主 `sidebar.right.pane.tab` 注册项读取并调用 `FilesInjected.setSearchPreferences` 的受防御封装，用于零闪烁同步工作区 `showHidden`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 启用「性能优化」行后，在实机环境打开或关闭右侧边栏时宽度即时切换，无 `grid-template-columns` 过渡动画；停用后恢复宿主默认动画。
- **SC-002**: 右侧文件树展开任意数量目录与文件时，文件树内由本插件注入的 `@` DOM 元素数量为 0；悬停任一文件或目录行右侧显示 `@` 伪元素，点击可插入路径引用且不误触打开或折叠。
- **SC-003**: 左侧聊天区高频 DOM 变动期间，右侧栏文件工具观察回调不因聊天区变更被唤醒。
- **SC-004**: 首次打开新工作区文件页直接显示隐藏项，不触发搜索栏闪现与焦点跳转。
- **SC-005**: 前端状态轮询定时器间隔为 10 秒。
- **SC-006**: `pnpm format && pnpm check`（含 typecheck、lint、代码单测与打包产物测试）全部通过，且在独立隔离的真实 DSH Web 实例上端到端验证通过并保留现场。

## Assumptions

- 宿主右侧边栏布局容器继续使用 `data-rightbar-col` 与 `data-animating` 属性标识右侧栏轨道与动画状态。
- 宿主文件树条目继续在 `li[data-files-entry="file"|"directory"][data-files-path] > div` 末尾渲染空的 `.accessory` `<div>` 容器。
- 宿主插件管理界面按 `cordis.patch.yml` 中 `insert` 列表的顺序展示本包功能行。
- 宿主的 `@deepseek-ai/dsh-host-plugin-inventory` 同步阻塞优化不在本次变更范围内，由宿主侧处理。
