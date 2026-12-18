# Research: 编辑态注释快捷键在桌面端生效

## R1. 宿主快捷键优先级与接管位置

**Decision**: 通过 `ctx.inject(['shortcuts'], ...)` 获取宿主快捷键服务，在 `shortcuts.open` 命令对象上包装 `resolve`。仅当 `catalog` 中该命令的有效绑定的物理键为 `Slash` 且修饰键为 `[control]`、`[meta]` 或主修饰键加 `shift` 时启用包装；若焦点目标位于插件编辑器内容区，返回 `handled` 并在 `run()` 中执行注释切换；否则调用原 `resolve`。

**Rationale**:

- 宿主桌面端主进程在页面按键事件前按 `shortcuts.open` 的物理绑定拦截 `Mod+/`，DOM 监听无法先于主进程拿到按键；只有让宿主命令自身识别编辑器焦点才能接管。
- 输入法或键盘组合使 `Ctrl+?` 表现为 `Mod+/` 时同样落入 `shortcuts.open`，包装后一并覆盖 `Ctrl/Cmd+/`、`Ctrl/Cmd+?` 与 `Ctrl/Cmd+Shift+/`。
- `resolve` 返回 `handled` 且 `run` 由宿主在非重复按键时调用，天然满足长按只切换一次。
- 订阅 `catalog` 可在宿主重载插件、重新注册命令或用户改绑 `shortcuts.open` 后重新同步；改绑到其他键位时还原原 `resolve`，避免抢占自定义快捷键。

**Alternatives Considered**:

- 注册新的宿主快捷键命令：无法与 `shortcuts.open` 默认的 `Mod+/` 并存，且覆盖不了输入法降级后的 `Mod+/` 路径。
- 页面捕获阶段 `keydown` 监听：桌面端主进程已提前 `preventDefault`，页面收不到事件。
- `ctx.shortcuts.recording(true)`：会同时禁用编辑器内全部宿主快捷键。
- 修改用户快捷键配置：会持久化改写用户设置，不符合规格约束。

## R2. 编辑器与主分包的轻量桥接

**Decision**: 新增 `editor-shortcut-bridge.ts`，以 `WeakMap<Element, () => boolean>` 记录 `.cm-content` 元素到注释切换回调的映射；`EditableCodeEditor` 构造时注册、`destroy()` 时注销。将该模块加入 `tsdown.config.ts` 的 `SFT_SHARED_ALIASES` 与 `shared-entry.ts`，由 `client.sft-shared.js` 提供单例。

**Rationale**:

- 主分包若直接导入 `comment-toggle.ts` 会把 `@codemirror/state` 拉进 `client.sidebar-file-tools.js`，破坏现有按需分包。
- 以 CodeMirror 的 `.cm-content` 作为注册键，`target.closest('.cm-content')` 精确命中编辑器正文，不会误触编辑器内查找输入框、路径栏或宿主其他输入框。
- 查找表为 `WeakMap`，编辑器销毁后无残留；子插件卸载时编辑器组件同步卸载并注销。

**Alternatives Considered**:

- 向 `.cm-content` 派发合成 `KeyboardEvent`：依赖 CodeMirror 内部事件路径与平台修饰键推断，间接且容易受事件字段影响。
- 暴露全局函数或 `window` 属性：污染全局且多实例卸载需额外清理。

## R3. 只读、无注释语法与边界行为

**Decision**: 只要焦点目标位于已注册的插件编辑器 `.cm-content` 且无模态弹窗，宿主命令包装即返回 `handled` 并调用编辑器切换回调；回调返回 `false`（只读、无注释语法或无可修改行）时仍消费按键、不修改内容且不弹出宿主弹窗。宿主命令的重复按键由宿主 `repeat` 逻辑跳过执行。

**Rationale**:

- 满足规格 `D-001` 的静默消费要求。
- 只读编辑器同样注册回调，`toggleComment` 首行检查 `state.readOnly` 后返回 `false`，不会污染草稿。
- 输入法组合、死键与 AltGraph 由宿主分发层在调用命令前拦截，不会进入包装。

**Alternatives Considered**:

- 回调返回 `false` 时返回 `pass`：会落回宿主原 `shortcuts.open` 并弹出弹窗，与规格冲突。

## R4. 停用与卸载清理

**Decision**: 包装记录原 `resolve` 引用；效果清理、宿主命令对象被替换或有效绑定不再匹配注释键位时，若当前 `resolve` 仍是包装函数则恢复原函数。使用可选的 `catalog.subscribe` 同步并避免依赖固定注册时序。

**Rationale**:

- 插件行停用或热重载后宿主快捷键行为恢复。
- 宿主重载 `ui-shortcuts` 会创建新命令对象，订阅回调可自动重新包装。
- 对 `ctx.shortcuts`、`registry.commands`、`catalog` 缺失或命令对象不可写做防御性判断，接口变化时静默降级并在 `known-risks.md` 记录风险。

**Alternatives Considered**:

- 仅安装时包装一次：宿主热重载或晚注册时失效。
- 永久改写命令对象且不恢复：插件卸载后仍残留拦截。

## R5. 测试与验证

**Decision**: 新增 `tests/client-editor-shortcut-host.test.ts`，以轻量假元素与假宿主快捷键服务验证桥接注册/注销、目标判定、命令包装、`run()` 回调、重复不重复执行、编辑区外委派原命令、绑定变化与停用还原、宿主重注册重新包装及内部接口缺失时的安全降级。构建与类型检查使用 `pnpm format && pnpm check && pnpm build`。

**Rationale**:

- 现有测试环境为 Node，无 jsdom；采用现有侧栏测试的 `FakeElement` 与 `vi.stubGlobal` 模式可在不增加依赖的情况下验证 DOM 目标查找与命令集成。
- 桌面端主进程原生拦截链路无法在 Node 单测中模拟，由用户在当前 desktop profile 的本地单功能插件中实机验证。

**Alternatives Considered**:

- 引入 jsdom 或真实浏览器测试：新增测试依赖，收益有限。

## R6. 本地单功能测试插件

**Decision**: 实现与构建完成后，在仓库外的本地目录生成测试插件包：沿用包名与 `dist`、`rows`、`locale`、`assets`、`icon.svg`、`README.md`，仅写入包含根行与「右侧文件栏增强」一行的 `cordis.patch.yml`。当前 desktop profile 由 DSH Desktop 独占管理，`dsh plugin --profile desktop` 会被 CLI 拒绝，改用 DSH Desktop 自带 pnpm 在 profile 目录执行 `add <本地目录> --offline` 链接安装，并在当前 profile 的 `cordis.patch.yml` 中移除 `sidebar-file-tools` 的 `disabled: true` 覆盖、保留原字号配置。

**Rationale**:

- 保留原包名可复用现有客户端注册 id、状态路由与配置键，无需改动构建产物或宿主识别逻辑。
- 仅插入根行与文件增强行，满足用户「只有文件增强一行」的测试插件要求。
- 通过 profile 链接安装后用户可直接重启或刷新桌面端验证，不影响仓库工作区。

**Alternatives Considered**:

- 新建不同包名：需改客户端注册 id 与状态路由常量，构造成本高且偏离测试目的。
- 使用独立实机测试 profile：用户明确要求添加到当前 desktop profile。

**Risk**: 将当前 desktop profile 中的 `dsh-plugin-practical-tool-bundle` 依赖替换为本地链接，仅保留根行与文件增强行；需在交付说明中告知用户恢复方式。
