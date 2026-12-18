# Data Model: 终端标签页保持挂载与快速切换

## 实体

### TerminalTabDefinitionLike

宿主 `sidebarRightTabs` 注册的终端标签页定义对象的最小视图。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `keepMounted` | `boolean \| undefined` | 宿主是否在隐藏时保留标签页正文 |
| 其他字段 | 未知 | 插件不读取也不修改 |

规则：

- 仅当 `keepMounted !== true` 时写入 `true`。
- 已有 `keepMounted === true` 时保持原值，停用时不改动。
- 定义对象冻结、属性不可配置且不可写或写入抛错时跳过并记录警告。

### SidebarRightTabsLike

宿主 `ctx.sidebarRightTabs` 注册表的最小接口。

| 成员 | 类型 | 说明 |
| --- | --- | --- |
| `get(kind)` | `(kind: string) => TerminalTabDefinitionLike \| undefined` | 读取指定 kind 当前生效的定义 |
| `subscribe(listener)` | `(listener: () => void) => unknown` | 订阅注册表变化，返回可调用取消函数时用于清理 |

规则：

- 缺少 `get` 或 `subscribe` 时视为接口不兼容，跳过并记录警告。
- 终端功能未注册 `terminal` 类型时跳过并记录日志；订阅保持生效，后续注册时可补写。

### PatchedDefinition

插件对单个定义对象施加的改动记录。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `definition` | 对象引用 | 被写入的定义 |
| `original` | `PropertyDescriptor \| undefined` | 写入前的属性描述符；`undefined` 表示原先没有自有属性 |

规则：

- 通过 `Map<object, PropertyDescriptor | undefined>` 记录，便于停用时恢复。
- 恢复时存在原描述符则 `Object.defineProperty` 还原，否则 `delete definition.keepMounted`。
- 恢复失败只记录警告，不阻断停用流程。

## 状态与生命周期

1. 「性能优化」行启用：分包安装样式并注入 `sidebarRightTabs`。
2. 服务可用：读取 `terminal` 定义并写入 `keepMounted: true`，同时订阅后续注册变化。
3. 终端类型晚注册或热重载：订阅回调对新定义补写保留属性。
4. 「性能优化」行停用或插件卸载：取消订阅，逐个恢复原属性描述符，移除样式。
