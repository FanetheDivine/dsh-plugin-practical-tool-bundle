---
description: "Task list for 058-quote-file-text: 引用右侧文件文本并点击跳转"
---

# Tasks: 引用右侧文件文本并点击跳转

**Input**: Design documents from `specs/058-quote-file-text/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Tests**: 按宪章原则 II（测试同步）包含完整单元测试、发布包检查与实机端到端验证。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成依赖）
- **[Story]**: 所属用户故事（`US1`、`US2`、`US3`）

---

## Phase 1: Foundational (Core Format, Locale & Jump Store)

**Purpose**: 建立引用格式化/解析/Markdown 源码反查纯逻辑、双语文案与跳转协调存储，为全部用户故事提供稳定基础。

- [X] T001 新增浮窗按钮（「引用文本」/「Quote text」）、插入失败与跳转错误双语文案键至 `src/client/locales.ts`
- [X] T002 [P] 创建纯逻辑模块 `src/client/sidebar-file-tools/text-quote-format.ts`：实现 1-based 行列与偏移互转及钳制（`offsetToLineCol`、`lineColToClampedOffset`）、工作区相对路径规范化（`formatQuotePath`）、转义与序列化/解析（`escapeQuoteBody`、`unescapeQuoteBody`、`formatTextQuote`、`parseTextQuote`、`findNextTextQuote`）及 Markdown 渲染文本反查源码起止行列（`resolveMarkdownSourceRange`）
- [X] T003 [P] 创建跳转协调模块 `src/client/sidebar-file-tools/text-quote-jump.ts`：实现与宿主一致的文件资源地址构造（`buildFileResourceAddress`）、待执行跳转存储（`textQuoteJumpStore`）与切代码模式调度（`ensureCodeModeForAddress`、`jumpToTextQuote`）

**Checkpoint**: 全部纯逻辑、双语文案与跳转状态基础就绪。

---

## Phase 2: User Story 1 - 选中已保存文件文本并引用到对话输入框 (Priority: P1) 🎯 MVP

**Goal**: 在右侧已保存文件的代码/源码编辑态与 Markdown 渲染预览态选中非空文本时弹出 DSH 同样式「引用文本」浮窗，存在未保存修改时始终不弹出；点击浮窗在输入框光标处插入原生引用芯片并聚焦。

**Independent Test**: 打开已保存代码文件与 Markdown 文件分别选中文本，点击「引用文本」浮窗确认插入 `<路径> <行:列-行:列>` 引用芯片并聚焦输入框；修改文件产生未保存草稿后确认不再弹出浮窗。

- [X] T004 [US1] 在 `src/client/sidebar-file-tools/editor-engine.ts` 的 `EditableCodeEditor` 中新增选区变更回调与 1-based 钳制范围选中方法 `selectLineColRange(startLine, startCol, endLine, endCol)`（居中滚动并聚焦）
- [X] T005 [US1] 创建浮窗控制器 `src/client/sidebar-file-tools/text-quote-popover.ts`：实现 DSH 原生胶囊样式（`--dsw-alias-button-floating-fill` 等令牌）、代码态与 Markdown 渲染态选区监听与锚点定位、未保存草稿严格抑制（`isAddressDirty` + `data-dsh-sft-dirty`）、点击通过 `addReferences` 插入引用芯片与失败本地化提示
- [X] T006 [US1] 在 `src/client/sidebar-file-tools/editable-document.tsx` 与 `src/client/sidebar-file-tools/index.tsx` 中接入编辑器选区上报并挂载浮窗控制器，保证热卸载完全清理

**Checkpoint**: User Story 1 独立可用：右侧选区弹出浮窗并可向对话输入框插入原生文本引用芯片。

---

## Phase 3: User Story 2 - 点击引用打开文件并切至代码模式选中对应文本 (Priority: P1)

**Goal**: 输入框草稿与已发送用户消息中的文本引用均以原生可点击引用芯片展示；点击后打开或切换到目标文件、切换为代码模式、滚动并严格按原 1-based 行列（越界钳制）选中对应文本。

**Independent Test**: 分别在输入框草稿与已发送用户消息中点击文本引用芯片（含目标文件未打开、位于其他标签、处于 Markdown 渲染态三种场景），验证均自动打开目标文件、切至代码模式并选中对应范围文本。

- [X] T007 [US2] 创建宿主集成模块 `src/client/sidebar-file-tools/text-quote-integration.tsx`：注册非键盘触发 `inputTriggers` 源（`dsh-sft-text-quote`，实现 `openReference` 与 `codec.serialize`/`clipboardText`）、注册 `uiConversation.userText` 规则（`order: 20`）与 `conversation.user.text.node` 槽位 `ReferenceChip` 点击渲染组件
- [X] T008 [US2] 在 `src/client/sidebar-file-tools/editable-document.tsx` 与 `src/client/sidebar-file-tools/index.tsx` 中订阅 `textQuoteJumpStore`（等待 `draft.loaded` 后消费跳转、若在草稿预览态自动退出预览、调用 `selectLineColRange` 并处理打开错误），在 `index.tsx` 挂载宿主集成模块并确保热卸载释放全部注册

**Checkpoint**: User Story 1 与 User Story 2 完整闭环可用。

---

## Phase 4: User Story 3 - README 无序列表、元数据与技术文档同步 (Priority: P2)

**Goal**: 将 `README.md`「文件能力增强」一节改为简洁无序列表并加入引用文本说明，同步更新功能行中英文元数据与技术文档。

**Independent Test**: 核对 `README.md`、`rows/sidebar-file-tools/locale/{zh,en}.json`、`docs/how-it-works.md` 与 `docs/known-risks.md` 表述一致且符合宪章原则 III 与 V。

- [X] T009 [P] [US3] 将 `README.md` 的「文件能力增强」一节改写为无序列表并列入「引用文本」与点击跳转能力
- [X] T010 [P] [US3] 同步更新 `rows/sidebar-file-tools/locale/zh.json` 与 `rows/sidebar-file-tools/locale/en.json` 的功能行描述
- [X] T011 [P] [US3] 同步更新 `docs/how-it-works.md` 与 `docs/known-risks.md`，补充右侧文件文本引用与点击跳转的工作机制与已知边界风险

**Checkpoint**: 用户文档、元数据与技术文档同步完毕。

---

## Phase 5: Tests, Quality Gate & Real-Device Verification

**Purpose**: 补齐单元测试、通过全部静态与构建门禁，并在真实 DSH 宿主上完成端到端实机验证并保留运行现场。

- [X] T012 [P] 创建单元测试 `tests/client-sidebar-text-quote.test.ts`：覆盖序列化与转义/反转义、`findNextTextQuote` 扫描（含多行/空格路径/括号/与 `@file` 共存）、1-based 行列互转与钳制、`resolveMarkdownSourceRange` 反查、未保存态抑制与浮窗生命周期、跳转协调存储（含复用已打开同文件 Tab）与地址构造
- [X] T013 [P] 在 `tests/client-sidebar-text-quote.test.ts` 中覆盖 1-based 行列越界钳制与范围选中前置偏移换算单测
- [X] T014 运行 `pnpm format && pnpm check && pnpm build`，确认类型检查、Biome 校验、`test:code` 与 `test:dist` 全部通过
- [X] T015 执行 `real-device-test` 在真实 DSH 宿主上端到端验证全部场景（代码态引用、Markdown 渲染态引用、未保存态抑制、输入框与已发送消息芯片点击跳转切代码模式并选中），并保留运行中的 DSH 现场供用户人工测试

---

## Phase 6: Issue I-001 — 绝对路径序列化与 DSH `@` 一致的芯片展示

**Purpose**: 响应用户验收调整 [I-001]：将序列化 `<路径>` 改为完整绝对路径（与宿主 `@` 保持一致），芯片展示标签使用 `<文件名> <起始行>:<起始列>-<结束行>:<结束列>`，悬停提示展示完整绝对路径、行列范围与选中正文。

- [X] T016 [I-001] 更新 `src/client/sidebar-file-tools/text-quote-format.ts`：新增 `resolveAbsoluteQuotePath`（对齐宿主 `resolveWorkspacePath` 拼接绝对路径）与 `formatTextQuoteChipLabel`（`<basename> <startLine>:<startCol>-<endLine>:<endCol>`），更新 `parseTextQuote` 与 `findNextTextQuote` 返回短芯片 `label` 同时保留完整 `path`
- [X] T017 [I-001] 更新 `src/client/sidebar-file-tools/text-quote-popover.ts` 与 `src/client/sidebar-file-tools/text-quote-integration.tsx`：浮窗引用改为写入绝对路径与短芯片标签，已发送消息芯片悬停提示展示完整绝对路径、行列与节选正文
- [X] T018 [I-001] 同步更新 `docs/how-it-works.md` 与 `tests/client-sidebar-text-quote.test.ts` 覆盖绝对路径序列化（Windows/POSIX）与短芯片标签，并运行 `pnpm format && pnpm check && pnpm build`
- [X] T019 [I-001] 在保留运行中的 DSH `0.3.0-rc.2` 实机现场上经 HMR 热重载后重新执行完整 8 步 E2E 实机测试（验证发送消息体携带绝对路径、芯片展示 `<文件名> <行:列-行:列>`、连续点击跳转不重复开 Tab）并保持现场运行

---

## Dependencies & Execution Order

- **Phase 1 (Foundational)**: 无前置依赖，优先完成。
- **Phase 2 (US1)**: 依赖 Phase 1（T001-T003）。
- **Phase 3 (US2)**: 依赖 Phase 1（T001-T003）及 T004（`selectLineColRange`）。
- **Phase 4 (US3)**: 可独立执行，全部任务 T009-T011 可并行。
- **Phase 5 (Tests & Verification)**: 依赖 Phase 1-4 全部代码与文档完成；T012 与 T013 可并行，随后执行 T014 与 T015。
