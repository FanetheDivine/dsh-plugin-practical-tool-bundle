# Implementation Plan: 编辑态展示选中文本信息

**Branch**: `feat/072-selection-info` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/072-selection-info/spec.md`

**Status**: Approved

## Open Decisions

无未决项，全部实现决策已在仓库探索中确定。

## Clarifications

### Exploration Findings (2026-12-18)

- 现有 `EditableDocumentBody` 顶部工具栏 `.dsh-sft-toolbar` 左侧为 `.dsh-sft-lang` 语言标签，右侧为 `.dsh-sft-actions` 操作按钮；在两者之间增加左侧容器即可实现语言标签紧邻右侧展示。
- 现有 `EditableCodeEditor` 的 `onSelectionChange` 已提供含 1-based 起止行列与原文文本的 `CodeEditorSelection`，但当前回调在脏草稿与文本引用跳转时提前返回；选区信息必须在该回调入口先行更新，确保所有编辑态选区都生效。
- 主前端分包 `client.sidebar-file-tools.js` 不应引入 CodeMirror；选区格式化模块仅以类型方式引用 `CodeEditorSelection`，保持运行时零 CodeMirror 依赖。
- 宿主 `t(key, params)` 支持 `{name}` 占位符替换；新增字典项可同时承载中英文文案并随宿主语言切换。
- `docs/how-it-works.md` 已有「文件能力增强」机制章节，`docs/development.md` 有测试文件地图，按宪章原则 III 同步更新。

### Session 2026-12-18

- [D-001] Q: 字数口径？ -> A: 按 Unicode 码点统计主选区全部文本，包含空格与换行。
- [D-002] Q: 行列格式？ -> A: 1-based `L<起始行>:C<起始列>-L<结束行>:C<结束列>`，例如 `L1:C3-L2:C5`。
- [D-003] Q: 文案与语言？ -> A: 中文 `N字， L1:C3-L2:C5`；英文 `N chars, L1:C3-L2:C5`，随宿主语言切换。（分隔符与样式按 [I-001] 修订）
- [I-001] 2026-12-18 实机验收修订（影响 FR-004、FR-007、SC-004）：中文分隔符改为英文逗号 `,` 并保留一个空格；选区信息使用 `--dsw-alias-label-primary` 与较重字重，视觉上比语言标签更醒目。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full plan | Open items: none | Risks: 窄侧栏下选区信息需省略截断且不挤占操作按钮；Unicode 码点计数与用户对组合 Emoji 的感知计数可能不同。 | 依据：用户指示「自行推进」。
- 2026-12-18 | Decision: Approved | Scope: I-001 revision (FR-004, FR-007, SC-004) | Open items: none | Risks: 醒目样式需保持明暗主题适配与窄宽度单行省略。 | 依据：用户实机验收反馈「英文逗号 更醒目的字」。

## Summary

在右侧文件栏文本编辑态选中非空主选区时，在顶部语言标签紧邻右侧展示选区信息：按 Unicode 码点统计的字数与 1-based `L行:C列-L行:C列` 起止行列范围。选区、文档、文件、视图变化时实时更新或隐藏；同步 README、行元数据与技术文档，并补充单元测试。

## Technical Context

**Language/Version**: TypeScript（仓库现有版本）、React（宿主注入）

**Primary Dependencies**: `@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-slots` 类型、CodeMirror 6 `CodeEditorSelection`（仅类型引用）

**Storage**: 无持久化，选区信息仅保存在 `EditableDocumentBody` 组件状态中

**Testing**: Vitest（`pnpm test:code`）、类型检查与 Biome（`pnpm check`）、构建与产物测试（`pnpm build`）

**Target Platform**: DSH 浏览器端右侧文件栏

**Project Type**: DSH 插件包前端按需分包

**Performance Goals**: 选区变化时 O(n) 统计选中文本码点数，无额外网络请求或轮询

**Constraints**: 不新增依赖；主分包 `client.sidebar-file-tools.js` 不引入 CodeMirror 运行时代码；样式遵循 DSH `--dsw-*` 令牌与现有工具栏风格；窄宽度下语言标签与操作按钮不被遮挡

**Scale/Scope**: 单编辑器工具栏、一个纯逻辑模块、两处字典、README、行元数据与相关文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. 宿主依赖版本**: 无依赖变更，无需调整版本锁定与 `minimumReleaseAgeExclude`。通过。
- **II. 测试同步**: 新增 `tests/client-selection-info.test.ts`，覆盖 Unicode 码点计数、行列格式、中英文文案、样式与编辑器选区回调；同步更新 `docs/development.md` 测试文件地图；实现后运行 `pnpm format && pnpm check` 与 `pnpm build`。通过。
- **III. 文档结构**: 用户可见行为更新 `README.md` 与 `rows/sidebar-file-tools/locale/zh.json`、`en.json`；机制说明更新 `docs/how-it-works.md`；新增测试文件更新 `docs/development.md`。通过。
- **IV. 质量门禁**: 完成后运行 `pnpm format && pnpm check`，并运行 `pnpm build` 验证分包与类型声明。通过。
- **V. 公开引用**: 所有新增与修改文档只使用仓库内相对路径与公网 URL，不写本机绝对路径。通过。
- **VI. 前端 UI 风格**: 直接在现有 `.dsh-sft-toolbar` 与 `.dsh-sft-lang` 上微调，复用 `--dsw-*` 颜色令牌与 `--ds-font-family-code`，不引入新组件库或偏离宿主风格。通过。

*Re-check after Phase 1 design*: 设计未引入新依赖、外部契约或样式偏离，全部原则保持通过。

## Project Structure

### Documentation (this feature)

```text
specs/072-selection-info/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/
│   └── requirements.md
├── spec.md
└── tasks.md
```

无对外接口契约，省略 `contracts/`。

### Source Code (repository root)

```text
src/client/
├── locales.ts
└── sidebar-file-tools/
    ├── editable-document.tsx
    └── selection-info.ts

tests/
└── client-selection-info.test.ts

README.md
docs/how-it-works.md
docs/development.md
rows/sidebar-file-tools/locale/zh.json
rows/sidebar-file-tools/locale/en.json
```

**Structure Decision**: 采用仓库现有单项目结构。纯逻辑放入新模块 `selection-info.ts`，不引入 CodeMirror 运行时依赖；UI 状态与渲染集中在 `editable-document.tsx`；文案放在 `src/client/locales.ts`。

## Complexity Tracking

无宪章偏离项。
