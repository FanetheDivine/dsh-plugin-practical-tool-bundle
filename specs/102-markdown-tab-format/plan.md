# Implementation Plan: Markdown 行引用保留已打开标签页格式

**Branch**: `fix/102-markdown-tab-format` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

调整「侧栏能力增强」在 `.md` / `.markdown` 文件收到行号导航时的视图切换行为：
1. 未打开标签页时由宿主 `TextPreview` 默认以 `MARKDOWN_BODY_ID` 渲染态打开并由 `MarkdownLineHighlighter` 滚顶高亮。
2. 在 `line-navigation.ts` 的 `LineNavigationInput` 新增可选 `preservePreview` 开关：为真且处于 `previewDraft` 时跳过 `exit-preview`、仅等待 `draftLoaded` 即规划 `reveal`；为假时维持退出草稿预览的行为。
3. 在 `editable-document.tsx` 移除干净源码态触发 `[data-document-viewer-menu]` 切换宿主渲染态以及未保存源码态强制 `setPreviewDraft(true)` 的分支，使已打开标签页沿用当前格式完成滚顶高亮。
4. （`I-001`）在 `dir-browser-tab.tsx` 与 `dir-search-model.ts` 移除传给宿主 `sidebar.files.tree` 工厂的 `meta.hidden` 字段，使 `.` 开头文件与文件夹以原色展示并对齐宿主原生 `files` Tab。

## Technical Context

**Language/Version**: TypeScript 5.x (ESM), Node.js 24+

**Primary Dependencies**: `@codemirror/state`, `@codemirror/view`, `@deepseek-ai/dsh-client-ui-primitives`, React 19（宿主共享）

**Storage**: 模块级内存 Map（`LineNavigationTracker`，随插件卸载清空）

**Testing**: Vitest（`pnpm test:code` 纯 Node 单测、`pnpm test:dist` 产物校验）、四重隔离实机 DSH 端到端验证

**Target Platform**: DSH 桌面端与 Web 客户端（Chrome / Electron）

**Performance Goals**: 纯函数状态机 O(1) 判定，不增加额外 DOM 查询与异步定时器

**Constraints**: 遵循宿主 `sidebar.right.tab.document` 与 `sidebar.right.tab.document.action` 槽位契约；保持非 Markdown 富预览文件与选中文本引用跳转原有语义

**Scale/Scope**: 涉及 `line-navigation.ts`、`editable-document.tsx`、`dir-browser-tab.tsx`、`dir-search-model.ts`、`tests/client-sidebar-line-navigation.test.ts`、`tests/client-dir-search-and-shortcuts.test.ts` 与 `docs/how-it-works.md`

## Constitution Check

*GATE: Checked before Phase 0 and re-checked after Phase 1 design.*

- **原则 I（宿主依赖版本）**：PASS — 未修改任何 npm 依赖版本。
- **原则 II（测试原则）**：PASS — 逐条核对五项条款：
  1. **范围**：同步维护 `tests/client-sidebar-line-navigation.test.ts`，仅验证插件纯函数行为，不测试静态文案、CSS 字面值或模拟 DOM。
  2. **单元测试**：在纯 Node 环境针对 `LineNavigationTracker.plan` 验证 `preservePreview: true/false/undefined`、带与不带 `revision`、`draftLoaded` 未就绪等待、`editorReady: false` 下保留预览态直接定位、源码态等待 `editorReady` 及重复 `revision` 去重。
  3. **确定性**：测试零外部依赖、零真实延时、独立构造状态机实例。
  4. **实机验证**：在四重隔离实机 DSH 验证未打开 `.md` 链接在渲染态打开高亮，以及已打开 `.md` 在源码编辑态、未保存源码态、草稿渲染预览态与宿主渲染态各自沿用原格式定位高亮。
  5. **发布回归**：交付前运行 `pnpm format && pnpm run full-check` 覆盖构建与 `package-pack` 产物新鲜度校验。
