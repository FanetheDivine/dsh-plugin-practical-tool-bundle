# Implementation Plan: 移除 mobile-touch-ui 功能行并在性能优化中关闭侧边栏打开渐变

**Branch**: `feat/101-remove-touch-ui-sidebar-perf` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

从插件包中彻底移除 `mobile-touch-ui` 功能行及其后端样式表路由、前端分包、`assets/mobile.css`、`rows/mobile/` 元数据与导出声明；同时在 `src/client/perf-optimization.ts` 的 `PERF_OPTIMIZATION_CSS` 中补充关闭左侧边栏展开 `wide-in` 透明度渐显、宽度/抽屉位移/遮罩透明度过渡以及右侧边栏停靠滑动过渡的样式规则，并同步更新元数据、文档、纯函数单测与隔离实机验证脚本。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js `>=24.22.3`
**Primary Dependencies**: `@deepseek-ai/dsh-*@0.4.0-alpha.1`、`@deepseek-ai/cordis@~4.2.2-alpha.3`、`react@^19.3.1`、`tsdown@^0.22.14`
**Storage**: 本地静态声明（`cordis.patch.yml`、`rows/`、`package.json`）
**Testing**: Vitest（`pnpm test:code` / `pnpm test:dist`）与隔离 Playwright 实机验证（`.dsh/skills/real-device-test`）
**Target Platform**: Node.js 宿主插件 + DSH Web/Desktop 浏览器前端
**Project Type**: DSH 多行聚合插件包（`tsdown` 双目标打包）
**Performance Goals**: 侧边栏展开/收起零过渡延迟与零渐显闪烁，禁用行后无样式与属性残留
**Constraints**: 遵循 `.specify/constitution.md` 全部七项原则（特别是原则 II 纯函数测试边界与四重隔离实机验证、原则 III 文档归属、原则 IV 质量门禁、原则 VI UI 样式复用、原则 VII 脚本输出克制）
**Scale/Scope**: 删除 5 类 `mobile` 文件/目录，更新构建与路由契约、1 个前端样式模块、多处单测/文档及实机测试脚本

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结论 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 本变更不调整 `@deepseek-ai/dsh-*`、`cordis` 或 `schemastery` 版本，继续保持 `0.4.0-alpha.1` 一致锁定 |
| II. 测试原则 | PASS | 纯函数单测仅测 `readRowStatus`、`GET /status`、`startRowWatch`、`loadClientChunk`、`retainTerminalTabs` 与 `package-pack`，不测试 CSS 字面值或假 DOM；CSS 渐变与过渡关闭通过隔离实机测试验证 |
| III. 文档结构 | PASS | 同步更新 `README.md`、`AGENTS.md`、`rows/perf-optimization/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/development.md` 与 `docs/known-risks.md`，删除 `rows/mobile/` |
| IV. 质量门禁 | PASS | 交付前运行 `pnpm format && pnpm run full-check` 并保证退出码为 `0` |
| V. 公开引用 | PASS | 全部文档与 `specs/` 仅包含仓库相对路径与公网 URL |
| VI. 前端 UI 风格 | PASS | 仅扩展 `PERF_OPTIMIZATION_CSS` 覆盖宿主既有侧边栏过渡/动画选择器，不自造 UI 组件 |
| VII. 脚本输出克制 | PASS | 实机测试脚本更新保持既有克制阶段输出与日志隔离规范 |

## Function Boundary List (Unit Tests)

- `src/row-status.ts`: `readRowStatus(loader)`（验证不含 `mobile` 的 8 行激活、禁用/非 ACTIVE 与 `loader` 缺失返回 `null` 边界）
- `src/index.ts`: `GET /api/dsh-practical-tools/status`（验证响应 `rows` 仅含 8 个保留行且移除 `mobile`）
- `src/client/status.ts`: `startRowWatch(ctx, env)`（验证 `CHUNKS` 移除 `mobile` 后剩余 6 个按需分包的装卸与竞态取消边界）
- `src/client/chunk-loader.ts`: `loadClientChunk(chunkFile, devFallback)`（更新原 `client.mobile.js` 用例为现存分包名，验证失败可重试边界）
- `src/client/perf-optimization.ts`: `retainTerminalTabs(registry, warn)`（保留既有全部边界测试：写入、晚注册补写、不可扩展/不可写跳过、描述符恢复、重复恢复）
- `tests/package-pack.test.ts` / `tests/support/dist-freshness.ts`: 移除 `assets/mobile.css`，验证全量产物与 `npm pack --dry-run` 不含已删入口与静态资产

