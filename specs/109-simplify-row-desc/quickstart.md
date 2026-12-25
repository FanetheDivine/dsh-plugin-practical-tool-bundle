# Quickstart: 验证功能行标题与精简描述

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

在当前 worktree 根目录依次执行：

```sh
eval "$(.dsh/skills/real-device-test/scripts/setup-env.sh --export)"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(.dsh/skills/real-device-test/scripts/gui-up.sh)"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
```

验证完毕后停止并清理隔离环境：

```sh
.dsh/skills/real-device-test/scripts/gui-down.sh --clean
```

核对项：

1. `run-test.mjs` 与 `browser-test.mjs` 全部用例以退出码 `0` 通过（含 `E3 配置面板渲染并实时开关能力` 与 `C4 控制台零报错`）。
2. 实机截图 `e5-row-icons-page.png` 中，Plugins 明细页各功能行标题与精简描述展示完整清晰。
