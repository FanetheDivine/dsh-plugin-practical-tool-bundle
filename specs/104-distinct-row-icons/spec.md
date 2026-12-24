# Feature Specification: 区分「简洁模式」与「性能优化」功能行图标

**Feature Branch**: `feat/104-distinct-row-icons`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "修改“简洁模式”和“性能优化”两行的 Icon。这两个 Icon 目前长得很像。具体要求：把“简洁模式”现在的 Icon 给“性能优化”使用，然后为“简洁模式”设计一个新的 Icon。"

## Clarifications

### Session 2026-12-24

- [D-001] Q: 「简洁模式」的新图标采用什么视觉含义？ -> A: 谷歌 Gemini 蓝紫粉渐变圆角方块内放置白色主四角星与 4 颗大小、透明度各异的小四角星，体现轻量简洁。
- [D-002] Q: 两行图标是否保留各自的 `<title>`？ -> A: 保留，`简洁模式` 为 `Concise mode preset`，`性能优化` 为 `Performance optimization`。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 「性能优化」使用原「简洁模式」图标 (Priority: P1)

用户在 Plugins 页查看功能行列表时，「性能优化」行显示原「简洁模式」的蓝紫渐变闪电图标。

**Why this priority**: 直接满足用户指定的图标交接要求。

**Independent Test**: 读取 `rows/perf-optimization/icon.svg` 与 `rows/lite-preset/icon.svg` 的旧内容比对，确认前者与旧「简洁模式」图标一致。

**Acceptance Scenarios**:

1. **Given** 插件已构建，**When** 读取 `rows/perf-optimization/icon.svg`，**Then** `[Unit: Function I/O]` 图形为蓝紫渐变圆角方块加白色闪电，与旧 `rows/lite-preset/icon.svg` 一致，`<title>` 为 `Performance optimization`。
2. **Given** 插件在隔离真实 DSH 宿主中装载，**When** 打开 Plugins 页查看「性能优化」行，**Then** `[Real-Device: DSH]` 该行显示蓝紫渐变闪电图标。

---

### User Story 2 - 「简洁模式」获得可区分的新图标 (Priority: P1)

用户在 Plugins 页查看功能行列表时，「简洁模式」行显示谷歌 Gemini 四角星新图标，与「性能优化」及其他功能行图标在图形和配色上均可区分，且圆角方块尺寸与留白一致。

**Why this priority**: 用户要求为「简洁模式」设计新图标，消除两行图标相近的问题。

**Independent Test**: 读取 `rows/lite-preset/icon.svg`，确认其为 36×36、谷歌 Gemini 蓝紫粉渐变圆角方块内白色主四角星与 4 颗小四角星，圆角方块尺寸与 `rows/perf-optimization/icon.svg` 一致（23×23、`rx="6"`），图形不同。

**Acceptance Scenarios**:

1. **Given** 插件已构建，**When** 读取 `rows/lite-preset/icon.svg`，**Then** `[Unit: Function I/O]` 图标为 36×36 的谷歌 Gemini 蓝紫粉渐变 23×23 圆角方块内白色主四角星与 4 颗小四角星，`<title>` 为 `Concise mode preset`。
2. **Given** 插件在隔离真实 DSH 宿主中装载，**When** 打开 Plugins 页查看「简洁模式」与「性能优化」两行，**Then** `[Real-Device: DSH]` 两行图标图形明显不同，页面控制台无报错。

---

### Edge Cases

- 图标文件保持仓库既有 `rows/*/icon.svg` 规范：`width`/`height` 为 36、`viewBox="0 0 36 36"`、`role="img"`、英文 `<title>`。
- 行元数据标题、`package.json` 导出路径与构建产物路径保持不变。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `rows/perf-optimization/icon.svg` MUST 使用原 `rows/lite-preset/icon.svg` 的蓝紫渐变圆角方块与白色闪电图形，`<title>` 保持 `Performance optimization`。
- **FR-002**: `rows/lite-preset/icon.svg` MUST 使用与性能优化行相同的 23×23 圆角方块尺寸，背景采用谷歌 Gemini 渐变配色 `#4285F4 → #9B72CB → #D96570`，并放置白色主四角星与 4 颗大小、透明度各异的小四角星，`<title>` 保持 `Concise mode preset`。
- **FR-003**: 两个图标 MUST 保持 36×36 `viewBox`、`role="img"` 与合法独立 SVG 结构，并分别与各自行的中文标题对应。
- **FR-004**: 中英文行元数据（`rows/lite-preset/locale/*.json`、`rows/perf-optimization/locale/*.json`）与 `package.json` 图标导出 MUST 保持不变。

### Key Entities

- **简洁模式行图标 (`rows/lite-preset/icon.svg`)**: Plugins 页「简洁模式」行的图标。
- **性能优化行图标 (`rows/perf-optimization/icon.svg`)**: Plugins 页「性能优化」行的图标。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 两个图标文件为合法 SVG，尺寸均为 36×36，且图形互不相同。
- **SC-002**: `pnpm format && pnpm run full-check` 以退出码 `0` 通过。
- **SC-003**: 隔离实机 Plugins 页中两行显示各自新图标，控制台报错数为 `0`。

## Assumptions

- 图标仅在本包 `rows/` 静态资源内维护，无需改动宿主配置或前端逻辑。
- 新图标沿用 DSH 视觉风格与既有 36×36 渐变配色，不改变行标题与描述。
