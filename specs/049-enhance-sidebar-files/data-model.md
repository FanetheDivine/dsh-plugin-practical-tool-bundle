# Data Model: 右侧文件栏增强

**Feature**: `049-enhance-sidebar-files` | **Date**: 2026-12-15

## 1. 功能行配置（`SidebarFileToolsConfig`）

持久化于 profile `cordis.patch.yml` 中 `id: sidebar-file-tools` 行的 `config` 字段：

| 字段 | 类型 | 默认值 | 校验规则 | 说明 |
| --- | --- | --- | --- | --- |
| `fontSize` | `number \| null` | `null` | `null` 或整数且 `10 <= fontSize <= 28` | `null` 表示沿用宿主默认字号；整数表示右侧文本预览与编辑正文像素字号 |

## 2. 隐藏项手动关闭记忆（Browser `localStorage`）

- 宿主键：`dsh.sidebar-files.workspace-search.v1`（只增量写入未手动关闭工作区的 `showHidden: true`，不覆写其他规则字段）。
- 插件键：`dsh.practical-tools.sft.manual-hidden-off.v1`，存储 `string[]`（规范化后的 `workspaceKey(cwd)` 列表）。
- 状态流转：
  - `未记录` -> 插件预置并同步打开 `showHidden: true`。
  - `用户真实点击眼睛关闭` -> 将 `workspaceKey` 写入 `manual-hidden-off`，后续不再自动打开。
  - `用户真实点击眼睛打开` -> 将 `workspaceKey` 从 `manual-hidden-off` 移除。

## 3. 文本编辑会话（`EditableDocumentState`）

单个已打开文本标签页在前端组件内的运行时状态（以 `resourceAddress` 为隔离键）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | `'loading' \| 'ready' \| 'error'` | 全量文本加载状态 |
| `absolutePath` | `string \| undefined` | 宿主解析后的绝对路径 |
| `savedText` | `string` | 最近一次加载或保存成功的磁盘基线文本 |
| `savedVersion` | `string \| undefined` | 基线对应的 `FsVersion` 令牌 |
| `draftText` | `string` | 编辑器当前文本 |
| `dirty` | `boolean` | 派生字段：`draftText !== savedText` |
| `saving` | `boolean` | 保存请求进行中标志 |
| `externalChanged` | `boolean` | 存在未保存修改期间检测到外部版本变化 |
| `conflict` | `boolean` | 保存返回 `409 conflict` 触发冲突横幅 |
| `switchPrompt` | `boolean` | 存在未保存修改时用户点击视图切换菜单触发的提醒条 |
| `error` | `string \| null` | 读取或保存错误码 |

## 4. 状态路由扩展（`RowStatus`）

`GET /api/dsh-practical-tools/status` 的 `rows` 对象新增 `sidebarFileTools: boolean | null`，由前端 `startRowWatch` 控制 `sidebarFileTools` 子插件热装卸。
