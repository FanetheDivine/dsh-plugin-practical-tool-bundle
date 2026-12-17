# Implementation Plan: 编辑态快捷键切换注释

**Branch**: `feat/059-editor-toggle-comment` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/059-editor-toggle-comment/spec.md`

**Status**: Waived

## Open Decisions

- 无待确认决策

## Clarifications

### Session 2026-12-17

- 实现细节依据已批准规格与代码探索确定，无待确认实现决策。

## Review Record

- 2026-12-17 | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户要求后续自行推进；键盘事件在 Node 单测中无法真实触发，需在真实宿主手工验证快捷键

## Summary

在右侧文档编辑态增加 `Ctrl+/`、`Ctrl+?` 与 macOS `Cmd` 组合键切换注释。注释语法按语言数据优先、文件路径回退解析，覆盖全部已知可编辑后缀、隐藏配置文件与 `Dockerfile`。行注释语言按选区独立切换整行并跳过空行、保留每行缩进；块注释语言包裹实际选中文本，无选区时包裹当前行。实现为一个可撤销的 CodeMirror 编辑命令，只读、预览与 Diff 只读面板不修改内容。

## Technical Context

**Language/Version**: TypeScript 6.0，React 19，CodeMirror 6

**Primary Dependencies**: `@codemirror/state`、`@codemirror/view`、`@codemirror/language` 与现有 `@codemirror/commands`；不新增依赖

**Storage**: 不新增存储；沿用 `SidebarDraftStore` 草稿与未保存状态

**Testing**: Vitest 4 单元测试；`pnpm check`、`pnpm build`

**Target Platform**: DSH Web 客户端浏览器半部

**Project Type**: 单一插件仓库，前端子插件位于 `src/client/sidebar-file-tools/`

**Performance Goals**: 单次按键处理与选区行数线性相关，对 4 MiB 文档无明显卡顿

**Constraints**: 不新增工具栏按钮、菜单项或配置项；不改变只读视图与 Diff 只读面板行为；保持宿主原生视觉

**Scale/Scope**: 覆盖 `EDITABLE_TEXT_EXTENSIONS`、`RICH_PREVIEW_EXTENSIONS` 与隐藏配置文件、无通用后缀配置文件

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- 原则 I（宿主依赖版本）：通过。不修改 `package.json` 依赖。
- 原则 II（测试同步）：通过。新增 `tests/client-editor-comment.test.ts`，覆盖解析表、选区、混合状态、多光标、块注释、只读与撤销。
- 原则 III（文档结构）：通过。更新 `README.md`、`docs/how-it-works.md`、`rows/sidebar-file-tools/locale/zh.json`、`rows/sidebar-file-tools/locale/en.json` 与 `CHANGELOG.md`。
- 原则 IV（质量门禁）：通过。实施后运行 `pnpm format && pnpm check`。
- 原则 V（公开引用）：通过。文档与测试仅使用仓库内路径与公网 URL。
- 原则 VI（前端 UI 风格）：通过。不新增 UI 元素，沿用 DSH 内置编辑器视觉与交互。

*Post-design re-check*: 全部原则通过，无违规项。

## Project Structure

### Documentation (this feature)

```text
specs/059-editor-toggle-comment/
├── plan.md              # 本文件
├── research.md          # 技术决策与备选方案
├── data-model.md        # 注释语法解析与切换规则
├── quickstart.md        # 验证步骤与预期结果
├── checklists/
│   └── requirements.md  # 规格质量清单
├── spec.md              # 已批准规格
└── tasks.md             # 由 speckit-tasks 生成
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── comment-toggle.ts    # 新增：注释语法解析与切换命令
├── editor-engine.ts     # 接入命令、键位与语言数据回退
└── editable-document.tsx # 不改动编辑流程

tests/
└── client-editor-comment.test.ts # 新增：注释切换单元测试

README.md
CHANGELOG.md
docs/how-it-works.md
rows/sidebar-file-tools/locale/zh.json
rows/sidebar-file-tools/locale/en.json
```

**Structure Decision**: 复用 `sidebar-file-tools` 的 CodeMirror 引擎，把注释解析与状态切换集中在独立纯模块 `comment-toggle.ts`，便于在 Node 环境直接构造 `EditorState` 单元测试；`editor-engine.ts` 只负责挂载键位与语言数据回退。

## Complexity Tracking

无宪章违规项。
