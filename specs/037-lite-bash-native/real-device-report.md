# 实机验证报告：简洁模式在 Windows 使用 dsh-bash-native 的 bash

**Feature**: `feat/037-lite-bash-native` | **Date**: 2026-12-02

## 环境

| 项 | 值 |
| --- | --- |
| 宿主版本 | 0.2.2-rc.5 |
| 平台 | Windows 10/11 x64 |
| profile | `rdt-037-lite-bash`（web 模板，隔离会话、存储、凭据与 mock provider） |
| 插件安装 | 链接到 `worktrees/037-lite-bash-native` |
| 依赖 | dsh-bash-native 0.3.8（安装体积 51.1 MB） |

## 用例与结果

| 编号 | 用例 | 断言 | 结果 |
| --- | --- | --- | --- |
| E1 | 插件装载 | 根行与六个功能行在 loader 中启用；已安装产物与仓库 dist 一致 | PASS |
| E2 | lite 预设健康 | `agentPresets.list()` 中 `lite` 存在且 `broken` 为空 | PASS |
| E3 | lite 工具面（引擎正常） | 会话工具 21 个 = 16 预设 + 5 宿主全局；含 `bash`，不含 `pwsh` | PASS |
| E4 | 系统提示词 | 含 `bash-native:environment` 与 `tool:bash`，不含 `tool:pwsh` | PASS |
| E5 | POSIX 命令 | `printf "$BASH_VERSION"` 输出 `5.3.20(1)-release`；管道 `grep`、`test -d .` 正常，退出码 0 | PASS |
| E6 | 后台任务 | `run_in_background` 返回 `bash-e72e191863064bf2`，`job_output` 读到 `bg-done` | PASS |
| E7 | 组合清单 | `lite-bash-shell` 下执行器 `dsh-plugin-practical-tool-bundle/lite-bash-executor` 启用，`tool-pwsh` 停用 | PASS |
| E8 | 引擎失败回退 | 重命名 `engine/win32-x64/rubash.exe` 后重启：工具面 16 预设 + 5 全局，含 `pwsh`、不含 `bash`；无执行器行；提示词为 `tool:pwsh` | PASS |
| E9 | 引擎恢复 | 还原引擎后重启：工具面切回 `bash`，命令再次成功 | PASS |
| E10 | 沙箱模式 | `danger-full-access` 下结果 `sandbox.mode = danger-full-access`，`denied: false` | PASS |

## 说明

- `workspace-write` 下的 ACL 准备在测试进程报 `SetNamedSecurityInfoW failed (Win32 5)`，命令未执行。这是测试进程缺少修改工作区 ACL 的权限，宿主 `pwsh` 工具在同一环境表现相同；插件未改变沙箱路径。桌面应用默认 `danger-full-access`，实际执行通过。
- 引擎失败时 warning 由 `ctx.logger.warn` 发出；`runProfile` 未配置持久日志，实机输出中未捕获该行。warning 文本、次数与内容由 `tests/lite-preset.test.ts` 覆盖。
- 其它预设（`standard`、`ptc`、`minimal`、`cordis`）的声明未被改动，由声明测试与组合测试覆盖；本轮未重复启动 GUI 查看。

## 结论

Windows 简洁模式在引擎正常时提供 rubash `bash`，工具面与提示词一致；引擎不可用时回退 `pwsh`，预设保持健康。依赖、执行器桥接与注册模块在真实宿主中可用。