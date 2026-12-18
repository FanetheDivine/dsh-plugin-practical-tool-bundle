# 验证指南：GUI 端口占用时的系统分配回退

## 前置条件

- 仓库依赖已安装，`pnpm format && pnpm check` 可运行。
- 自动化验证通过 `tests/gui-up.test.ts` 完成，无需真实宿主。

## 自动化验证

```sh
pnpm format && pnpm check
```

预期：

- `tests/gui-up.test.ts` 覆盖空闲端口、占用回退、端口来源顺序、日志缺少地址与 token 失败、系统分配端口时日志无地址失败。
- `typecheck`、`lint` 与全部 `test:code` 用例通过。

## 实机验证（可选）

1. 在 Git Bash 中先启动一个监听 `3210` 端口的进程。
2. 执行 `eval $(bash .dsh/skills/real-device-test/scripts/gui-up.sh <profile名>)`。
3. 预期：
   - 占用 `3210` 的进程保持运行。
   - `echo $RDT_GUI_PORT` 输出非 `3210` 的空闲端口。
   - `$RDT_GUI_URL` 中的端口与 `RDT_GUI_PORT` 一致，浏览器可打开页面。
4. 结束 GUI 时按 `$RDT_GUI_PORT` 查找并终止进程。