## Isolated Real-Device Scenarios

遵循 `.dsh/skills/real-device-test/SKILL.md` 四重隔离约束执行：
1. **宿主装载校验（`run-test.mjs`）**：确认 `dsh-plugin-practical-tool-bundle` 及剩余功能行全部激活且哈希一致，`mobile-touch-ui` 出现在 `REMOVED_ROWS` 检查中且不在 `app.loader` 内。
2. **状态与已删除路由校验（`browser-test.mjs` A3 / B4-B5）**：`GET /api/dsh-practical-tools/status` 仅返回 8 个保留行布尔值（不含 `mobile`）；`GET /api/dsh-practical-tools/mobile.css` 返回 HTTP 404；`<html data-dsh-mobile-css>` 不存在。
3. **侧边栏无渐变与过渡实机验证（`browser-test.mjs`）**：
   - 启用 `perf-optimization` 时，页面存在 `<style id="dsh-perf-optimization-style">`，在宽屏下展开/收起左侧边栏（核查 `[data-sidebar-animating]`、`wide` 元素 `animationName === 'none'`、主框架 `transitionDuration === '0s'`）、在窄屏抽屉模式下切换抽屉（核查抽屉列与遮罩 `transitionDuration === '0s'`）、展开/收起右侧边栏（核查停靠节点 `transitionDuration === '0s'`）。
   - 停用 `perf-optimization` 后等待状态同步（或通过插件配置切换），验证 `<style id="dsh-perf-optimization-style">` 被移除、侧边栏动画恢复宿主默认，然后再恢复启用以免影响后续用例；全流程控制台报错数为 `0`。

## Project Structure

### Documentation (this feature)

```text
specs/101-remove-touch-ui-sidebar-perf/
├── spec.md              # 需求规格说明
├── research.md          # 调研发现与技术决策
├── plan.md              # 本实施计划
├── data-model.md        # 行键与样式注入状态模型
├── quickstart.md        # 构建检查与隔离实机验证指南
├── contracts/
│   └── status-route.md  # GET /status 与已删 /mobile.css 契约
└── tasks.md             # 任务拆分（/speckit-tasks）
```

### Source Code (affected files)

```text
cordis.patch.yml                         # 删除 mobile-touch-ui 行，更新 perf-optimization 注释
package.json                             # 删除 ./mobile* exports 与 keywords 中的 "mobile"
tsdown.config.ts                         # 删除 client.mobile.js 分包与 HOST_ENTRIES.mobile
src/rows.ts                              # 删除 MOBILE_CSS_PATH、ROW_IDS.mobile、RowName.mobile
src/row-status.ts                        # 删除 mobile 状态字段
src/client/status.ts                     # 删除 mobile ChunkKey 与 CHUNKS 项
src/client/perf-optimization.ts          # 补充关闭左右侧边栏渐显与过渡动画的 CSS 规则
src/mobile/                              # [删除] 整目录
src/client/mobile.ts                     # [删除] 前端挂载分包
assets/mobile.css                        # [删除] 手机样式表
rows/mobile/                             # [删除] 元数据与图标目录
rows/perf-optimization/locale/zh.json    # 更新描述，说明关闭左右侧边栏打开渐变与过渡
rows/perf-optimization/locale/en.json    # 更新英文描述
tests/mobile.test.ts                     # [删除]
tests/row-status.test.ts                 # 移除 mobile 断言
tests/status-route.test.ts               # 移除 mobile 断言
tests/client-status.test.ts              # 移除 mobile 断言
tests/client-chunk-loader.test.ts        # 替换 client.mobile.js 为有效分包名
tests/package-pack.test.ts               # 移除 assets/mobile.css
README.md                                # 删除「手机大按钮」小节
AGENTS.md                                # 更新功能行列表
docs/how-it-works.md                     # 移除 mobile 行与路由说明，更新性能优化分包与机制说明
docs/development.md                      # 更新入口数、文件地图与测试表
docs/known-risks.md                      # 移除「手机样式」小节，补充左侧边栏与右侧停靠面板选择器风险
.dsh/skills/real-device-test/            # 同步更新 SKILL.md、references 与 scripts
```

**Structure Decision**: 沿用既有根行 + 功能行 + 分包构建结构，直接清理 `mobile-touch-ui` 并扩展 `src/client/perf-optimization.ts` 的注入样式表，不新增独立子行或配置项。

## Complexity Tracking

无宪章偏离项。
