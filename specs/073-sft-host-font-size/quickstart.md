# Quickstart: 验证 073 变更

## 1. 全量单元、产物与格式检查

```sh
pnpm format && pnpm check
```

预期覆盖：

- `tests/sidebar-file-tools-host.test.ts`：不再注册 `/api/dsh-practical-tools/sidebar-file-tools/config` 路由；传入遗留 `config: { fontSize: 16 }` 时 `apply(ctx, config)` 正常激活不报错。
- `tests/client-sidebar-file-tools.test.ts`：`installFontSizeController()` 注入 `<style id="dsh-sft-font-size">`，使用 `var(--dsh-content-font-size, 14px)` 与自适应行高，且不再向 `plugins.row.config` 注册 `sidebar-file-tools` 配置面板。
- `tests/client-bundle.test.ts` & `tests/package-pack.test.ts`：前端按需分包清单为 21 个（不再含 `dist/client.sft-config.js`）。
- `cordis.patch.yml` 行顺序测试：`sidebar-file-tools` 位于 `official-features` 之后、`preset-lite` 之前。

## 2. 真实 DSH 宿主实机验收（`real-device-test`）

1. 使用 `.dsh/skills/real-device-test/scripts/setup-env.sh` 搭建隔离 profile 并启动 GUI。
2. 打开插件管理「DSH实用工具组合包」详情页：
   - 确认「文件能力增强」行位于「官方插件配置」下方、「简洁模式」上方。
   - 确认「文件能力增强」行无「配置」按钮与摘要。
3. 打开工作区右侧文件树与文本文件（`.json`/`.ts` 编辑态、`.md` 预览态与 Diff Tab），在 DSH「设置 → 通用 → 字号大小」调整正文字号（如 18 px、12 px）：
   - 确认右侧文档正文与编辑器 `.cm-editor` 的 `getComputedStyle(...).fontSize` 立即同步为对应像素值，行高自然展开无重叠，无需重载。
   - 确认文件树 `.action`/`.name` 按 `--dsh-content-font-size-secondary` 联动，图标保持 16 px。
   - 在默认 14 px 与 10–22 px 字号下悬停文件树条目时，验证条目高度变化为 0 px，`::after` 竖直 padding 为 `0px`、`fontSize` 等于文件名 `fontSize`，且加宽热区可准确点击插入引用。
