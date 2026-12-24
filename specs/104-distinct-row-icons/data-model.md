# Data Model: 功能行图标资产

| 资产 | 路径 | 行 | `<title>` | 图形 |
| --- | --- | --- | --- | --- |
| 简洁模式图标 | `rows/lite-preset/icon.svg` | 简洁模式（`lite-preset`） | `Concise mode preset` | 谷歌 Gemini 蓝紫粉渐变 23×23 圆角方块内白色主四角星与 4 颗小四角星与性能优化行视觉大小一致 |
| 性能优化图标 | `rows/perf-optimization/icon.svg` | 性能优化（`perf-optimization`） | `Performance optimization` | 蓝紫渐变圆角方块内白色闪电 |

校验规则：

- 两个文件均为独立 SVG，`width="36"`、`height="36"`、`viewBox="0 0 36 36"`、`role="img"`。
- 两个文件的图形元素不相同。
- `package.json` 的 `./lite-preset/icon` 与 `./perf-optimization/icon` 导出路径保持不变。
