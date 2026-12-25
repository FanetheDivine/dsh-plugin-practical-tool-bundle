# Implementation Plan: 修复多会话与重开标签页首次点击行号引用未滚动高亮

**Branch**: `fix/105-md-initial-line-highlight` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

修复右侧栏行号导航协调器在多会话同序号 `tabId` 与标签页关闭恢复场景下吞掉首次行号跳转的缺陷，并加固 Markdown 渲染态首帧挂载重试：

1. 将 `resolveNavigationKey` 改为复合 `(tabId, resourceAddress)` 键，隔离不同会话的同序号标签页与同会话的同文件副本标签页。
2. 为 `LineNavigationTracker` 新增 `bindSignal(key, signal)`，随宿主 `tab.signal` 中止或新生命周期替换自动清理已消费记录。
3. 在 `MarkdownLineHighlighter` 与 `EditableDocumentBody` 接入 `tab.signal` 绑定，并使 Markdown 渲染定位在正文就绪且 `revealMarkdownRenderedLine` 成功后才提交 `revision`。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9.0 / React 19

**Primary Dependencies**: `@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-sidebar`、`@deepseek-ai/dsh-client-ui-slots`（均锁定 `0.4.0-alpha.1`）

**Storage**: 进程内存（模块级 `LineNavigationTracker`）

**Testing**: Vitest 4（`pnpm test:code` 纯 Node 单测、`pnpm test:dist` 产物校验）与隔离实机 DSH Playwright 验证

**Target Platform**: DSH Web / Electron 客户端（跨 Windows / macOS / Linux）

**Project Type**: DSH 插件包（单仓 TypeScript 服务端与客户端构建）

**Performance Goals**: 行号键解析与信号绑定均为 O(1)；渲染正文等待重试有界（最多 30 帧）且空文档直接结算

**Constraints**: 严格遵循宪章原则 II–VII；无新增依赖；保持单会话同 `revision` 切换标签页不重复触发

**Scale/Scope**: 涉及 3 个前端源码文件、1 个单测文件与 1 处机制文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **原则 I（宿主依赖版本）**: 通过。本次无依赖版本变动。
- **原则 II（测试原则）**:
  - **范围**: 通过。仅针对插件自身行为编写测试，不涉及文案、CSS 字面值或脚本测试。
  - **单元测试**: 通过。在纯 Node 环境通过 `tests/client-sidebar-line-navigation.test.ts` 验证 `resolveNavigationKey` 与 `LineNavigationTracker.bindSignal` 的正常与边界输入输出，不使用假 DOM、静态 HTML 断言或自指 mock。
  - **确定性**: 通过。使用标准 `AbortController` 同步驱动信号中止，无真实延时与宿主机探测。
  - **实机验证**: 通过。涉及前端交互与宿主 `sidebar-right` / `TextPreview` 协作，执行四重隔离实机测试（同版本 `dsh@0.4.0-alpha.1`、独立 `DSH_HOME`、独立 profile 与 workspace、位于仓库与 worktree 之外）。
  - **发布回归与升级提醒**: 通过。交付前执行 `pnpm format && pnpm run full-check` 覆盖 `package-pack` 与产物新鲜度校验。
- **原则 III（文档结构）**: 通过。同步更新 `docs/how-it-works.md` 中的行号导航机制说明。
- **原则 IV（质量门禁）**: 通过。交付前执行 `pnpm format && pnpm run full-check` 确认退出码为 0。
- **原则 V（公开引用）**: 通过。全部跟踪文件仅使用仓库相对路径与通用占位路径。
- **原则 VI（前端 UI 风格）**: 通过。本次不新增或改动 UI 样式，复用既有宿主令牌与高亮动画。
- **原则 VII（脚本输出克制）**: 通过。本次不修改仓库内 shell / skill 脚本。

## Function Boundary Inventory

| 模块 | 函数 / 方法 | 输入边界与测试点 |
| --- | --- | --- |
| `src/client/sidebar-file-tools/line-navigation.ts` | `resolveNavigationKey(tabId, resourceAddress)` | 双非空组合键；同 `tabId` 不同会话 `resourceAddress` 隔离；同 `resourceAddress` 不同 `tabId` 隔离；`tabId` 为空/空白/`undefined` 回退 `addr:`；`resourceAddress` 为空/空白回退 `tab:`；两端空白裁剪 |
| `src/client/sidebar-file-tools/line-navigation.ts` | `LineNavigationTracker.bindSignal(key, signal)` | `signal` 为 `undefined` 安全跳过；`signal` 中止后自动清理 `handled` 与 `fallbackLine` 并允许 `revision: 1` 重新 `reveal`；已中止 `signal` 立即清理；同 `(key, signal)` 重复绑定幂等；同 `key` 换绑新 `signal` 解除旧监听并清空旧状态；`clear(key)` 与 `reset()` 后旧 `signal` 中止不再误删新写入记录 |

| `src/client/sidebar-file-tools/path-bar-edit.tsx` | `normalizePathBarDisplayPath(rawPath)` | Windows 盘符路径（`/`、混合分隔符、盘符根目录）统一转为 ``；UNC 路径统一转为 ``；POSIX 绝对路径、相对路径、空串与纯空白保持原样 |

## Real-Device Isolation Scenarios

在四重隔离实机 DSH `0.4.0-alpha.1` 中验证以下场景（详见 [quickstart.md](./quickstart.md)）：

1. **双会话 Markdown 首次点击**：会话 1 打开任意文件占用 `tab2` 后，切至会话 2 首次点击 Markdown 第 60-70 行链接，立即展示渲染态、滚动至目标元素顶部并施加 2 秒渐隐高亮。
2. **双会话代码文件首次点击**：会话 1 打开文件后，切至会话 2 首次点击代码文件行号链接，立即滚动至目标行并高亮。
3. **关闭后重开与切换重挂**：关闭 Markdown 标签页后再次点击行号链接，首次即滚动高亮；切换至其他标签页再切回原标签页时不重复触发高亮。
4. **基线全量回归**：执行隔离实机 `run-test.mjs` 与 `browser-test.mjs`，确认既有功能与控制台零报错。

## Project Structure

### Documentation (this feature)

```text
specs/105-md-initial-line-highlight/
├── spec.md              # Feature specification
├── research.md          # Repository findings & technical decisions
├── plan.md              # This file
├── quickstart.md        # Real-device verification steps
└── tasks.md             # Task breakdown
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── line-navigation.ts           # 复合导航键与 AbortSignal 生命周期绑定
├── markdown-line-highlight.tsx  # 绑定 tab.signal、有限帧重试与成功后再提交
└── editable-document.tsx        # 绑定 tab.signal 与草稿预览返回值校验

tests/
└── client-sidebar-line-navigation.test.ts  # 复合键与 AbortSignal 边界单测

docs/
└── how-it-works.md              # 同步行号导航隔离与清理机制说明
```

**Structure Decision**: 沿用既有 `src/client/sidebar-file-tools/` 模块分层，无新增文件，纯逻辑保留在 `line-navigation.ts` 以便纯 Node 确定性单测。

## Complexity Tracking

无宪章偏离。
