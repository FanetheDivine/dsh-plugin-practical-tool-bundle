# Quickstart: 验证前端按需加载与实机回归测试

**Feature**: `060-lazy-load-client` | **Date**: 2026-12-17

## 1. 构建与静态检查

在 worktree 根目录执行：

```sh
pnpm format
pnpm check
pnpm build
```

验证预期：
- `typecheck`、`lint`、`test:code`、`test:dist` 全部通过。
- `dist/client.js` 体积显著缩减（仅含入口、字典与状态轮询）；`dist/client.*.js` 含功能分包、`cm-core`、`editor`、配置分包与 10 个独立语言分包。
- `tests/package-pack.test.ts` 验证全部 `dist/client.*.js` 均打入 npm tarball。

## 2. 实机功能回归与性能复测（DSH 0.3.0-rc.2）

保持已建立的两个隔离 profile（保留现场）：
- 对照组：`rdt-bench-no-plugin`
- 实验组：`rdt-bench-with-plugin`（将 link 目标临时指向或确认本 worktree `dist/`，或测试前构建对应产物；回归完成后确保不删除两个 profile）

### 功能回归验证

1. 对 `rdt-bench-with-plugin` 启动 GUI 并执行 `browser-test.mjs` 全量用例（`A3`、`C1`~`C8`、`B1`~`B7`）。
2. 在页面中分别验证：
   - 仅打开首页不打开文件时，Network 中无 `client.editor.js` 与 `client.lang-*.js` 请求。
   - 打开 `.ts` 文件进入编辑态，仅拉取 `client.cm-core.js`、`client.editor.js` 与 `client.lang-javascript.js`，不拉取无关语言包；语法高亮、注释切换（`Ctrl+/`）、保存与选中文本引用正常工作。
   - 打开 `.vue` 文件，自动按需补齐关联子语言分包并高亮。

### 性能对比复测

运行对比脚本分别测量 `rdt-bench-no-plugin` 与 `rdt-bench-with-plugin`：
- 首屏 JS 传输/解压体积与加载耗时
- 首次打开侧边栏耗时
- 首次选中「文件」耗时、主线程 `ScriptDuration` / `RecalcStyleDuration` / `LongTask` 数量
- 首次打开代码文件耗时

测试完成后停止后台测试 GUI 进程，保留两个对比 profile 现场供查验。
