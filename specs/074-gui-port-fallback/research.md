# 研究记录：GUI 端口占用时的系统分配回退

## 宿主对 `--port 0` 的支持

- 决策：占用时以 `--port 0` 启动。
- 理由：`.dsh/skills/real-device-test/scripts/run-test.mjs` 已用 `--port 0` 启动宿主，宿主会把实际监听地址写入启动日志。
- 备选：在脚本内循环探测其他固定端口。放弃，逻辑更复杂且并发时仍可能冲突。

## 实际端口来源

- 决策：从 `gui-run.log` 的 `http://127.0.0.1:<端口>` 地址解析实际端口。
- 理由：`gui-up.sh` 已从日志提取该地址，解析结果与宿主实际监听一致。
- 备选：从 `netstat` 按 PID 反查端口。放弃，`nohup` 启动的 `$!` 在 Windows 下未必等于监听端口的进程号。

## 占用检测

- 决策：保留 `netstat -ano | grep ":$PORT " | grep -q LISTENING`，期望端口为 `0` 时跳过检测。
- 理由：与现有脚本一致，仅将占用分支从终止进程改为将 `PORT` 置 `0`。
- 备选：改用连接探测。放弃，需引入额外网络读写依赖。

## 测试方式

- 决策：PATH 桩命令（`cygpath`、`netstat`、`taskkill`、`dsh`）配合临时 `DSH_HOME`。
- 理由：脚本依赖 Windows 命令，POSIX sh 桩命令可在 Linux CI 与 Windows Git Bash 下验证端口选择、参数传递、导出值与未调用 `taskkill`。
- 备选：仅在实机手测。放弃，不符合宪章原则 II 的自动化测试同步要求。
