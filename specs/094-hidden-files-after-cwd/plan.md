# Implementation Plan: change_workdir 后侧边栏保持显示隐藏文件

**Branch**: `fix/094-hidden-files-after-cwd` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

**Status**: Approved

## Review Record

- 2026-12-23 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主 `sessions.list` 订阅在 `workingDirectory` 投影变化时持续触发 — 用户明确指示「自行实现」。

## Summary

在 `src/client/sidebar-file-tools/index.tsx` 中扩展并导出 `collectKnownCwds(ctx)`，在保留工作区列表与会话初始 `cwd` 的同时，补充收集 `sessions` 服务的 `projectionsBySession`、`byId.<id>.projectionValues` 与实时 `sessions.binding(id)` 中的 `workingDirectory` 投影路径并按 `workspaceKey` 去重。会话经 `change_workdir` 更新目录后，`subscribeKnownCwds` 触发 `syncDefaultShowHidden`，立即为未手动关闭的新工作目录开启宿主 `showHidden` 偏好。

## Technical Context

**Language/Version**: TypeScript 6.0.3，Node 24，浏览器前端

**Primary Dependencies**: `@deepseek-ai/cordis`、宿主 `workspaces`、`sessions`、`slots` 服务

**Storage**: 宿主 `localStorage['dsh.sidebar-files.workspace-search.v1']` 与插件 `localStorage['dsh.practical-tools.sft.manual-hidden-off.v1']`

**Testing**: Vitest `tests/client-sidebar-file-tools.test.ts` 与隔离 DSH 实机验证

**Target Platform**: DSH Web / Desktop（Windows、macOS、Linux）

**Project Type**: DSH 插件前端子模块

**Performance Goals**: 同步目录收集为纯内存遍历，触发频率与既有 `sessions.list` 更新一致

**Constraints**: 不新增外部依赖；`hidden-files.ts` 保持零 `MutationObserver` 与零 DOM 兜底同步

**Scale/Scope**: 改动 `src/client/sidebar-file-tools/index.tsx`、`tests/client-sidebar-file-tools.test.ts`、文档与 `CHANGELOG.md`

## Constitution Check

*GATE: Passed before design and re-checked after design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | `@deepseek-ai/*` 依赖版本保持一致 | PASS | 不改动 `package.json` 与 `pnpm-workspace.yaml` 依赖版本 |
| II. 测试原则 - 范围 | 代码变更同步维护对应测试且仅测插件行为 | PASS | 在 `tests/client-sidebar-file-tools.test.ts` 补充纯逻辑测试 |
| II. 测试原则 - 单元测试 | 纯 Node 环境测试纯函数并覆盖边界，无假 DOM 或测 mock 自身 | PASS | 测试 `collectKnownCwds` 与 `installHiddenFilesEnhancement` 纯注入边界 |
| II. 测试原则 - 确定性 | 显式注入存储与槽位桩，无真实短延时与宿主机探测，测试后清理状态 | PASS | 单测完全确定性运行并沿用 `afterEach` 清理 |
| II. 测试原则 - 实机验证 | 涉及前端 UI、DOM 与宿主装载执行四重隔离实机测试 | PASS | 完成后使用 `real-device-test` 在隔离 DSH 0.3.0-rc.2 验证 `change_workdir` 场景 |
| II. 测试原则 - 发布回归 | 保持包产物范围并通过全量构建与产物测试 | PASS | 交付前执行 `pnpm format && pnpm run full-check` |
| III. 文档结构 | 单点维护技术文档，`CHANGELOG.md` 按分支规则更新 | PASS | 必要时更新 `docs/how-it-works.md`，在 `CHANGELOG.md` 增加条目 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | PASS | 纳入收尾阶段必跑门禁 |
| V. 公开引用 | 提交文件只包含公网 URL 与仓库内路径 | PASS | 不写入本机绝对路径与私有地址 |
| VI. 前端 UI 风格 | 复用宿主原生面板与偏好控件 | PASS | 沿用宿主原生 `[data-files-show-hidden]` 与 `setSearchPreferences` |
| VII. 脚本输出克制 | 不修改或新增违反单行克制输出规则的脚本 | PASS | 不涉及脚本改动 |

## 函数边界清单

| 函数 | 验证边界 | 预期结果 |
| --- | --- | --- |
| `collectKnownCwds(ctx)` | 空/缺省 `workspaces` 与 `sessions` 服务 | 返回空数组 `[]` |
| `collectKnownCwds(ctx)` | `sessions.list` 含初始 `cwd` 与 `projectionsBySession.<id>.values.workingDirectory` | 同时包含初始目录与切换后投影目录 |
| `collectKnownCwds(ctx)` | 仅 `byId.<id>.projectionValues.workingDirectory` 或 `sessions.binding(id)` 含目录 | 提取全部非空 `workingDirectory` |
| `collectKnownCwds(ctx)` | 空白字符串、非字符串与带尾随斜杠的重复路径 | 过滤空白并按 `workspaceKey` 去重 |
| `installHiddenFilesEnhancement` | `subscribeCwds` 触发后 `getKnownCwds` 新增子目录 | 未手动关闭时调用 `setShowHidden(subDir, true)`；已关闭或已开启时跳过 |

## 隔离实机场景

1. 在隔离 DSH 0.3.0-rc.2 启动工作区，工作区根目录与子目录均预置隐藏文件。
2. 首次打开会话时确认右侧文件栏显示根目录隐藏文件，`[data-files-show-hidden]` 的 `aria-pressed` 为 `true`。
3. 通过真实会话调用 `change_workdir` 切换到工作区子目录，确认右侧文件栏切换至该子目录并保持显示隐藏文件。
4. 在子目录手动点击 `[data-files-show-hidden]` 关闭隐藏项后切回根目录再切回子目录，确认根目录仍显示隐藏文件且子目录保持关闭状态，全程控制台无报错。

## Project Structure

### Documentation (this feature)

```text
specs/094-hidden-files-after-cwd/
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
├── index.tsx               # 扩展并导出 collectKnownCwds，纳入 workingDirectory 投影收集
├── session-cwd.ts          # 复用 readSessionDirectory
└── hidden-files.ts         # 保持偏好桥接同步与手动关闭记忆

tests/
└── client-sidebar-file-tools.test.ts  # 补充已知目录投影收集与订阅同步单元测试
```

**Structure Decision**: 复用现有 `src/client/sidebar-file-tools/index.tsx` 与 `session-cwd.ts`，不新增源码文件。

## Complexity Tracking

无违反项。
