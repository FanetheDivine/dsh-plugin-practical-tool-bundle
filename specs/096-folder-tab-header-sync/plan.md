# Implementation Plan: 插件文件夹 Tab 与原生文件 Tab 顶部路径栏能力同步及 Ctrl+F 搜索

**Branch**: `feat/096-folder-tab-header-sync` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

同步插件文件夹 Tab（`dsh-sft-dir-browser`）与 DSH 原生文件 Tab（`files`）的顶部路径栏能力：移除插件文件夹 Tab 的「返回工作区」按钮，补齐目录内递归文件名与相对路径搜索（后端任意目录搜索路由 + 前端原生风格搜索栏、设置弹窗与高亮结果树）以及外部应用打开拆分按钮（对接宿主 `open-in-app` HTTP 路由并共享默认应用选择）；在 `file-shortcuts.ts` 中为两类 Tab 统一增加 `Ctrl+F`（macOS `Cmd+F`）打开并聚焦搜索框的能力，并严格隔离编辑器、终端、对话区、弹窗与多分栏场景。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9.0（ESM 宿主构建 + 浏览器按需分包）

**Primary Dependencies**: React 19、`@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/cordis`、Node.js `node:fs/promises` / `node:path`（无新增外部依赖）

**Storage**: 浏览器 `localStorage`（共享宿主键 `dsh.sidebar-files.workspace-search.v1` 与 `dsh.open-in-app.choice`）与模块级内存状态缓存

**Testing**: Vitest 4（`pnpm test:code` 纯 Node 函数边界单测、`pnpm test:dist` 产物打包回归）+ Playwright 四重隔离实机测试（`real-device-test`）

**Target Platform**: DSH 宿主 `0.3.0-rc.2`（Web 浏览器与 Desktop，Windows / macOS / Linux）

**Project Type**: DSH 插件包（多宿主行 + 按需浏览器分包）

**Performance Goals**: 常见目录与工作区外目录递归搜索在 1 秒内返回，单次扫描设 `maxEntries = 100000` 与 `maxResults = 512` 有界上限并提前剪枝排除目录与忽略目录

**Constraints**: 不修改 `package.json` 依赖锁定；不增加首屏 `dist/client.js` 体积（目录搜索栏与外部打开按钮均随 `client.sft-dir-browser.js` 按需加载）；遵循 DSH 原生视觉与主题令牌

**Scale/Scope**: 涉及 `sidebar-file-tools` 功能行的前后端模块、前端字典、文档与对应单元/实机测试

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 无依赖变更，`package.json` 与 `pnpm-workspace.yaml` 保持锁定版本 |
| II.1 测试范围 | PASS | 仅测试插件自身后端搜索、纯逻辑模型、路由装卸与产物回归；不测文案原文与 CSS 字面值 |
| II.2 单元测试 | PASS | 全部新增纯函数与后端搜索服务在纯 Node 下覆盖正常路径与边界/错误分支；无假 DOM 与自指断言 |
| II.3 确定性 | PASS | 后端搜索用隔离临时目录，前端偏好读写用显式存储注入，用例结束清理全局状态 |
| II.4 实机验证 | PASS | 设计四重隔离实机验收场景（见下方清单与 `quickstart.md`），覆盖全部 UI 交互与 HTTP 通信 |
| II.5 发布回归 | PASS | 交付前通过 `pnpm format && pnpm run full-check`（含 `test:dist`） |
| III. 文档结构 | PASS | 同步更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与 `src/client/locales.ts`；新增文件与导出均带规范注释 |
| IV. 质量门禁 | PASS | 阶段验证执行 `pnpm format && pnpm check`，收尾执行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 全部跟踪文件仅含公网 URL 与仓库相对路径 |
| VI. 前端 UI 风格 | PASS | 复用 `@deepseek-ai/dsh-client-ui-primitives`（`PathLabel`、`Tooltip`、`Menu`、`StateDot`、`Button`、线性图标）、`sidebar.files.tree` 工厂与 `--dsw-*` 主题令牌 |
| VII. 脚本输出克制 | PASS | 不修改轮询脚本，实机验证脚本按单行摘要克制输出 |

### 函数边界单测清单（原则 II）

| 模块 | 纯函数 / 服务 | 覆盖边界 |
| --- | --- | --- |
| `src/sidebar-file-tools/dir-search.ts` | `compileGitignorePattern`、`parseGitignoreFile`、`matchGitignoreRules`、`isExcludedRelativePath`、`searchDirectory` | 空/注释/否定规则/根锚定/目录尾斜杠/`**` 通配；VCS 跳过；`includeHidden` 开关；`respectGitignore` 开关与嵌套/祖先 `.gitignore`；`excludedPaths` 按名称与按相对路径剪枝；不含 `/` 与含 `/` 的大小写不敏感匹配；深度与路径排序；`maxResults` 截断 `truncated`；`maxEntries` 超限 `incomplete`；`AbortSignal` 取消；不存在目录、文件目标、非法路径、空查询错误 |
| `src/sidebar-file-tools/file-ops.ts` & `index.ts` | `fileOpsService.search`、`POST /ops/search` 路由 | 载荷字段校验、相对路径与绝对路径解析、路由注册与卸载清理 |
| `src/client/sidebar-file-tools/dir-search-model.ts` | `normalizeRulePath`、`addRule`、`removeRule`、`setRuleEnabled`、`enabledPaths`、`isDefaultRules`、`readDirSearchPreferences`、`writeDirSearchPreferences`、`buildDirSearchTree`、`resolveEmptyHintKey` | 空值/NUL/绝对路径/`..`/通配符拒绝；重复规则置顶去重；损坏/部分缺省 `localStorage` 容错；新目录默认 `showHidden: true` 与显式关闭持久化；祖先补齐、同层去重、空匹配目录 `omitted: 'unmatched'`、空结果提示 8 种组合 |
| `src/client/sidebar-file-tools/dir-open-in-app.tsx` | `resolveOpenInAppCatalog`、`readOpenInAppChoice`、`writeOpenInAppChoice` | 未知应用 ID 过滤、空列表返回空、有效偏好命中、失效偏好回退首项、存储异常处理 |
| `src/client/sidebar-file-tools/file-shortcuts.ts` | `isFileSearchShortcut`、`classifyFileSearchShortcutTarget` | Windows/Linux `Ctrl+F` vs macOS `Cmd+F`；大小写 `f`/`F` 与 `KeyF`；组合 `Alt`/`Shift` 放行；IME `isComposing` 放行；编辑器/终端/弹窗/普通输入框放行；路径栏/搜索框/文件树放行或命中判定 |

