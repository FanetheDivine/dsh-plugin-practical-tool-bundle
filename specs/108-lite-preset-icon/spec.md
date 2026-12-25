# Feature Specification: 调整简洁模式功能行图标

**Feature Branch**: `feat/108-lite-preset-icon`

**Created**: 2026-12-25

**Status**: Confirmed

**Input**: User description: "调整简洁模式的 icon。当前还是不够简洁、不够美观、不够 Lite。"

## Clarifications

### Session 2026-12-26

- Q: 图标采用哪种构图形态与主图形? → A: 无底板通透构图，采用 26×26 居中舒展的单颗 Gemini 四角星。
- Q: 图标采用哪种配色方案与四色比例? → A: 采用 Google Gemini 2025 风格四色纯径向渐变方案 `S2-R1`，以 Google 蓝 `#4B9BFF → #2B7FFF` 为底，上角红 `#F2443C`（`cx=17, cy=7.2, r=11.5, offset=0.61, opacity=0.9`）、下角绿 `#17BA63`（`cx=16.75, cy=29.1, r=10.8, offset=0.58, opacity=0.88`）与左角金黄 `#FFB703 → #F9AB00`（`cx=7.85, cy=18.1, r=11.3, offset=0.57, opacity=0.93`）在中线隔离红绿重叠，四色分布均衡透亮。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 插件列表展示简洁轻量的「简洁模式」图标 (Priority: P1)

用户在 DSH 插件管理页查看「DSH实用工具组合包」功能行列表时，「简洁模式」行展示无底板、四色均衡透亮的舒展四角星图标，体现 Lite 轻量气质，并与相邻「性能优化」的蓝紫实心方块闪电图标清晰区分。

**Why this priority**: 直接满足用户对「简洁模式」图标简洁度、美观度、轻量感与色彩平衡的视觉要求。

**Independent Test**: 通过打包产物校验确认 `rows/lite-preset/icon.svg` 合法且随包导出，在隔离真实 DSH 宿主 Plugins 页中核对图标实际渲染效果与明暗背景可读性。

**Acceptance Scenarios**:

1. **Given** 插件完成构建，**When** 运行包内容回归校验，**Then** `[Unit: Function I/O]` `rows/lite-preset/icon.svg` 随 `rows` 进包，匹配 `package.json` 的 `./lite-preset/icon` 导出，文件为 36×36 `viewBox`、含 `role="img"` 与英文 `<title>Concise mode preset</title>` 的合法独立 SVG，体积在 256 KiB 以内。
2. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 打开 Plugins 页查看功能行列表，**Then** `[Real-Device: DSH]` 「简洁模式」行正常加载无底板四色四角星新图标，与「性能优化」及其他功能行图标视觉区分明显，控制台报错数为 0。

---

### Edge Cases

- 宿主处于浅色主题与深色主题时，图标均以 100% 不透明自包含配色渲染，四个角轮廓在两种背景上都保持清晰可读。
- 图标经 `<img>` 元素渲染，SVG 内部颜色独立定义，不依赖外部 CSS 变量或 `currentColor`。
- 图标使用纯 SVG `<clipPath>` 与线性/径向渐变绘制，不依赖 `<filter>` 模糊滤镜，保证 24px 列表行小尺寸下边缘锐利。
- `rows/lite-preset/locale/*.json` 元数据、`package.json` 导出声明与 `cordis.patch.yml` 行配置保持有效。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `rows/lite-preset/icon.svg` MUST 为 36×36 `viewBox` 的合法独立 SVG 文件，包含 `width="36"`、`height="36"`、`role="img"` 与 `<title>Concise mode preset</title>`，体积不超过 256 KiB。
- **FR-002**: `rows/lite-preset/icon.svg` MUST 采用无底板构图，主体为居中于 36×36 画布的 26×26 舒展四角星（`translate(5 5) scale(1.0833333)`）。
- **FR-003**: `rows/lite-preset/icon.svg` MUST 采用纯渐变填充方案 `S2-R1`：以 `#4B9BFF → #2B7FFF` 线性渐变托底，叠加裁剪在四角星内的上角红 `#F2443C`（`cx=17, cy=7.2, r=11.5`）、下角绿 `#17BA63`（`cx=16.75, cy=29.1, r=10.8`）与左角金黄 `#FFB703 → #F9AB00`（`cx=7.85, cy=18.1, r=11.3`）径向渐变。
- **FR-004**: 图标配色 MUST 保持 100% 自包含不透明渲染，在 DSH 浅色与深色主题背景下均保持均衡鲜亮，中心过渡干净通透。
- **FR-005**: 「简洁模式」图标 MUST 与同包其他功能行图标在形态与配色上明确区分，尤其与相邻「性能优化」的实心蓝紫方块闪电图标区分明显。
- **FR-006**: `package.json` 的 `./lite-preset/icon` 导出与 `rows/lite-preset/locale/*.json` 行元数据 MUST 保持有效。

### Key Entities

- **简洁模式行图标**：位于 `rows/lite-preset/icon.svg` 的 SVG 静态资产，在 DSH 插件管理页代表「简洁模式」功能行。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `rows/lite-preset/icon.svg` 为合法独立 36×36 SVG，体积小于 256 KiB，并包含在发布包清单中。
- **SC-002**: `pnpm format && pnpm run full-check` 以退出码 `0` 通过。
- **SC-003**: 隔离实机 DSH 插件管理页成功渲染「简洁模式」新图标，与「性能优化」行图标清晰区分，页面控制台报错数为 `0`。

## Assumptions

- 调整范围限于「简洁模式」功能行图标资产 `rows/lite-preset/icon.svg`、配套规格文档、变更日志与实机验证。
- 其余功能行图标、预设注册逻辑与行文案保持现有定义。
