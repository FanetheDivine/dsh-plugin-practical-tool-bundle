# Data Model: 编辑态注释快捷键在桌面端生效

## 编辑器注释切换注册项

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `contentElement` | `Element` | 插件 CodeMirror 实例的 `.cm-content` 内容元素，作为 `WeakMap` 键 |
| `toggle` | `() => boolean` | 执行当前编辑器注释切换并返回是否修改了文档 |

- 关系：一个编辑器实例对应一个 `contentElement` 与一个 `toggle`；编辑器销毁或重建时注销旧项。
- 生命周期：`EditableCodeEditor` 构造完成后注册，`destroy()` 时注销。

## 宿主命令包装状态

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `command` | `HostShortcutCommand` | 宿主 `shortcuts.open` 命令对象 |
| `originalResolve` | `(context) => HostShortcutResolution` | 包装前的 `resolve` 引用 |
| `patchedResolve` | `(context) => HostShortcutResolution` | 安装的包装函数 |
| `commentBinding` | `boolean` | 当前目录中该命令有效绑定是否为 `Slash` 加主修饰键或主修饰键加 Shift |

- 状态转换：
  - 宿主命令绑定匹配注释键位且焦点在编辑器内容区且无模态弹窗：返回 `{ status: 'handled', run: () => toggle() }`。
  - 焦点不在编辑器内容区：调用原 `resolve(context)` 并原样返回结果。
  - 绑定不再匹配注释键位、命令对象被替换或插件停用：若当前 `resolve === patchedResolve` 则恢复 `originalResolve`。
- 约束：包装不改变命令 `id`、`label`、`defaults`、`regions`、`modals` 与其他字段。

## 宿主快捷键上下文（只读消费）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `target` | `Element | null | undefined` | 宿主解析的当前焦点元素 |
| `modal` | `string | null | undefined` | 当前最上层模态弹窗标识 |

- 目标判定：`target.closest('.cm-content')` 命中注册表中的编辑器内容元素。
- 模态判定：仅当 `modal` 为空时在编辑器内接管快捷键。

## 本地单功能测试插件

| 项 | 内容 |
| --- | --- |
| 包名 | 与现有插件包名一致，复用客户端注册与状态路由 |
| 行清单 | 根行与「右侧文件栏增强」行 |
| Profile 接入 | 当前 desktop profile 的依赖链接安装；移除该行 `disabled: true` 覆盖并保留字号配置 |
| 运行产物 | `dist`、`rows`、`locale`、`assets`、`icon.svg`、`package.json`、`README.md`、仅含两行的 `cordis.patch.yml` |
