# Data Model: 优化功能行图标

## Entities

### 简洁模式行图标 (`LitePresetIcon`)

| 字段 | 约束 | 说明 |
| --- | --- | --- |
| `filePath` | `rows/lite-preset/icon.svg` | 由 `package.json` `./lite-preset/icon` 导出，随 `rows` 打包 |
| `canvas` | `width="36" height="36" viewBox="0 0 36 36"` | 符合 `docs/i18n.md` 行图标规范 |
| `accessibility` | `role="img"`、`<title>Concise mode preset</title>` | 供屏幕阅读器与插件列表识别 |
| `geometry` | 无底板 33×33 居中 Gemini 四角星（`translate(1.5 1.5) scale(1.375)`），通过 `<clipPath id="lite-clip">` 裁剪 | 保留原锐利轮廓并扩大画布占比 |
| `gradients` | `lite-blue`（底板线性渐变 `#4B9BFF → #2B7FFF`）、`lite-red`（`#F2443C`）、`lite-green`（`#17BA63`）、`lite-yellow`（`#FFB703 → #F9AB00`） | 100% 不透明自包含渐变，无 `<filter>` |
| `sizeLimit` | `< 256 KiB`（实际约 1.5 KiB） | 符合 `docs/i18n.md` 上限要求 |

### Agent 优化行图标 (`AgentOptimizationIcon`)

| 字段 | 约束 | 说明 |
| --- | --- | --- |
| `filePath` | `rows/agent-optimization/icon.svg` | 由 `package.json` `./agent-optimization/icon` 导出，随 `rows` 打包 |
| `canvas` | `width="36" height="36" viewBox="0 0 36 36"` | 符合 `docs/i18n.md` 行图标规范 |
| `accessibility` | `role="img"`、`<title>Agent optimizations</title>` | 供屏幕阅读器与插件列表识别 |
| `geometry` | 无底板双元素：左下 8 齿精密齿轮（中心孔 `r="4"` 以 `fill-rule="evenodd"` 镂空）+ 右上 AI 四角星芒与圆点 `(20.4, 6.2)` | 涵盖工具链调优与 AI Agent 智能优化 |
| `gradients` | `agent-gear`（暖橙线性渐变 `#FBBF24 → #F97316 → #EA580C`）、`agent-star`（紫蓝线性渐变 `#818CF8 → #4F46E5`）、光点 `#6366F1` | 100% 不透明自包含渐变，无 `<filter>` |
| `sizeLimit` | `< 256 KiB`（实际约 1.5 KiB） | 符合 `docs/i18n.md` 上限要求 |

### 体验优化行图标 (`ExperienceOptimizationIcon`)

| 字段 | 约束 | 说明 |
| --- | --- | --- |
| `filePath` | `rows/experience-optimization/icon.svg` | 由 `package.json` `./experience-optimization/icon` 导出，随 `rows` 打包 |
| `canvas` | `width="36" height="36" viewBox="0 0 36 36"` | 符合 `docs/i18n.md` 行图标规范 |
| `accessibility` | `role="img"`、`<title>Experience optimization</title>` | 供屏幕阅读器与插件列表识别 |
| `geometry` | 25×25 圆角底板（`x="5.5" y="5.5" rx="6.6"`）内三条等距水平滑轨（`y = 12.2 / 18 / 23.8`）与三枚错落纯白实心滑钮（`r="2.45"`） | 传达对 DSH 体验细节的精细调节 |
| `gradients` | `exp-bg`（蓝靛线性渐变 `#38BDF8 → #6366F1 → #4F46E5`），滑轨背景白 42% 不透明度 + 纯白激活段与滑钮 | 100% 不透明自包含配色，无 `<filter>` |
| `sizeLimit` | `< 256 KiB`（实际约 0.9 KiB） | 符合 `docs/i18n.md` 上限要求 |

## Validation Rules

- 三个 SVG 均为合法独立 XML 文档，每个文件内全部 `url(#...)` 引用均在本文件 `<defs>` 中定义。
- 三个图标文件路径在 `package.json` `exports` 与 `files` 中可解析并完整进入 `npm pack --dry-run --json` 清单。
- `rows/widgets/icon.svg` 与 `rows/official-features/icon.svg` 保持原样不变。
