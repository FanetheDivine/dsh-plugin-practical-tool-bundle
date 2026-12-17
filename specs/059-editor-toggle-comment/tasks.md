# Tasks: 编辑态快捷键切换注释

**Input**: Design documents from `/specs/059-editor-toggle-comment/`

**Prerequisites**: `plan.md`、`spec.md`、`research.md`、`data-model.md`、`quickstart.md`

**Tests**: 规格 SC-004 要求自动测试覆盖，以下包含测试任务。

**Organization**: 任务按用户故事分组，每个实施阶段对应一个独立 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成依赖）
- **[Story]**: 对应规格中的用户故事（US1、US2、US3）
- 描述包含精确文件路径

## Phase 1: Setup

**Purpose**: 确认工作树依赖与测试基线

- [X] T001 确认依赖已安装并在 `worktrees/059-editor-toggle-comment` 运行 `pnpm test:code -- tests/client-sidebar-file-tools.test.ts` 记录基线，无源码改动

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 提供所有用户故事共用的注释语法解析与语言数据回退

- [X] T002 在 `tests/client-editor-comment.test.ts` 新增注释语法解析测试，覆盖 `data-model.md` 的全部后缀映射、`.env` 与 `.env.local`、`Dockerfile`、`.gitignore`、`.npmrc`、JSON/JSONC、纯文本无语法与路径规范化
- [X] T003 在 `src/client/sidebar-file-tools/comment-toggle.ts` 实现 `CommentTokens` 类型、文件名覆盖表、后缀表、`resolveCommentTokens(filePath)` 与 `resolveCommentTokensAt(state, pos)`，严格遵循 `data-model.md` 的 `#`、`//`、`--`、`::`、`;`、`%`、`"`、`..` 与块注释映射
- [X] T004 在 `src/client/sidebar-file-tools/comment-toggle.ts` 实现 `commentLanguageData(filePath)` 回退扩展，使无语言扩展或语言缺少注释数据的位置获得路径注释语法
- [X] T005 运行 `pnpm test:code -- tests/client-editor-comment.test.ts` 验证解析与语言数据测试通过

---

## Phase 3: User Story 1 - 在编辑态用快捷键切换行注释 (Priority: P1) 🎯 MVP

**Goal**: 编辑态按下 `Ctrl+/`、`Ctrl+?` 或 macOS `Cmd` 组合，按选区独立切换行注释，保留每行缩进并跳过空行，一次操作可撤销

**Independent Test**: 在 TypeScript 文件编辑态验证单行、多行、混合状态、多光标与撤销，再确认键位声明包含三个快捷键名称

- [X] T006 在 `tests/client-editor-comment.test.ts` 新增行注释测试，覆盖单行、多行不同缩进、空行跳过、部分选中行、选区终点在下一行行首、混合注释状态、多光标独立判断、一次撤销、三个键位名称与无变更时不派发事务
- [X] T007 在 `src/client/sidebar-file-tools/comment-toggle.ts` 实现 `planLineComment`、单事务选区映射、`toggleComment` 命令与 `COMMENT_KEY_BINDINGS` 导出，规则遵循 `data-model.md` 的行目标与切换方向
- [X] T008 在 `src/client/sidebar-file-tools/editor-engine.ts` 将注释命令绑定到 `Mod-/`、`Mod-?`、`Mod-Shift-/` 并置于 `defaultKeymap` 之前，同时在语言扩展之后挂载 `commentLanguageData(options.path)`
- [X] T009 运行 `pnpm test:code -- tests/client-editor-comment.test.ts` 与 `pnpm typecheck` 验证 US1 通过

---

## Phase 4: User Story 2 - 按当前语言使用正确的注释语法 (Priority: P2)

**Goal**: 不同语言按各自语法切换注释，块注释语言包裹实际选中文本或无选区时的当前行，纯文本文件保持不变

**Independent Test**: 在 HTML、CSS、Python、SQL、JSON、`.env`、Dockerfile、Go 与纯文本文件上验证注释切换结果

- [X] T010 在 `tests/client-editor-comment.test.ts` 新增语言语法与块注释测试，覆盖 HTML/CSS/XML/Markdown 块注释包裹选中文本与当前行、再次按下恢复、JSX 使用 `{/* */}`、Python 与 `.env` 与 Dockerfile 使用 `#`、SQL 使用 `--`、JSON/JSONC 使用 `//`、Go 使用 `//`、纯文本不修改与多选区块注释独立切换
- [X] T011 在 `src/client/sidebar-file-tools/comment-toggle.ts` 实现 `planBlockComment`，沿用 `findBlockComment` 的标记与空白边距规则，无选区时目标为当前行首个非空白字符到行尾，并在 `toggleComment` 中于无行注释标记时回退块注释
- [X] T012 运行 `pnpm test:code -- tests/client-editor-comment.test.ts` 与 `pnpm typecheck` 验证 US2 通过

