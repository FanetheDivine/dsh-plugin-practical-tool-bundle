# Data Model: 路径栏按会话当前工作目录解析跳转

## 会话目录读取输入

- **sessions 服务**: 宿主客户端 `sessions` 对象，包含 `list.getSnapshot()` 快照与可选 `binding(sessionId)` 方法。
- **sessionId**: 当前右侧栏所属会话 id。
- **列表快照**: 包含 `projectionsBySession[sessionId].values` 与 `byId[sessionId]`。
- **会话绑定**: 包含 `session.projections.faceOf('workingDirectory').getSnapshot()`。

## 解析规则

1. 会话 id 为空时返回 `undefined`。
2. 绑定投影的 `workingDirectory` 为非空字符串时返回该值。
3. 列表快照的 `projectionsBySession[sessionId].values.workingDirectory` 为非空字符串时返回该值。
4. `byId[sessionId].projectionValues.workingDirectory` 为非空字符串时返回该值。
5. 否则返回 `byId[sessionId].cwd` 的非空字符串；全部缺失返回 `undefined`。

## 使用方

- 路径栏跳转与根目录比较：目标等于当前会话目录时切至原生 `files` Tab，否则打开新的目录浏览 Tab。
- 右键菜单、快捷键与删除/重命名联动：保护并解析当前会话目录。
- 目录浏览 Tab：按当前会话目录构造文件地址。
- 文本引用跳转：按当前会话目录解析相对路径。
