# Research: 调整简洁模式功能行图标

## External References

| Source | Public URL | Usage |
| --- | --- | --- |
| Simple Icons `googlegemini` | https://unpkg.com/simple-icons@15.0.0/icons/googlegemini.svg | 无底板舒展四角星路径来源（CC0 1.0；Gemini 商标归 Google 所有） |
| Wikimedia Commons Google Gemini icon 2025 | https://commons.wikimedia.org/wiki/File:Google_Gemini_icon_2025.svg | Google Gemini 2025 官方四色配色参考 |
| theSVG Gemini | https://thesvg.org/icon/gemini | Google Gemini 2025 官方四色色值与构图参考 |

## Repository Findings

- `rows/lite-preset/icon.svg` 为 Plugins 页「简洁模式」行的图标资产，经 `package.json` 的 `./lite-preset/icon` 导出并随 `rows` 目录打包。
- 宿主在 Plugins 页通过 `<img>` 元素渲染行图标，SVG 内部颜色独立定义并在浅色与深色背景上保持清晰对比度。
- `docs/i18n.md` 约定行图标为 36×36 `viewBox` 的 SVG，带 `role="img"` 与英文 `<title>`，体积上限为 256 KiB。
- 同包其余功能行图标分为两类构图：`perf-optimization` 与 `agent-optimization` 采用实心圆角方块主体；`restart`、`official-features`、`sweeper` 采用无底板独立图形。
- 相邻行 `perf-optimization` 采用蓝紫渐变 `#60A5FA → #4F46E5` 实心圆角方块与白色闪电。
- `tests/package-pack.test.ts` 覆盖 `rows/lite-preset/icon.svg` 的打包与导出校验；`.specify/constitution.md` 原则 II 禁止对静态资源字面值编写单元测试。
- `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 `E5` 用例已覆盖隔离实机 Plugins 页中「简洁模式」与「性能优化」两行图标加载、区分与截图校验。
