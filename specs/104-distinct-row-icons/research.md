# Research: 区分「简洁模式」与「性能优化」功能行图标

## Repository Findings

- `rows/lite-preset/icon.svg` 当前为 36×36 蓝紫渐变圆角方块加白色闪电，`<title>` 为 `Concise mode preset`。
- `rows/perf-optimization/icon.svg` 当前为 36×36 绿青渐变圆角方块加白色闪电，`<title>` 为 `Performance optimization`。
- 两行图标均通过 `package.json` `exports` 的 `./lite-preset/icon` 与 `./perf-optimization/icon` 导出，随 `files` 中 `rows` 进包。
- `docs/how-it-works.md`、`docs/development.md` 与 `docs/i18n.md` 未记录单个行图标的图形内容，仅记录图标路径约定。
- `tests/package-pack.test.ts` 校验行元数据与图标资产进包，不校验图形内容。
- 其余行图标风格：36×36 `viewBox`、`role="img"`、英文 `<title>`、渐变圆角主体加白色图形。
