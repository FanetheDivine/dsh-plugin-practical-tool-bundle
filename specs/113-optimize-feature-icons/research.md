# Research: 优化功能行图标

## Repository Findings

- 本插件包含根插件图标 `icon.svg` 与 5 个按顺序排列的功能行图标，均通过 `package.json` 的 `exports` 声明并随 `rows` 目录打包进发布产物：
  - `rows/lite-preset/icon.svg`：简洁模式，原为无底板 26×26 居中四色四角星，在 36×36 画布内四周留白 5px，24px 列表行尺寸下整体体量偏小。
  - `rows/agent-optimization/icon.svg`：Agent 优化，原为橙色圆角矩形终端提示符与蓝色循环箭头徽章，沿用自早期 `bash-instead-of-pwsh` 功能，无法覆盖精简工具 Schema、后台任务等待规范与 `change_workdir` 等全部能力。
  - `rows/experience-optimization/icon.svg`：体验优化，原为蓝紫渐变圆角矩形与白色闪电，沿用自合并前的 `perf-optimization`，语义偏向速度与性能。
  - `rows/widgets/icon.svg`：小工具，青绿色 2×2 四格图形，三个圆角方块配一个圆形点缀，与独立小工具按钮定位一致。
  - `rows/official-features/icon.svg`：官方插件配置，上下两个胶囊开关，蓝色开启配灰色关闭，与官方插件开关面板定位一致。
- `docs/i18n.md` 约定行图标为 36×36 `viewBox` 的独立 SVG，包含 `width="36"`、`height="36"`、`role="img"` 与英文 `<title>`，体积不超过 256 KiB。
- 宿主在 Plugins 页通过 `<img>` 元素渲染行图标，图标需自包含 100% 不透明配色，在浅色与深色主题背景上均保持清晰轮廓与对比度。
- `tests/package-pack.test.ts` 校验全部 `rows/*/icon.svg` 随 `rows` 进包及 `package.json` `exports` 完整性；`.specify/constitution.md` 原则 II 禁止对静态 SVG 源码字面值编写单元测试。
- `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 `E5` 用例校验隔离实机 Plugins 页中 5 个功能行的顺序、图标加载成功、`src` 互不重复并截图留存。

## Technical Decisions

### Decision 1: 简洁模式等比放大与渐变缩放

- **Decision**: 保持原 Gemini 四角星路径轮廓不变，将 `<clipPath id="lite-clip">` 变换调整为 `translate(1.5 1.5) scale(1.375)`（占 33×33），同步缩放底板矩形至 `x="1" y="1" width="34" height="34"` 并按 1.27 倍比例重算 `lite-blue`、`lite-red`、`lite-green`、`lite-yellow` 渐变坐标与半径。
- **Rationale**: 既保留用户认可的原四色舒展四角星轮廓与四色均衡过渡，又显著增大 24px 列表尺寸下的主体占比，四周保留 1.5px 呼吸边距。
- **Alternatives considered**: 重绘加厚星腰与圆润尖角的四角星；经双主题多方案实渲染对比后，用户选定保留原锐利轮廓的 33×33 等比放大方案。

### Decision 2: Agent 优化无底板齿轮 + AI 星芒构图

- **Decision**: `rows/agent-optimization/icon.svg` 采用无底板双元素构图，左下以 `fill-rule="evenodd"` 绘制暖橙渐变（`#FBBF24 → #F97316 → #EA580C`，ID `agent-gear`）8 齿精密齿轮（中心孔透明镂空），右上叠配紫蓝渐变（`#818CF8 → #4F46E5`，ID `agent-star`）AI 四角星芒与 `#6366F1` 点缀圆点。
- **Rationale**: 齿轮传达工具链与机制调优，星芒传达 AI Agent 智能属性，组合语义完整涵盖工具 Schema、提示词、后台任务与工作区优化；无底板通透形态与相邻实心底板「体验优化」形成明快层次区分。
- **Alternatives considered**: 智能体头像配齿轮徽章、AI 芯片内核配引脚；用户对比双主题与 5 行实渲染搭配后选定齿轮 + AI 星芒方案。

### Decision 3: 体验优化精密调节滑块构图

- **Decision**: `rows/experience-optimization/icon.svg` 采用 25×25（`x="5.5" y="5.5" rx="6.6"`）蓝靛渐变（`#38BDF8 → #6366F1 → #4F46E5`，ID `exp-bg`）圆角底板，内部排布三条水平轨道（半透明背景轨叠加纯白激活段）与三枚错落纯白实心圆滑钮。
- **Rationale**: 三轨调节滑块直观代表对 DSH 多项体验细节的精细调优，与该行内置的 5 项体验开关相呼应；实心底板与细腻三轨结构既对齐上下行体量，又与「官方插件配置」的无底板双胶囊开关明确区分。
- **Alternatives considered**: 魔法润色棒、界面窗口卡片配润色星角标；用户对比双主题与 5 行搭配后选定精密调节滑块方案。

### Decision 4: 验证策略

- **Decision**: 遵循 `.specify/constitution.md` 原则 II，不新增静态 SVG 字面值单元测试；依靠 `tests/package-pack.test.ts` 与 `pnpm format && pnpm run full-check` 验证打包导出与产物新鲜度，并执行四重隔离实机测试核对 `E5` 与 `C4` 用例及 `plugin-rows-list.png` 真实渲染截图。
- **Rationale**: 符合宪章原则 II 对静态资源与前端 UI 资产的测试边界，同时真实 DSH 宿主 Plugins 页截图可直接验收 5 行排列、双尺寸清晰度与无控制台报错。
- **Alternatives considered**: 在单测中断言 SVG 源码坐标或色值；违反宪章原则 II。
