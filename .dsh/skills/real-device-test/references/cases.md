# 用例推导与报告

功能会变化，用例每轮现场推导。

## 推导方法

1. 列出改动：

   ```sh
   git log <上个 tag>..HEAD --oneline
   ```

   结合 CHANGELOG 判断每个改动是否涉及宿主交互：
   - loader 行与状态路由。
   - HTTP 路由注册与请求处理。
   - 前端槽位、计算样式与页面标记。
   - 宿主服务调用，例如 `loader`、`workspaceRegistry`、`webServer`、`skills`。
2. 按四类落用例：
   - A 装载：根行与十行是否激活，状态路由与探针是否如实回答。
   - B 后端：各功能路由的回答与错误分支。
   - C 前端：侧栏按钮、悬停样式、手机断点、性能优化与文件能力交互。
   - D 漂移：宿主条目 id、`FiberState` 数值、路由认证围栏。
3. 后端用例在已登录页面内用同源 `fetch` 执行，复用 GUI 的认证。
4. 前端用例同时使用元素断言、计算样式与截图。
5. mock provider 只返回固定文本，不调用工具。

## 当前用例

### A 装载

| 编号 | 驱动 | 断言 |
| --- | --- | --- |
| A1 | `run-test.mjs` | 校验 `DSH_HOME` 与 `RDT_WORKSPACE` 隔离性及同版本 `@deepseek-ai/dsh`，根行与十行（含 `perf-optimization`）loader 条目存在、入口模块名正确、`disabled === false`、`fiber.state === 2` |
| A2 | `run-test.mjs` | 已安装版本与 `dist/index.mjs` 哈希和仓库一致 |
| A2b | `run-test.mjs` | 已删除行不在 loader |
| A3 | `browser-test.mjs` | `GET /api/dsh-practical-tools/status` 返回全部九项状态键且全部为 `true`（含 `perfOptimization`） |
| A4 | `browser-test.mjs` | `GET /api/dsh-practical-tools/agent-optimization/probe` 返回 `available:true`、活跃监听、事件、批次与功能计数，错误为 0 |

### B 后端路由

| 编号 | 请求 | 断言 |
| --- | --- | --- |
| B1 | `POST /api/dsh-practical-tools/sweep`，体为 `{}` | HTTP 400，`ok:false` |
| B2 | 同路由，体为 `{ "ids": [], "keepIds": [] }` | HTTP 200，`ok:true`，`archived/deleted/skipped/deferred/failed` 均为数字 |
| B3 | `GET /api/dsh-practical-tools/restart/info` | `pid`、`startedAt` 为数字，`runtime` 为 `web` 或 `desktop` |
| B4 | `GET /api/dsh-practical-tools/mobile.css` | 状态 200，`text/css`，含 `328px` 与 767px 断点，不含 `__DRAWER_WIDTH__` |
| B5 | `GET /api/dsh-practical-tools/lark-super-agent/status` | 状态 404 |
| B6 | `GET`/`POST /api/dsh-practical-tools/official-features` | 状态 200，`ok:true`，六项功能明细与 `writable` 布尔值；非法 `POST` 返回 400 `invalid-request` |
| B7 | `GET`/`POST /api/dsh-practical-tools/compaction-config` | 状态 200，`ok:true`，`available:true`，含阈值与保留比例；非法 `POST` 返回 400；可写时保存并恢复 |
| B8 | `GET /api/dsh-practical-tools/worktree-config` 与官方插件配置页 | 路由状态 404；官方插件配置页仅含上下文压缩配置与关闭的插件配置两区块，无 Worktree 区块 |
| B9 | `/sidebar-file-tools/file` 与 `/ops/{create,rename,list,resolve,delete}` | 在隔离测试工作区完成新建、读取、乐观锁写入、过期版本 409 冲突、重命名、列目录、路径解析与删除闭环 |

B2 只提交空 id 列表。清理会永久删除已归档会话，实机只在一次性 profile 中执行；不要在真实 profile 上跑。

### C 前端

| 编号 | 操作 | 断言 |
| --- | --- | --- |
| C1 | 打开 GUI，等待状态轮询挂载界面块 | 侧栏存在 `button[aria-label="清理会话"]` 与 `button[aria-label="重启 DSH"]` |
| C2 | 分别悬停两个按钮 | 静止背景透明；悬停背景的 alpha 都约为 0.12，彼此相差小于 0.01 |
| C3 | 视口改为 390×844 | `html` 的 `data-dsh-mobile-css` 为 `link` 或 `style`；样式表含 44px 触控规则；两个按钮 `min-width` 与 `min-height` 均 ≥ 44px |
| C4 | 前端操作全程收集控制台 | `console` 的 error 与 `pageerror` 均为零 |
| C5 | 打开文件页，比较未悬停与悬停文件行的 `::after`，再把指针移入 @ 热区并点击 | 未悬停 `content` 为 `none`；悬停后为 `@` 且尺寸约 20px、紧邻名称、不改变布局；热区悬停变绿；点击保留选区与焦点并按顺序追加引用 |
| C6 | 悬停 `src` 文件夹行并点击 @ 热区 | 插入 `src/` 引用，文件树行数与 `aria-expanded` 不变，主按钮仍可展开收起 |
| C7 | 文件行右键选择「添加到对话」 | 菜单保留原生项且「添加到对话」仅一项；引用写入并保留选区与聚焦 |
| C8 | 在搜索树与预览旁文件树悬停 @ 并点击 | 两处均显示 @ 伪元素、插入引用，当前标签不变 |
| C9 | 点击侧栏「重启 DSH」按钮并点击取消 | 确认对话框弹出并在点击取消后关闭，无重启副作用 |
| C10 | 点击侧栏「清理会话」按钮、点击清理进入二次确认态再按 Escape | `[role="menu"]` 弹层打开且 `aria-expanded="true"`，点击后进入二次确认文案，按 Escape 后隐藏且 `aria-expanded="false"` |
| C11 | 检查页面样式表注入 | 存在 `<style id="dsh-perf-optimization-style">` 且包含 `transition: none !important` |
| C12 | 在侧栏打开隔离工作区 `config.json`、编辑文本并按 `Ctrl+S` | CodeMirror 编辑器挂载并把修改落盘到隔离工作区文件（随后还原） |

