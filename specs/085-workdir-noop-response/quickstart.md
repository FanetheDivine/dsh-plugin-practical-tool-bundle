# Quickstart & Verification Guide: change_workdir 无变化提示

**Feature**: `fix/085-workdir-noop-response` | **Date**: 2026-12-21

## 自动化验证

```sh
# 1. 格式化与源码检查
pnpm format && pnpm check

# 2. 完整构建与产物测试
pnpm run full-check
```

## 重点测试场景

1. 工作区子目录内调用 `change_workdir` 传 `path: "."`，返回 `You are still in <子目录>. The workspace root is <工作区根>.`，`cwd` 与 `workspace` 正确，无变更事件。
2. 工作区根目录内传 `path: "."` 或省略 `path`，返回根目录对应的 `You are still in ...`，无变更事件。
3. 工作区子目录内传当前目录的绝对路径，返回同一无变化提示。
4. 从根目录切到子目录返回 `Working directory changed`；从子目录复位到根目录返回 `Working directory reset to workspace root`。
5. 越界、不存在、非目录、非法参数与缺少上下文继续返回原有错误码与错误消息。
