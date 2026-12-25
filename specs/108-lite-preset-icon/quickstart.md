# Quickstart: 验证简洁模式功能行图标

## 前置条件

- Node.js `>= 24.9.0` 与 pnpm `11.7.0`
- 本机已安装 Chrome（供隔离实机 Playwright 测试使用）

## 本地质量门禁

```sh
pnpm format && pnpm run full-check
```

预期结果：

- 类型检查、Biome lint、源码单测、构建与产物打包测试（含 `tests/package-pack.test.ts`）全部以退出码 `0` 通过。

## 隔离实机验证

在当前 worktree 根目录运行隔离实机测试：

```sh
node .dsh/skills/real-device-test/scripts/run-test.mjs
```

核对项：

1. 用例 `E5 简洁模式与性能优化行显示不同图标` 通过。
2. 用例 `C4 控制台无 error` 通过。
3. 审视测试产物中的 `e5-row-icons.png` 截图，确认「简洁模式」行显示无底板四色舒展四角星，与相邻「性能优化」实心蓝紫方块闪电图标清晰区分。
