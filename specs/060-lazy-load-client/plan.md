# Implementation Plan: 插件前端按需加载与语言包分包

**Branch**: `refactor/060-lazy-load-client` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/060-lazy-load-client/spec.md`

**Status**: Approved

## Open Decisions

- 无待确认技术决策

## Clarifications

### Session 2026-12-17

- 规格阶段 `D-001`~`D-004` 全部澄清并由用户批准，同时用户授权直接按该方案完成技术设计、实施与实机回归（保留实机测试现场）。
- 宿主技术调研已确认 DSH `0.3.0-rc.2` `@deepseek-ai/dsh-client-modules` 原生支持同包 `dist/client.<name>.js` 分包、`deps` 预加载与 `require.async('./client.<name>.js')` 运行时加载。

## Review Record

- 2026-12-17 | Decision: Approved | Scope: current full plan | Open items: none | Risks: 多分包共享 `client.cm-core.js` 时需确保构建别名完整覆盖所有 `@codemirror/*` 与 `@lezer/*` 共享包，并由打包与产物测试验证无重复内联；用户已授权自行设计、实施并完成实机验证。

## Summary

将浏览器端全量内联产物 `dist/client.js` 拆分为分级按需架构：
1. `dist/client.js` 仅保留字典注册、状态轮询与按需调度入口。
2. 五大功能界面块、两个配置面板、外部目录浏览器与草稿富预览各自拆为 `dist/client.<name>.js` 分包，在启用或打开对应界面时按需加载。
3. 抽取 CodeMirror 6 核心单例子集至 `dist/client.cm-core.js`，编辑器外壳与 Diff 视图拆至 `dist/client.editor.js`，10 个语言解析包拆为独立 `dist/client.lang-*.js` 分包；编辑器先行纯文本渲染，语言包到达后通过 `Compartment.reconfigure` 热注入高亮，加载失败时保持纯文本可用。
4. 在 `sidebar-file-tools` 文件树与预览 DOM 监听中过滤无关 `MutationRecord`、屏蔽自身注入级联触发、合并微任务批处理并缓存会话注入能力判定，消除首次选中「文件」阶段的主线程 LongTask 与冗余样式重算。

## Technical Context

**Language/Version**: TypeScript / ES2024（Node >= 24.9.0，tsdown / rolldown 构建）

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-ui-primitives`、`@codemirror/state`、`@codemirror/view`、`@codemirror/language`、`@codemirror/commands`、`@codemirror/search`、`@lezer/highlight`、10 个 `@codemirror/lang-*` 语言包

**Storage**: profile 存储与浏览器 `localStorage`（沿用既有结构，不新增持久字段）

**Testing**: Vitest（`test:code` 与 `test:dist`）、Biome、TypeScript、`npm pack --dry-run`、Playwright 实机测试（DSH `0.3.0-rc.2`）

**Target Platform**: DSH Web / Desktop 浏览器端（`window.__ModuleLoader__`）

**Project Type**: DSH 插件包（多宿主入口 + 分包浏览器客户端）

**Performance Goals**: 首屏 `dist/client.js` 体积大幅缩减，首屏不加载编辑器与语言包；单语言文件仅加载对应语言包；首次选中「文件」阶段减少/消除 50ms+ 主线程 LongTask，向无插件基线靠拢。

**Constraints**: 严格兼容 `@deepseek-ai/dsh-client-modules` 分包命名（`/^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/`）与 `require.async` 机制；保障 CodeMirror 共享核心唯一实例；保持既有全部单测与实机交互契约零退化。

**Scale/Scope**: 涉及 `tsdown.config.ts`、`src/client/` 入口与五大块及 `src/client/sidebar-file-tools/`、`tests/`、`docs/how-it-works.md` 与 `docs/development.md`。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. 宿主依赖版本**: 通过。本次不新增或改动任何 `@deepseek-ai/*` 依赖版本；平台模块仍保持 `neverBundle` external。
- **II. 测试同步（不可协商）**: 通过。同步新增/更新单测验证按需加载器、并发去重、失败降级、异步语言热注入、MutationObserver 变更过滤、`dist/client.js` 与 `dist/client.*.js` 产物契约及 `npm pack` 打包清单；并在 DSH `0.3.0-rc.2` 上完成实机回归与性能复测，保留测试现场。
- **III. 文档结构**: 通过。分包布局、构建产出与懒加载机制归属更新至 `docs/how-it-works.md` 与 `docs/development.md`（各信息单处维护、仅链接引用）。本次为内部性能优化，用户可见交互功能与配置不变，`README.md` 与元数据字典无需变更。
- **IV. 质量门禁**: 通过。变更后执行 `pnpm format && pnpm check && pnpm build`。
- **V. 公开引用**: 通过。所有跟踪文件（含 `specs/`、`src/`、`tests/`、`docs/`）仅使用仓库相对路径或公网 URL，不含任何本机绝对路径。
- **VI. 前端 UI 风格**: 通过。保持既有 DSH 原生组件与 `--dsw-*` 令牌不变；纯文本先行渲染与语言包热注入不引入非原生样式或遮挡加载态。

Phase 1 设计后复核：上述六条均通过，无宪章偏离。

## Project Structure

### Documentation (this feature)

```text
specs/060-lazy-load-client/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/
│   └── requirements.md
├── contracts/
│   └── client-chunks.md
└── tasks.md
```

### Source Code (repository root)

```text
tsdown.config.ts                              # 多客户端分包构建配置与共享依赖别名映射
src/client/
├── index.ts                                  # 极简前端入口：字典与状态轮询
├── chunk-loader.ts                           # 统一分包按需加载与并发去重器（require.async + dev 回退）
├── status.ts                                 # 五大功能块按需加载调度（含取消竞态保护）
├── locales.ts                                # 双语字典
├── sweeper.tsx                               # 清理会话按钮（client.sweeper.js）
├── restart.tsx                               # 重启按钮（client.restart.js）
├── mobile.ts                                 # 手机样式（client.mobile.js）
├── official-features.tsx                     # 官方配置轻壳层（client.official-features.js）
├── official-config-panel.tsx                 # 官方功能/压缩/Worktree 重表单（client.official-config.js）
├── compaction-config.tsx                     # 压缩配置子区块
├── worktree-config.tsx                       # Worktree 配置子区块
└── sidebar-file-tools/
    ├── shared-entry.ts                       # 共享轻量状态与 API 导出（client.sft-shared.js）
    ├── index.tsx                             # 右侧文件栏增强调度（client.sidebar-file-tools.js）
    ├── config-panel.tsx                      # 字号配置面板（client.sft-config.js）
    ├── dir-browser-tab.tsx                   # 外部目录浏览（client.sft-dir-browser.js）
    ├── draft-preview.tsx                     # 未保存草稿富预览（client.sft-draft-preview.js）
    ├── cm-core.ts                            # CodeMirror 6 核心单例导出（client.cm-core.js）
    ├── editor-entry.ts                       # 编辑器与 Diff 视图导出（client.editor.js）
    ├── editor-engine.ts                      # 纯文本先行渲染 + 异步语言热注入控制器
    ├── language-loader.ts                    # 语言后缀映射、按需加载、并发去重与失败降级
    ├── lang/*.ts                             # 10 个独立语言包分包入口（client.lang-*.js）
    ├── editable-document.tsx                 # 异步拉取 editor-entry + 观察器过滤优化
    ├── conflict-tabs.tsx                     # 异步拉取 editor-entry 渲染 Diff
    ├── hover-mention.ts                      # 变更过滤 + 局部子树扫描 + 会话能力批量缓存
    └── hidden-files.ts                       # 变更过滤 + 自身属性免疫
```

**Structure Decision**: 保持原有目录布局，在 `src/client/` 与 `src/client/sidebar-file-tools/` 内新增轻量分包入口与 `lang/` 语言包入口，通过 `tsdown.config.ts` 输出 `dist/client.js` 与 `dist/client.*.js` 配套产物，避免改变对外 package exports 或目录层级。

## Complexity Tracking

无宪章违规项。
