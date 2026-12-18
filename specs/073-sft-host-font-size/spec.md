# Feature Specification: 文件能力增强复用 DSH 正文字号与行顺序调整

**Feature Branch**: `feat/073-sft-host-font-size`

**Created**: 2026-12-18

**Status**: Waived

**Input**: User description: "1. 取消「文件能力增强」的配置项，改为直接使用 DSH 的「正文字号」配置。2. 把「文件能力增强」这行往下调，放在有配置页面的行下面，所有其他行上面。3. 帮我看看现在「文件能力增强」配置的字号有什么用。"

## Open Decisions

*(无未决事项)*

## Clarifications

### Session 2026-12-18

- [D-001] Q: 右侧文档区采用 DSH「正文字号」（`--dsh-content-font-size`）时，是否覆盖 `[data-textpreview-body]` 及其内的纯文本预览、代码预览、CodeMirror 编辑器、`pre`、`code` 与 Diff Tab，并同步匹配自适应行高？ -> A: 确认。右侧文档预览与编辑器正文统一绑定 `--dsh-content-font-size`（回退 `14px`）并使用自适应行高（`calc(24px + var(--dsh-content-font-delta, 0px))` 或 `1.6`）。
- [D-002] Q: 取消「文件能力增强」配置项时，是否一并移除插件行配置面板、`client.sft-config.js` 分包、`GET/POST /api/dsh-practical-tools/sidebar-file-tools/config` 路由与相关字典词条？ -> A: 确认。全部彻底移除；旧 profile 残留的 `config.fontSize` 自动忽略且不报错。
- [D-003] Q: `cordis.patch.yml` 中「文件能力增强」是否位于根行与 `official-features` 之后、`preset-lite` 及所有其余无配置页功能行之前？ -> A: 确认。
- [I-001] Source: `issues.md#I-001` -> Affected sections: `User Story 3`, `Edge Cases`, `FR-007`, `SC-004`（补充文件树悬停 `@` 按钮竖直内边距归零、字号跟随文件名字号、纵向顶满不引起行高波动并加宽点击热区）。
- [D-004] Q: [I-001] `@` 伪元素改为 `padding: 0 8px; min-width: 28px; align-self: stretch; font: inherit; font-weight: 500; line-height: 1;`（移除固定 `height: 20px`），同时将交互热区扩展至整行高度（`actionRect.top` 至 `actionRect.bottom`）与更宽水平边界，是否符合预期？ -> A: 用户指示自行推进并实机测试保留现场，按推荐方案确定执行。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: initial spec (D-001..D-003) | Open items: none | Risks: none
- 2026-12-18 | Decision: Waived | Scope: current full document (including I-001 / D-004) | Open items: none | Risks: 用户指示自行推进，最终效果由实机测试现场验收确认

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 直接跟随 DSH 正文字号 (Priority: P1)

用户在 DSH 通用设置中调整「字号大小」（正文字号，对应 CSS 变量 `--dsh-content-font-size`）时，右侧文件预览与编辑器正文即时按该字号显示，无需在插件行内单独设置或保存字号。

**Why this priority**: 解决原有插件独立字号配置项失效或行高错位问题，并使右侧文档正文与宿主正文字号保持一致。

**Independent Test**: 在 DSH 通用设置修改正文字号后，打开右侧文档预览、CodeMirror 编辑器与 Diff Tab，验证正文计算字号与 DSH `--dsh-content-font-size` 一致。

**Acceptance Scenarios**:

1. **Given** 用户打开插件管理中的「DSH实用工具组合包」详情页，**When** 查看「文件能力增强」行，**Then** 该行处于无配置页状态，不显示「配置」按钮与配置摘要。
2. **Given** 用户在 DSH 设置中将正文字号调整为 18 px，**When** 在右侧栏打开任意文本文件（编辑态、纯文本预览或 Diff Tab），**Then** 文档正文的渲染字号为 18 px，行高随字号自适应扩展，文件树与对话区保持各自原有布局。
3. **Given** 用户再次将 DSH 正文字号改回 14 px，**When** 页面仍在同一会话中停留，**Then** 右侧文档正文即时恢复 14 px，无需重载或切换窗口。

---

### User Story 2 - 调整「文件能力增强」行在插件列表中的位置 (Priority: P2)

用户在插件管理详情页查看「DSH实用工具组合包」的功能行列表时，「文件能力增强」位于所有拥有配置页的功能行下方、所有其余无配置页的功能行上方。

**Why this priority**: 让有独立配置页的功能行集中靠前展示，保持插件行列表分组清晰。

**Independent Test**: 检查 `cordis.patch.yml` 声明顺序与插件管理页面渲染的行顺序，确认「文件能力增强」紧随拥有配置页的行之后并位于其余行之前。

**Acceptance Scenarios**:

1. **Given** 本包中仅 `official-features` 拥有配置页，**When** 在 DSH 插件管理详情页查看本包功能行列表，**Then** 顺序依次为根行 `dsh-plugin-practical-tool-bundle`、`official-features`、`sidebar-file-tools`，随后是 `preset-lite` 至 `bash-instead-of-pwsh`。

---

### User Story 3 - 文件树悬停 `@` 跟随文件名字号且无布局波动 (Priority: P2)

