# Data Model: 调整简洁模式功能行图标

## Entities

### 简洁模式行图标 (`rows/lite-preset/icon.svg`)

| 属性 | 约束 | 说明 |
| --- | --- | --- |
| 文件路径 | `rows/lite-preset/icon.svg` | 由 `package.json` `./lite-preset/icon` 导出，随 `rows` 打包 |
| 画布尺寸 | `width="36" height="36" viewBox="0 0 36 36"` | 符合 `docs/i18n.md` 行图标规范 |
| 可访问性 | `role="img"`、`<title>Concise mode preset</title>` | 供屏幕阅读器与宿主插件列表识别 |
| 主图形 | 26×26 居中 Gemini 四角星（`translate(5 5) scale(1.0833333)`） | 无圆角方块底板，通过 `<clipPath id="lite-clip">` 裁剪 |
| 颜色层 | `lite-blue`（底板线性渐变）+ `lite-red` / `lite-green` / `lite-yellow`（径向光斑） | 自包含配色，100% 不透明，无 `<filter>` |
| 体积上限 | `< 256 KiB`（实际约 1.4 KiB） | 符合 `docs/i18n.md` 上限要求 |

## Validation Rules

- SVG 为合法 XML 文档，所有 `url(#lite-*)` 引用均在 `<defs>` 中定义。
- 图标路径在 `package.json` `exports["./lite-preset/icon"]` 与 `files` 中可解析并包含于 `npm pack --dry-run --json` 清单。
