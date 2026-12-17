# Implementation Plan: 右侧文件栏文件操作与路径跳转

**Branch**: `feat/052-sidebar-file-ops` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/052-sidebar-file-ops/spec.md`

**Status**: Approved

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-16

- [Exploration] `@deepseek-ai/dsh-client-ui-primitives`（已在 `tsdown.config.ts` 的 `PLATFORM_MODULES` 中外部化）原生提供 `Modal`、`Button`、`Input`、`PathLabel`、`Tooltip`、`FileTypeIcon` 及全套线性图标，可直接复用而无需自建基础组件。
- [Exploration] 宿主 `dsh-api-workspace-files` 的 `stat`/`read` 支持工作区外文件，`list`/`changes` 限制在会话 `cwd` 内；`dsh-client-ui-sidebar-files` 暴露全局工厂 `sidebar.files.tree` 供任意槽位复用原生文件树。
- [Exploration] 宿主 `dsh-client-ui-context-menu` 为 `file` 与 `directory` 目标开放 `ctx.contextMenus.register`、`contextMenu.icon` 与 `ctx.contextMenus.notify`，原生右键菜单与 Toast 均可直接接入。
- [P-001] Q: 路径栏切换到工作区外或子目录时的视图承载方案？ -> A: 注册轻量扩展 Tab（复用 DSH 原生 `PathLabel` 顶栏与 `renderFactorySlot('sidebar.files.tree', ...)` 原生文件树），从「文件」Tab 或目录浏览 Tab 跳转到其他有效目录时打开新的目录浏览 Tab（保留原「文件」Tab），目标等于会话 `cwd` 时聚焦或打开原生 `files` Tab。（2026-12-17 按 I-009 修订）
- [P-002] Q: 本机系统剪贴板文件/文件夹读取实现方式？ -> A: 宿主侧通过零第三方依赖的系统内置命令（Windows `powershell.exe`、`darwin` `osascript`、`linux` `wl-paste`/`xclip`）读取本机剪贴板，远程浏览器降级读取 `paste` 事件文件，并通过 `osSnapshot` 快照比对自动选择最近一次操作。

## Review Record

- 2026-12-16 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主 `sidebar-files`、`sidebar-documentpreview` 与 `context-menu` 的 DOM 属性与槽位约定；Windows 本机系统剪贴板读取需启动 `powershell.exe`（约 150-350ms，已设 3 秒超时并异步执行） — 用户明确指示「都按推荐；后续自行实现；需要实机测试；保留现场供我人工测试」。

## Summary

在现有「右侧文件栏增强」（`sidebar-file-tools`）功能行内，补齐文件/文件夹重命名、单级与 `/xx/xx` 多级路径新建、上方路径栏编辑跳转（含相对路径、绝对路径、`/c/xx` 格式与任意目录浏览）、危险确认删除、以及应用内复制/剪切与系统剪贴板文件/文件夹粘贴。宿主侧新增 `src/sidebar-file-tools/file-ops.ts` 与 `src/sidebar-file-tools/os-clipboard.ts` 注册 `/api/dsh-practical-tools/sidebar-file-tools/ops/*` 路由；前端侧复用 DSH 原生 `ctx.contextMenus`、`@deepseek-ai/dsh-client-ui-primitives`（`Modal`、`Button`、`Input`、`PathLabel`、`Tooltip`、图标）与 `sidebar.files.tree` 工厂，扩展 `sidebarDraftStore` 实现重命名/移动时的 Tab 与未保存草稿迁移，同步更新中英文词典、测试与归属文档。

## Technical Context

**Language/Version**: TypeScript 6.0 / ES2024，Node.js `>= 24.9.0`

**Primary Dependencies**:
- 宿主运行时：`node:fs/promises`、`node:path`、`node:child_process`、`@deepseek-ai/cordis`（external）
- 前端浏览器运行时（全部复用平台冻结模块，不新增第三方运行时依赖）：`react`、`react-dom`、`@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-primitives`

**Storage**: 本地文件系统（直接读写宿主进程可访问路径）；前端模块级内存态（`sidebarDraftStore` 与 `FileClipboardState`）

**Testing**: Vitest 4（`pnpm run test:code` 单元/集成测试、`pnpm run test:dist` 发布包打包回归测试）、Biome 2（`pnpm run lint`）、TypeScript（`pnpm run typecheck`），以及真实 DSH 宿主端到端验证

**Target Platform**: Windows / macOS / Linux 上的 DSH 0.3.0-rc.2 桌面端与 Web 端

**Project Type**: DSH 插件组合包（宿主 ESM 模块 + 浏览器 CJS 插件脚本）

**Performance Goals**: 单次重命名/新建/删除端到端在 1 秒内反映到文件树；目录列表单层默认上限 2000 条防止超大目录卡顿；本机剪贴板查询设置 3 秒超时

**Constraints**:
- 不新增 `@deepseek-ai/*` 外部依赖，不改动 `PLATFORM_MODULES`
- 对 DSH 原生 UI 最小改动，不自建新 UI 组件，优先复用 `@deepseek-ai/dsh-client-ui-primitives`、`ctx.contextMenus` 与 `sidebar.files.tree`
- 工作区根目录严格禁止重命名与删除；软链接仅操作链接本身
- 功能行停用或卸载时零 DOM、零监听、零菜单残留

**Scale/Scope**: 1 个既有功能行（`sidebar-file-tools`），新增 2 个宿主子模块 + 6 个前端协作子模块，配套完整单元/集成测试、中英文词典与归属文档同步

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 宪章原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | `devDependencies` 中 `@deepseek-ai/dsh-*` 锁定 `0.3.0-rc.2`，`peerDependencies` 保持 `>=0.3.0-rc.2`，无版本漂移与新传递 peer 依赖 | PASS | 不修改 `package.json` 中的任何 `@deepseek-ai/*` 声明与 `pnpm-workspace.yaml` |
| II. 测试同步 | 同步新增 `tests/` 真实行为测试（使用 `tests/helpers.ts` 模拟 `ctx`），覆盖 `test:code` 与 `test:dist` 打包回归；涉及宿主 UI 与路由行为时执行实机验证 | PASS | 配备宿主文件操作全场景单测、前端组件/交互/草稿迁移单测、`pnpm build` 打包回归及真实 DSH 宿主 E2E 验证 |
| III. 文档结构 | 用户可见变化同步 `README.md`、`rows/sidebar-file-tools/locale/{zh,en}.json`；路由/机制同步 `docs/how-it-works.md`；风险同步 `docs/known-risks.md`；push 或 merge 时补充 `CHANGELOG.md`；每个文件顶部与函数常量配一句话注释 | PASS | 所有文档按单一归属维护，无相互复述 |
| IV. 质量门禁 | 变更后运行 `pnpm format && pnpm check` 及 `pnpm build` | PASS | 纳入各阶段验证与收尾门禁 |
| V. 公开引用 | 全部跟踪文件（含 `specs/`）仅包含公网 URL 与仓库内路径 | PASS | 已核验全部代码、文档与 `specs/052-sidebar-file-ops/` 产物 |
| VI. 前端 UI 风格 | 遵循 DSH 原生视觉与交互风格，优先复用 `@deepseek-ai/dsh-client-ui-primitives`、`ctx.contextMenus`、`sidebar.files.tree` 工厂与宿主标准 `--dsw-*` 主题令牌 | PASS | 右键菜单、删除确认弹窗、行内输入、路径栏编辑与外部目录浏览全部复用 DSH 原生组件与 `--dsw-alias-*` 令牌，无宪章偏离 |

## Project Structure

### Documentation (this feature)

```text
specs/052-sidebar-file-ops/
├── spec.md                              # 已批准功能规格
├── plan.md                              # 本实现计划
├── research.md                          # Phase 0 技术研究结论
├── data-model.md                        # Phase 1 实体、校验与状态机
├── quickstart.md                        # Phase 1 验证步骤与验收清单
├── checklists/
│   └── requirements.md                  # 规格质量清单（11/11 通过）
└── contracts/
    └── sidebar-file-ops-http.md         # 宿主文件操作 HTTP 接口契约
```

### Source Code (repository root)

```text
src/
├── rows.ts                                      # 新增 ops 路由常量（SIDEBAR_FILE_TOOLS_OPS_PREFIX 及子路径）
├── sidebar-file-tools/
│   ├── index.ts                                 # 注册 /ops/* 路由并接入 file-ops 服务
│   ├── file-io.ts                               # 既有文本全量读写服务（复用会话作用域辅助函数）
│   ├── file-ops.ts                              # [NEW] 重命名、多级新建、删除、路径解析、目录列表、安全粘贴
│   └── os-clipboard.ts                          # [NEW] 跨平台零依赖宿主系统剪贴板文件列表读取
└── client/
    ├── locales.ts                               # 新增中英文词典键（菜单、弹窗、行内提示、错误信息）
    └── sidebar-file-tools/
        ├── index.tsx                            # 接入文件操作菜单、快捷键、路径编辑、目录浏览 Tab 与删除弹窗
        ├── draft-store.ts                       # 扩展 migratePathPrefix 与绝对路径匹配辅助函数
        ├── file-ops-api.ts                      # [NEW] 前端 /ops/* HTTP 客户端、错误映射与树刷新事件通道
        ├── file-clipboard.ts                    # [NEW] 模块级应用内复制/剪切状态与 osSnapshot 仲裁
        ├── tab-sync.ts                          # [NEW] 重命名/剪切移动 Tab 迁移与删除关闭联动
        ├── delete-confirm.tsx                   # [NEW] 复用 DSH Modal(tone="warning") + Button 的删除确认
        ├── inline-tree-input.tsx                # [NEW] 复用 DSH Input + FileTypeIcon 的行内重命名与新建
        ├── path-bar-edit.tsx                    # [NEW] 复用 DSH Input 的上方路径栏点击编辑与跳转
        ├── dir-browser-tab.tsx                  # [NEW] 复用 DSH PathLabel + sidebar.files.tree 的任意目录浏览 Tab
        ├── context-menu.tsx                     # [NEW] 注册 file/directory 右键菜单与原生图标
        └── file-shortcuts.ts                    # [NEW] 聚焦文件树时的 F2 / Delete / Ctrl+C/X/V 快捷键与 paste 事件

tests/
├── sidebar-file-ops-host.test.ts                # [NEW] 宿主重命名/多级新建/删除/路径解析/列表/粘贴真实文件行为测试
└── client-sidebar-file-ops.test.ts              # [NEW] 前端菜单、草稿迁移、路径编辑、剪贴板仲裁、快捷键与清理测试

rows/sidebar-file-tools/locale/
├── zh.json                                      # 更新功能行中文描述
└── en.json                                      # 更新功能行英文描述

docs/
├── how-it-works.md                              # 补充 /ops/* 路由表与前端装卸机制
└── known-risks.md                               # 补充外部目录浏览与系统剪贴板读取风险说明

README.md                                        # 更新「文件能力增强」用户可见能力简介
```

**Structure Decision**: 沿用仓库单包多入口结构，所有新代码归入既有 `src/sidebar-file-tools/` 与 `src/client/sidebar-file-tools/` 目录，不新增插件行入口也不修改 `cordis.patch.yml` 与 `tsdown.config.ts`。

## Complexity Tracking

*无宪章偏离。*
