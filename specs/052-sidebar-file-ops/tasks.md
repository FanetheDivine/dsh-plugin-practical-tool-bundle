---
description: "Task list for 右侧文件栏文件操作与路径跳转"
---

# Tasks: 右侧文件栏文件操作与路径跳转

**Input**: Design documents from `/specs/052-sidebar-file-ops/`

**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `data-model.md`, `contracts/sidebar-file-ops-http.md`, `quickstart.md`

**Organization**: 按阶段与用户故事拆分；每个阶段对应一个独立 commit，每个 `[P]` 任务可并行执行。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件，无未完成依赖）
- **[Story]**: 归属用户故事（`US1`–`US5`）

---

## Phase 1: Setup（路由常量与多语言词典）

**Purpose**: 声明前后端共享的 `/ops/*` 路由常量与中英文文案键，为后续全部用户故事提供契约基础。

- [X] T001 在 `src/rows.ts` 新增 `/api/dsh-practical-tools/sidebar-file-tools/ops` 路由前缀与子路径常量（`rename`、`create`、`delete`、`resolve`、`list`、`clipboard`、`paste`）
- [X] T002 [P] 在 `src/client/locales.ts` 补齐文件操作相关中英文词典（右键菜单项、行内输入占位、删除危险确认弹窗、路径栏提示、剪贴板反馈与错误消息）

**Checkpoint**: 共享路由常量与双语词典就绪，`pnpm run typecheck` 通过。

---

## Phase 2: Foundational（宿主文件操作引擎与前端同步底座）

**Purpose**: 实现全部文件操作宿主服务与路由、本机剪贴板桥接、前端 HTTP 客户端、草稿前缀迁移与 Tab 联动引擎，并配齐宿主侧真实文件系统单测。

- [X] T003 [P] 在 `src/sidebar-file-tools/os-clipboard.ts` 实现零第三方依赖的跨平台系统剪贴板文件路径读取器（`win32` PowerShell `GetFileDropList()`、`darwin` `osascript`、`linux` `wl-paste`/`xclip`，3 秒超时，失败返回空列表）
- [X] T004 [P] 在 `src/sidebar-file-tools/file-ops.ts` 实现宿主文件操作服务：工作区根目录保护（`dev+ino` 与路径双校验）、`lstat` 软链接安全重命名与删除、大小写不敏感两步重命名及 Windows `EPERM`/`EBUSY` 重试、多级 `/xx/xx` 原子新建（`open(..., 'wx')` 与段名合法性校验）、三类格式路径解析（相对路径/绝对路径/Windows `/c/xx`）、任意目录列表（上限 2000 条）、防循环粘贴与同名自动生成副本（`name copy.ext` / `dir copy`）及原子临时文件写入
- [X] T005 在 `src/sidebar-file-tools/index.ts` 注册 `/ops/rename`、`/ops/create`、`/ops/delete`、`/ops/resolve`、`/ops/list`、`/ops/clipboard`、`/ops/paste` 七条路由并随功能行启停装卸
- [X] T006 [P] 在 `src/client/sidebar-file-tools/file-ops-api.ts` 实现前端 `/ops/*` 请求客户端、统一错误码到中文/英文提示映射与树刷新事件通道（含原生 `[data-files-reload]` 兜底触发）
- [X] T007 [P] 在 `src/client/sidebar-file-tools/draft-store.ts` 扩展 `migratePathPrefix` 与 `buildFileResourceAddress` / `resolveAddressAbsolutePath`，原子迁移重命名或移动后的草稿与 Diff 记录并保留全部未保存内容与版本信息
- [X] T008 在 `src/client/sidebar-file-tools/tab-sync.ts` 实现重命名/剪切移动后的 `sidebarRight.openResourceIn(..., { replaceTab })` 原地迁移与删除后的关联 Tab 关闭联动（干净 Tab 直接关闭，脏 Tab 走 `installCloseGuard` 确认）
- [X] T009 在 `tests/sidebar-file-ops-host.test.ts` 编写宿主文件操作全量真实文件系统测试（重命名/大小写重命名/软链接/根目录保护、多级 `/xx/xx` 新建/防覆盖/非法名拦截、三类路径解析含 win32 与 posix、删除与软链接保护、目录列表、复制/剪切/同名副本/循环拦截/上传降级及模拟 `ctx` 路由测试）