### E 探针与配置

| 编号 | 操作 | 断言 |
| --- | --- | --- |
| E1 | 重置探针后新建会话并发送 mock 消息，再重置并调用 `POST /agent-optimization/probe` 的 `stress` 100 轮 | 新会话影子计数增长；压力响应 `ok:true`，批次安排与刷新各 1，每项启用能力同步 1 次，`toolsChangeEvents >= 200`，`suppressedEvents > 0`，错误 0，刷新最大耗时 < 250ms，同步最大耗时 < 200ms，临时工具清理 |
| E2 | 在会话中切到完全权限并确认风险，立即发送一轮消息后等待挂载再发送一轮，最后切回工作区内修改并发送消息 | 探针 `bashMounts` 与 `bashDecorations` 增长，切回后 `bashUnmounts` 增长；立即发送与挂载后的请求工具列表只含 `bash` 且不含 `workdir`，切回后只含 `pwsh` 且不含 `workdir`，请求含 `change_workdir`，权限标签恢复 |
| E3 | 打开 Plugins 页Agent优化配置面板，关闭再开启精简工具 Schema 并保存 | 面板有四个开关与路径输入；关闭后 `activeListeners` 减 1 且 `slimShadowsReleased` 增长；重新开启后恢复；profile 补丁持久化且不残留关闭值 |

### D 宿主漂移

| 漂移点 | 事实 | 断言写法 |
| --- | --- | --- |
| 条目 id 前缀 | bundle 行在 loader 中可能是 `include:<行 id>` | 先按完整 id 查，再按 `:${行 id}` 后缀匹配 |
| `FiberState` | cordis 的 `const enum` 运行时没有值 | 用序号判断：`2` 已激活，`3` 加载失败 |
| 状态路由缺 loader | 全部九项都回答 `null` | 前端对 `null` 保持当前界面，不卸载块 |
| 客户端块键 | `sweeper`、`restart`、`mobile`、`officialFeatures`、`agentOptimization`、`sidebarFileTools`、`perfOptimization` | 与状态路由的行名一致，改名时两侧同步 |
| 手机样式锚点 | 宿主类名带哈希 | 样式表用 `[class*="…"]` 子串锚；宿主升级后先看 C3 |

## 新增用例

- loader 或产物断言：在 `run-test.mjs` 中加一个 `check('<编号> <名称>', fn)`。
- 路由断言：在 `browser-test.mjs` 中加一个 `check`，用页面内 `api()` 发起同源请求。
- 前端断言：在 `browser-test.mjs` 中加一个 `check`，并在本文件「当前用例」表中加一行。
- mock 行为保持固定文本。需要工具调用时另开驱动，不要改回测试专用工具。

## 热更新验证

每次实机至少做一次，步骤固定：

1. 记录 GUI 进程号，确认根行与十行已激活。
2. 修改 `src/client/locales.ts` 中 `action.label` 的文本。
3. 运行 `pnpm build`，等待宿主替换与前端轮询完成。
4. 在 GUI 中确认侧栏按钮的 `aria-label` 变为新文本。
5. 断言：GUI 进程号不变；页面没有刷新；会话可继续。
6. 还原文本并重新构建。

报告里单列一节记录结论与截图。

## 常用断言依据

| 依据 | 获取方式 |
| --- | --- |
| 行状态 | `entry.options.name`、`entry.disabled`、`entry.fiber.state` |
| 状态路由 | 页面内 `fetch('/api/dsh-practical-tools/status')` |
| 路由回答 | 页面内 `fetch` 的状态码、`content-type` 与 JSON 体 |
| 手机样式生效 | `document.documentElement.getAttribute('data-dsh-mobile-css')` 与 `document.styleSheets` 的规则文本 |
| 悬停样式 | `getComputedStyle(button).backgroundColor` |
| 前端异常 | `page.on('console')` 的 error 与 `page.on('pageerror')` |

## 报告结构

`browser-test.mjs` 在 profile 目录生成 `report.md`，默认保留现场。

```markdown
# 实机测试报告 <插件版本> <commit>

## 环境
- 宿主版本：
- profile：
- 浏览器：

## A 装载
| 用例 | 结果 | 关键断言 |

## B 后端路由
| 用例 | 结果 | 关键断言 |

## C 前端
| 用例 | 结果 | 截图 |

## D 宿主漂移
| 漂移点 | 结果 | 依据 |

## 热更新验证
| 项目 | 结果 | 依据 |

## 发现的问题

## 产物
- results.json、browser-results.json、report.md、截图路径、requests.jsonl、gui-run.log
```
