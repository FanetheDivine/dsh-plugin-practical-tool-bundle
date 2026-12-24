# Research: 区分「简洁模式」与「性能优化」功能行图标

## External References

| Source | Public URL | License | Usage |
| --- | --- | --- | --- |
| Simple Icons `googlegemini` | https://unpkg.com/simple-icons@15.0.0/icons/googlegemini.svg | CC0 1.0 | 「简洁模式」新图标四角星图形来源（Google Gemini 商标归 Google 所有） |
| Google Design Gemini visual design | https://design.google/library/gemini-ai-visual-design | 公开文章 | Gemini 渐变配色 `#4285F4 → #9B72CB → #D96570` 参考 |

## Repository Findings

- `rows/lite-preset/icon.svg` 采用 23×23 `rx="6"` 谷歌 Gemini 蓝紫粉渐变圆角方块加白色四角星，`<title>` 为 `Concise mode preset`。
- `rows/perf-optimization/icon.svg` 采用同尺寸蓝紫渐变圆角方块加白色闪电，`<title>` 为 `Performance optimization`。
- 两行图标均通过 `package.json` `exports` 的 `./lite-preset/icon` 与 `./perf-optimization/icon` 导出，随 `files` 中 `rows` 进包。
- `docs/how-it-works.md`、`docs/development.md` 与 `docs/i18n.md` 未记录单个行图标的图形内容，仅记录图标路径约定。
- `tests/package-pack.test.ts` 校验行元数据与图标资产进包，不校验图形内容。
- 其余行图标风格：36×36 `viewBox`、`role="img"`、英文 `<title>`、渐变圆角主体加白色图形。

## Technical Decisions

### Decision 1: 「性能优化」图标来源

- **Decision**: 直接复用原 `rows/lite-preset/icon.svg` 的图形与渐变定义，`<title>` 保持 `Performance optimization`。
- **Rationale**: 用户明确要求把「简洁模式」现在的图标交给「性能优化」，现有蓝紫渐变闪电与性能含义契合。
- **Alternatives considered**: 重新绘制性能图标；会偏离用户指定的资产交接。

### Decision 2: 「简洁模式」新图标图形

- **Decision**: 沿用与「性能优化」相同的 23×23 圆角方块尺寸，背景采用谷歌 Gemini 蓝紫粉渐变 `#4285F4 → #9B72CB → #D96570`，主体采用 Simple Icons `googlegemini` 四角星图形并填充白色，主星周围按四角分布放置 4 颗大小与透明度各异的小四角星，`<title>` 保持 `Concise mode preset`。
- **Rationale**: 用户明确指定使用谷歌 Gemini 图标与渐变配色；蓝紫粉渐变与「性能优化」的蓝紫渐变区分明显，相同圆角方块尺寸与居中留白保证两行视觉大小一致；小星星丰富图标层次并保持主星清晰。
- **Alternatives considered**: 聊天气泡；与 `reasoning-reset` 行的卡片图形接近。三条横线；与文档类图标接近。

### Decision 3: 验证方式

- **Decision**: 不新增 SVG 字面值单元测试，依赖既有打包测试与新增隔离实机 Plugins 页图标用例验证两行渲染不同图标。
- **Rationale**: 宪章原则 II 禁止测试静态文案与资源字面值，前端 UI 资产通过隔离实机验证覆盖。
- **Alternatives considered**: 在单元测试中断言 SVG 路径字符串；违反宪章原则 II。