**Checkpoint**: 宿主文件操作接口与单测全部通过，前端同步底座就绪。

---

## Phase 3: User Story 1 - 文件与文件夹重命名 (Priority: P1) 🎯 MVP

**Goal**: 支持在右侧文件树非根目录条目上通过右键菜单进入行内重命名，复用 DSH 原生 `Input` 与右键菜单体系，提交后即时刷新树并迁移已打开 Tab 及未保存草稿。

**Independent Test**: 右键文件/文件夹选择「重命名」，验证行内输入、Enter 提交、Escape 取消、同名冲突提示、根目录隐藏该项以及已打开未保存草稿 Tab 无缝迁移。

- [X] T010 [P] [US1] 在 `src/client/sidebar-file-tools/inline-tree-input.tsx` 实现复用 `@deepseek-ai/dsh-client-ui-primitives` `Input` 的行内重命名编辑器（Portal 挂载于目标 `li[data-files-path]` 标签槽位，文件默认选中主干名、目录与点文件全选，兼容中文 IME，Enter 提交、Escape 取消、失焦按需提交）
- [X] T011 [US1] 在 `src/client/sidebar-file-tools/context-menu.tsx` 建立 `ctx.contextMenus.register`（`file` 与 `directory` 目标）与 `contextMenu.icon` 图标注册模块，接入「重命名」菜单项（根目录隐藏，完成后调用 `syncRenamedPath` 与 `ctx.contextMenus.notify`）
- [X] T012 [US1] 在 `src/client/sidebar-file-tools/index.tsx` 挂载文件操作上下文菜单、行内编辑宿主与统一样式清理，确保功能行停用时完整卸载
- [X] T013 [US1] 在 `tests/client-sidebar-file-ops.test.ts` 补充 US1 测试（右键菜单根目录过滤、草稿前缀迁移、重命名后 Tab `replaceTab` 联动与行内重命名交互）

**Checkpoint**: US1 重命名与草稿迁移闭环独立可用并通过测试。

---

## Phase 4: User Story 2 - 新建单级与多级文件及文件夹 (Priority: P1)

**Goal**: 通过目录行（含根目录路径栏）与文件行（作用于其父目录）右键菜单触发行内新建文件/文件夹，支持单级与 `/xx/xx` 多级路径自动补齐中间目录，新建完成后不自动打开也不切换焦点。

**Independent Test**: 在根目录、子目录与文件行右键新建单级与 `/a/b/c.ts` 多级文件/文件夹，验证自动展开父目录、补齐中间目录、不自动打开文件及冲突/非法名报错。

- [X] T014 [US2] 在 `src/client/sidebar-file-tools/inline-tree-input.tsx` 扩展行内新建模式（复用 `Input`、`FileTypeIcon` 与 `IconFolderCloseRegular`，目标目录未展开时自动展开并在子列表顶部插入临时输入行，提交调用 `/ops/create` 后刷新树且不自动打开文件）
- [X] T015 [US2] 在 `src/client/sidebar-file-tools/context-menu.tsx` 为 `directory` 与 `file` 目标注册「新建文件」与「新建文件夹」菜单项（文件行自动取父目录，根目录路径栏同样可用）
- [X] T016 [US2] 在 `tests/client-sidebar-file-ops.test.ts` 补充 US2 测试（文件行取父目录、`/xx/xx` 多级新建提交参数、新建完成后不调用 `openResourceIn`）

**Checkpoint**: US2 单级与多级新建闭环独立可用并通过测试。

