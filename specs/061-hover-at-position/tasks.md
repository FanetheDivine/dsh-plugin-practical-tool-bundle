---
description: "Task list for 悬停 @ 按钮贴近名称并呈绿色 (061-hover-at-position)"
---

# Tasks: 悬停 @ 按钮贴近名称并呈绿色

**Input**: Design documents from `/specs/061-hover-at-position/`

**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

**Commit Rule**: 每个阶段对应一个独立 commit，并在提交前通过 `pnpm format && pnpm check`。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件，无未完成依赖）
- **[Story]**: 对应规格中的用户故事编号（`[US1]`、`[US2]`）

---

## Phase 1: User Story 1 - @ 按钮紧邻条目名称 (Priority: P1)

**Goal**: 将 @ 按钮移入行主操作元素内部、紧跟名称之后，并保持点击隔离与禁用反馈

**Independent Test**: 在模拟 DOM 中验证按钮追加在主操作元素末尾、行容器末尾无按钮；CSS 使用名称右侧布局且不再最右定位；点击监听在捕获阶段拦截外层操作；重渲染补齐与卸载清理保持通过

- [x] T001 [US1] 在 `src/client/sidebar-file-tools/hover-mention.ts` 查找行容器首个主操作元素（`button` 或 `span`），把 @ 按钮追加到其中名称之后，无法找到时回退到行容器；移除行末外边距，将显示选择器改为行容器 descendant，点击监听改为捕获阶段并同步更新 `DocumentLike` 参数声明
- [x] T002 [US1] 更新 `tests/client-sidebar-hover-mention.test.ts`：覆盖按钮位于主操作元素末尾而非行容器末尾、span 主操作回退、新悬停选择器、点击监听捕获阶段与原有插入/禁用/重渲染/卸载行为

**Checkpoint**: 位置与事件隔离单测通过并提交 Phase 1 commit

---

## Phase 2: User Story 2 - @ 按钮悬停时呈绿色 (Priority: P1)

**Goal**: 仅鼠标移到 @ 按钮自身时使用宿主成功色令牌显示绿色

**Independent Test**: 校验样式只在 `.dsh-sft-mention:hover` 使用 `var(--dsw-alias-state-success-primary)`，行悬停基础色仍为 `--dsw-alias-label-tertiary`，禁用态 hover 同样变绿并保留半透明反馈，既有交互测试通过

- [x] T003 [US2] 在 `src/client/sidebar-file-tools/hover-mention.ts` 将 `.dsh-sft-mention:hover` 文字颜色改为 `var(--dsw-alias-state-success-primary)` 并移除 `:not(:disabled)` 限制
- [x] T004 [US2] 更新 `tests/client-sidebar-hover-mention.test.ts`：断言 @ 自身 hover 使用成功色令牌、行悬停基础色保持次级文字色、禁用态 hover 仍为绿色并保留禁用透明度规则

**Checkpoint**: 绿色悬停单测通过并提交 Phase 2 commit

---

## Phase 3: Polish & Cross-Cutting Concerns

**Goal**: 同步技术文档，完成全量检查与真实 DSH 实机验证，并保留运行现场供用户查看

**Independent Test**: `pnpm format && pnpm check` 通过；真实 DSH 中短/长名称条目 @ 紧跟名称、@ 自身 hover 为绿色、浅深主题清晰、点击只插入引用；保留 GUI 进程、隔离 profile 与截图

- [ ] T005 [P] 更新 `docs/how-it-works.md` 的悬停引用机制与 `docs/known-risks.md` 的宿主行内主操作元素依赖及嵌套按钮点击隔离说明
- [ ] T006 运行 `pnpm format && pnpm check && pnpm build`
- [ ] T007 按 `quickstart.md` 完成真实 DSH 实机验证，保留运行现场、隔离 profile 与结果截图供用户查看

**Checkpoint**: 全量检查与实机验证通过并提交 Phase 3 commit

---

## Dependencies & Execution Order

- Phase 1 无前置依赖。
- Phase 2 依赖 Phase 1 的位置与选择器调整，复用同一模块与单测文件。
- Phase 3 依赖 Phase 2；文档更新可先于检查执行。

## Parallel Example

```bash
# Phase 3 文档与技术检查可并行准备
Task: "更新 docs/how-it-works.md 与 docs/known-risks.md"
Task: "准备实机验证场景与结果截图目录"
```

## Implementation Strategy

先完成 Phase 1 的位置与点击隔离并提交，使 @ 按钮紧跟名称；再完成 Phase 2 的绿色 hover 并提交；最后同步文档、全量检查与实机验证并提交。
