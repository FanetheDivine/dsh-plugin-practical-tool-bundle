# Feature Specification: 优化功能行图标

**Feature Branch**: `feat/113-optimize-feature-icons`

**Created**: 2026-12-26

**Status**: Confirmed

**Input**: User description: "优化各个功能行的 Icon：简洁模式的 Icon 要扩大一点（边角比较细）；Agent 优化的 Icon 是 PowerShell，不能完全涵盖其功能；体验优化的 Icon 是闪电，也有点偏差。"

## Clarifications

### Session 2026-12-26

- Q: 本次优化范围是否仅调整「简洁模式」「Agent 优化」「体验优化」三项图标，保留「小工具」与「官方插件配置」现有图标? → A: 仅优化前三项图标，保留「小工具」与「官方插件配置」现有图标。
- Q: 「简洁模式」图标采用哪种扩大方案? → A: 采用方案 B，保持原 Gemini 锐利四角星轮廓并等比放大至 33×33（`translate(1.5 1.5) scale(1.375)`），同步放大四色径向渐变范围。
- Q: 「Agent 优化」图标采用哪种视觉意象? → A: 采用方案 B，无底板双元素通透构图，左下暖橙 8 齿精密齿轮（镂空中心孔）搭配右上紫蓝 AI 四角星芒与小光点。
- Q: 「体验优化」图标采用哪种视觉意象? → A: 采用方案 B，25×25 蓝靛渐变圆角底板内排布三条错落纯白精密调节滑块（Sliders）。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 「简洁模式」图标等比放大优化 (Priority: P1)

用户在 DSH Plugins 页查看「DSH 实用工具组合包」功能行列表时，「简洁模式」行的无底板四色四角星保持原有锐利比例并等比放大至 33×33，在 24px 列表尺寸下视觉体量与相邻图标协调一致、四个角清晰醒目。

**Why this priority**: 直接解决「简洁模式」图标在列表尺寸下体量偏小的问题，提升首行视觉辨识度。

**Independent Test**: 通过打包产物校验确认 `rows/lite-preset/icon.svg` 合法且随包导出，在隔离真实 DSH 宿主 Plugins 页核对图标体量与明暗主题清晰度。

**Acceptance Scenarios**:

1. **Given** 插件完成构建，**When** 运行包内容回归校验，**Then** `[Unit: Function I/O]` `rows/lite-preset/icon.svg` 随 `rows` 进包并匹配 `./lite-preset/icon` 导出，为 36×36 `viewBox`、含 `role="img"` 与英文 `<title>Concise mode preset</title>` 的合法独立 SVG，体积不超过 256 KiB。
2. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 打开 Plugins 页查看功能行列表，**Then** `[Real-Device: DSH]` 「简洁模式」图标成功加载，33×33 无底板四色四角星体量饱满、与相邻行图标视觉协调，控制台报错数为 0。

---

### User Story 2 - 「Agent 优化」图标语义重塑 (Priority: P1)

用户在 Plugins 页查看「Agent 优化」行时，图标以无底板暖橙精密齿轮与右上紫蓝 AI 四角星芒的组合，概括智能体工具 Schema 精简、后台任务协调、Git Bash 替换与工作区切换等综合能力。

**Why this priority**: 消除原终端图标与「Agent 优化」综合定位之间的语义割裂。

**Independent Test**: 通过打包产物校验确认 `rows/agent-optimization/icon.svg` 合法且随包导出，在隔离真实 DSH 宿主 Plugins 页核对新图标加载与区分度。

**Acceptance Scenarios**:

1. **Given** 插件完成构建，**When** 运行包内容回归校验，**Then** `[Unit: Function I/O]` `rows/agent-optimization/icon.svg` 随 `rows` 进包并匹配 `./agent-optimization/icon` 导出，为 36×36 `viewBox`、含 `role="img"` 与英文 `<title>Agent optimizations</title>` 的合法独立 SVG，体积不超过 256 KiB。
2. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 打开 Plugins 页查看功能行列表，**Then** `[Real-Device: DSH]` 「Agent 优化」行展示暖橙齿轮配紫蓝 AI 星芒的新图标，在 24px 尺寸下轮廓清晰并与其余 4 行图标明显区分，控制台报错数为 0。

---

### User Story 3 - 「体验优化」图标语义重塑 (Priority: P1)

用户在 Plugins 页查看「体验优化」行时，图标以蓝靛圆角底板搭配三条错落纯白精密调节滑块，直观传达对侧栏、Shell 保活、过渡动画、Claude 技能加载与推理重试等体验细节的精细调优定位。

