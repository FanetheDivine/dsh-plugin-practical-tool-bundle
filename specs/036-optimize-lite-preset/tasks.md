# Tasks: 简洁模式优化、工具 Schema 精简行与官方功能开关重构

**Input**: Design documents from `specs/036-optimize-lite-preset/`
**Prerequisites**: `spec.md` (Approved), `plan.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

## Phase 1: 简洁模式精简（`codex-behavior` + `readLimit: 300`）

**Goal**: 精简 `codex-behavior` 为两段静态英文（含证据闭环与止损收敛），并在 `preset-lite` 的 `tool-fs` 行设置 `readLimit: 300`。

- [x] T001 精简 `src/codex-behavior/prompts.ts` 为 `CONCISE_UPDATES` 与 `EVIDENCE_AND_STOP_LOSS` 两段静态英文，更新 `src/codex-behavior/index.ts` 注册段序（100, 110）
- [x] T002 更新 `cordis.patch.yml` 中 `preset-lite` 的 `tool-fs` 配置加入 `readLimit: 300` 并更新注释
- [x] T003 [P] 更新 `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts` 覆盖精简文案、证据闭环规则、无模型插值与 `readLimit: 300`
- [x] T004 运行 `pnpm format && pnpm check` 验证 Phase 1 并提交本阶段 commit

---

## Phase 2: 新增独立宿主功能行「精简工具 Schema」（`slim-tool-schema`）

**Goal**: 实现独立可开关功能行 `slim-tool-schema`，对所有 native 会话始终移除 `bash`/`pwsh`/`edit`/`write` 的 `sandbox_permissions`/`justification` 参数并精简 `bash`/`pwsh` 顶层描述，跳过 PTC 会话，支持热停用恢复。

- [x] T005 新增 `src/slim-tool-schema/transform.ts`（纯函数：参数裁剪、`bash`/`pwsh` 精简顶层描述）与 `src/slim-tool-schema/index.ts`（`agent/created` + 已有 Agent 作用域影子挂载、PTC 跳过、`tools/change` 防重入同步、卸载清理）
- [x] T006 [P] 新增 `rows/slim-tool-schema/icon.svg`、`rows/slim-tool-schema/locale/zh.json`、`rows/slim-tool-schema/locale/en.json`
- [x] T007 更新 `src/rows.ts`、`src/row-status.ts`、`cordis.patch.yml`、`tsdown.config.ts`、`package.json` 接入 `slim-tool-schema` 行与导出
- [x] T008 新增 `tests/slim-tool-schema.test.ts` 并更新 `tests/row-status.test.ts`、`tests/status-route.test.ts`、`tests/metadata.test.ts`、`tests/package-pack.test.ts`
- [x] T009 运行 `pnpm format && pnpm check` 验证 Phase 2 并提交本阶段 commit

---

## Phase 3: 重构「官方功能开关」（profile 持久化 + 6 项安全宿主行 + 透明面板 UI）

**Goal**: 移除运行期 preset 改写与 `storageDomain`，改为声明式 6 项宿主行清单直写 profile `cordis.patch.yml`（含 `workspace-dependencies` `!!js` 条件行保护），并升级前端配置页展示变更内容、局限范围、受管行状态与已禁用行汇总。

- [x] T010 重写 `src/official-features/catalog.ts`、`src/official-features/loader.ts`、`src/official-features/state.ts`，新增 `src/official-features/patch.ts`（读取 profile 显式禁用项 & 安全清除条件行覆写），重写 `src/official-features/index.ts` 对接 `pluginManager.setPluginEnabled`，删除不再使用的 `src/official-features/apply.ts` 与 `src/official-features/store.ts`
- [x] T011 更新 `src/client/locales.ts`、`src/client/official-features.tsx` 与 `rows/official-features/locale/{zh,en}.json`，为全部 6 项提供清晰的名称、实际变更内容、局限范围（如 `plan`/`present` 明确说明改不了官方预设工具）、每项受管行 id/状态展示以及顶部/底部已禁用行汇总列表
- [x] T012 清理 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml` 中不再使用的 `@deepseek-ai/dsh-storage-domain`、`@deepseek-ai/dsh-storage` 与 `zod` 依赖
- [x] T013 重构并新增 `tests/official-features-*.test.ts`（删除过时的 `apply`/`preset`/`reapply`/`store` 测试）并更新 `tests/client-official-features.test.ts`
- [x] T014 运行 `pnpm format && pnpm check` 验证 Phase 3 并提交本阶段 commit

---

## Phase 4: 文档同步、构建打包与完整真机端到端验收

**Goal**: 同步全部文档与总包元数据，通过 `pnpm full-check`，并在隔离临时 profile 上执行完整的后端与浏览器真机测试，产出真机验收报告并清理临时环境。

- [x] T015 更新 `README.md`（含用户明确要求的两条说明：始终清理沙箱参数的已知风险提示、去除 `bash` 的 `description` 入参字段的预期功能说明）、`locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md`、`AGENTS.md`
- [x] T016 运行 `pnpm format && pnpm full-check` 确认 typecheck、lint、code test、build 与 dist/pack test 全绿
- [x] T017 在隔离临时 profile 上运行完整真机端到端测试（装载 7 行 + `preset-lite`、`codex-behavior` 两段与 `readLimit: 300`、`slim-tool-schema` 在 `lite`/`standard`/`ptc` 的启停与真实工具调用、`official-features` 写 `cordis.patch.yml`/预设健康/重启保持/停用不回滚/条件行保护、Playwright 浏览器验证配置页 UI 与零控制台报错），写入 `specs/036-optimize-lite-preset/real-device-report.md` 并清理临时 profile
- [x] T018 运行最终 `pnpm format && pnpm full-check` 并提交本阶段 commit
