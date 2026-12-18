# Quickstart: 按 README 调整功能行顺序

## 验证步骤

1. 在 `worktrees/077-reorder-row-descriptions` 运行全量质量门禁：

```bash
pnpm format && pnpm run full-check
```

预期：`tsc`、`biome`、`test:code`、构建与 `test:dist` 全部通过，退出码为 `0`。

2. 核对运行中实机 GUI 的 Plugins 页展开顺序：
   - 保持实机 GUI 进程运行。
   - 刷新浏览器并打开本插件详情或功能行列表。
   - 预期顺序为 `官方插件配置` → `优化Agent工具` → `文件能力增强` → `简洁模式` → `性能优化` → `加载项目 Claude 技能` → `重启按钮` → `一键清理会话` → `推理报错自动重试` → `手机大按钮`。
