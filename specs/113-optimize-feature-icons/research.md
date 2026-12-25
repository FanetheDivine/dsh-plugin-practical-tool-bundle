# Research: 优化功能行图标

## Repository Findings

- 本插件包含根插件图标 `icon.svg` 与 5 个按顺序排列的功能行图标，均通过 `package.json` 的 `exports` 声明并随 `rows` 目录打包进发布产物：
  - `rows/lite-preset/icon.svg`：简洁模式，当前为无底板 26×26 居中四色四角星，在 36×36 画布内四周留白 5px，四个星角收尖较细，在 24px 列表行尺寸下整体体量偏小。
  - `rows/agent-optimization/icon.svg`：Agent 优化，当前为橙色圆角矩形终端提示符与蓝色循环箭头徽章，沿用自早期 `bash-instead-of-pwsh` 功能，仅能体现 Shell 替换，无法覆盖精简工具 Schema、后台任务等待规范与 `change_workdir` 等全部能力。
  - `rows/experience-optimization/icon.svg`：体验优化，当前为蓝紫渐变圆角矩形与白色闪电，沿用自合并前的 `perf-optimization`，偏向速度与性能语义，与侧栏增强、Shell 保持连接、禁止过渡动画、加载 Claude 技能及推理报错自动重试的体验打磨定位存在偏差。
  - `rows/widgets/icon.svg`：小工具，当前为青绿色 2×2 四格图形，三个圆角方块配一个圆形点缀，与独立小工具按钮定位一致。
  - `rows/official-features/icon.svg`：官方插件配置，当前为上下两个胶囊开关，蓝色开启配灰色关闭，与官方插件开关面板定位一致。
- `docs/i18n.md` 约定行图标为 36×36 `viewBox` 的独立 SVG，包含 `width="36"`、`height="36"`、`role="img"` 与英文 `<title>`，体积不超过 256 KiB。
- 宿主在 Plugins 页通过 `<img>` 元素渲染行图标，图标需自包含 100% 不透明配色，在浅色与深色主题背景上均保持清晰轮廓与对比度。
- `tests/package-pack.test.ts` 校验全部 `rows/*/icon.svg` 随 `rows` 进包及 `package.json` `exports` 完整性；`.specify/constitution.md` 原则 II 禁止对静态 SVG 源码字面值编写单元测试。
- `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 `E5` 用例校验隔离实机 Plugins 页中 5 个功能行的顺序、图标加载成功、`src` 互不重复并截图留存。
