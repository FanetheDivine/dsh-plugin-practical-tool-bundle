# Research: 悬停 @ 按钮贴近名称并呈绿色

## Research Findings

### 宿主文件树行结构

- 宿主 `dsh-client-ui-sidebar-files` 的 `FileTree` 行为 `li[data-files-entry][data-files-path] > div`；行容器为 `display: flex`。
- 行容器首个子节点为主操作按钮 `button.action`，样式为 `flex: 1; display: flex; align-items: center; gap: 6px; padding: 5px 10px`，内部依次为图标与 `span.name`。
- 行容器第二个子节点为 `div.accessory`，位于行最右侧；不可打开文件使用 `span.action` 承载图标与名称。
- 当前 @ 按钮追加在行容器末尾，位于 `div.accessory` 之后，因此显示在行最右侧。

**决策**: 将 @ 按钮追加到行容器首个主操作元素内部、名称文本之后，复用主操作元素的 `gap: 6px` 形成名称右侧小间距；若无可用主操作元素则回退追加到行容器。按钮仍常驻并保留布局宽度，通过 CSS `visibility`、`opacity` 与 `pointer-events` 仅在行悬停时显示。

**备选方案**: 通过绝对定位按名称宽度计算按钮位置。否决原因：需要监听尺寸变化并在省略号截断时持续同步，复杂且脆弱。

### 嵌套按钮点击隔离

- 主操作元素在可打开文件与目录行上是 `<button>`，@ 按钮作为其子节点形成嵌套按钮。
- 在 Chrome 中验证：点击启用态内层按钮后，文档捕获阶段调用 `preventDefault` 与 `stopPropagation` 可阻止事件到达外层按钮处理器；点击禁用态内层按钮不会触发任何点击事件，也不会激活外层按钮。

**决策**: @ 按钮保持原生 `button` 元素，将文档点击委托改为捕获阶段，在命中 @ 按钮时调用 `preventDefault` 与 `stopPropagation`，阻止宿主打开文件或展开目录；禁用态依赖原生 `disabled` 行为，仍保留可见禁用反馈。

**备选方案**: 继续把按钮放在主操作元素外并用负边距或覆盖层调整位置。否决原因：无法可靠贴近动态宽度的名称，并可能遮挡宿主附加槽位。

### 绿色悬停令牌

- 宿主主题提供状态色令牌 `--dsw-alias-state-success-primary`，深浅主题均有定义。
- 当前按钮自身 hover 使用 `--dsw-alias-label-primary`；行悬停显示按钮时使用 `--dsw-alias-label-tertiary`。

**决策**: 仅将 `.dsh-sft-mention:hover` 的文字颜色改为 `var(--dsw-alias-state-success-primary)`，移除 `:not(:disabled)` 限制，使禁用态悬停也显示绿色并保留透明度反馈；行悬停显示按钮时的基础色保持 `--dsw-alias-label-tertiary`。

**备选方案**: 硬编码绿色色值。否决原因：无法跟随宿主主题与主题切换。

## Open Questions

*无。*