---

## Phase 5: User Story 3 - 非编辑状态与只读视图不产生修改 (Priority: P3)

**Goal**: 只读视图、临时草稿渲染预览与 Diff 只读面板按下快捷键时内容保持不变

**Independent Test**: 在只读状态调用命令返回 false 且不派发事务；预览与 Diff 只读面板在真实宿主中按键无变化

- [X] T013 在 `tests/client-editor-comment.test.ts` 新增只读测试，验证 `EditorState.readOnly` 为 true 时命令返回 false、文档不变且不派发事务
- [X] T014 在 `src/client/sidebar-file-tools/comment-toggle.ts` 的 `toggleComment` 命令入口检查 `state.readOnly` 并提前返回 false
- [X] T015 运行 `pnpm test:code -- tests/client-editor-comment.test.ts` 验证 US3 通过

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 同步用户文档、行元数据与变更日志，运行完整质量门禁

- [X] T016 [P] 更新 `README.md` 文件能力增强简介，说明编辑态支持快捷键切换注释，并更新 `docs/how-it-works.md` 文件能力增强小节说明快捷键、语言覆盖、块注释回退与只读边界
- [X] T017 [P] 更新 `rows/sidebar-file-tools/locale/zh.json` 与 `rows/sidebar-file-tools/locale/en.json` 的功能描述，补充快捷键切换注释说明
- [X] T018 [P] 在 `CHANGELOG.md` 的 `## Unreleased` 下新增本次编辑态快捷键切换注释条目
- [X] T019 按 `quickstart.md` 运行 `pnpm format && pnpm check && pnpm build` 并修复全部问题，确认自动验证全部通过
- [X] T020 对照 `quickstart.md` 手工场景核对实现与测试覆盖，记录无法在 Node 单测中覆盖的真实宿主键盘验证项

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 Setup**: 无依赖，可立即开始
- **Phase 2 Foundational**: 依赖 Phase 1，阻塞全部用户故事
- **Phase 3 US1**: 依赖 Phase 2
- **Phase 4 US2**: 依赖 Phase 3 的命令与键位接入
- **Phase 5 US3**: 依赖 Phase 4 的完整切换命令
- **Phase 6 Polish**: 依赖全部用户故事完成

### User Story Dependencies

- **US1 (P1)**: Phase 2 完成后可开始，是 MVP
- **US2 (P2)**: 需要 US1 的命令与语言数据接入
- **US3 (P3)**: 需要 US1 与 US2 的完整命令入口

### Within Each User Story

- 测试先写并确认失败，再实现功能
- 解析与纯函数先于编辑器接入
- 每个阶段完成后运行对应测试与类型检查
- 每个阶段单独 commit，包含产出与对应任务 `[X]` 勾选

### Parallel Opportunities

- T016、T017、T018 修改不同文档文件，可并行执行

---

## Parallel Example: Phase 6

```bash
Task: "T016 Update README.md and docs/how-it-works.md"
Task: "T017 Update rows/sidebar-file-tools/locale/zh.json and en.json"
Task: "T018 Update CHANGELOG.md"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. 完成 Phase 1 与 Phase 2 基础解析
2. 完成 Phase 3，验证行注释切换、多光标、撤销与键位接入
3. 运行 `pnpm test:code -- tests/client-editor-comment.test.ts` 验证 MVP

### Incremental Delivery

1. Phase 2 提供语言解析与回退基础
2. Phase 3 交付行注释快捷键 MVP
3. Phase 4 补充全语言语法与块注释回退
4. Phase 5 补充只读保护
5. Phase 6 同步文档与元数据并运行完整门禁

---

## Notes

- 键盘事件无法在 Node 环境真实触发，键位声明与命令逻辑由单元测试覆盖，真实宿主按键由 `quickstart.md` 手工场景验证。
- 本次自动验证覆盖 24 个注释切换单测、431 个代码测试与构建产物测试；真实宿主中的 `Ctrl+?` 键盘事件、渲染预览与 Diff 只读面板按键仍待实机确认。
- 不新增依赖、配置项或界面按钮。
