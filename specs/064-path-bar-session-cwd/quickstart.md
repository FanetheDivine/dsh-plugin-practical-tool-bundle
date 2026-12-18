# Quickstart: 路径栏按会话当前工作目录解析跳转

## 前置条件

- 在特性 worktree 中安装依赖并构建前端产物。
- 会话初始目录为仓库根目录，当前工作目录切换到 `worktrees/<feature>`。

## 自动化验证

```sh
pnpm format && pnpm check
pnpm build
```

期望：全部测试通过，`client-sidebar-file-ops.test.ts` 覆盖投影优先与路径栏新开 Tab 场景。

## 手工验证

1. 在 DSH Web/Desktop 打开右侧「文件」Tab，确认顶部路径栏显示会话当前工作树目录。
2. 点击路径栏，删除末尾的 `worktrees/<feature>` 段，保留仓库根目录并回车。
3. 期望：右侧栏新增目录浏览 Tab 显示仓库根目录，原「文件」Tab 保留。
4. 在路径栏提交当前工作树目录。
5. 期望：切回原生「文件」Tab，不新增重复目录浏览 Tab。
6. 在当前工作树目录尝试通过文件树删除或重命名该目录本身。
7. 期望：按工作区根目录保护规则拦截。
