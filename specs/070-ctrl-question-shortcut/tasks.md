---

description: "Tasks for making editor comment shortcuts work on DSH desktop without opening the host shortcut dialog"
---

# Tasks: 编辑态注释快捷键在桌面端生效

**Input**: Design documents from `specs/070-ctrl-question-shortcut/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事划分阶段，每个阶段对应一个独立 commit 并可单独验证。

## Phase 1: Setup & Baseline

**Purpose**: 安装当前 worktree 依赖并确认测试基线。

- [X] T001 运行 `pnpm install` 与 `pnpm check` 确认当前分支基线通过

---

## Phase 2: User Story 1 - 在桌面端编辑器内使用注释快捷键 (Priority: P1) 🎯 MVP

**Goal**: 在插件代码编辑器内容区接管宿主 `shortcuts.open` 命令并转交注释切换，使 `Ctrl/Cmd+/`、`Ctrl/Cmd+?`、`Ctrl/Cmd+Shift+/` 不再弹出宿主「快捷键」弹窗；焦点在编辑器外时保持宿主默认。

**Independent Test**: 运行 `tests/client-editor-shortcut-host.test.ts` 验证编辑器内容区目标注册/注销、宿主命令包装在编辑器内返回 `handled` 并执行切换、在编辑器外委派原 `resolve`、绑定不匹配时不包装。

- [X] T002 [US1] 新增 `src/client/sidebar-file-tools/editor-shortcut-bridge.ts`，用 `WeakMap<Element, () => boolean>` 维护 `.cm-content` 到注释切换回调的注册、注销与目标查找
- [X] T003 [US1] 新增 `src/client/sidebar-file-tools/host-shortcut-bridge.ts`，订阅宿主 `ctx.shortcuts.catalog`，在 `shortcuts.open` 有效绑定为 `Slash` 加主修饰键或主修饰键加 Shift 时包装 `resolve`，编辑器内容区返回 `handled` 并在 `run()` 执行切换，其余情况委派原 `resolve`，停用/绑定变化/命令替换时还原原函数
- [X] T004 [US1] 在 `src/client/sidebar-file-tools/editor-engine.ts` 构造时注册 `view.contentDOM` 的注释切换回调并在 `destroy()` 注销；在 `src/client/sidebar-file-tools/index.tsx` 通过 `ctx.inject(['shortcuts'], ...)` 安装宿主桥接；在 `src/client/sidebar-file-tools/shared-entry.ts` 导出桥接模块并加入 `tsdown.config.ts` 的 `SFT_SHARED_ALIASES`
- [X] T005 [US1] 新增 `tests/client-editor-shortcut-host.test.ts`，覆盖桥接注册/注销、内容区目标命中、宿主命令包装与 `run()` 切换、编辑区外委派原命令、非注释绑定不包装及缺失内部接口时安全降级

**Checkpoint**: 编辑器内注释快捷键在宿主分发层可被接管，编辑区外保持宿主行为。

---

## Phase 3: User Story 2 - 只读与无注释语法文件保持静默 (Priority: P2)

**Goal**: 只读 Diff 面板、无注释语法文件与输入框边界行为符合规格，编辑器内容区静默消费且不修改内容，查找输入框与宿主输入框不被误拦截。

**Independent Test**: 运行 `tests/client-editor-shortcut-host.test.ts` 中只读回调返回 `false` 仍消费按键、`.cm-search` 输入框目标不命中注册表并委派原命令、点击其他输入框目标保持宿主默认的用例。

- [X] T006 [US2] 在 `tests/client-editor-shortcut-host.test.ts` 补充只读/无注释回调返回 `false` 仍返回 `handled` 且不弹宿主弹窗、编辑器查找输入框与外部输入框目标不被编辑器桥接接管的测试

**Checkpoint**: 边界目标与只读场景验证完成。

---

## Phase 4: User Story 3 - 停用插件后恢复宿主默认行为 (Priority: P2)

**Goal**: 停用插件、卸载或宿主重载快捷键命令后，宿主快捷键行为恢复且无残留包装。

**Independent Test**: 运行 `tests/client-editor-shortcut-host.test.ts` 中清理后恢复原 `resolve`、宿主重注册新命令对象后重新包装、卸载后不再拦截的用例。

- [X] T007 [US3] 在 `tests/client-editor-shortcut-host.test.ts` 补充停用清理恢复原 `resolve`、宿主重注册或替换命令对象后重新包装、插件卸载后编辑器外与原行为一致，以及长按重复事件不重复调用 `run()` 的验证

**Checkpoint**: 生命周期与清理路径验证完成。

---

## Phase 5: User Story 4 - 本地单功能插件接入当前 desktop profile (Priority: P1)

**Goal**: 在本地生成仅包含根行与「右侧文件栏增强」行的测试插件，并链接安装到当前 desktop profile，供用户实际测试。

**Independent Test**: 检查本地测试插件 `cordis.patch.yml` 仅含根行与 `sidebar-file-tools` 行；检查当前 desktop profile 依赖指向本地插件且 `sidebar-file-tools` 未被禁用；运行桌面端可见文件能力增强功能。

- [X] T008 [US4] 将构建产物复制到本地测试插件目录 `<local-plugin-dir>` 并写入仅含根行与 `sidebar-file-tools` 行的 `cordis.patch.yml`。
- [X] T009 [US4] 运行 `dsh plugin --profile desktop add <local-plugin-dir>` 链接安装本地测试插件，并在当前 desktop profile 的 `cordis.patch.yml` 中移除 `sidebar-file-tools` 的 `disabled: true` 覆盖、保留 `fontSize: 16` 配置。

**Checkpoint**: 本地单功能测试插件已接入当前 desktop profile，等待用户实机测试。

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 同步技术文档与变更日志并执行最终质量门禁。

- [ ] T010 [P] 更新 `docs/how-it-works.md`「文件能力增强」注释切换说明，补充桌面端宿主快捷键优先分发时的编辑器接管与只读静默行为
- [ ] T011 [P] 更新 `docs/known-risks.md`「右侧文件栏增强」部分，记录对宿主 `ctx.shortcuts` 服务、`shortcuts.open` 命令与 `catalog` 绑定的内部接口依赖及降级行为
- [ ] T012 在 `CHANGELOG.md` 的 `## Unreleased` 下新增本次桌面端注释快捷键修复条目
- [ ] T013 运行 `pnpm format && pnpm check && pnpm build` 完成质量门禁并修复任何问题

