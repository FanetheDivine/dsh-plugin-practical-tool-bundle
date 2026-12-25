# Quickstart: 验证功能行图标优化

## 前置条件

- Node.js `>= 24.9.0` 与 pnpm `11.7.0`
- 本机已安装 Chrome（供四重隔离实机 Playwright 测试使用）

## 本地质量门禁

```sh
pnpm format && pnpm run full-check
```

预期结果：

- 类型检查、Biome lint、源码单测、构建与产物打包测试（含 `tests/package-pack.test.ts`）全部以退出码 `0` 通过。

## 隔离实机验证

在当前 worktree 根目录执行 `.dsh/skills/real-device-test/SKILL.md` 规定的四重隔离实机流程：

1. 运行 `bash .dsh/skills/real-device-test/scripts/setup-env.sh` 准备隔离环境。
2. 运行 `node .dsh/skills/real-device-test/scripts/run-test.mjs` 与 GUI 浏览器测试（`gui-up.sh`、`browser-test.mjs`、`gui-down.sh --clean`）。
3. 核对以下检查项：
   - 用例 `E5 插件明细页按目标顺序展示五行且图标互不重复` 通过。
   - 用例 `C4 控制台无 error` 通过。
   - 审视实机截图 `plugin-rows-list.png`，确认 5 行顺序正确，「简洁模式」（33×33 四色四角星）、「Agent 优化」（暖橙齿轮 + 紫蓝星芒）、「体验优化」（蓝靛三轨滑块）与「小工具」「官方插件配置」均加载正常且区分清晰。
