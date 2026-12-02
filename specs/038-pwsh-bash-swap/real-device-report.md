# 实机测试报告：不区分预设用 bash 替换 pwsh 工具

**日期**: 2026-12-02

**宿主**: DSH 0.2.2-rc.5（全局 CLI）

**环境**: 隔离 profile `rdt-038`，插件以链接方式安装当前检出，模型替换为 mock provider，权限默认 `danger-full-access`。

## 结果

| 用例 | 结果 | 观察 |
| --- | --- | --- |
| A1 根行与功能行装载 | PASS | 根行、六个状态路由行与新行 `include:bash-instead-of-pwsh` 全部 `disabled: false`、`fiber.state === 2` |
| A2 已安装产物与仓库一致 | PASS | 版本 2.0.4，`dist/index.mjs` 哈希一致 |
| A3 已删除行不在 loader | PASS | 216 个条目，无历史删除行 |
| R1 五个预设的工具面 | PASS | `standard`、`lite`、`ptc`、`minimal`、`cordis` 均含 `bash`、不含 `pwsh`；工具数分别为 40、21、38、7、39 |
| R2 bash 顶层描述 | PASS | 五个预设均为自带文本，543 字符，写明命令由 Git Bash 执行并给出路径注意事项 |
| R3 系统提示词 | PASS | `standard`、`lite` 装配结果不含 `pwsh`，也不含 Git Bash 或执行器环境说明段；工具声明表同样不含 `pwsh`，`bash` 描述可读到 Git Bash |
| R4 真实命令执行 | PASS | `printf '%s\n' ok && echo "$?"` 输出 `ok` 与 `0`，`sandbox.mode` 为 `danger-full-access` |
| R5 热停用与恢复 | PASS | 同一会话停用行后 `pwsh` 恢复、`bash` 消失、工具数仍 21；重新启用后恢复 `bash` 与精简描述 |
| R6 引擎不可用回退 | PASS | 移走打包引擎后会话可创建，保留 `pwsh`、无 `bash`、工具数 21 |
| B1–B5 既有路由 | PASS | 清理会话 400/200、重启 info、手机样式表、已删除路由 404 |
| C1–C4 前端 | PASS | 侧栏按钮存在、悬停一致、手机断点生效、控制台无 error |

## 验证中发现并修复的缺陷

| 缺陷 | 处理 |
| --- | --- |
| `tools.get(name)` 只读全局层，预设层工具永远不可见 | 改按会话作用域键查询：`tools.get(name, agent)` |
| 两个会话共用同一 `shell` 隔离标签，第二个会话注册 `shell` 冲突 | 每次挂载使用新的隔离标签 |
| `agent/created` 与 `tools/change` 并发触发同一会话重复挂载，日志出现无谓 warning | 按会话串行化挂载（进行中的挂载共用同一 Promise） |
| 宿主包解析只依赖 `DSH_INSTALL_DIR`，缺失时静默失败 | 增加从 CLI 入口向上查找 `@deepseek-ai/dsh` 包的锚点 |

## 与本次改动无关的观察

| 现象 | 说明 |
| --- | --- |
| 状态路由键集用例失败 | 参考脚本 `browser-test.mjs` 仍按六行断言，实际回答含 `slimToolSchema` 共七项；与本改动无关 |
| `worktree-extension.test.ts` 24 项失败 | 本机 bash 5.3 对 `.specify` 脚本第 112 行 `"?(` 的解析回归；换用 bash 5.2 或 CI 不复现 |
| 引擎 warning 未出现在控制台 | 该宿主把 logger 输出送到日志 sink；warning 文本由单元测试断言，实机确认了回退行为 |
| `workspace-write` 未实机验证 | 测试工作区在被拒绝授予 ACL 的盘符上，`SetNamedSecurityInfoW` 返回 Win32 5；沙箱行为由宿主 `tool-bash` 提供，本行未改动该路径 |