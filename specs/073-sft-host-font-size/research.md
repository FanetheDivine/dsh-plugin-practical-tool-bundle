# Research: 文件能力增强复用 DSH 正文字号与行顺序调整

## Decision 1: 右侧文档区直接绑定 `--dsh-content-font-size` 的 CSS 策略

- **Decision**: 在 `src/client/sidebar-file-tools/font-size.ts` 中移除配置拉取与轮询逻辑，保留静态样式注入控制器 `installFontSizeController()`（导出 `FONT_SIZE_STYLE_ID` 与 `HOST_FONT_SIZE_CSS` / `buildHostFontSizeCss()`），向 `<style id="dsh-sft-font-size">` 注入以 `var(--dsh-content-font-size, 14px)` 为字号、`1.6` 为行高的样式，作用域限定在 `[data-textpreview-body]` 及其内的 `[data-textpreview-plain]`、`[data-code-preview]`、`.cm-editor`、`pre`、`code`（覆盖独立 Diff Tab）；同时将 `src/client/sidebar-file-tools/editable-document.tsx` 中 `.dsh-sft-cm-host .cm-editor` 的 `font` 声明由 `var(--dsw-font-markdown-code-block)` 调整为沿用等宽字体族并配合 `var(--dsh-content-font-size, 14px)` 与行高 `1.6`。
- **Rationale**:
  - 实机测试 DSH `0.3.0-rc.2` 证实：DSH 通用设置「字号大小」在 `document.body` 上实时维护 `--dsh-content-font-size`（10–22 px，默认 14 px），因此纯 CSS 变量引用即可在同页实时联动，无需任何 HTTP 请求或 `focus`/`visibilitychange` 轮询。
  - 原 `.dsh-sft-cm-host .cm-editor` 使用 `font: var(--dsw-font-markdown-code-block)` 把字号与行高写死为 `11px / 19px`，仅覆盖 `font-size` 会导致大字号下行距挤压；同步放开 `line-height: 1.6` 与宿主 `TextPreview.module.css` `.body` 对齐，确保 10–22 px 全范围行距舒适。
  - 继续使用 `<style id="dsh-sft-font-size">` 并在行停用或浏览器卸载时调用 `remove()`，确保停用 `sidebar-file-tools` 后宿主原始样式立即完整恢复，且不波及文件树或对话消息区。
- **Alternatives Considered**:
  - 仅修改 `editable-document.tsx` 的 `.cm-editor` 样式：无法覆盖宿主只读 `[data-textpreview-plain]`、`[data-code-preview]` 及预览中的 `pre`/`code`，会导致编辑态与只读态字号跳变。

## Decision 2: 彻底移除插件行字号配置项、路由与分包

- **Decision**:
  - 删除 `src/sidebar-file-tools/config.ts` 与 `src/client/sidebar-file-tools/config-panel.tsx`。
  - 在 `src/rows.ts` 移除 `SIDEBAR_FILE_TOOLS_CONFIG_PATH`；在 `src/sidebar-file-tools/index.ts` 移除 `GET/POST /api/dsh-practical-tools/sidebar-file-tools/config` 路由注册，并保留 `apply(ctx)` 不对旧 profile 残留的 `config.fontSize` 做报错校验。
  - 在 `src/client/sidebar-file-tools/index.tsx` 移除 `LazySidebarFileToolsConfigPanel` 与 `plugins.row.config` 槽位注册，改为直接挂载 `installFontSizeController()`；在 `src/client/sidebar-file-tools/sft-styles.ts` 移除 `SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY`；在 `src/client/locales.ts` 移除 16 个 `sidebarFileTools.config.*` 字典键（中英文同步清理）。
  - 在 `tsdown.config.ts` 移除 `client.sft-config.js` 分包配置，并在 `tests/client-bundle.test.ts` 与 `tests/package-pack.test.ts` 同步更新预期分包列表（22 个减至 21 个）。
- **Rationale**: 移除未使用的服务端路由、前端按需分包与 32 条冗余词条，保持运行时精简且打包体积更小；`cordis` 行停用/旧配置兼容无需 schema 校验即可自然忽略残留 `config.fontSize`。
- **Alternatives Considered**:
  - 仅隐藏前端按钮而保留后端路由：会留下无消费者调用的死代码与多余分包，不符合最小化与整洁要求。

## Decision 3: `cordis.patch.yml` 行排序规则

- **Decision**: 检查全仓库 `plugins.row.config` 槽位注册（`src/client/official-features.tsx` 与待移除的 `src/client/sidebar-file-tools/index.tsx`），确认变更后仅 `official-features` 拥有配置页。将 `cordis.patch.yml` 中 `sidebar-file-tools` 行移动至 `official-features` 之后、`preset-lite` 之前。
- **Rationale**: DSH 插件管理详情页 `PluginManagerPage.tsx` 按 `cordis.patch.yml` 的 `insert` 声明顺序渲染行列表。调整后顺序为：根行 `dsh-plugin-practical-tool-bundle` → `official-features` → `sidebar-file-tools` → `preset-lite` → 其余无配置页行。
- **Alternatives Considered**: 无。

## Decision 4: 消除文件树 `@` 悬停高度波动并同步文件名字号与扩大热区（I-001）

- **Decision**: 在 `src/client/sidebar-file-tools/hover-mention.ts` 中调整 `MENTION_STYLE_CSS` 与 `resolveMentionHitBox`：
  - `::after` 移除固定 `height: 20px;`，保留 `padding: 0 8px;`（竖直内边距 `0`，水平内边距由 `5px` 增至 `8px`）、`min-width: 28px;`（原 `20px`）、`align-self: stretch;`、`font: inherit; font-weight: 500; line-height: 1;`（替代原 `font: var(--dsw-font-xxxs-strong-11)`）。
  - `resolveMentionHitBox` 垂直方向直接取整行主操作元素高度（`top = actionRect.top`、`bottom = actionRect.bottom`），水平方向使用 `DEFAULT_AT_WIDTH = 28` 与 `HIT_PADDING_X_PX = 4`（`left = Math.max(labelRect.right + 1, rawLeft - HIT_PADDING_X_PX)`、`right = Math.min(actionRect.right, rawLeft + atWidth + HIT_PADDING_X_PX)`）。
- **Rationale**:
  - 在 DSH 默认正文字号 `14px` 下，宿主 `FilesBody.module.css` 为文件树设置 `font-size: var(--dsh-content-font-size-secondary, 13px); line-height: 1.5;`，因此 `.name` 的行框高度为 `19.5px`（加 `.action` 上下 `5px` padding 后总高 `29.5px`）。原 `::after` 写死 `height: 20px`，悬停出现时把 `.action` 内容区从 `19.5px` 撑到 `20px`，引起下方条目垂直跳动；正文字号更小（如 10–12 px）时跳动可达 3.5–4 px。
  - 改为 `line-height: 1; padding: 0 8px; font: inherit; font-weight: 500;` 后，伪元素固有高度仅 `1em`（10–22 px 全档位均严格 `<= max(16px 图标, 1.5em 文件名)`），绝不撑高 `.action`；`align-self: stretch;` 使 `::after` 在纵向上顶满 `.action` 内容区高度且内部居中，`@` 字号始终等于文件名字号；`resolveMentionHitBox` 同步扩大水平点击区并占满整行高度，避免边缘漏点。
- **Alternatives Considered**:
  - 使用负垂直外边距（`margin-block: -5px`）跨入 `.action` padding：会隐式耦合宿主 `FileTree.module.css` 的 `5px` padding，宿主调整行内边距时容易溢出；采用 `align-self: stretch` + 整行热区高度更稳健。
