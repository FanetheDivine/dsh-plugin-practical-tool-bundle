# Quickstart: 升级 DSH 0.4.0-alpha.2 与直接删除会话验证

## 1. 静态与单测门禁

```sh
pnpm install
pnpm peers check
pnpm format && pnpm run full-check
```

预期：全部命令退出码为 `0`，无未满足 peer 依赖，产物与版本校验全通。

## 2. 隔离实机端到端验证

```sh
eval "$(.dsh/skills/real-device-test/scripts/setup-env.sh --export)"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(.dsh/skills/real-device-test/scripts/gui-up.sh)"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
```

验证重点：

1. `$RDT_DSH_PKG` 解析版本为 `0.4.0-alpha.2`，`run-test.mjs` 与 `browser-test.mjs` 全部用例通过，控制台 `console.error` 与 `pageerror` 为 0。
2. 通过页面调用 `/api/dsh-practical-tools/sidebar-file-tools/file` 与 `/ops/*` 验证工作区内相对路径读写与工作区根目录防删/防改名保护（返回 `workspace-root-protected`）。
3. 在隔离 profile 下创建测试会话，通过「清理会话」触发直接删除（不经过归档），确认非保护空闲会话立即被永久删除，运行中或当前打开会话被保留。

## 3. 清理隔离环境

```sh
.dsh/skills/real-device-test/scripts/gui-down.sh --clean
```
