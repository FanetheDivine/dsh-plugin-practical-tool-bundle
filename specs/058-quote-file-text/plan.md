# Implementation Plan: 引用右侧文件文本并点击跳转

**Branch**: `feat/058-quote-file-text` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/058-quote-file-text/spec.md`

**Status**: Waived

## Open Decisions

无未决项，全部实现选型已由代码与宿主调研收敛确定。

## Clarifications

### Session 2026-12-17

- 用户在批准完整规格时明确授权「后续自行实现」，要求完成后执行实机测试并保留运行现场供人工测试。
- [I-001] 用户在实机验收时要求 `<路径>` 改为绝对路径并与 DSH `@` 保持一致：序列化格式改为 `[<绝对路径> <起始行>:<起始列>-<结束行>:<结束列>](<转义文本>)`，芯片展示标签采用 `<文件名> <起始行>:<起始列>-<结束行>:<结束列>`（对齐 DSH `@` 芯片 240px 宽度及仅展示文件名规则），悬停提示显示完整绝对路径与选中正文。

## Review Record

- 2026-12-17 | Decision: Waived | Scope: current full document | Open items: none | Risks: Markdown 渲染态反查源码行列在极端复杂嵌套语法处可能退化为近似范围；输入框与已发送消息集成依赖宿主 `inputTriggers`、`uiConversation.userText`、`conversation.user.text.node` 与 `sidebarRight.openResource` 运行时契约，已在真实 DSH 0.3.0-rc.2 代码核实并将通过实机测试验证。理由：用户明确指示后续自行实现并做实机测试。
- 2026-12-17 | Decision: Waived | Scope: I-001 update (absolute path + basename chip label) | Open items: none | Risks: 历史消息中的相对路径或绝对路径均可被 `findNextTextQuote` 与 `jumpToTextQuote` 兼容解析跳转。理由：延续用户「后续自行实现」授权。

## Summary

在「文件能力增强」前端子插件内新增右侧文件文本引用与点击跳转闭环：
1. 在已保存文件的代码/源码编辑态与 Markdown 渲染预览态选中非空文本时，于选区附近展示与 DSH 原生正文引用浮窗视觉一致的「引用文本 / Quote text」胶囊浮窗；文件存在未保存修改时始终不弹出。
2. 点击浮窗通过宿主 `conversation.input.for().addReferences()` 在光标处插入与 `@` 文件引用同样式的原生引用芯片（注册专用非键盘触发 `inputTriggers` 源承接点击与序列化），发送给模型的纯文本格式为 `[<相对路径> <起始行>:<起始列>-<结束行>:<结束列>](<转义后的选中文本>)`。
3. 通过宿主 `uiConversation.userText.register` 与 `conversation.user.text.node` 槽位将已发送用户消息中的同格式引用渲染为原生可点击 `ReferenceChip`。
4. 点击输入框草稿或已发送用户消息中的引用芯片后，打开或切换到目标文件，自动切换为代码模式，滚动居中并严格按 1-based 原行列号（越界钳制）选中对应文本范围。
5. 将 `README.md`「文件能力增强」一节改为无序列表并同步更新中英文元数据与技术文档。

## Technical Context

**Language/Version**: TypeScript 6 / React 19 / ESM + CJS browser client bundle (Node >= 24.9.0)

**Primary Dependencies**: `@deepseek-ai/dsh-client-ui-primitives` (`ReferenceChip`, `Button`, `Modal`), `@codemirror/state`, `@codemirror/view`, `@deepseek-ai/cordis`（无新增外部依赖）

**Storage**: 内存模块级协调存储 `textQuoteJumpStore`（无持久化需求）

**Testing**: Vitest (`pnpm test:code`、`pnpm test:dist`) + Biome (`pnpm lint`) + TypeScript (`pnpm typecheck`) + 真实 DSH 宿主实机测试（`real-device-test` + Chrome DevTools / Playwright）

**Target Platform**: DSH Web / Desktop 前端客户端（浏览器环境）

**Project Type**: DSH 插件包（多宿主行 + 浏览器前端 bundle）

**Performance Goals**: 选区响应无卡顿；引用解析规则 O(n) 线性扫描无回溯风险

**Constraints**: 严格遵循 `tsdown.config.ts` 的 `PLATFORM_MODULES` external 边界，不引入未列出的宿主平台模块；不干扰原生 `/`、`@` 补全菜单

**Scale/Scope**: 归属于 `src/client/sidebar-file-tools/` 子插件与对应 `tests/`、`README.md`、`rows/sidebar-file-tools/locale/`、`docs/`

## Constitution Check

*GATE: Checked pre-design and re-checked post-design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不新增或变更任何 `@deepseek-ai/*` 依赖版本 |
| II. 测试同步 | PASS | 同步新增完整单元测试覆盖格式、反查、浮窗与跳转逻辑，并执行实机端到端测试与 `test:dist` |
| III. 文档结构 | PASS | 更新 `README.md` 为无序列表，同步 `rows/sidebar-file-tools/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/known-risks.md` |
| IV. 质量门禁 | PASS | 实施后运行 `pnpm format && pnpm check && pnpm build` |
| V. 公开引用 | PASS | 全部跟踪文件仅使用仓库内相对路径或公网 URL，无本机绝对路径 |
| VI. 前端 UI 风格 | PASS | 浮窗复用 DSH `dsh-message-quotes` 原生 `--dsw-*` 主题令牌与胶囊样式；芯片复用宿主 `ReferenceChipNode` 与 `@deepseek-ai/dsh-client-ui-primitives` 的 `ReferenceChip` |

## Project Structure

### Documentation (this feature)

```text
specs/058-quote-file-text/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── tasks.md
└── checklists/
    └── requirements.md
```

### Source Code (repository root)

```text
src/client/
├── locales.ts                                    # 新增引用浮窗与失败/跳转错误双语文案
└── sidebar-file-tools/
    ├── index.tsx                                 # 挂载浮窗控制器、inputTriggers 源与 userText 规则/节点槽位
    ├── editor-engine.ts                          # 新增选区变更回调与 selectLineColRange 1-based 行列钳制选中
    ├── editable-document.tsx                     # 订阅待处理跳转并执行选中；提供退出草稿预览与静默切代码模式入口
    ├── text-quote-format.ts                      # 纯函数：1-based 行列换算、相对路径规范化、序列化/解析与 Markdown 源码反查
    ├── text-quote-jump.ts                        # 跳转协调存储、文件资源地址构造与切代码模式调度
    ├── text-quote-popover.ts                     # 右侧文档区「引用文本」浮窗 DOM 控制器（代码态 + Markdown 渲染态，未保存态抑制）
    └── text-quote-integration.tsx                # 宿主 inputTriggers 源注册、UserTextRule 注册与已发送消息 ReferenceChip 渲染组件

tests/
├── sidebar-file-tools-text-quote.test.ts         # 纯逻辑、Markdown 源码反查、浮窗控制器与跳转协调单测
└── sidebar-file-tools-editor.test.ts             # 补充 EditableCodeEditor.selectLineColRange 行为测试

README.md                                         # 「文件能力增强」改为无序列表并加入引用文本说明
rows/sidebar-file-tools/locale/{zh,en}.json       # 同步功能行中英文描述
docs/how-it-works.md                              # 补充右侧文件文本引用与点击跳转机制说明
docs/known-risks.md                               # 补充宿主 inputTriggers / userText / Markdown 反查边界风险
```

**Structure Decision**: 沿用既有 `src/client/sidebar-file-tools/` 单一功能行目录结构，将纯解析/反查、跳转协调、浮窗控制与宿主集成按职责拆为 4 个聚焦模块，避免 `editable-document.tsx` 膨胀，同时保持零新增运行时依赖。

## Complexity Tracking

无宪章偏离项。
