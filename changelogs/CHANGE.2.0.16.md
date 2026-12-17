# Changelog

## [2.0.16] - 2026-12-17

## Unreleased

- 右侧文件树悬停 @ 按钮改为紧跟名称右侧显示，鼠标悬停在 @ 上时以绿色高亮。
- 客户端采用分级按需分包，首屏入口 `dist/client.js` 仅负责状态轮询并懒加载对应功能与配置子分包；代码编辑器以纯文本优先挂载并按需热注入 10 种语言支持，文件树监听按增量记录局部更新并批量合并能力检查。
- 文件能力增强支持文件与文件夹行内重命名（同步迁移已打开 Tab 与未保存草稿）、单级与 `/xx/xx` 多级路径行内新建、永久删除危险确认、应用内复制与本机系统剪贴板文件及嵌套文件夹粘贴、文件树空白区域右键菜单，以及顶部路径栏点击编辑开新 Tab（支持相对路径、绝对路径、Windows `/c/xx` 路径与任意目录原生文件树浏览）。
- 右侧文件栏编辑态支持 `Ctrl/Cmd+/`、`Ctrl/Cmd+?` 快捷键切换注释，覆盖全部可编辑后缀、`.env` 等隐藏配置文件与 `Dockerfile`，支持行注释与块注释回退、多光标独立切换、一次撤销与只读保护。
- 文件能力增强支持选中已保存文件的代码或 Markdown 渲染文本弹出「引用文本」浮窗并插入引用芯片，点击输入框或已发送消息中的引用芯片可打开目标文件、切至代码模式并按原行列范围选中文本；`README.md`「文件能力增强」一节改为无序列表。
- 精简 `.specify/`：保留宪章、5 个产物模板、6 个 worktree 脚本与 `worktree-config.yml`，布局改为 `constitution.md`、`worktree-config.yml`、`templates/`、`scripts/`；移除 hook 配置、上游 bash 脚本、integration 清单、workflow 与 `init-options.json`。
- `.dsh/skills/speckit-*` 全量同步：移除 extension hook 检查段，改为按分支定位 `specs/<NNN>-<name>/` 并直接读取宪章与模板；新增 `/speckit-intake` 维护 `issues.md`，明确规划文档与实施阶段的 commit 边界。
- 宪章升至 `2.5.0`：新增原则 VI（前端 UI 风格），并在原则 III 对齐用户文档与 README 规则；`AGENTS.md` 与 `docs/` 同步更新主流程与宪章链接。
- `.specify/scripts/finish-worktree.sh --abandon` 支持关闭关联 open PR 并删除远程分支，`tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts` 同步更新至新路径。
- 将 `@deepseek-ai/dsh-*` 的 `peerDependencies` 放宽为 `>=0.3.0-rc.2`，开发依赖保持 `0.3.0-rc.2` 精确锁定，依赖版本测试区分两类声明。
- 在 `docs/known-risks.md` 记录新版 DSH API 不匹配风险与升级后实机验证要求，并同步修订宪章原则 I 到 `2.4.0`。