用户在右侧文件树或任意目录浏览树中悬停任意文件或目录条目时，名称右侧出现的 `@` 符号与文件名字号完全一致，按钮竖直内边距为 0 且纵向上顶满整块区域而不引发任何行高波动，同时水平点击热区更宽裕易点。

**Why this priority**: 消除在 DSH 默认正文字号（14 px）及更小字号下悬停文件树条目时因固定 `20px` 高度引起的行高跳动，并让 `@` 视觉比例随宿主正文字号同步缩放、点击更顺手。

**Independent Test**: 在 DSH 默认字号（14 px，文件树 13 px）及 10–22 px 档位下悬停文件树条目，对比悬停前后条目 `boundingBox().height`，验证高度变化量为 0，`::after` 竖直 padding 为 0、`fontSize` 等于文件名 `fontSize`，且加宽后的热区可命中引用插入。

**Acceptance Scenarios**:

1. **Given** DSH 正文字号为默认 14 px（文件树名称为 13 px），**When** 指针悬停到任意文件或目录条目，**Then** 条目高度与悬停前完全一致，行列表不发生垂直跳动。
2. **Given** 用户将 DSH 正文字号切换为任意支持档位（如 12 px 或 20 px），**When** 悬停文件树条目显示 `@`，**Then** `@` 伪元素的计算 `fontSize` 与文件名计算 `fontSize` 完全相同，竖直内边距为 `0px`，且在纵向上顶满操作区高度。
3. **Given** 指针位于 `@` 加宽后的水平点击热区及整行垂直高度范围内，**When** 点击该区域，**Then** 阻止冒泡并向对话输入框插入对应文件或目录引用；点击文件名或右侧留白仍保留宿主打开/展开行为。

---

### Edge Cases

- 用户原有 profile 的 `cordis.patch.yml` 中若残留旧版 `sidebar-file-tools` 下的 `config.fontSize` 字段，宿主加载插件时应正常激活该行，不报错也不应用旧值。
- 当宿主未显式设置 `--dsh-content-font-size` 时，右侧文档正文使用 14 px 作为回退字号与对应行高。
- 停用 `sidebar-file-tools` 行或卸载浏览器半部时，插件注入的字号样式标签应彻底移除，右侧文档恢复宿主原始样式。
- 当 DSH 正文字号设为最小档位（如 10 px，文件树次级字号 9 px）时，文件树行高由 16 px 图标撑起，`@` 伪元素不高于图标与文件名，依然无高度波动且纵向上顶满操作区。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `sidebar-file-tools` 行 MUST 移除独立字号配置能力，包含插件行 `plugins.row.config` 配置入口与对应配置页视图。
- **FR-002**: `sidebar-file-tools` 前端运行期 MUST 使用 DSH 宿主的「正文字号」CSS 变量 `--dsh-content-font-size`（缺省回退 `14px`）渲染右侧文档正文区域，并提供随字号自适应的行高，避免行间重叠。
- **FR-003**: 右侧文档字号样式的作用范围 MUST 严格限定于右侧文档正文区域，不得改变文件树字号、对话消息字号或侧栏底部按钮布局。
- **FR-004**: `sidebar-file-tools` 行的停用与卸载 MUST 清理其注入的字号样式，恢复宿主默认样式。
- **FR-005**: `cordis.patch.yml` 中 `sidebar-file-tools` 行的声明顺序 MUST 位于所有拥有配置页的功能行之后、所有其余无配置页的功能行之前。
- **FR-006**: 面向用户的元数据（`rows/sidebar-file-tools/locale/*.json`）与相关文档 MUST 与取消字号配置项、直接跟随 DSH 正文字号后的当前行为保持一致。
- **FR-007**: 文件树悬停 `@` 伪元素 MUST 保持竖直内边距为 0、移除固定像素高度并以弹性拉伸顶满操作区高度（不改变悬停前条目高度），字号 MUST 始终继承并匹配文件树条目名称字号，且 MUST 在水平方向上扩大点击与悬停热区同时在垂直方向覆盖整行高度。

### Key Entities

- **DSH 正文字号令牌（`--dsh-content-font-size`）**: 宿主主题设置在 `document.body` 上维护的像素字号变量，由 DSH「设置 → 通用 → 字号大小」控制。
- **功能行列表声明（`cordis.patch.yml`）**: 本包全部功能行的注册顺序定义，决定 DSH 插件管理详情页的展示次序。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 插件管理详情页中「文件能力增强」行不显示配置按钮，且位于 `official-features` 之后、`preset-lite` 之前。
- **SC-002**: 调整 DSH 正文字号后，右侧文档编辑器与文本预览正文的 `getComputedStyle` 字号在无需页面刷新的情况下与 `--dsh-content-font-size` 保持一致。
- **SC-003**: 代码测试、产物契约测试与类型/格式检查（`pnpm check`）全部通过。
- **SC-004**: DSH 默认正文字号及任意支持字号下悬停文件树条目时，条目高度变化为 0 px，`@` 计算字号等于文件名字号且竖直内边距为 0 px，加宽热区可准确触发引用插入。

## Assumptions

- DSH 宿主主题模块继续通过 `document.body` 上的 `--dsh-content-font-size` 对外暴露正文字号设置。
- 本包内拥有配置页的功能行判定依据为在 `plugins.row.config` 槽位注册了配置视图的行。
