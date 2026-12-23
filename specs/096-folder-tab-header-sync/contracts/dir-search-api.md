# API Contracts: 目录搜索与外部应用打开

## 1. 插件宿主路由：`POST /api/dsh-practical-tools/sidebar-file-tools/ops/search`

由 `sidebar-file-tools` 功能行在宿主 `/api` 认证围栏内注册，行停用时自动注销。

### Request

`Content-Type: application/json`

```json
{
  "sessionId": "session-123",
  "path": "<dir>/src",
  "query": "index",
  "excludedPaths": ["node_modules", "dist"],
  "includeHidden": true,
  "respectGitignore": true
}
```

### Success Response (`200 OK`)

```json
{
  "ok": true,
  "path": "<dir>/src",
  "matches": [
    { "path": "index.ts", "type": "file" },
    { "path": "client/index.ts", "type": "file" }
  ],
  "truncated": false,
  "incomplete": false
}
```

### Error Responses

| HTTP Status | `error` | 触发条件 |
| --- | --- | --- |
| `400` | `invalid-request` | 请求体不是合法 JSON 对象或 `query` 缺失/空白 |
| `400` | `invalid-path` | `path` 缺失、空白或格式非法 |
| `400` | `not-directory` | 目标路径存在但不是目录 |
| `403` | `permission-denied` | 无目标根目录读取权限 |
| `404` | `not-found` | 目标目录不存在 |
| `500` | `operation-failed` | 其他文件系统异常 |

失败响应统一结构：

```json
{
  "ok": false,
  "error": "not-found",
  "message": "ENOENT: no such file or directory"
}
```

## 2. 宿主已有外部打开路由（消费契约）

由 DSH 宿主 `@deepseek-ai/dsh-host-open-in-app` 提供，前端以相对路径发起同源请求以兼容部署前缀：

| 方法与相对路径 | 请求 | 响应 | 降级行为 |
| --- | --- | --- | --- |
| `GET open-in-app/apps` | 无 | `{ "apps": ["explorer", "vscode"] }` | 网络失败、404 或空列表时隐藏插件文件夹 Tab 外部打开按钮 |
| `GET open-in-app/icon/<id>` | 无 | 图标二进制 | `<img>` `onError` 时降级为 `IconRightUpOutlineRegular` |
| `POST open-in-app/open` | `{ "app": "explorer", "path": "<absDir>" }` | `{ "ok": true }` | 失败时通过宿主通知反馈错误，不更新默认选择 |
