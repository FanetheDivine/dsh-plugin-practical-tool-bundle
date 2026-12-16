# 实机验证报告：简洁模式系统提示词缺陷修复

**Date**: 2026-12-16 | **宿主**: 本地 `dsh` 0.3.0-rc.2 | **Profile**: `rdt-051`（隔离，保留运行供用户复测）

## 环境

- 插件以链接方式安装本 worktree，宿主监听 `dist/`。
- 隔离配置：真实模型停用，`mock` provider 固定回复「mock：已收到」；会话与存储写入 profile，浏览器控制台错误收集开启。
- 验证方式：真实 GUI 新建各预设会话并发送消息，读取 profile 下 `requests.jsonl` 中实际发往模型的系统提示词；另运行后端装载驱动与浏览器路由驱动。
- Windows 完全权限会话中 `bash-instead-of-pwsh` 替换生效，`bash` 可见且 `pwsh` 隐藏；系统提示词中 `tool:bash` 段置空，保留 `tool:pwsh` 段。默认工作区内修改会话保留 `pwsh`。

## 结果

| 用例 | 条件 | 断言 | 结果 |
| --- | --- | --- | --- |
| A1 装载 | 行默认启用 | 根行与九行在 loader 中启用，条目 id 与入口模块名正确 | PASS |
| A2 产物一致 | 同上 | 已安装版本 2.0.13，`dist/index.mjs` 哈希 `3565b6c58176` 与仓库一致 | PASS |
| A3 已删除行 | 同上 | 已移除的行不在 loader（248 条目） | PASS |
| B/C 路由与界面 | GUI 已登录 | `browser-test.mjs` 16 项通过；状态路由九行可用，清理会话、重启、手机样式、官方功能、压缩配置、已删除路由与侧栏文件引用均符合预期 | PASS |
| C4 控制台 | 全部前端操作后 | `console` 与 `pageerror` 错误数为 0 | PASS |
| D1 简洁模式 | `lite` 预设，完全权限，替换生效 | 请求工具表含 `bash`、不含 `pwsh`；`bash` 描述为 Windows Git Bash 说明；`## Background jobs` 出现 1 次，5 条规则各出现 1 次；宿主后台任务原文出现 0 次；`tool:bash` 退出码句出现 0 次；`tool:pwsh` 退出码句与 Windows 被杀进程说明各出现 1 次 | PASS |
| D2 标准模式 | `standard` 预设，完全权限，替换生效 | 请求工具表含 `bash`、不含 `pwsh`；请求工具表包含 `job_output`、`job_list`、`job_kill`；系统提示词各项计数同 D1 | PASS |
| D3 PTC 模式 | `ptc` 预设，完全权限，请求工具表只有 `run_code` | job 工具由 `tools:sdk` 段顶层属性声明；`## Background jobs` 出现 1 次，5 条规则各出现 1 次；宿主原文 0 次；`tool:pwsh` 退出码句与 Windows 被杀进程说明各 1 次（无 `tool:bash` 段） | PASS |
| D4 极简模式 | `minimal` 预设，完全权限 | 请求工具表含 `bash`、不含 `pwsh`；系统提示词保持 46 字符完整提示词 `You are a helpful software engineer assistant.`；`## Background jobs` 与退出码说明均出现 0 次 | PASS |
| D5 工作区内修改 | `lite` 预设，默认沙箱 | 请求工具表含 `pwsh`、不含 `bash`；`## Background jobs` 出现 1 次，5 条规则各出现 1 次；宿主后台任务原文 0 次；`tool:pwsh` 退出码句与 Windows 被杀进程说明各 1 次 | PASS |

## 未覆盖

- 插件管理器中停用与重新启用两行的真机 UI 切换：单元测试覆盖回退与恢复；`rdt-051` 保留运行供人工复测。
- 自建预设与宿主任务类会话：单元测试覆盖多预设与不可见工具场景；真机覆盖简洁、标准、PTC 与极简模式。
- 模型行为与非零退出、被杀进程的实际工具返回：`mock` provider 固定回复，未调用真实模型与命令；退出说明与宿主标记契约由源码核对与单元测试覆盖。

## 复现

1. 按 `real-device-test` 流程运行 `bash .dsh/skills/real-device-test/scripts/setup-env.sh <repo> rdt-051`。
2. 在 profile 目录运行 `node run-test.mjs`，核对 A1 到 A3。
3. 启动 GUI 后运行 `node .dsh/skills/real-device-test/scripts/browser-test.mjs`，核对路由、界面与控制台用例。
4. 在 GUI 新建会话并选择工作区，把访问模式切换为「完全权限」并确认启用，再分别用简洁模式、标准模式、PTC 模式、极简模式发送消息，读取 profile 下 `requests.jsonl` 最后一条请求的 `tools` 与 `system` 内容。
5. 核对系统提示词：完全权限下简洁与标准模式工具表含 `bash`、不含 `pwsh`，简洁、标准、PTC 包含 `## Background jobs` 与 5 条规则全文，宿主后台任务原文 0 次，`Check the [exit code: N] marker on every bash result; investigate failures before moving on.` 0 次，`Non-zero exits are reported as [exit code: N] markers` 与 Windows 被杀进程说明各 1 次；极简模式保持 46 字符提示词。
6. 用默认「工作区内修改」新建简洁模式会话，确认工具表含 `pwsh`、不含 `bash`，后台任务规则仍注入。
