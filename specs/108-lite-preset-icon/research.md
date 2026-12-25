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

## Technical Decisions

### Decision 1: 构图与渲染结构

- **Decision**: 采用无底板 26×26 居中四角星，使用 `<clipPath>` 裁剪 1 个蓝色线性渐变底板与 3 个径向渐变光斑（上红、下绿、左金黄），所有 SVG ID 使用 `lite-` 前缀。
- **Rationale**: 无底板形态突出 Lite 轻量气质，并与相邻「性能优化」的实心圆角方块形成鲜明层次差。纯渐变裁剪不依赖 `<filter>` 模糊滤镜，在 24px 插件列表行中边缘锐利且渲染一致。
- **Alternatives considered**: 使用 `<feGaussianBlur>` 融合四色椭圆；24px 小尺寸下边界发散且蓝色重心偏重。增加右侧多颗小星；单颗无底板四角星更简洁纯粹。

### Decision 2: 四色隔离与均衡参数

- **Decision**: 采用经多轮双主题实渲染选定的 `S2-R1` 参数：蓝底 `#4B9BFF → #2B7FFF`，红 `#F2443C`（`cx=17, cy=7.2, r=11.5, offset=0.61, opacity=0.9`），绿 `#17BA63`（`cx=16.75, cy=29.1, r=10.8, offset=0.58, opacity=0.88`），黄 `#FFB703 → #F9AB00`（`cx=7.85, cy=18.1, r=11.3, offset=0.57, opacity=0.93`）。
- **Rationale**: 上红与下绿在中线隔离，消除 sRGB 互补色叠加发暗问题；左角使用饱满金黄 `#FFB703 → #F9AB00`，在浅色背景上轮廓清晰；扩大黄与红半径使四色视觉占比均衡。
- **Alternatives considered**: 蓝紫粉三色线性渐变；红蓝线性过渡在中间发灰发闷。

### Decision 3: 验证策略

- **Decision**: 不新增 SVG 字面值单元测试；依靠既有 `tests/package-pack.test.ts` 验证打包导出，通过 `pnpm format && pnpm run full-check` 通过质量门禁，并运行隔离实机测试核对 `E5` 用例与 Plugins 页真实渲染截图。
- **Rationale**: 符合 `.specify/constitution.md` 原则 II 对静态资源与前端 UI 资产的验证要求，且 `E5` 用例已原生覆盖「简洁模式」与「性能优化」两行图标。
- **Alternatives considered**: 在单测中断言 SVG 路径或色值字面量；违反宪章原则 II。

