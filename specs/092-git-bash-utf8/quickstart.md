# Quickstart: Windows Git Bash UTF-8 注入隔离实机验证

## 前置条件

1. 已通过 `pnpm format && pnpm run full-check`（退出码 `0`）生成最新 `dist/`。
2. 按 `.dsh/skills/real-device-test/SKILL.md` 初始化四重隔离 DSH `0.3.0-rc.2` 环境与隔离 GUI。
3. **关键隔离条件**：通过覆盖隔离进程或临时 `HOME` / `USERPROFILE`（或仅在独立无 `.bashrc` / `.inputrc` 环境下启动的隔离 Git Bash）确保 `~/.bashrc` 不参与掩盖，验证插件自身注入的 `LANG=C.UTF-8`。

## 验证场景

### 场景 A：侧栏终端 Git Bash 自动获得 `LANG=C.UTF-8` 且中文退格不乱码

1. 在隔离 DSH GUI 中新建会话并打开右侧栏终端，确认进入 `bash --norc --noprofile -i`（或临时隔离 `HOME` 下的 `bash -i`）。
2. 执行 `echo "LANG=$LANG"`，预期输出 `LANG=C.UTF-8`。
3. 粘贴 `你好世界`（不回车），逐次按 4 次 `Backspace`，预期每次精确删除 1 个汉字并回到 `$ `，无残缺字节、无光标偏移且 `$ ` 完整。

### 场景 B：停用 `sidebar-file-tools` 行后恢复宿主原行为

1. 在插件页关闭 `sidebar-file-tools` 行并等待生效。
2. 新开终端并启动无 `~/.bashrc` 的 `bash --norc -i`，执行 `echo "LANG=$LANG"`，预期不再由插件注入 `C.UTF-8`（回到原宿主环境状态）。
3. 重新启用 `sidebar-file-tools` 并检查控制台 `consoleErrors === 0`。

### 场景 C：基准回归

1. 运行隔离实机全量基线 `node run-test.mjs` 与 `node browser-test.mjs`，预期全量 PASS 且零错误。
2. 清理全部隔离目录与临时目录。
