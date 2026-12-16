# 实机测试报告：放宽宿主 peerDependencies 范围并记录版本漂移风险

**Date**: 2026-12-16 | **宿主**: 本地 `dsh` 0.3.0-rc.3 | **Profile**: `rdt-056`（隔离）

## 环境

- 宿主版本：`@deepseek-ai/dsh@0.3.0-rc.3`，由 `setup-env.sh` 按 `RDT_DSH_VERSION=0.3.0-rc.3` 安装到 `~/.dsh-local/dsh-0.3.0-rc.3`。
- 插件版本：`2.0.15`，以链接方式安装当前工作树；已安装 `dist/index.mjs` 哈希 `18d2feb3f22c` 与仓库一致。
- Node.js：`v24.22.2`；宿主 `0.3.0-rc.3` 声明要求 `^24.22.3 || >=26.13.1`，安装时出现 `EBADENGINE` 警告。
- 浏览器：本机 Chrome（Playwright `channel: 'chrome'`，无头）。
- 安装阶段：`dsh plugin add` 成功，未出现 `incompatible-version` 或要求卸载重装兼容版本的错误。

## A 装载

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| A1 根行与十一行在 loader 中启用 | PASS | 根行、`sidebar-file-tools`、`official-features`、`preset-lite`、`session-sweeper`、`reasoning-reset`、`claude-skills`、`restart-button`、`mobile-touch-ui`、`slim-tool-schema`、`job-background-wait`、`bash-instead-of-pwsh` 均存在、未停用且 `fiber.state === 2` |
| A2 已安装产物与仓库 dist 一致 | PASS | 版本 `2.0.15`，`dist/index.mjs` 哈希 `18d2feb3f22c` 一致 |
| A3 已删除的行不在 loader | PASS | 253 个 loader 条目中不存在已删除行 |

## B 后端路由

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| B1 清理会话拒绝空请求体 | PASS | HTTP 400，`ok:false` |
| B2 清理会话返回计数 | PASS | HTTP 200，`archived/deleted/skipped/deferred/failed` 均为数字 |
| B3 重启 info | PASS | `pid`、`startedAt` 为数字，`runtime: web` |
| B4 手机样式表 | PASS | HTTP 200，`text/css`，含 `328px` 与 `max-width: 767px` 断点 |
| B5 已删除调度路由 | PASS | HTTP 404 |
| B6 官方功能路由 | PASS | HTTP 200，`ok:true`，六项功能，`writable:true` |
| B7 压缩参数配置路由 | PASS | HTTP 200，`available:true`，`writable:true`，`thresholdRatio:0.4`，`retainRatio:0.05` |

## C 前端

| 用例 | 结果 | 关键断言 | 截图 |
| --- | --- | --- | --- |
| A3 状态路由 | PASS | 八行状态均为 `true`，键集与当前源码一致 | shots/c1-sidebar.png |
| C1 侧栏按钮 | PASS | 存在清理会话与重启按钮 | shots/c1-sidebar.png |
| C2 悬停一致 | PASS | 静止透明，悬停底色 alpha 均为 `0.12` | shots/c2-hover.png |
| C3 手机断点 | PASS | `html[data-dsh-mobile-css]=link`，328px 抽屉，按钮最小尺寸 44px | shots/c3-mobile.png |
| C4 控制台 | PASS | 无 console error 与 pageerror | N/A |
| C5 悬停文件 @ 引用 | PASS | 按钮隐藏与显示状态正确，连续引用保持选区 | shots/c5-hover-file.png |
| C6 文件夹 @ 引用 | PASS | 引用 `src/` 且不改变展开状态 | shots/c6-hover-folder.png |
| C7 原生右键添加到对话 | PASS | 菜单项无重复，保留选区并聚焦输入框 | shots/c7-native-menu.png |
| C8 搜索树与预览旁文件树 | PASS | 两处悬停 @ 按钮均插入引用 | shots/c8-search-preview.png |

## D 宿主漂移

| 漂移点 | 结果 | 依据 |
| --- | --- | --- |
| 兼容性检查 | 通过 | 宿主插件管理器接受 `peerDependencies` 的 `>=0.3.0-rc.2` 范围，安装阶段无兼容性错误 |
| 行结构 | 驱动假设过时 | 仓库 `real-device-test` 的 `run-test.mjs` 仍断言已合并的 `compaction-config` 行，`browser-test.mjs` 状态键仍包含 `compactionConfig`；测试时在 profile 副本与临时浏览器副本按当前十二行与八个状态键执行，插件代码未修改 |
| Node.js 版本 | 警告 | 测试机 Node `v24.22.2` 低于 `0.3.0-rc.3` 要求的 `^24.22.3`；装载与路由在测试中正常，生产环境需使用宿主支持的 Node.js 版本 |

## 发现的问题

- 仓库内 `real-device-test` 参考脚本未跟随 055 的行合并更新，直接运行仍会因 `compaction-config` 断言失败；本次验证使用按当前行清单调整的临时脚本。
- 本次未验证模型对话与工具调用链路；该部分不属于依赖声明放宽的变更范围。

## 产物

- 结果文件：profile 目录 `results.json`（3 PASS，0 FAIL）与 `browser-results.json`（16 PASS，0 FAIL）。
- 截图：profile 目录 `shots/c1-sidebar.png`、`c2-hover.png`、`c3-mobile.png`、`c5-hover-file.png`、`c6-hover-folder.png`、`c7-native-menu.png`、`c8-search-preview.png`。
- 测试结束后已关闭 GUI 进程并删除隔离 profile。
