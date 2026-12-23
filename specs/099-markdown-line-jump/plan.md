# Implementation Plan: Markdown 文件行号跳转高亮修复与提示词标签标识

**Branch**: `fix/099-markdown-line-jump` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

修复「侧栏能力增强」在点击对话区带行号 Markdown 文件链接后无法正确滚动定位与高亮目标行的缺陷：
1. 代码/纯文本可编辑视图补齐基于宿主 `--dsw-alias-interactive-bg-hover-accent` 令牌的双关键帧 2 秒渐隐高亮样式，接入 `lineNavigationTracker` 等待正文加载完成并按 `tab.navigation.revision` 去重与重触发，统一滚动至视口顶部（`y: 'start'`）。
2. Markdown 文件（`.md`/`.markdown`）通过 `sidebar.right.tab.document.action` 零 UI 控制器与纯函数源码行号映射模块 `markdown-line-map.ts`，在渲染态下将目标行对应的渲染元素滚动至视口顶部并展示 2 秒渐隐高亮；若当前处于源码编辑态收到带行号新导航，干净态切回宿主渲染态、未保存态切至草稿渲染态再定位高亮。
3. 同步更新简洁模式 `codex:communication` 提示词的文件引用标签示例与技术文档。

## Technical Context

**Language/Version**: TypeScript 5.x (ESM), Node.js 22+

**Primary Dependencies**: `@codemirror/state`, `@codemirror/view`, `@deepseek-ai/dsh-client-ui-primitives`, React 19（宿主共享）

**Storage**: 模块级内存 Map（`LineNavigationTracker`，随插件卸载清空）

**Testing**: Vitest（`pnpm test:code` 纯 Node 单测、`pnpm test:dist` 产物校验）、隔离实机 DSH 端到端验证

**Target Platform**: DSH 桌面端与 Web 客户端（Chrome / Electron）

**Performance Goals**: 纯函数同步映射 O(N) 单遍扫描源码，无额外网络请求、无强制回流，2 秒动画结束后自动清除标记

**Constraints**: 严格遵循宿主 `sidebar.right.tab.document` 与 `sidebar.right.tab.document.action` 槽位契约；不重复实现宿主 `MarkdownBody`；不改变 `codex-behavior` 提示词词数预算（`500 < words <= 700`）

**Scale/Scope**: 涉及 `sidebar-file-tools` 行导航纯逻辑、Markdown 行号映射与渲染态控制器、代码编辑器、`codex-behavior` 提示词及单元测试与技术文档

## Constitution Check

*GATE: Checked before Phase 0 and re-checked after I-001 design update.*

- **原则 I（宿主依赖版本）**：PASS — 不新增或修改任何 npm 依赖版本。
- **原则 II（测试原则）**：PASS — 逐条核对五项条款：
  1. **范围**：同步维护 `tests/client-sidebar-line-navigation.test.ts`、`tests/client-sidebar-markdown-line-map.test.ts` 与 `tests/codex-behavior.test.ts`，不测试 CSS 字面值、提示词原文或静态文案。
  2. **单元测试**：全部单测在纯 Node 环境下针对 `line-navigation.ts` 与 `markdown-line-map.ts` 纯函数编写，覆盖正常与边界情况（空文档、frontmatter、标题、段落、多级嵌套列表、任务列表、GFM 表格、围栏代码块及块内行、引用块、分割线、引用定义行、空行回落、越界行号与 `LineNavigationTracker` 全部状态迁移）。
  3. **确定性**：测试零外部依赖、零真实延时、独立构造与重置。
  4. **实机验证**：在四重隔离实机 DSH 环境中端到端验证代码文件与 `.md` 文件的首次打开跳转顶部、2 秒渐隐高亮、连续同行点击相位切换、从 `.md` 源码态自动切回渲染态定位高亮及切 Tab 防误闪。
  5. **发布回归**：通过 `pnpm format && pnpm run full-check` 回归全量构建与打包校验。
- **原则 III（文档结构）**：PASS — 按归属更新 `docs/how-it-works.md`、`docs/development.md` 与 `docs/known-risks.md`。
- **原则 IV（质量门禁）**：PASS — 交付前执行 `pnpm format && pnpm run full-check` 退出码 0。
- **原则 V（公开引用）**：PASS — 全部跟踪文件仅使用仓库内相对路径或占位路径。
- **原则 VI（前端 UI 风格）**：PASS — 复用宿主 `--dsw-alias-interactive-bg-hover-accent` 主题令牌与 2 秒 `ease-in` 渐隐动画，保留宿主原版 `MarkdownBody`。
- **原则 VII（脚本输出克制）**：PASS — 不修改仓库或 skill 脚本。

