---

description: "Task list for 073-sft-host-font-size"
---

# Tasks: 文件能力增强复用 DSH 正文字号与行顺序调整

**Input**: Design documents from `specs/073-sft-host-font-size/`

**Prerequisites**: `plan.md` (Waived), `spec.md` (Waived), `research.md`, `data-model.md`, `quickstart.md`, `issues.md`

**Tests**: 依据宪章原则 II，每项代码变更均同步更新对应测试并通过 `pnpm check` 与 `real-device-test` 验收。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成前置依赖）
- **[Story]**: 对应 `spec.md` 用户故事（`US1`、`US2`、`US3`）

---

## Phase 1: User Story 1 - 直接跟随 DSH 正文字号与移除字号配置项 (Priority: P1) 🎯 MVP

**Goal**: 彻底移除 `sidebar-file-tools` 行独立字号配置面板、路由与按需分包，右侧文档预览与编辑器正文直接绑定 DSH `--dsh-content-font-size` 与自适应行高 `1.6`。

**Independent Test**: 后端不再注册 `/api/dsh-practical-tools/sidebar-file-tools/config` 且容忍旧 `config.fontSize`；前端不注册 `sidebar-file-tools` 的 `plugins.row.config` 面板，`<style id="dsh-sft-font-size">` 使用 `var(--dsh-content-font-size, 14px)` 与 `line-height: 1.6`；21 个前端按需分包契约通过。

- [X] T001 [P] [US1] 删除 `src/sidebar-file-tools/config.ts`，从 `src/rows.ts` 移除 `SIDEBAR_FILE_TOOLS_CONFIG_PATH`，并在 `src/sidebar-file-tools/index.ts` 移除 `/sidebar-file-tools/config` 路由与配置服务依赖
- [X] T002 [P] [US1] 删除 `src/client/sidebar-file-tools/config-panel.tsx`，从 `tsdown.config.ts` 移除 `client.sft-config.js` 分包，从 `src/client/sidebar-file-tools/sft-styles.ts` 移除 `SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY`，并从 `src/client/locales.ts` 移除 16 组 `sidebarFileTools.config.*` 中英文字典词条
- [X] T003 [US1] 改造 `src/client/sidebar-file-tools/font-size.ts` 为纯样式控制器，向 `<style id="dsh-sft-font-size">` 注入限定于 `[data-textpreview-body]`、`[data-textpreview-plain]`、`[data-code-preview]`、`.cm-editor`、`pre`、`code` 的 `font-size: var(--dsh-content-font-size, 14px) !important; line-height: 1.6 !important;`，并在停用时移除样式标签
- [X] T004 [P] [US1] 更新 `src/client/sidebar-file-tools/editable-document.tsx` 中 `.dsh-sft-cm-host .cm-editor` 的字体声明为 `font-family: var(--ds-font-family-code); font-size: var(--dsh-content-font-size, 14px); line-height: 1.6;`，并在 `src/client/sidebar-file-tools/index.tsx` 移除 `LazySidebarFileToolsConfigPanel` 与 `plugins.row.config` 注册
- [X] T005 [P] [US1] 同步更新 `tests/sidebar-file-tools-host.test.ts`、`tests/client-sidebar-file-tools.test.ts`、`tests/client-bundle.test.ts` 与 `tests/package-pack.test.ts`（验证无 `/config` 路由、旧 `config.fontSize` 兼容、绑定 `--dsh-content-font-size` 与 21 个按需分包清单）

**Checkpoint**: User Story 1 可独立测试并提交。

---

## Phase 2: User Story 2 - 调整「文件能力增强」行在插件列表中的位置 (Priority: P2)

**Goal**: 将 `sidebar-file-tools` 行调整至有配置页的行（`official-features`）下方、其余无配置页行上方。

**Independent Test**: `cordis.patch.yml` 行序为 `dsh-plugin-practical-tool-bundle` → `official-features` → `sidebar-file-tools` → `preset-lite` → 其余行，且 `tests/metadata.test.ts` 通过。

- [X] T006 [P] [US2] 调整 `cordis.patch.yml` 中 `sidebar-file-tools` 行至 `official-features` 之后、`preset-lite` 之前并更新相关注释
- [X] T007 [P] [US2] 更新 `tests/metadata.test.ts` 中 `cordis.patch.yml` 预期行顺序断言

**Checkpoint**: User Story 2 可独立测试并提交。

---

## Phase 3: User Story 3 - 文件树悬停 `@` 跟随文件名字号且无布局波动 (Priority: P2) [I-001]

**Goal**: 修复文件树悬停 `@` 在默认正文字号及更小字号下的高度波动，保持竖直内边距为 0、字号匹配文件名字号、纵向顶满操作区并加宽水平点击热区。

**Independent Test**: `hover-mention.ts` 与 `tests/client-sidebar-hover-mention.test.ts` 验证无固定 `20px` 高度、竖直内边距 `0`、`font: inherit`、`align-self: stretch` 及扩大后的热区命中边界。

- [X] T008 [US3] 更新 `src/client/sidebar-file-tools/hover-mention.ts`（`I-001`）：`MENTION_STYLE_CSS` 移除固定 `height: 20px`，改为 `padding: 0 8px; min-width: 28px; align-self: stretch; font: inherit; font-weight: 500; line-height: 1;`，并更新 `resolveMentionHitBox` 垂直覆盖 `actionRect.top..bottom`、水平采用 `DEFAULT_AT_WIDTH = 28` 与 `HIT_PADDING_X_PX = 4`
- [X] T009 [US3] 更新 `tests/client-sidebar-hover-mention.test.ts`（`I-001`）：断言 `MENTION_STYLE_CSS` 含 `padding: 0 8px`、`min-width: 28px`、`align-self: stretch`、`font: inherit` 且不含 `height: 20px` 与 `--dsw-font-xxxs-strong-11`，并校验整行高度垂直热区与加宽水平热区边界

**Checkpoint**: User Story 3 可独立测试并提交。

---

## Phase 4: Polish, Docs, Quality Gate & Real-Device Verification

**Goal**: 同步行元数据与开发者文档，通过 `pnpm format && pnpm check`，并在真实 DSH 宿主上端到端验证且保留运行现场。

- [ ] T010 [P] 更新 `rows/sidebar-file-tools/locale/zh.json`、`rows/sidebar-file-tools/locale/en.json`、`docs/how-it-works.md` 与 `CHANGELOG.md`（同步移除字号配置项、21 个分包数量与路由表）
- [ ] T011 运行 `pnpm format && pnpm check` 验证格式、类型、单测、产物契约与打包校验全部通过
- [ ] T012 使用 `real-device-test` 在真实 DSH `0.3.0-rc.2` 宿主上端到端验证插件行顺序、无配置按钮、正文字号联动与 `@` 零高度波动/字号匹配/加宽热区，并保留 GUI 运行现场

---

## Dependencies & Execution Order

- **Phase 1 (`US1`)**: 无前置依赖，内部 `T001`/`T002`/`T004` 可先并行，再完成 `T003` 与 `T005`。
- **Phase 2 (`US2`)**: 独立于 `US1`，`T006` 与 `T007` 可并行。
- **Phase 3 (`US3`)**: 独立于 `US1`/`US2`，`T008` 后接 `T009`。
- **Phase 4 (Polish & Verification)**: 依赖 Phase 1–3 全部完成，`T010` → `T011` → `T012`。