---

## Phase 5: User Story 3 - 编辑上方路径栏并跳转打开 (Priority: P1)

**Goal**: 使文件浏览页与文档预览页的上方路径栏均支持点击编辑、Enter 提交与 Escape/失焦恢复；支持相对路径、绝对路径与 `/c/xx` 格式；文件直开，任意有效目录（含工作区外）切换至复用 DSH 原生 `sidebar.files.tree` 的目录浏览视图，且可随时切回原工作区。

**Independent Test**: 在文件页与预览页点击顶部路径栏输入三类格式的文件与目录路径，验证文件打开、外部目录浏览、切回原工作区、不存在路径报错与 Escape 恢复。

- [X] T017 [P] [US3] 在 `src/client/sidebar-file-tools/dir-browser-tab.tsx` 实现轻量扩展 Tab（`dsh-sft-dir-browser`），顶栏复用 DSH `PathLabel`（带 `data-files-path` 与 `directory` 右键触发）、`Tooltip` 与 `IconRefreshOutlineRegular` 刷新按钮，主体通过 `renderFactorySlot('sidebar.files.tree', ...)` 复用 DSH 原生 `FileTree`，接入 `/ops/list` 与刷新事件通道
- [X] T018 [P] [US3] 在 `src/client/sidebar-file-tools/path-bar-edit.tsx` 实现 `[data-files-path]` 与 `[data-textpreview-path]` 点击切换为 DSH `Input` 的就地编辑控制器：Enter 调用 `/ops/resolve`，文件直接 `openResourceIn`（预览页原地替换，文件页打开新 Tab），目录等于 `cwd` 切回原生 `files` Tab，其余有效目录切换/打开 `dsh-sft-dir-browser` Tab；Escape/失焦立即恢复原 `PathLabel`
- [X] T019 [US3] 在 `src/client/sidebar-file-tools/index.tsx` 注册 `dsh-sft-dir-browser` 扩展 Tab（`sidebarRightTabs` + `sidebar.right.pane.tab` + `sidebar.right.tab.title`）与 `installPathBarEdit` 控制器
- [X] T020 [US3] 在 `tests/client-sidebar-file-ops.test.ts` 补充 US3 测试（点击 `[data-files-path]`/`[data-textpreview-path]` 进入编辑、Escape 恢复、文件/外部目录/回切 `cwd` 路由分支与错误提示）

**Checkpoint**: US3 路径栏编辑与任意目录原生树浏览独立可用并通过测试。

---

## Phase 6: User Story 4 - 确认删除文件与文件夹 (Priority: P1)

**Goal**: 在非根目录文件与文件夹右键菜单中提供「删除」，复用 DSH `Modal`（`tone="warning"`）与 `Button` 展示永久删除确认框，确认后删除并联动关闭关联 Tab（保留未保存草稿保护）。

**Independent Test**: 触发删除弹出原生警告模态框，验证取消无变更、确认后删除磁盘条目、软链接保留目标、根目录禁用删除及关联脏 Tab 关闭确认。

- [X] T021 [P] [US4] 在 `src/client/sidebar-file-tools/delete-confirm.tsx` 实现复用 `@deepseek-ai/dsh-client-ui-primitives` `Modal`（`tone="warning"`）与 `Button` 的永久删除危险确认弹窗控制器，支持取消、确认加载态与失败回显
- [X] T022 [US4] 在 `src/client/sidebar-file-tools/context-menu.tsx` 与 `src/client/sidebar-file-tools/index.tsx` 接入「删除」菜单项（`danger: true`，根目录隐藏）及删除后 `syncDeletedPath` + 树刷新
- [X] T023 [US4] 在 `tests/client-sidebar-file-ops.test.ts` 补充 US4 测试（确认框取消不发请求、确认后调用 `/ops/delete` 并关闭干净 Tab、脏 Tab 触发关闭保护、根目录不展示删除）

