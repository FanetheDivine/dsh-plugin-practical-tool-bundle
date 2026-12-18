---

description: "Tasks for fixing hover @ position regression, editable-document observer lifecycle, and outdated docs"
---

# Tasks: 修复悬停 `@` 位置回归与优化页面监听机制

**Input**: Design documents from `specs/067-hover-mention-and-observers/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事划分阶段，每个阶段对应一个独立 commit 并可单独验证。

## Phase 1: Setup & Baseline

**Purpose**: 确认当前分支测试基线并校验环境就绪。

- [X] T001 运行现有悬停与文件栏单元测试确认基线 in `tests/client-sidebar-hover-mention.test.ts` and `tests/client-sidebar-file-tools.test.ts`

---

## Phase 2: User Story 1 - 悬停 `@` 位于条目名称附近右侧 (Priority: P1) 🎯 MVP

**Goal**: 将文件树悬停 `@` 伪元素移至条目主操作元素 `:is(button, span):first-child::after` 紧邻名称右侧，保持 0 额外 DOM 节点与 0 `MutationObserver`，支持长文件名截断与含 `.accessory` 内容行，通过轻量指针委托实现仅悬停 `@` 自身变绿与精确点击拦截。

**Independent Test**: 运行 `tests/client-sidebar-hover-mention.test.ts` 验证 CSS 选择器与伪元素规则、`MentionRect` 坐标热区拦截、名称/图标/空白区点击放行、`data-dsh-sft-mention-hover` 悬停变绿状态切换及卸载清理。

- [X] T002 [US1] 重构 `MENTION_STYLE_CSS`（挂载于 `li[data-files-entry="file"|"directory"][data-files-path] > div:not([data-dsh-sft-inline-host]):hover > :is(button, span):first-child::after` 并配置 `flex: 0 0 auto` 与 `[data-dsh-sft-mention-hover="true"]::after` 成功色）并实现热区几何计算与 `pointermove`/`pointerout`/`click` 委托 in `src/client/sidebar-file-tools/hover-mention.ts`
- [X] T003 [US1] 更新并扩展悬停 `@` 单元测试，覆盖主操作元素伪元素样式、名称截断与含 `.accessory` 内容行、坐标命中拦截、名称/空白区点击放行、悬停变绿属性流转与卸载清理 in `tests/client-sidebar-hover-mention.test.ts`

**Checkpoint**: 悬停 `@` 位置、颜色与点击隔离逻辑独立完成并通过单测。

---

## Phase 3: User Story 2 - 右侧栏容器缺失与重建时的文档菜单同步可靠性 (Priority: P2)

**Goal**: 消除 `editable-document.tsx` 在初始缺少 `[data-rightbar-col]` 时对 `document.body` 的 `subtree: true` 全局深层监听，并支持 `[data-rightbar-col]` 延迟首次挂载及销毁重建后的自动重新绑定与旧观察器释放。

**Independent Test**: 运行 `tests/client-sidebar-file-tools.test.ts` 验证初始无 `[data-rightbar-col]` 时 0 `document.body` `subtree: true` 监听、延迟挂载与容器销毁重建后自动绑定新容器并同步 `syncViewerMenus`，以及卸载清理完整释放。

- [X] T004 [US2] 重构 `installViewerMenuCoordinator` 观察器管理：合并浅层 `body` 与根容器等待监听（`subtree: false`）、新增对 `[data-rightbar-col]` 父容器的浅层 `frameObserver` 感知卸载重建、在交互与节点断连时自愈重绑并完整释放旧观察器 in `src/client/sidebar-file-tools/editable-document.tsx`
- [X] T005 [US2] 更新并扩展右侧栏观察器生命周期测试，覆盖初始缺失延迟挂载（0 `body` `subtree: true`）、`[data-rightbar-col]` 销毁重建自动重绑与旧观察器断开、门户浅层同步与清理释放 in `tests/client-sidebar-file-tools.test.ts`

**Checkpoint**: 右侧栏协调器生命周期重构完成并通过单测。

---

## Phase 4: User Story 3 - 技术文档与实际实现保持同步 (Priority: P3)

**Goal**: 清理 `docs/how-it-works.md` 中的过时机制描述，并同步更新 `docs/known-risks.md` 中悬停 `@` 宿主结构与右侧栏观察器范围说明，使文档与代码实现完全一致。

**Independent Test**: 核对 `docs/how-it-works.md`「文件能力增强」一节与 `docs/known-risks.md`「右侧文件栏增强」一节，确认无隐藏目录透明度、`MutationObserver` 按钮注入或 `.accessory::after` 等过时表述。

- [ ] T006 [P] [US3] 更新 `docs/how-it-works.md`「文件能力增强」一节中隐藏项默认开启与悬停引用的实现机制描述 in `docs/how-it-works.md`
- [ ] T007 [P] [US3] 同步更新 `docs/known-risks.md`「右侧文件栏增强」一节中的观察器收敛范围与悬停 `@` 主操作按钮伪元素约定 in `docs/known-risks.md`

**Checkpoint**: 技术文档与当前代码实现完全对齐。

---

## Phase 5: Polish & Real-Device Verification

**Purpose**: 更新变更日志、完成全量代码格式化与质量门禁检查，并在真实 DSH 宿主上完成端到端实机验证。

- [ ] T008 补充功能分支变更条目 in `CHANGELOG.md`
- [ ] T009 运行全量格式化与质量检查 `pnpm format && pnpm check` 并修复任何告警
- [ ] T010 使用 `real-device-test` 在真实 DSH 宿主验证文件树短名/长名截断/文件夹/附加区悬停 `@` 位置、自身悬停绿色、点击引用不打开/折叠及右侧栏开关重建后文档视图同步正常

---

## Dependencies & Execution Order

- **Phase 1** (`T001`) → 确认基线。
- **Phase 2 (`US1`)** (`T002` → `T003`) 与 **Phase 3 (`US2`)** (`T004` → `T005`) 彼此文件独立，可顺序或并行推进。
- **Phase 4 (`US3`)** (`T006`, `T007`) 依赖 `US1`/`US2` 方案定稿（已定稿，可并行编辑两份文档）。
- **Phase 5** (`T008` → `T009` → `T010`) 在全部实现与文档完成后执行。
