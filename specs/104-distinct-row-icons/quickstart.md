# Quickstart: 验证功能行图标区分

## 前置条件

- 仓库依赖已安装。
- 本机已安装 Chrome，隔离实机流程见 `.dsh/skills/real-device-test/SKILL.md`。

## 构建与质量门禁

```sh
pnpm format && pnpm run full-check
```

预期退出码为 `0`，打包产物包含两个行图标文件。

## 隔离实机验证

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-$(date +%Y%m%d-%H%M%S)")"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
bash .dsh/skills/real-device-test/scripts/gui-down.sh "$RDT_PROFILE"
```

预期结果：

- 插件管理页「简洁模式」行显示谷歌 Gemini 蓝紫粉渐变圆角方块内白色谷歌 Gemini 四角星图标，视觉大小与性能优化行一致。
- 插件管理页「性能优化」行显示蓝紫渐变闪电图标。
- 两行图标地址不同且均成功加载，控制台报错数为 `0`。