**Checkpoint**: US4 危险确认删除与草稿保护独立可用并通过测试。

---

## Phase 7: User Story 5 - 复制、剪切与粘贴及文件树快捷键 (Priority: P1)

**Goal**: 在右键菜单与聚焦文件树快捷键中提供「复制」(`Ctrl/Cmd+C`)、「剪切」(`Ctrl/Cmd+X`)、「粘贴」(`Ctrl/Cmd+V`)、`F2` 重命名与 `Delete` 删除；同时支持应用内复制/剪切与系统剪贴板文件/文件夹，通过 `osSnapshot` 自动仲裁来源，同名自动生成副本，剪切移动同步迁移 Tab 与草稿。

**Independent Test**: 测试应用内复制粘贴（含同目录副本重命名）、剪切移动含草稿文件夹、系统剪贴板多文件/文件夹粘贴、远程浏览器 `paste` 事件降级、循环粘贴拦截，以及编辑态不误触快捷键。

- [X] T024 [P] [US5] 在 `src/client/sidebar-file-tools/file-clipboard.ts` 实现模块级文件剪贴板状态管理：记录应用内 `copy`/`cut` 路径与异步抓取的 `osSnapshot`，在执行粘贴时自动仲裁使用系统剪贴板、应用内剪贴板或浏览器上传降级，剪切成功后清空状态
- [X] T025 [US5] 在 `src/client/sidebar-file-tools/context-menu.tsx` 注册「复制」、「剪切」（根目录隐藏）与「粘贴」（文件行自动落到父目录）菜单项，剪切粘贴成功后调用 `syncRenamedPath` 迁移关联 Tab 与草稿
- [X] T026 [US5] 在 `src/client/sidebar-file-tools/file-shortcuts.ts` 实现聚焦文件树（`[data-files-body]`）时的键盘快捷键控制器（`F2`、`Delete`、`Ctrl/Cmd+C`、`Ctrl/Cmd+X`、`Ctrl/Cmd+V`）与 `paste` 事件处理，严格忽略 `<input>`/`<textarea>`/`[contenteditable]`/`.cm-editor` 内按键
- [X] T027 [US5] 在 `src/client/sidebar-file-tools/index.tsx` 挂载 `installFileShortcuts` 并在停用/卸载时清空 `fileClipboard` 与全部监听
- [X] T028 [US5] 在 `tests/client-sidebar-file-ops.test.ts` 补充 US5 测试（`osSnapshot` 来源仲裁、剪切后清空剪贴板与 Tab 迁移、文件行粘贴取父目录、快捷键焦点门禁与停用零残留）

**Checkpoint**: 全部 5 项用户故事及快捷键闭环完整实现并通过测试。

---

## Phase 8: Polish、文档同步、全量校验与实机测试

**Purpose**: 同步归属文档与行元数据、通过全部静态/单测/打包质量门禁，并在真实 DSH 宿主上端到端实测全部 5 项能力并保留现场供人工验收。

- [X] T029 [P] 更新 `rows/sidebar-file-tools/locale/zh.json` 与 `rows/sidebar-file-tools/locale/en.json` 以及 `README.md` 中的「右侧文件栏增强」用户可见能力说明
- [X] T030 [P] 更新 `docs/how-it-works.md`（补充 `/ops/*` 七条路由与前端复用 DSH 原生菜单/文件树机制）与 `docs/known-risks.md`（补充任意目录浏览权限边界与系统剪贴板读取限制）
- [X] T031 执行 `pnpm format && pnpm check && pnpm build`，确认格式、TypeScript、Biome、`test:code` 与 `test:dist` 全部 0 错误通过
- [X] T032 核验全部跟踪文件无本机绝对路径（宪章原则 V）且全部单测覆盖真实行为
- [X] T033 使用 `real-device-test` 流程搭建真实 DSH 宿主实机环境并运行端到端验证（重命名与草稿迁移、单级与 `/xx/xx` 多级新建、三类格式路径栏编辑与外部目录浏览、危险确认删除、复制/剪切/粘贴与中英文切换、控制台 0 error）
- [X] T034 保留已运行的实机 DSH GUI 实例与测试工作区现场，向用户报告访问 URL、验证结果与人工测试入口

