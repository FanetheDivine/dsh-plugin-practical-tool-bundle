---

description: "限定右侧文件树上下文菜单作用域实施任务清单"
---

# Tasks: 限定右侧文件树上下文菜单作用域

**Input**: Design documents from `specs/091-file-ops-menu-scope/`

**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 任务按基础纯函数与来源跟踪、用户故事（US1 与 US2）及文档/门禁/隔离实机验证分阶段组织；每个实施阶段结束后形成独立 commit，包含本阶段产出与对应 `[X]` 勾选。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 不同文件且无未完成前置依赖，可并行执行
- **[Story]**: 对应用户故事 `[US1]`、`[US2]`

---

## Phase 1: Foundational（统一文件树菜单来源跟踪与纯函数匹配）

**Purpose**: 抽取纯函数来源匹配器并将目录行来源跟踪扩展为覆盖文件行、目录行与文件树根目录路径栏的统一捕获阶段跟踪，为 US1 与 US2 提供共享基础。

> **NOTE**: 遵循宪章原则 II，先编写纯 Node 环境边界单测，确认实现前失败，实现后全通。

- [X] T001 在 `tests/client-sidebar-file-ops.test.ts` 中编写 `isFileTreeMenuSourceMatch` 与 `isDirectoryRowMenuSourceMatch` 纯函数边界单测，覆盖 `FileTreeMenuSource.kind`（`file-row`、`directory-row`、`tree-root`、`undefined`）与 `FileTreeMenuSource.pathKey`（同路径匹配、跨类型拒绝、大小写与分隔符规范化、同路径非文件树来源拒绝）
- [X] T002 在 `src/client/sidebar-file-tools/folder-open.ts` 中实现 `FileTreeMenuSource`（`FileTreeMenuSource.kind`、`FileTreeMenuSource.pathKey`）、`resolveFileTreeMenuSource`、`installFileTreeMenuSourceTracking`、`getActiveFileTreeMenuSource`、`isFileTreeMenuSourceMatch` 与 `isDirectoryRowMenuSourceMatch`（保留既有导出兼容），覆盖 `li[data-files-entry="file" | "directory"][data-files-path]` 与 `[data-files-page], [data-dsh-sft-dir-page]` 内 `[data-files-path]:not([data-files-entry])`，排除 `[data-dsh-sft-inline-host]` 与 `[data-dsh-sft-path-edit]`

**Checkpoint**: 纯函数来源匹配单测通过，捕获阶段来源跟踪就绪。

---

## Phase 2: User Story 1 - 非文件树区域右键不显示文件树操作菜单 (Priority: P1) 🎯 MVP

**Goal**: 当 `file` 或 `directory` 上下文菜单的触发来源不在右侧文件树内（如对话区 Markdown 文件链接 `.GRA1Wq_fileMention.GRA1Wq_fileLink`、工具行、交付物、引用芯片或文档预览顶栏 `[data-textpreview-path]`）时，插件菜单贡献返回空动作列表。

**Independent Test**: 注入非文件树来源（`undefined` 或路径/类型不匹配的 `FileTreeMenuSource`）调用 `installFileOpsContextMenu` 注册的 `resolve`，验证 `file` 与 `directory` 均返回 `[]`；在隔离实机 DSH 中右键点击对话区 Markdown 文件链接按钮不出现「新建文件夹」「删除」等操作。

### Tests for User Story 1

- [ ] T003 [US1] 在 `tests/client-sidebar-file-ops.test.ts` 中新增非文件树来源菜单过滤单测：通过 `getMenuSource` 返回 `undefined` 及与目标路径或类型不匹配的 `FileTreeMenuSource`（含同路径但来源非 `file-row` 的情形），验证 `FILE_OPS_FILE_MENU_ID` 与 `FILE_OPS_DIR_MENU_ID` 均返回空数组

### Implementation for User Story 1

- [ ] T004 [US1] 在 `src/client/sidebar-file-tools/context-menu.tsx` 中更新 `installFileOpsContextMenu` 与 `buildActions`，接入 `options.getMenuSource` 与 `isFileTreeMenuSourceMatch` 校验，在非匹配来源时提前返回 `[]` 并按 `isDirectoryRowMenuSourceMatch` 过滤 `open-in-new-tab`

**Checkpoint**: 非文件树来源的 `file` 与 `directory` 上下文菜单贡献均返回空列表，`pnpm run check` 通过。

---

## Phase 3: User Story 2 - 右侧文件树内右键操作菜单保持完整可用 (Priority: P1)

