# Quickstart: 简洁模式在 Windows 使用 dsh-bash-native 的 bash

## 前置

- Windows 10/11 x64。
- Node >=24.9，pnpm 11。
- 本机已安装与 `@deepseek-ai/dsh-agent` 对齐的 DSH。
- 首次安装需要网络下载 dsh-bash-native 0.3.8（约 51 MB）。

## 构建与单元验证

```sh
pnpm install
pnpm check
pnpm build
```

预期：

- `dist/lite-preset.mjs`、`dist/lite-preset.d.ts`、`dist/lite-bash-executor.mjs` 生成。
- `tests/lite-preset.test.ts` 覆盖两种引擎状态与三种平台组合。
- 探针测试用临时文件与假进程接缝覆盖缺文件、大小不符、哈希不符、启动失败与成功。

## 真机验证

用 `real-device-test` 的 `setup-env.sh` 建隔离 profile，安装本包并重启 GUI。

### 用例 1 工具面

1. 新建简洁模式会话。
2. 读取请求工具列表：
   - 恰为 16 个。
   - 含 `bash`，不含 `pwsh`。
3. 系统提示词含 bash 环境段，不含 `tool:pwsh` 段。

### 用例 2 POSIX 命令

在简洁模式会话调用 `bash`：

```sh
printf '%s\n' ok && echo "$?"
printf 'a\nb\n' | grep b
test -d . && echo yes
```

预期输出与退出码符合 POSIX；诊断名称使用 bash。

### 用例 3 权限与后台

- `workspace-write`：写工作区外文件被拒绝，结果带沙箱标记。
- `danger-full-access`：同一写入成功。
- `run_in_background`：`sleep 2; echo done` 返回 job，`job_output` 能读取。

### 用例 4 引擎失败回退

1. 在隔离 profile 中把 `dsh-bash-native/engine/win32-x64/rubash.exe` 改名。
2. 重启 GUI，新建简洁模式会话。
3. 预期：
   - 工具列表 16 个，含 `pwsh`，不含 `bash`。
   - 日志出现一条 `lite: bash engine unavailable, keeping pwsh.` warning。
   - 预设列表里简洁模式可用。
4. 恢复文件并重启，工具列表切回 `bash`。

### 用例 5 其它预设

- 标准模式新建会话：工具面与改动前一致。
- PTC 预设正常。
- 非 Windows 平台（CI 或 Linux 检查）：`lite` 使用宿主 `bash`，不加载执行器行。

## 失败排查

| 现象 | 检查 |
| --- | --- |
| `lite` 未注册 | 包是否包含 `./lite-preset` 导出；`cordis.patch.yml` 的 `name` 是否指到本包 |
| 预设 broken | 日志中的行诊断；执行器桥接是否能解析 `dsh-bash-native` |
| 仍出现 `pwsh` | 引擎探针失败原因；是否未重启 |
| `bash` 调用失败 | 引擎文件、锁哈希、执行器日志 |
| 工具数不是 16 | 组合输出中的 `tool-pwsh` 与组是否互斥 |