# Implementation Plan: 文件能力增强复用 DSH 正文字号与行顺序调整

**Branch**: `feat/073-sft-host-font-size` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/073-sft-host-font-size/spec.md`

**Status**: Waived

## Open Decisions

*(无未决事项；所有设计与实现细节已依据源码与实机探测确定)*

## Clarifications

### Session 2026-12-18

- 承接 `spec.md` 已批准决策 `D-001`、`D-002`、`D-003`：统一采用 `--dsh-content-font-size` 与自适应行高 `1.6`，彻底移除 `sidebar-file-tools` 行配置面板/路由/分包/词条，并将该行置于 `official-features` 之后、`preset-lite` 之前。
- 承接 `issues.md#I-001` 与已确认决策 `D-004`：调整 `hover-mention.ts` 中 `@` 伪元素样式与热区计算，移除固定 `20px` 高度，竖直内边距归零并继承文件名字号、以 `align-self: stretch` 顶满操作区高度并加宽水平热区。

## Review Record

- 2026-12-18 | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户指示自行推进，最终视觉与交互效果由实机测试现场验收确认

## Summary

移除 `sidebar-file-tools` 行的独立 `fontSize` 配置项（包含插件行 `plugins.row.config` 面板、`client.sft-config.js` 分包、`GET/POST /api/dsh-practical-tools/sidebar-file-tools/config` 路由、`src/sidebar-file-tools/config.ts` 服务及中英文字典词条），将 `src/client/sidebar-file-tools/font-size.ts` 与 `editable-document.tsx` 改造为直接绑定 DSH 宿主正文字号令牌 `var(--dsh-content-font-size, 14px)` 及自适应行高 `1.6`；调整 `src/client/sidebar-file-tools/hover-mention.ts` 使文件树 `@` 竖直内边距归零、字号匹配文件名、纵向顶满不引发高度波动且加宽水平点击热区；同时调整 `cordis.patch.yml` 中 `sidebar-file-tools` 至 `official-features` 下方、其余无配置页行上方，并同步更新元数据、文档与测试。

## Technical Context

**Language/Version**: TypeScript 6.0 (ES2024 target, Node >= 24.9.0)

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-slots`、`@codemirror/*`、`react` 19

**Storage**: 无新增持久化（改由宿主 `ui-theme` 维护 `--dsh-content-font-size`）

**Testing**: Vitest 4.1（`test:code` 与 `test:dist`），辅以 `real-device-test` Playwright 实机验证

**Target Platform**: DSH Web 与 Desktop 宿主运行环境（Node + Chrome/Electron 渲染层）

**Project Type**: DSH 多行插件包（Host ESM + Client CJS 按需分包）

**Performance Goals**: 消除首屏/聚焦时的 `/sidebar-file-tools/config` HTTP 拉取请求并减少 1 个浏览器按需分包，字号切换实现零延迟纯 CSS 联动

**Constraints**: 仅限修改本插件仓内代码与配置；不得破坏旧版 profile 中遗留 `config.fontSize` 时的行加载；样式不得波及文件树或对话区

**Scale/Scope**: 涉及约 15 个源文件/配置/文档/测试文件修改及 2 个文件删除

## Constitution Check

*GATE: Passed before Phase 0 and re-verified after Phase 1.*

- **I. 宿主依赖版本**: 不改动 `package.json` 中的 `@deepseek-ai/*` 版本声明与 `pnpm-workspace.yaml`。PASS。
- **II. 测试同步**: 同步更新 `tests/sidebar-file-tools-host.test.ts`、`tests/client-sidebar-file-tools.test.ts`、`tests/client-bundle.test.ts`、`tests/package-pack.test.ts` 与行顺序测试，并用 `real-device-test` 验证真实宿主效果。PASS。
- **III. 文档结构**: 同步更新 `rows/sidebar-file-tools/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/development.md`（若提及 `config.ts`/`config-panel.tsx`/`client.sft-config.js`）及 `README.md`（确认无需多余改动），遵守单一归属与禁止复述规则。PASS。
- **IV. 质量门禁**: 实施收尾阶段运行 `pnpm format && pnpm check`。PASS。
- **V. 公开引用**: 全部跟踪文件与 `specs/073-sft-host-font-size/` 文档仅引用仓库相对路径与公网 URL。PASS。
- **VI. 前端 UI 风格**: 复用 DSH `--dsh-content-font-size` 主题令牌与 `1.6` 行高约定，无自造 UI 或偏离，Complexity Tracking 无需记录例外。PASS。

## Project Structure

### Documentation (this feature)

```text
specs/073-sft-host-font-size/
├── spec.md
├── checklists/requirements.md
├── plan.md
├── research.md
├── data-model.md
└── quickstart.md
```

### Source Code (repository root)

```text
cordis.patch.yml                                   # 调整 sidebar-file-tools 至 official-features 之后
rows/sidebar-file-tools/locale/{zh,en}.json        # 移除字号设置描述，改为跟随正文字号
src/rows.ts                                        # 移除 SIDEBAR_FILE_TOOLS_CONFIG_PATH
src/sidebar-file-tools/config.ts                   # [DELETE] 移除字号配置服务
src/sidebar-file-tools/index.ts                    # 移除 /config 路由注册
src/client/locales.ts                              # 移除 sidebarFileTools.config.* 词条
src/client/sidebar-file-tools/config-panel.tsx     # [DELETE] 移除行配置面板
src/client/sidebar-file-tools/font-size.ts         # 改为静态注入 --dsh-content-font-size 与行高 1.6
src/client/sidebar-file-tools/hover-mention.ts     # @ 竖直 padding 归零、继承文件名字号、stretch 顶满并加宽热区
src/client/sidebar-file-tools/editable-document.tsx# .cm-editor 使用 --dsh-content-font-size 与行高 1.6
src/client/sidebar-file-tools/sft-styles.ts        # 移除 SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY
src/client/sidebar-file-tools/index.tsx            # 移除 LazySidebarFileToolsConfigPanel 与 plugins.row.config 注册
tsdown.config.ts                                   # 移除 client.sft-config.js 分包
docs/how-it-works.md                               # 同步路由表、分包数（21）与入口说明
docs/development.md                                # 同步文件地图（如涉及已删文件）
tests/                                             # 同步 host、client、bundle、pack 与 patch 顺序测试
```

**Structure Decision**: 保持现有多行插件包结构不变，清理无用的服务端配置服务与前端按需分包，复用 `font-size.ts` 作为右侧文档正文字号 CSS 控制器。

## Complexity Tracking

*(无宪章偏离)*