---

## Dependencies & Execution Order

- **Phase 1** (`T001`) 完成后进入实现。
- **Phase 2 (`US1`)** 是基础实现，`T002` 与 `T003` 可并行，随后完成 `T004` 与 `T005`。
- **Phase 3 (`US2`)** 与 **Phase 4 (`US3`)** 依赖 Phase 2 实现，只补充边界与生命周期测试。
- **Phase 5 (`US4`)** 依赖 Phase 2 代码完成与构建产物存在（`T013` 中构建可提前执行）。
- **Phase 6** 在实现与测试完成后收尾，`T010` 与 `T011` 可并行。
- 每个 Phase 完成核对后形成独立 commit 并勾选对应任务。

---

## Phase 7: Convergence

**Goal**: 关闭 `issues.md` 中记录的 `I-001` 实现缺口，使编辑器桥接在缺失正文元素时安全降级并通过全部现有测试。

- [X] T014 在 `src/client/sidebar-file-tools/editor-shortcut-bridge.ts` 的 `registerEditorCommentToggle` 中接受缺失或非对象正文元素并安全返回空注销函数，补充相应单测并验证 `tests/client-language-loader.test.ts` 通过 (I-001)

---

## Phase 8: Convergence

**Goal**: 关闭 `issues.md` 中记录的 `I-002` 安装方式文档偏差，使快速验证与调研文档反映当前 desktop profile 的实际链接安装方式。

- [ ] T015 更新 `specs/070-ctrl-question-shortcut/quickstart.md` 与 `specs/070-ctrl-question-shortcut/research.md`，说明 Desktop profile 由 Electron 独占管理需使用 DSH Desktop 自带 pnpm 在 profile 目录链接安装本地测试插件 (I-002)
