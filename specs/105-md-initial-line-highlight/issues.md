# Issues: fix/105-md-initial-line-highlight

| ID | Date | Summary | Classification | Route | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-25 | Windows 顶部路径栏打开文件预览时先显示 `/` 后跳变为 `\`，需在 `path-bar-edit.tsx` 对 Windows 盘符与 UNC 路径统一为 `\` 展示以消除闪烁 | New Requirement | /speckit-specify | Resolved | 宿主 `TextPreview` 在 `stat` 返回前先传出 URI `/` 路径，返回后再更新为原生 `\` 路径；`resolvePathBarLabelText` 原样读取导致输入框跳变 |
