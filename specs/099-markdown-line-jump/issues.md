# Issues: 099-markdown-line-jump

| ID | Date | Summary | Classification | Route | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-23 | 点击带行号的 Markdown 文件（`.md`/`.markdown`）链接时保持或切换至渲染态，将引用行对应的渲染块/条目/代码行/表格行滚动至视口顶部并触发 2 秒渐隐高亮；代码可编辑视图行定位同步改为滚动至视口顶部。 | New Requirement | `/speckit-specify` | Resolved | 已完成纯函数行映射、渲染态零 UI 控制器、源码态自动切回渲染态、代码视图顶部滚动对齐、单测与四重隔离实机验证。 |