- **原则 III（文档结构）**：PASS — 同步更新 `docs/how-it-works.md` 侧栏能力增强行号跳转描述。
- **原则 IV（质量门禁）**：PASS — 交付前执行 `pnpm format && pnpm run full-check` 退出码为 0。
- **原则 V（公开引用）**：PASS — 全部跟踪文件仅含仓库内相对路径。
- **原则 VI（前端 UI 风格）**：PASS — 沿用宿主与插件既有 CodeMirror 行高亮及 Markdown 渲染态高亮样式，无新增自定义视觉组件。
- **原则 VII（脚本输出克制）**：PASS — 不修改脚本与 skill 输出行为。

### 函数边界清单（Unit Test Targets）

| 模块 | 函数 / 类 | 输入边界与测试断言 |
| --- | --- | --- |
| `src/client/sidebar-file-tools/line-navigation.ts` | `LineNavigationTracker.plan` | `previewDraft: true` + `preservePreview: true` 在 `draftLoaded: false/true`、`editorReady: false/true`、有无 `revision` 下分别返回 `wait` / `reveal` 且跳过 `exit-preview`；`previewDraft: true` + `preservePreview: false/undefined` 返回 `exit-preview`；`previewDraft: false` 仍等待 `draftLoaded && editorReady` 后返回 `reveal` |
| `src/client/sidebar-file-tools/dir-search-model.ts` | `buildDirSearchTree` | `.env` 等以 `.` 开头的文件与目录映射 `meta` 仅包含 `kind`，不包含 `hidden` |
| `src/client/sidebar-file-tools/dir-browser-tab.tsx` | `buildDirBrowseTreeState` | 正常目录树映射在 `showHidden: true` 时保留 `.` 开头条目且 `meta` 仅包含 `kind`，在 `showHidden: false` 时过滤 `item.hidden` 条目并在全隐藏目录标记 `omitted: 'hidden'` |

### 隔离实机场景（Real-Device: DSH）

1. **未打开的 Markdown 文件点击行引用**：关闭目标 `.md` 标签页后点击聊天区 `[guide.md:60](path#L60)`，验证以宿主 Markdown 渲染态打开并滚顶高亮第 60 行。
2. **已打开处于源码编辑态（干净与未保存）的 Markdown 文件点击行引用**：手动切至「源码」后点击 `[guide.md:95](path#L95)`，验证停留在源码编辑态、CodeMirror 将第 95 行滚顶并高亮 2 秒；输入未保存草稿后再点击 `[guide.md:60](path#L60)`，验证保留草稿并停留在源码编辑态滚顶高亮第 60 行。
3. **已打开处于草稿渲染预览态的 Markdown 文件点击行引用**：在未保存状态下点击顶栏「Markdown」进入草稿渲染预览态后点击 `[guide.md:95](path#L95)`，验证停留在草稿渲染预览态并滚顶高亮第 95 行对应渲染元素。
4. **已打开处于宿主渲染态的 Markdown 文件点击行引用**：保存或切回宿主 Markdown 渲染态后点击 `[guide.md:60](path#L60)`，验证停留在宿主渲染态并滚顶高亮第 60 行对应渲染元素；切换标签页返回无误闪且控制台 0 报错。
5. **插件文件夹 Tab 与宿主 `files` Tab 的 `.` 开头文件与文件夹颜色一致（`I-001`）**：开启隐藏项后，在宿主原生 `files` Tab 与插件 `dsh-sft-dir-browser` Tab 的目录浏览态及搜索态对比 `.` 开头文件与文件夹（如 `.claude`、`.gitignore`）的计算颜色，确认一致为主前景色。

## Project Structure

### Documentation (this feature)

```text
specs/102-markdown-tab-format/
├── spec.md
├── research.md
├── plan.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── line-navigation.ts
├── editable-document.tsx
├── dir-browser-tab.tsx
└── dir-search-model.ts

tests/
├── client-sidebar-line-navigation.test.ts
└── client-dir-search-and-shortcuts.test.ts

docs/
└── how-it-works.md
```

## Complexity Tracking

无宪章偏离项。