### 函数边界清单（Unit Test Targets）

| 模块 | 函数 / 类 | 输入边界与测试断言 |
| --- | --- | --- |
| `src/client/sidebar-file-tools/line-navigation.ts` | `normalizeNavigationLine` / `clampLineNumber` / `resolveNavigationKey` / `LineNavigationTracker` | 行号规范化、边界钳制、导航键解析、`wait` / `exit-preview` / `settle` / `reveal` / `noop` 状态迁移与 `clear`/`reset` |
| `src/client/sidebar-file-tools/markdown-line-map.ts` | `isMarkdownFilePath(filePath)` | `.md`、`.markdown`、大小写、Windows 路径、无后缀与其他扩展名 |
| `src/client/sidebar-file-tools/markdown-line-map.ts` | `indexMarkdownBlocks(source)` | 空文本、CRLF/LF、YAML frontmatter（`---`/`...`）、ATX/Setext 标题、段落、多级嵌套有序/无序/任务列表、GFM 表格、围栏代码块（`` ``` `` / `~~~`）、引用块、分割线、链接/脚注定义忽略 |
| `src/client/sidebar-file-tools/markdown-line-map.ts` | `resolveMarkdownLineTarget(source, line)` | frontmatter 命中、顶层块命中、嵌套列表项与块内子块命中、表格表头与数据行命中、代码块首行/内容行/结束行命中、空行就近回落、首尾越界钳制与空文档返回 `undefined` |

### 隔离实机场景（Real-Device: DSH）

1. **代码文件跳转至视口顶部并高亮**：首次打开 `long-sample.ts#L60-L70`、`#L120`、`#L9999`，验证第 60 行贴近视口顶部、高亮 2 秒淡出、重复点击同行号相位切换重启、切 Tab 防误闪。
2. **Markdown 文件渲染态首次打开跳转至顶部并高亮**：点击 `guide.md#L60-L70` 与 `guide.md#L95`，验证停留在宿主 Markdown 渲染态，目标元素滚动至 `[data-textpreview-body]` 顶部并呈现 2 秒主题色渐隐高亮。
3. **Markdown 源码态收到带行号链接自动切回渲染态并高亮**：手动将 `guide.md` 切换至「源码」编辑态，再点击聊天区 `guide.md#L95`，验证自动切回 Markdown 渲染态并将第 95 行对应元素滚动至视口顶部高亮；再手动切到「源码」确认不回弹。
4. **Markdown 渲染态重复点击同行号与切 Tab 防误闪**：滚动离开后再次点击 `guide.md#L95` 确认重新滚顶并切换动画相位；切换至其他 Tab 再切回 `guide.md` 确认 0 误闪。

## Project Structure

### Source Code (repository root)

```text
src/
├── client/
│   └── sidebar-file-tools/
│       ├── line-navigation.ts            # 行导航协调纯逻辑
│       ├── markdown-line-map.ts          # 新增：Markdown 源码行号到结构块路径的纯函数映射
│       ├── markdown-line-highlight.tsx   # 新增：宿主 MarkdownBody 零 UI 控制器与渲染态滚动高亮工具
│       ├── editable-document.tsx         # 更新：.md 源码态自动切回渲染态、草稿预览态高亮、MD 高亮 CSS
│       ├── editor-engine.ts              # 更新：revealLine 改为滚动至顶部 (y: 'start')
│       └── index.tsx                     # 更新：注册 sidebar.right.tab.document.action 控制器
└── codex-behavior/
    └── prompts.ts                        # 已完成：文件引用提示词标签示例

tests/
├── client-sidebar-line-navigation.test.ts    # 行导航纯逻辑单测
├── client-sidebar-markdown-line-map.test.ts  # 新增：Markdown 行号结构映射纯逻辑单测
└── codex-behavior.test.ts                    # 提示词预算回归测试

docs/
├── how-it-works.md
├── development.md
└── known-risks.md
```

## Complexity Tracking

无宪章偏离项。