---

## Phase 9: 对齐 `main` 新版 Spec 流程与宪章 2.5.0（I-002）

**Purpose**: 合并 `main`（含 `057-sync-template-spec`）后，清理旧流程残留文件并统一前端错误与交互主题令牌至宿主标准 `--dsw-alias-*` 令牌。

- [X] T035 [I-002] 删除旧流程未跟踪残留 `.specify/feature.json`，验证 `git ls-files .specify` 恰好为 13 个文件且 `.specify/scripts/check-spec-number.sh --json` 通过
- [X] T036 [I-002] 将 `delete-confirm.tsx`、`inline-tree-input.tsx`、`dir-browser-tab.tsx` 与 `path-bar-edit.tsx` 的主题变量统一对齐宿主标准 `--dsw-alias-*` 令牌（遵循宪章原则 VI）
- [X] T037 [I-002] 运行 `pnpm format && pnpm check && pnpm build` 确认全量门禁通过，并在 `issues.md` 将 `I-002` 更新为 `Resolved`

---

## Phase 10: 实机验收缺陷与交互体验修复（I-003 至 I-009）

**Purpose**: 逐项修复用户实机测试反馈的 7 项缺陷与体验问题，补齐单元测试并在运行中的真实 DSH 宿主上复测截图验证。

- [X] T038 [I-003] [I-004] [I-005] [I-008] 修复 `src/client/sidebar-file-tools/path-bar-edit.tsx`：选择器与点击拦截严格限定顶部路径栏 `[data-files-path]:not([data-files-entry])` 与 `[data-textpreview-path]`（根除点击树行变 `名称+@` 输入框与展开文件夹整块 hover 叠色）；为顶栏路径 hover 增加内边距与负边距对齐；令顶栏编辑 `Input` 外层撑满整栏宽度并采用 `12px` 紧凑低侵入外观
- [X] T039 [I-009] 更新 `src/client/sidebar-file-tools/path-bar-edit.tsx` 跳转逻辑：从「文件」Tab 或目录浏览 Tab 顶部路径栏跳转到其他有效目录或文件时打开新 Tab（保留原「文件」Tab 不被替换），目标为 `cwd` 时切换至原生 `files` Tab
- [X] T040 [I-006] 利用文件树下方空白区域：在 `src/client/sidebar-file-tools/file-shortcuts.ts`（或专用控制器）及 `dir-browser-tab.tsx` 中，支持右键 `[data-files-body]` 空白处转发至当前根目录触发原生右键菜单、左键点击空白处聚焦 `[data-files-body]` 并支持按 `Ctrl/Cmd+V` 粘贴到根目录
- [X] T041 [I-007] 重构 `src/client/sidebar-file-tools/inline-tree-input.tsx` 行内新建体验至与 VS Code 一致：定位可见文件树与目标目录行、折叠目录点击展开并通过 `MutationObserver` 等待子列表、空目录或空根目录创建临时子列表挂载行内编辑条目、防止右键菜单关闭焦点回收误取消，不再对可见树退化为弹窗；统一行内 `Input` 全宽紧凑样式
- [X] T042 [I-003]–[I-009] 在 `tests/client-sidebar-file-ops.test.ts` 补齐 7 项修复的回归单测（点击文件树行不触发路径编辑、顶栏目录跳转不传 `replaceTab`、空白区域右键与 `Ctrl/Cmd+V` 根目录粘贴、折叠与空目录行内新建无弹窗等）
- [X] T043 [I-003]–[I-009] 运行 `pnpm format && pnpm check && pnpm build`，确认全部静态检查、单测与打包测试通过，并将 `issues.md` 的 `I-003`–`I-009` 标记为 `Resolved`
- [X] T044 [I-003]–[I-009] 在运行中的真实 DSH 0.3.0-rc.2 GUI 上经 HMR 热更新后复跑扩展 E2E 与截图核验，还原干净测试工作区并保留现场供人工验收

