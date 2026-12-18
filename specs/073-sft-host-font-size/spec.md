# Feature Specification: 文件能力增强复用 DSH 正文字号与行顺序调整

**Feature Branch**: `feat/073-sft-host-font-size`

**Created**: 2026-12-18

**Status**: Approved

**Input**: User description: "1. 取消「文件能力增强」的配置项，改为直接使用 DSH 的「正文字号」配置。2. 把「文件能力增强」这行往下调，放在有配置页面的行下面，所有其他行上面。3. 帮我看看现在「文件能力增强」配置的字号有什么用。"

## Open Decisions

*(无未决事项)*

## Clarifications

### Session 2026-12-18

- [D-001] Q: 右侧文档区采用 DSH「正文字号」（`--dsh-content-font-size`）时，是否覆盖 `[data-textpreview-body]` 及其内的纯文本预览、代码预览、CodeMirror 编辑器、`pre`、`code` 与 Diff Tab，并同步匹配自适应行高？ -> A: 确认。右侧文档预览与编辑器正文统一绑定 `--dsh-content-font-size`（回退 `14px`）并使用自适应行高（`calc(24px + var(--dsh-content-font-delta, 0px))` 或 `1.6`）。
- [D-002] Q: 取消「文件能力增强」配置项时，是否一并移除插件行配置面板、`client.sft-config.js` 分包、`GET/POST /api/dsh-practical-tools/sidebar-file-tools/config` 路由与相关字典词条？ -> A: 确认。全部彻底移除；旧 profile 残留的 `config.fontSize` 自动忽略且不报错。
- [D-003] Q: `cordis.patch.yml` 中「文件能力增强」是否位于根行与 `official-features` 之后、`preset-lite` 及所有其余无配置页功能行之前？ -> A: 确认。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: none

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

### Edge Cases

- 用户原有 profile 的 `cordis.patch.yml` 中若残留旧版 `sidebar-file-tools` 下的 `config.fontSize` 字段，宿主加载插件时应正常激活该行，不报错也不应用旧值。
- 当宿主未显式设置 `--dsh-content-font-size` 时，右侧文档正文使用 14 px 作为回退字号与对应行高。
- 停用 `sidebar-file-tools` 行或卸载浏览器半部时，插件注入的字号样式标签应彻底移除，右侧文档恢复宿主原始样式。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `sidebar-file-tools` 行 MUST 移除独立字号配置能力，包含插件行 `plugins.row.config` 配置入口与对应配置页视图。
- **FR-002**: `sidebar-file-tools` 前端运行期 MUST 使用 DSH 宿主的「正文字号」CSS 变量 `--dsh-content-font-size`（缺省回退 `14px`）渲染右侧文档正文区域，并提供随字号自适应的行高，避免行间重叠。
- **FR-003**: 右侧文档字号样式的作用范围 MUST 严格限定于右侧文档正文区域，不得改变文件树字号、对话消息字号或侧栏底部按钮布局。
- **FR-004**: `sidebar-file-tools` 行的停用与卸载 MUST 清理其注入的字号样式，恢复宿主默认样式。
- **FR-005**: `cordis.patch.yml` 中 `sidebar-file-tools` 行的声明顺序 MUST 位于所有拥有配置页的功能行之后、所有其余无配置页的功能行之前。
- **FR-006**: 面向用户的元数据（`rows/sidebar-file-tools/locale/*.json`）与相关文档 MUST 与取消字号配置项、直接跟随 DSH 正文字号后的当前行为保持一致。

### Key Entities

- **DSH 正文字号令牌（`--dsh-content-font-size`）**: 宿主主题设置在 `document.body` 上维护的像素字号变量，由 DSH「设置 → 通用 → 字号大小」控制。
- **功能行列表声明（`cordis.patch.yml`）**: 本包全部功能行的注册顺序定义，决定 DSH 插件管理详情页的展示次序。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 插件管理详情页中「文件能力增强」行不显示配置按钮，且位于 `official-features` 之后、`preset-lite` 之前。
- **SC-002**: 调整 DSH 正文字号后，右侧文档编辑器与文本预览正文的 `getComputedStyle` 字号在无需页面刷新的情况下与 `--dsh-content-font-size` 保持一致。
- **SC-003**: 代码测试、产物契约测试与类型/格式检查（`pnpm check`）全部通过。

## Assumptions

- DSH 宿主主题模块继续通过 `document.body` 上的 `--dsh-content-font-size` 对外暴露正文字号设置。
- 本包内拥有配置页的功能行判定依据为在 `plugins.row.config` 槽位注册了配置视图的行。