### 隔离实机验收场景（原则 II）

1. 插件文件夹 Tab 顶栏对齐：打开工作区子目录与工作区外目录 Tab，确认依次存在路径栏、刷新、搜索与外部应用打开按钮，且 DOM 中不存在 `data-dsh-sft-dir-home`。
2. 刷新联动：在插件文件夹 Tab 展开子目录、修改磁盘文件并点击刷新，确认新文件出现且展开态保持；在搜索态下修改磁盘文件并点击刷新，确认搜索结果更新。
3. 目录内搜索全链路：在工作区子目录与工作区外目录 Tab 点击搜索按钮展开并聚焦输入框；输入文件名片段与含 `/` 相对路径片段，验证结果计数、树形高亮、打开文件、隐藏项开关、搜索设置弹窗（`.gitignore` 与排除规则增删还原）、`Escape` 清理、收起保留结果、切 Tab 返回保留搜索态。
4. 外部应用打开按钮：验证按钮渲染、tooltip 文案、多应用下拉菜单展开与切换应用记忆，并与原生 `files` Tab 共享选择。
5. `Ctrl+F` 双 Tab 与隔离边界：在原生 `files` Tab（文件树、顶栏路径栏、已展开搜索框）与插件文件夹 Tab（同上）按 `Ctrl+F` 展开聚焦搜索框并选中已有词；在分栏双文件 Tab 仅命中当前所在 Tab；在代码编辑器、终端卡片、对话输入框、对话正文空白区按 `Ctrl+F` 保持原行为不误触文件树搜索。
6. 控制台零报错：全程 `console.error` 与 `pageerror` 为 0。

## Project Structure

### Documentation (this feature)

```text
specs/096-folder-tab-header-sync/
├── spec.md                    # 需求规格说明
├── research.md                # 现状调研与技术决策
├── plan.md                    # 本实施计划
├── data-model.md              # 数据模型与状态约束
├── quickstart.md              # 隔离实机与本地验证步骤
├── contracts/
│   └── dir-search-api.md      # 任意目录搜索 HTTP 路由与宿主 open-in-app 契约
└── tasks.md                   # 任务清单（由 /speckit-tasks 生成）
```

### Source Code (repository root)

```text
src/
├── rows.ts                                          # 新增 SIDEBAR_FILE_TOOLS_OPS_PATHS.search
├── sidebar-file-tools/
│   ├── dir-search.ts                                # [新增] 纯 Node 递归目录搜索与 .gitignore 解析
│   ├── file-ops.ts                                  # 接入 SidebarFileOpsService.search
│   └── index.ts                                     # 注册 POST /ops/search 路由
└── client/
    ├── locales.ts                                   # 移除 backToWorkspace，补充目录搜索与外部打开词条
    └── sidebar-file-tools/
        ├── file-ops-api.ts                          # 新增 apiSearchDirectory 客户端与类型
        ├── dir-search-model.ts                      # [新增] 搜索规则、偏好持久化与搜索树构造纯逻辑
        ├── dir-search-bar.tsx                       # [新增] 目录搜索栏与搜索设置弹窗组件
        ├── dir-open-in-app.tsx                      # [新增] 外部应用打开拆分按钮与目录探测缓存
        ├── dir-browser-tab.tsx                      # 顶栏同步（去返回工作区、加搜索与外部打开）及状态缓存
        ├── file-shortcuts.ts                        # 双 Tab 统一 Ctrl/Cmd+F 打开搜索快捷键
        └── index.tsx                                # 传入 contextMenus 通知回调至目录浏览 Tab

tests/
├── sidebar-file-ops-host.test.ts                    # 扩充后端搜索与 /ops/search 路由测试
├── client-dir-search-and-shortcuts.test.ts          # [新增] 搜索模型、外部打开目录解析与 Ctrl+F 快捷键纯逻辑单测
└── client-sidebar-file-ops.test.ts                  # 同步维护目录浏览状态缓存断言

docs/
├── how-it-works.md                                  # 同步目录浏览顶栏、搜索路由与 Ctrl+F 机制
├── known-risks.md                                   # 补充 open-in-app 路由与 Ctrl+F 快捷键宿主依赖说明
└── development.md                                   # 测试清单新增单测条目
README.md                                            # 同步侧栏能力增强用户可见功能简介
```

**Structure Decision**: 沿用仓库现有 `src/sidebar-file-tools/`（宿主路由与服务）与 `src/client/sidebar-file-tools/`（按需分包前端）双层结构。目录搜索 UI 与外部打开组件直接被 `dir-browser-tab.tsx` 引用，自动打入 `dist/client.sft-dir-browser.js` 按需分包，不新增分包条目且不增加 `dist/client.js` 体积；共享纯逻辑仅保留无 DOM 副作用导出供 `pnpm test:code` 直接导入。

## Complexity Tracking

无宪章偏离项。
