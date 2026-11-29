# 快速验证：简洁模式预设

**Feature**: `feat/035-lite-preset` | **Date**: 2026-11-29

## 静态验证

```sh
pnpm format && pnpm check
pnpm build
```

期望：

- `pnpm check` 通过类型检查、lint 与 `code` project。
- `pnpm build` 产出 `dist/lite-send-message.mjs`、`dist/codex-behavior.mjs`，`dist` project 通过。
- 新增的 lite 声明、send_message 与三段测试通过。

## 真机验证

1. 用 `real-device-test` 的 `setup-env.sh` 建 profile `rdt-lite`，再建一个不安装本包的 `rdt-official` 对照 profile。
2. lite 会话：GUI 选择「简洁模式」发送一条消息，读取 `requests.jsonl`。
   - 预设贡献工具为契约里的 16 个名字；会话目录另含宿主全局工具。
   - 系统提示词含三个阶段各一次，顺序为响应性、进度更新、止损收敛；无 `{{model}}` 与模型名。
3. standard 会话：两个 profile 各发一条消息，比较系统提示词文本，必须逐字一致。
4. 清理：结束 GUI 进程，删除两个 profile。

## 失败处理

- lite 工具数不符：核对 `preset-lite` 的 `plugins` 清单与模块停用表达式。
- 三段缺失：确认 `codex-behavior` 子行已挂到 lite，且模块入口已登记。
- standard 不一致：检查是否有行仍在改写 `preset-standard`。