**Why this priority**: 消除原闪电图标偏向单一速度的语义偏差，与「体验优化」的多项体验开关定位保持一致。

**Independent Test**: 通过打包产物校验确认 `rows/experience-optimization/icon.svg` 合法且随包导出，在隔离真实 DSH 宿主 Plugins 页核对新图标加载与区分度。

**Acceptance Scenarios**:

1. **Given** 插件完成构建，**When** 运行包内容回归校验，**Then** `[Unit: Function I/O]` `rows/experience-optimization/icon.svg` 随 `rows` 进包并匹配 `./experience-optimization/icon` 导出，为 36×36 `viewBox`、含 `role="img"` 与英文 `<title>Experience optimization</title>` 的合法独立 SVG，体积不超过 256 KiB。
2. **Given** 插件装载在隔离真实 DSH 宿主中，**When** 打开 Plugins 页查看功能行列表，**Then** `[Real-Device: DSH]` 「体验优化」行展示蓝靛底板三轨滑块新图标，与相邻「Agent 优化」及「官方插件配置」双胶囊开关均保持明确视觉差异，控制台报错数为 0。

---

### Edge Cases

- 宿主分别处于浅色主题与深色主题时，5 个功能行图标均采用自包含不透明配色，轮廓与内部图形在两种背景下均保持清晰对比度。
- 图标通过 `<img>` 标签加载，SVG 内定义完整颜色与渐变，无外部 CSS 变量或 `currentColor` 依赖。
- 图标在 24px 列表行渲染尺寸下采用简洁清晰的几何轮廓与纯矢量渐变，无 `<filter>` 模糊滤镜，保证边缘锐利可读。
- `package.json` 的 `./*/icon` 导出、`rows/*/locale/*.json` 与 `cordis.patch.yml` 行顺序保持一致有效。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 受影响的 3 个功能行图标文件（`rows/lite-preset/icon.svg`、`rows/agent-optimization/icon.svg`、`rows/experience-optimization/icon.svg`）MUST 为 36×36 `viewBox` 的合法独立 SVG，包含 `width="36"`、`height="36"`、`role="img"` 与英文 `<title>`，单个文件体积不超过 256 KiB。
- **FR-002**: `rows/lite-preset/icon.svg` MUST 保持无底板四色四角星构图与原锐利星形轮廓，等比放大至 33×33（`translate(1.5 1.5) scale(1.375)`），并同步缩放蓝底线性渐变与红/绿/金黄三枚径向渐变坐标与半径。
- **FR-003**: `rows/agent-optimization/icon.svg` MUST 采用无底板双元素构图，左下为暖橙渐变 `#FBBF24 → #F97316 → #EA580C` 的 8 齿精密齿轮（中心孔镂空），右上为紫蓝渐变 `#818CF8 → #4F46E5` 的 AI 四角星芒与 `#6366F1` 点缀光点。
- **FR-004**: `rows/experience-optimization/icon.svg` MUST 采用 25×25（`x="5.5" y="5.5" rx="6.6"`）蓝靛渐变 `#38BDF8 → #6366F1 → #4F46E5` 圆角底板，内部排布三条水平轨道（半透明背景轨叠加纯白激活段）与三枚错落纯白实心滑钮。
- **FR-005**: 5 个功能行图标与根插件图标 `icon.svg` 在构图、主形状与主色调上 MUST 彼此清晰区分，且在 DSH 浅色与深色主题下均可辨识；`rows/widgets/icon.svg` 与 `rows/official-features/icon.svg` 保持现有内容。
- **FR-006**: `package.json` 中的 `exports` 声明、`rows` 打包清单与功能行顺序 MUST 保持有效完整。

### Key Entities

- **功能行图标资产**：位于 `rows/<行目录>/icon.svg` 的 36×36 独立 SVG 文件，用于在 DSH Plugins 页标识各功能行。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 5 个功能行图标均满足 36×36 SVG 规范、单文件小于 256 KiB 并完整进入发布包清单。
- **SC-002**: `pnpm format && pnpm run full-check` 以退出码 `0` 通过。
- **SC-003**: 隔离实机 DSH Plugins 页按目标顺序展示 5 个功能行，全部图标加载成功、URL 互不重复、辨识度清晰且页面控制台报错数为 `0`。

## Assumptions

- 本次仅变更「简洁模式」「Agent 优化」「体验优化」三项功能行静态图标文件、规格文档与变更日志，保留「小工具」与「官方插件配置」现有图标及全部运行时逻辑与文案。