---

## Phase 11: 实机体验微调与移除剪切功能（I-010 至 I-013）

**Purpose**: 修复路径栏进入编辑态自动全选、自定义文件夹 Tab 切回丢失展开态及复制粘贴刷新闪烁，并彻底移除剪切功能以保持插件轻量定位。

- [X] T045 [I-010] 修改 `src/client/sidebar-file-tools/path-bar-edit.tsx`：点击进入路径编辑态后仅聚焦并将光标置于末尾，不再全选整段路径
- [X] T046 [I-011] [I-013] 优化 `src/client/sidebar-file-tools/dir-browser-tab.tsx`：按会话与目录缓存自定义文件夹 Tab 的 `expanded` 展开态与已加载层级（随行卸载清理），切回 Tab 保留展开目录；复制粘贴等刷新触发时静默更新已有 `ready` 层级不切入 `loading` 态，消除列表闪烁
- [X] T047 [I-012] 彻底移除剪切功能：删除 `context-menu.tsx` 的「剪切」菜单与图标、`file-shortcuts.ts` 的 `Ctrl/Cmd+X`、`file-clipboard.ts` 的 `cut` 模式与 `triggerEntryCut`、`file-ops.ts` / `index.ts` / `file-ops-api.ts` 的 `move` 粘贴模式，以及 `locales.ts` 中 `cut` 词条
- [X] T048 [I-012] 同步更新 `README.md`、`rows/sidebar-file-tools/locale/{zh,en}.json`、`docs/how-it-works.md` 与单测（`tests/sidebar-file-ops-host.test.ts`、`tests/client-sidebar-file-ops.test.ts`），补充 `I-010`–`I-013` 回归用例
- [X] T049 [I-010]–[I-013] 运行 `pnpm format && pnpm check && pnpm build` 通过全部静态检查、单测与打包回归，将 `issues.md` 中 `I-010`–`I-013` 更新为 `Resolved`
- [X] T050 [I-010]–[I-013] 在运行中的真实 DSH 0.3.0-rc.2 GUI 上经 HMR 热更新复测全部 4 项修复并保持测试现场干净可用

---

## Phase 12: 路径栏纯开新 Tab 与错误路径还原（I-014）

**Purpose**: 统一顶部路径输入框为打开新 Tab 入口，错误路径提示后立即退出编辑并还原原路径，有效路径一律新开 Tab 不替换当前 Tab。

- [X] T051 [I-014] 更新 `src/client/sidebar-file-tools/path-bar-edit.tsx`：提交无效路径弹出错误提示后立即关闭输入框还原原 `PathLabel`；提交有效文件（含预览页）与有效目录统一新开 Tab 不传 `replaceTab`
- [X] T052 [I-014] 更新 `tests/client-sidebar-file-ops.test.ts` 验证预览页与文件页路径跳转均不替换当前 Tab，并运行 `pnpm format && pnpm check && pnpm build`
- [X] T053 [I-014] 在运行中的真实 DSH 0.3.0-rc.2 GUI 上实机验证输入不存在路径后立即还原原路径、预览页跳转新开 Tab 且原 Tab 不受影响，将 `I-014` 标记为 `Resolved`

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2**: Setup 路由常量与词典完成后进入 Foundational 宿主引擎与同步底座。
- **Phase 2 → Phases 3–7**: Foundational 完成后，US1–US5 按顺序落地，每阶段独立测试并提交 1 个 commit。
- **Phases 3–7 → Phase 8**: 全部功能落地后同步文档、跑满 `pnpm full-check` 并完成实机测试与保留现场。
