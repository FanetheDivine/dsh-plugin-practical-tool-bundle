# Quickstart Verification: 迁移插件模板测试体系、隔离实机脚本、轮询脚本与宪章 v3.0.0

## 1. 本地全量质量门禁

```sh
pnpm format && pnpm run full-check
```

预期：退出码 `0`；`test:code` 无假 DOM、`renderToStaticMarkup`、CSS 源码字面值、宿主机探测跳过与真实短延时；`test:dist` 校验 `tsdown.config.ts` 与 `package.json` `exports` 派生的全部构建产物及 tarball 进出包边界通过。

## 2. 非 TTY 轮询脚本契约验证

使用临时 `WORKTREE_GH` 桩脚本分别验证：

1. `.specify/scripts/wait-pr-checks.sh --interval 1 99`：初始 `no checks reported` → 多轮重复 `pending` 零重复刷屏 → 状态变化单行输出 → 全部通过退出 `0`；任一 `fail` 快速失败退出 `1`；连续报错达上限退出 `1`。
2. `.specify/scripts/wait-pr-merge.sh --initial-interval 1 --max-errors 2 99`：未变化周期静默，终态输出 `MERGED` / `CONFLICTING` / `FEEDBACK` 并退出 `0`。
3. `.specify/scripts/wait-ci-run.sh --interval 1 12345`：启动、状态变化与终态各输出单行，成功退出 `0`，失败退出 `1`。

## 3. 四重隔离实机端到端验证

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-084")"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
bash .dsh/skills/real-device-test/scripts/gui-down.sh "$RDT_PROFILE"
rm -rf "$RDT_RUN_ROOT"
```

预期：

- `run-test.mjs` 通过 A1（隔离不变量 + 根行与功能行激活 + 宿主版本对齐）、A2（产物一致）、A3（已删除旧行不存在）。
- `browser-test.mjs` 通过 A3–A4、B1–B8、C1–C8（含 C4 控制台与页面 0 error）、E1–E3，截图与报告写入 `$RDT_PROFILE_DIR`。
- `gui-down.sh` 停止 `$RDT_GUI_PID` 并删除 `gui.pid`，`$RDT_RUN_ROOT` 可立即删除；本机 `~/.dsh` 与项目仓库无任何修改。
