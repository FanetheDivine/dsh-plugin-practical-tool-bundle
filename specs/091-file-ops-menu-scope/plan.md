# Implementation Plan: 限定右侧文件树上下文菜单作用域

**Branch**: `fix/091-file-ops-menu-scope` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/091-file-ops-menu-scope/spec.md`

**Status**: Approved

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-22

- [User Authorization] 用户回复「自行推进」，授权完成规划、任务拆分、代码实现、全量检查与隔离实机验证。

## Review Record

- 2026-12-22 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主 `FileTree` 与 `FilesBody` 的 `data-files-page`、`data-files-entry`、`data-files-path` 属性及同步菜单解析时序；宿主升级时需同步核对并通过隔离实机测试回归

## Summary

修复对话区模型输出的 Markdown 文件链接（`.GRA1Wq_fileMention.GRA1Wq_fileLink`）及其他非文件树界面在右键点击时误展示「新建文件夹」「删除」等文件树操作菜单的问题。方案将 `folder-open.ts` 中现有的目录行右键来源跟踪扩展为覆盖整个右侧文件树的统一菜单来源跟踪（`file-row`、`directory-row`、`tree-root`），并在 `context-menu.tsx` 的 `file` 与 `directory` 菜单解析入口通过纯函数 `isFileTreeMenuSourceMatch` 校验来源类型与路径键：仅当手势来自右侧文件树条目行、文件树根目录路径栏或空白区域转发时返回文件树操作项，其余表面（Markdown 文件链接、消息提及、工具行、交付物、引用芯片、文档预览路径栏）一律返回空列表。

## Technical Context

**Language/Version**: TypeScript（ESM，Node.js >= 24.9.0，strict mode）

**Primary Dependencies**: 无新增依赖；沿用 `@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-ui-primitives` 与宿主 `ctx.contextMenus`、`sidebar.files.tree` DOM 约定

**Storage**: 无持久化；仅模块级瞬时菜单来源状态

**Testing**: `vitest`（`pnpm test:code` 纯函数单测 + `pnpm test:dist` 产物校验）与 Playwright 四重隔离实机测试

**Target Platform**: DSH Web 与 DSH Desktop（Electron），跨 Windows / Linux / macOS

**Project Type**: DSH 插件包（后端 Cordis 插件 + 客户端按需加载分包 `src/client/sidebar-file-tools/`）

**Performance Goals**: 每次菜单手势仅执行 O(1) `Element.closest` 检查，零 `MutationObserver` 与异步开销

**Constraints**: 不修改宿主源码，不拦截宿主自带的 Markdown 文件链接右键菜单；遵循宪章原则 II 纯函数单测（禁止假 DOM）与四重隔离实机测试；遵循原则 III 单源文档同步；遵循原则 V 公开引用

**Scale/Scope**: 修改 `src/client/sidebar-file-tools/folder-open.ts`、`src/client/sidebar-file-tools/context-menu.tsx` 与 `tests/client-sidebar-file-ops.test.ts`，同步 `docs/how-it-works.md`、`docs/known-risks.md` 与 `CHANGELOG.md`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 是否新增或变动 `@deepseek-ai/*` 依赖 | PASS | 无依赖变更，保持全部 `0.3.0-rc.2` 锁定一致 |
| II. 测试原则 - 范围 | 代码变更同步测试，不测静态文案/CSS/README | PASS | 扩展 `tests/client-sidebar-file-ops.test.ts` 覆盖来源匹配与菜单过滤纯逻辑 |
| II. 测试原则 - 单元测试 | 纯 Node 环境测试纯逻辑，禁止假 DOM | PASS | 纯函数 `isFileTreeMenuSourceMatch` 与 `installFileOpsContextMenu(..., { getMenuSource })` 均以纯数据驱动，无 DOM mock |
| II. 测试原则 - 确定性 | 脱离宿主环境确定性运行，用例后还原状态 | PASS | 无外部依赖或定时副作用 |
| II. 测试原则 - 实机验证 | 涉及前端 DOM 与用户交互，执行四重隔离实机测试 | PASS | 按 [quickstart.md](./quickstart.md) 验证 Markdown 文件链接右键与右侧文件树右键 |
| II. 测试原则 - 发布回归 | `package-pack` 与产物新鲜度校验 | PASS | 纳入 `pnpm format && pnpm run full-check` |
| III. 文档结构 | 同步机制/风险文档与注释，不重复复述 | PASS | 同步 `docs/how-it-works.md`、`docs/known-risks.md`、`CHANGELOG.md` 与文件/函数注释 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | PASS | 纳入收尾阶段必检项 |
| V. 公开引用 | 跟踪文件无本机绝对路径或私有 URL | PASS | 全文仅含仓库相对路径与占位符 |
| VI. 前端 UI 风格 | 复用宿主上下文菜单体系，不新增自绘菜单 | PASS | 仅在既有 `ctx.contextMenus.register` 回调中收紧返回条件 |
| VII. 脚本输出克制 | 是否修改仓库或 skill 脚本 | PASS | 不修改脚本 |

### 纯函数边界测试清单（`tests/client-sidebar-file-ops.test.ts`）

1. `isFileTreeMenuSourceMatch(source, entryKind, targetPath)` 与 `isDirectoryRowMenuSourceMatch(source, targetPath)`:
   - `source === undefined` 时对 `file` 与 `directory` 均返回 `false`。
   - `source.kind === 'file-row'` 仅匹配同路径 `file`，拒绝 `directory` 与不同路径 `file`。
   - `source.kind === 'directory-row'` 仅匹配同路径 `directory`（`isDirectoryRowMenuSourceMatch` 为 `true`），拒绝 `file` 与不同路径 `directory`。
   - `source.kind === 'tree-root'` 仅匹配同路径 `directory`（`isDirectoryRowMenuSourceMatch` 为 `false`，隐藏「在新tab打开」），拒绝 `file` 与不同路径 `directory`。
   - 路径大小写与 `\` / `/`、尾斜杠规范化一致。
2. `installFileOpsContextMenu` 菜单解析：
   - 非文件树来源（`getMenuSource: () => undefined`）或路径不匹配时，`file` 与 `directory` 均返回 `[]`。
   - 来自 `file-row`、`directory-row`、`tree-root` 且路径匹配时，按既有根目录保护规则返回完整操作项。

### 隔离实机验证场景清单（四重隔离 DSH `0.3.0-rc.2`）

1. 对话区模型输出 Markdown 渲染的文件链接按钮（`.GRA1Wq_fileMention.GRA1Wq_fileLink`）右键点击：仅显示宿主原生菜单项，不出现「新建文件」「新建文件夹」「复制」「粘贴」「重命名」「删除」「在新tab打开」。
2. 对话区渲染与工作区树内同一文件路径同名的 Markdown 链接右键点击：同样不出现文件树操作项。
3. 文档预览顶栏路径标签（`[data-textpreview-path]`）与工具调用行文件引用右键点击：不出现文件树操作项。
4. 原生文件页与目录浏览 Tab 的文件行、子文件夹行、根目录路径栏与空白区域右键点击：全部既有文件树操作项正常展示并可执行，停用功能行后完整清理，控制台报错为 0。

## Project Structure

### Documentation (this feature)

```text
specs/091-file-ops-menu-scope/
├── spec.md              # 规格文档（Approved）
├── research.md          # 调研与 Phase 0 技术决策
├── plan.md              # 本实现计划（Approved）
├── data-model.md        # 文件树菜单来源实体与匹配规则
├── quickstart.md        # 本地门禁与隔离实机验证指南
└── tasks.md             # 任务清单（下一步 /speckit-tasks 生成）
```

### Source Code (repository root)

```text
src/
└── client/
    └── sidebar-file-tools/
        ├── folder-open.ts       # 统一文件树菜单来源识别、捕获阶段跟踪与纯函数匹配器
        └── context-menu.tsx     # file/directory 菜单解析按来源过滤与测试注入选项

tests/
└── client-sidebar-file-ops.test.ts  # 来源匹配与菜单作用域过滤纯函数单测

docs/
├── how-it-works.md              # 更新文件树上下文菜单来源限定说明
└── known-risks.md               # 更新上下文菜单来源跟踪 DOM 风险说明
CHANGELOG.md                     # 新增修复条目
```

**Structure Decision**: 复用现有 `folder-open.ts` 与 `context-menu.tsx` 的捕获阶段跟踪架构，将目录行来源跟踪升格为统一的文件树菜单来源跟踪，改动最小且无新增文件或依赖。

## Complexity Tracking

无宪章偏离项。