**Goal**: 保证原生文件页与目录浏览 Tab 中的文件行、子文件夹行、根目录路径栏及空白区域转发的右键与菜单键继续按既有规则展示完整文件树操作菜单（含工作区根目录保护与 `open-in-new-tab` 限制）。

**Independent Test**: 注入 `file-row`、`directory-row` 与 `tree-root` 来源验证 `installFileOpsContextMenu` 返回动作清单与既有根目录保护一致；在隔离实机 DSH 原生文件页与目录浏览 Tab 中验证各类树位置右键操作可用。

### Tests for User Story 2

- [ ] T005 [US2] 在 `tests/client-sidebar-file-ops.test.ts` 中更新并补充文件树来源菜单单测：分别以匹配路径的 `tree-root`（工作区根目录与非工作区浏览根目录）、`directory-row` 与 `file-row` 驱动 `installFileOpsContextMenu`，验证工作区根目录仅含 `new-file`/`new-folder`/`paste`、子目录行含 `open-in-new-tab` 与完整管理项、文件行含完整文件项且不含 `open-in-new-tab`

### Implementation for User Story 2

- [ ] T006 [US2] 在 `src/client/sidebar-file-tools/folder-open.ts` 与 `src/client/sidebar-file-tools/context-menu.tsx` 中核对并收口 `tree-root`（含 `file-shortcuts.ts` 空白区域向 `PathLabel[data-files-path]` 转发及 `data-dsh-sft-dir-root` 路径读取）、`directory-row` 与 `file-row` 的激活态刷新与卸载清理逻辑

**Checkpoint**: 右侧文件树内全部入口菜单行为与既有规格完全一致，`pnpm run check` 全绿。

---

## Phase 4: 文档同步、全量门禁与隔离实机验证

**Purpose**: 同步归属文档与变更日志，执行全量构建门禁并在四重隔离 DSH 宿主上完成端到端实机回归。

- [ ] T007 [P] 更新 `docs/how-it-works.md` 的「侧栏能力增强」小节，补充 `file` 与 `directory` 右键菜单统一基于捕获阶段文件树 DOM 来源限定作用域的机制说明
- [ ] T008 [P] 更新 `docs/known-risks.md` 的「右侧文件栏增强」小节，补充 `file`/`directory` 菜单作用域对宿主 `li[data-files-entry][data-files-path]`、`[data-files-page]` 与 `[data-files-path]:not([data-files-entry])` 约定的依赖说明
- [ ] T009 [P] 在 `CHANGELOG.md` 新增本次修复右侧文件树上下文菜单作用域的条目
- [ ] T010 运行 `pnpm format && pnpm run full-check` 验证类型检查、lint、源码单测、构建与产物测试全部通过（退出码 0），并按宪章原则 II 与原则 V 复核代码与文档
- [ ] T011 按 `.dsh/skills/real-device-test/SKILL.md` 与 `specs/091-file-ops-menu-scope/quickstart.md` 在四重隔离同版本 DSH（`0.3.0-rc.2`）上验证：对话区 Markdown 文件链接（`.GRA1Wq_fileMention.GRA1Wq_fileLink`）右键不出现文件树操作项、文档预览顶栏路径标签不出现文件树操作项、原生文件页与目录浏览 Tab 内文件行/子文件夹行/空白区域右键菜单正常可用、停用功能行恢复且控制台零报错，清理隔离临时目录并记录结果

---

## Dependencies & Execution Order

- **Phase 1**: T001（单测先编写并确认失败）→ T002（实现 `folder-open.ts` 来源识别与纯函数）。
- **Phase 2 (US1)**: 依赖 Phase 1；T003 → T004。
- **Phase 3 (US2)**: 依赖 Phase 2；T005 → T006（T005 可与 T003 同步完善后随 T004/T006 验证）。
- **Phase 4**: T007–T009 可并行执行；T010 依赖全部代码与文档任务完成；T011 依赖 T010 生成最新 `dist/`。

## Parallel Example

```text
# Phase 4 文档并行同步：
T007 docs/how-it-works.md
T008 docs/known-risks.md
T009 CHANGELOG.md
```

## Implementation Strategy

1. **Commit 1（Phase 1 + Phase 2 + Phase 3 代码与单测）**: 按阶段先测后写完成 T001–T006（或按阶段分步提交），确保 `pnpm run check` 全绿。
2. **Commit 2（Phase 4 文档同步）**: 完成 T007–T009 与对应 `[X]` 勾选后提交。
3. **Commit 3（Phase 4 门禁与实机验收记录）**: 完成 T010–T011、全量门禁与隔离实机测试后提交。
