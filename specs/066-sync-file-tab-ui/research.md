# Research: 同步自定义文件 Tab UI 至官方文件 Tab

**Feature Branch**: `fix/066-sync-file-tab-ui`
**Date**: 2026-12-18

## 官方文件 Tab 实现核查（`@deepseek-ai/dsh` `0.3.0-rc.2`）

### 1. Tab 标签芯片（`FilesTitle.tsx` 与 `dockkit.module.css`）

- **Decision**: 自定义文件 Tab 标题芯片改用 `<FileTypeIcon kind="folder" size={16} style={{ flex: 'none' }} />` 直接拼接 `{label}`，移除外层 `inline-flex` 与 `text-overflow: ellipsis` 包装 `span`。
- **Rationale**: 宿主 `SidebarRight.module.css` 为 `.tabTitle` 设置 `display: contents`，使图标与文本直接成为 `dockkit` `.tabTitle`（`display: flex; gap: 5px; align-items: center; mask-image: linear-gradient(...)`）的子节点；额外包装节点会破坏 `5px` 间距与边缘渐隐遮罩，且 `IconFolderOpenOutlineRegular` 与官方 `FileTypeIcon kind="folder"` 图标不一致。
- **Alternatives considered**: 保留外层 `span` 仅替换图标，无法匹配官方 `5px` 间距与渐隐截断行为，故舍弃。

### 2. 页面容器、顶栏与按钮样式（`FilesBody.tsx` 与 `FilesBody.module.css`）

- **Decision**: `[data-dsh-sft-dir-page]`、`.dsh-sft-dir-header`、`.dsh-sft-dir-path` 与 `.dsh-sft-dir-tool` 全面对齐官方 `FilesBody.module.css` 的 `.page`、`.header`、`.path` 与 `.tool` 规则，保留「返回工作区」与「刷新目录」按钮并使用 `Tooltip` `delayMs={500}`。
- **Rationale**:
  - `.page` 补充 `flex: 1 1 auto; min-width: 0; color: var(--dsw-alias-label-primary); font-size: var(--dsh-content-font-size-secondary, 13px); line-height: 1.5;`。
  - `.tool` 从 `26×26px`、`padding: 0` 调整为官方 `28×28px`、`padding: 6px`、`border-radius: var(--dsw-radius-sm, 6px)`、`svg { width: 15px; height: 15px; }`，悬停态限定在 `@media (hover: hover)`。
- **Alternatives considered**: 通过 `className` 复用宿主 CSS Module 哈希类名，因 CSS Module 类名随构建哈希变化且未作为稳定契约导出，故采用官方令牌与等价规则。

### 3. 文件树外层容器与滚动区（`FileNavigator.tsx` 与 `FilesBody.module.css`）

- **Decision**: 在 `[data-dsh-sft-dir-page]` 内按官方结构渲染 `.dsh-sft-dir-content`（`data-files-content`）→ `<aside className="dsh-sft-dir-navigator" data-files-state="tree" data-files-root={dir}>` → `.dsh-sft-dir-body`（`data-files-body`），对齐 `.content`、`.navigator.wholePage` 与 `.body` 样式（`background: var(--dsw-alias-bg-base)`、`padding: 8px 0 8px 8px`、`margin-right: 2px`、`scrollbar-gutter: stable`、`::-webkit-scrollbar-track { margin: 2px; }`）。同时在目录尚未写入 `levels` 时以 `loading: true` 占位，避免首帧闪现「空目录」。
- **Rationale**: 原 `.dsh-sft-dir-body` 仅使用 `padding: 4px 0;` 且缺少 `.content`/`.navigator` 容器及 `scrollbar-gutter: stable`，导致文件树左右缩进、字号行高与滚动条贴边表现与官方文件 Tab 不一致。
- **Alternatives considered**: 仅给 `.dsh-sft-dir-body` 补内边距而不引入 `.content`/`.navigator` 语义层；缺少 `isolation: isolate`、`--dsw-alias-bg-base` 与 `data-files-content`/`data-files-state="tree"` 容器结构在主题切换与滚动布局下不如完整对齐稳定，故采用对齐结构。

### 4. 单测兼容与打包验证

- **Decision**: `tests/support/primitives.ts` 与 `tests/client-bundle.test.ts` 已包含 `FileTypeIcon` 桩；无需修改构建入口，仅需更新与新增 `tests/client-sidebar-file-ops.test.ts` 断言并验证 `pnpm check && pnpm build`。
- **Rationale**: `FileTypeIcon` 属于平台冻结模块 `@deepseek-ai/dsh-client-ui-primitives` 既有导出，不增加新依赖。
