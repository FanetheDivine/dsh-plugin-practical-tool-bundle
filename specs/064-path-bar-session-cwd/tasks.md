# Tasks: 路径栏按会话当前工作目录解析跳转

**Input**: Design documents from `specs/064-path-bar-session-cwd/`
**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

## Phase 1: User Story 1 - 会话切换目录后路径栏仍能打开新 Tab (Priority: P1)

**Goal**: 新增统一会话目录读取模块，优先读取宿主 `workingDirectory` 投影并回退初始 `cwd`，替换路径栏、文件操作桥接、目录浏览与文本引用的目录读取。

**Independent Test**: 运行 `tests/client-sidebar-file-ops.test.ts` 与 `tests/client-sidebar-text-quote.test.ts`，验证投影优先、回退与路径栏提交祖先目录时打开新的目录浏览 Tab。

- [X] T001 [US1] 新增 `src/client/sidebar-file-tools/session-cwd.ts`：导出 `selectSessionDirectory` 与 `readSessionDirectory`，按绑定 `workingDirectory` 投影、列表 `projectionsBySession`、`byId.projectionValues`、初始 `byId.cwd` 顺序返回非空会话目录，id 为空或全部缺失返回 `undefined`
- [X] T002 [US1] 在 `src/client/sidebar-file-tools/index.tsx`、`src/client/sidebar-file-tools/text-quote-jump.ts` 与 `src/client/sidebar-file-tools/dir-browser-tab.tsx` 中改用 `session-cwd.ts` 的读取函数，保持 `FileOpsHostBridge.getSessionCwd` 签名与现有错误处理
- [X] T003 [US1] 在 `tests/client-sidebar-file-ops.test.ts` 补充会话目录读取顺序与路径栏场景单测：初始目录为仓库根、当前工作树目录为投影值时，提交仓库根打开新的 `dsh-sft-dir-browser` Tab，提交工作树目录切回 `files` Tab，`isWorkspaceRootPath` 以投影值为准；在 `tests/client-sidebar-text-quote.test.ts` 补充投影优先验证

---

## Phase 2: Polish & 质量门禁

**Goal**: 同步机制文档与变更记录，通过全套检查。

**Independent Test**: 执行 `pnpm format && pnpm check && pnpm build` 全部通过。

- [ ] T004 [P] 更新 `docs/how-it-works.md` 说明路径栏与文件能力按会话当前 `workingDirectory` 投影解析目录，并在 `CHANGELOG.md` 的 `## Unreleased` 添加修复条目
- [ ] T005 运行 `pnpm format && pnpm check && pnpm build`，修复静态检查、类型检查、单测与产物问题

## Dependencies & Execution Order

- T001 是 T002、T003 的前置。
- T002 完成后 T003 的场景测试可通过。
- T004 与 T003 独立，T005 依赖 T001~T004。

## Implementation Strategy

先实现统一读取模块并替换调用点与测试，提交 Phase 1；再同步文档并运行全量检查，提交 Phase 2。
