# Technical Research: 右侧文件栏增强

**Feature**: `049-enhance-sidebar-files` | **Date**: 2026-12-15

## 1. 宿主隐藏项机制与手动关闭记忆

- **Decision**: 预置并同步宿主 `localStorage['dsh.sidebar-files.workspace-search.v1']`，同时在独立键 `dsh.practical-tools.sft.manual-hidden-off.v1` 中记录用户真实点击关闭过的工作区；对未记录手动关闭且页面已渲染但 `showHidden` 仍为关闭的导航器，程序化同步打开。
- **Rationale**: 宿主 `@deepseek-ai/dsh-client-ui-sidebar-files` 仅在初始化时读取一次 `localStorage` 到内存 `SnapshotStore`，不监听跨源写入。预置 `localStorage` 保证刷新或新开标签页首屏即显示隐藏项，程序化触发已挂载的 `[data-files-show-hidden]` 保证当前会话无需刷新立即生效，捕获 `event.isTrusted` 真实点击保证用户手动关闭后不再覆盖。
- **Alternatives Considered**:
  - 仅修改 `localStorage`：无法让已加载会话即时显示隐藏项，必须手动刷新。
  - 强制所有工作区始终开启：违背 D-002 尊重单工作区手动关闭的要求。

## 2. 隐藏文件夹透明度样式

- **Decision**: 通过 `MutationObserver` 监测 `li[data-files-entry="directory"][data-files-path]`，按路径末段是否以 `.` 开头（排除 `.` 与 `..`）标记 `data-dsh-sft-hidden-dir="true"`，CSS 仅作用于直接子级行容器 `> div`（`opacity: 0.55`），悬停、聚焦或当前选中时恢复 `1`。
- **Rationale**: 仅作用于 `> div` 避免 CSS `opacity` 继承波及嵌套 `> ul` 内的常规子目录；路径末段精确判定避免误伤父路径含 `.` 的常规目录；不触碰 `data-files-entry="file"` 保证隐藏文件保持正常透明度。
- **Alternatives Considered**:
  - 纯 CSS `[data-files-path*="/."]`：会错误命中隐藏文件夹下所有嵌套常规子目录。
  - 将 `opacity` 写在 `<li>` 上：会导致展开后的常规子项全部变暗。

## 3. 文本文件二态视图与 CodeMirror 6 编辑

- **Decision**: 在 `sidebar.right.tab.document` 槽位以 `priority: -2` 同时注册 `code` 与 `text` 两个宿主渲染器键，挂载基于 CodeMirror 6 的可编辑视图；通过轻量的视图菜单协调逻辑隐藏无预览态文件的 `[data-document-viewer-menu]` 以及三项菜单中的「纯文本」选项；使用与宿主一致的 `classHighlighter` + `tok-function` 语法类名与 `search({ top: true })` 内置查找面板。
- **Rationale**: 宿主内置 `CodeBody` 优先级为 `0`，内置 `SourceBody`（`newFilePreview`）优先级为 `-1`，`-2` 无需依赖或篡改宿主配置即可稳定接管，且停用功能行时随 fiber 释放自动无缝回落宿主原生视图。复用宿主 `.tok-*` 类名与 `@codemirror/search` 面板可保持主题配色与原有搜索能力完全一致。
- **Alternatives Considered**:
  - 替换整个 `sidebar.right.pane.tab` 槽位：重复造轮子，会破坏宿主 PDF、Office、Excel、Markdown、HTML 与文件树联动。
  - 使用 `<textarea>` 实现编辑：缺少行号、语法高亮与宿主一致的 `Ctrl/Cmd+F` 搜索面板。

## 4. 任意可读文本文件的全量读写与版本冲突保护

- **Decision**: 新增 `GET` / `POST /api/dsh-practical-tools/sidebar-file-tools/file`，通过宿主 `ctx.workspaceFiles.scopeOf(sessionId)` 与 `ctx.fs`（`resolve`、`stat`、`readText`、`writeText`）完成全量读取与带 `{ kind: 'replaceIfVersion', version }` 的原子写入，支持任意宿主可读可写路径，限制单文件上限 `4 MiB`。
- **Rationale**: 宿主 `workspaceFiles.read` 按页读取（默认 5000 行），直接编辑截断页会丢失尾部内容；`ctx.fs.writeText` 内置原子落盘与 `FS_STALE_VERSION` 版本校验，且其 `version` 令牌与前端 `useResource<'file'>` 观察到的 `meta.value.version` 同源，天然支持精准冲突检测与外部修改感知。
- **Alternatives Considered**:
  - 直接在路由中调用 Node `node:fs` 绕过 `ctx.fs`：失去与宿主 `FsVersion` 的一致性与远程文件系统适配能力。保留 Node `fs` 仅作为无 `ctx.fs` 单测环境的兜底注入实现。

## 5. 配置页字号设置

- **Decision**: 沿用 `compaction-config` 已验证模式，在 `sidebar-file-tools` 行内提供 `GET`/`POST /api/dsh-practical-tools/sidebar-file-tools/config` 读写行配置 `fontSize`（`null` 或 `10..28` 整数），经 `configEditor.edit()` 持久化至 profile；通过 `plugins.row.config` 槽位在插件行配置页渲染字号表单，前端仅向 `[data-textpreview-body]` 与编辑器正文注入字号样式，不在预览顶栏添加按钮。
- **Rationale**: 持久化在 profile `cordis.patch.yml` 中，重启与跨浏览器保持生效；`null` 默认值不注入覆盖样式，零成本保持宿主默认排版；样式严格限定在预览正文区域，确保文件树字号不变。
- **Alternatives Considered**:
  - 仅存浏览器 `localStorage`：无法与插件行配置页的 profile 配置体系统一，换浏览器或桌面重装易丢失。
