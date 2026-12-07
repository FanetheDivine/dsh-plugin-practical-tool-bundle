# 实机测试报告：优化插件图标与用户可见文本

- 日期：2026-12-07
- 宿主版本：`@deepseek-ai/dsh@0.2.2-rc.5`
- 分支：`refactor/043-polish-icons-copy`
- 验证方式：隔离 profile（`rdt-043-polish`）链接当前 worktree，真实启动 DSH 后端与 Web GUI，使用 Playwright 驱动 Chrome 实测并逐页截图核验。

## 结果汇总

| 类别 | 项目 | 结果 | 说明 |
| --- | --- | --- | --- |
| A 宿主装载 | `run-test.mjs`（A1/A2/A3） | 通过（3/3） | 根行与功能行正常激活，产物与仓库 `dist` 一致 |
| B 后端路由 | `browser-test.mjs`（B1–B5） | 通过（5/5） | 清理、重启、手机样式表路由状态与载荷均正常 |
| C 侧栏与手机 | `browser-test.mjs`（C1–C4） | 通过（4/4） | 新版扫帚图标、悬停样式、手机 44px 触控与零控制台错误全部通过 |
| D Plugins 页与图标 | 插件卡片、详情页与全部 11 行组件 | 通过 | 根包与全部 10 个功能行（含 `lite-preset`）的 36×36 SVG 图标均以 `data:image/svg+xml;base64` 加载完成（11/11，`naturalWidth=36`） |
| D 中英文与浅深色主题 | 中文浅色 + 英文深色主题切换 | 通过 | 插件与功能行标题、描述随语言即时切换；浅色与深色主题下图标对比度良好 |
| D 预设选择器与配置面板 | 新会话预设菜单、清理面板、重启弹窗、官方功能开关页 | 通过 | 全部用户可见文案简洁、单句直达，无破折号或括号补充 |

## 备注

- `browser-test.mjs` 中既有脚本的 `A3` 断言硬编码了旧版 6 行键集，实际 `/api/dsh-practical-tools/status` 返回包含 `slimToolSchema` 在内的 7 个布尔键（属旧测试脚本漂移，不影响本次变更）。
- 详情页中唯一未在隔离离线环境下加载的外部图片为 README 顶部的 `shields.io` npm 徽章，与本次图标变更无关。
- 测试结束后已终止临时 GUI 进程并删除隔离 profile。
