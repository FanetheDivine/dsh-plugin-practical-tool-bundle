# HTTP Routes Contract: 右侧文件栏增强

**Feature**: `049-enhance-sidebar-files` | **Base Path**: `/api/dsh-practical-tools/sidebar-file-tools`

所有路由由 `sidebar-file-tools` 功能行注册于宿主 `/api` 认证围栏内，停用本行时立即卸载。

## 1. 读取配置

`GET /api/dsh-practical-tools/sidebar-file-tools/config`

响应 `200 OK`:
```json
{
  "ok": true,
  "available": true,
  "writable": true,
  "config": { "fontSize": null },
  "defaults": { "fontSize": null },
  "limits": { "minFontSize": 10, "maxFontSize": 28 }
}
```

## 2. 保存或恢复默认配置

`POST /api/dsh-practical-tools/sidebar-file-tools/config`

请求体：
- 更新字号：`{ "fontSize": 15 }` 或 `{ "fontSize": null }`
- 恢复默认：`{ "reset": true }`

响应：
- `200 OK`: `{ "ok": true, "config": { "fontSize": 15 }, "defaults": { "fontSize": null } }`
- `400 Bad Request`: `{ "ok": false, "error": "invalid-request", "message": "..." }`
- `503 Service Unavailable`: `{ "ok": false, "error": "unavailable" }`
- `500 Internal Server Error`: `{ "ok": false, "error": "apply-failed", "message": "..." }`

## 3. 读取完整文本文件

`GET /api/dsh-practical-tools/sidebar-file-tools/file?sessionId=<id>&path=<encodedPath>`

响应：
- `200 OK`:
```json
{
  "ok": true,
  "absolutePath": "/path/to/file.yaml",
  "version": "opaque-fs-version",
  "bytes": 128,
  "text": "key: value\n"
}
```
- 错误码与状态码：
  - `400`: `invalid-request`（缺少 `path`）
  - `404`: `not-found`（文件或会话不存在）
  - `403`: `permission-denied`（无读取权限）
  - `413`: `too-large`（超过 `4 MiB` 编辑上限）
  - `415`: `not-text`（二进制或非 UTF-8 文件）
  - `422`: `not-regular-file`（目录或特殊文件）

## 4. 手动保存文本文件

`POST /api/dsh-practical-tools/sidebar-file-tools/file`

请求体：
```json
{
  "sessionId": "session-id",
  "path": "/path/to/file.yaml",
  "content": "key: updated\n",
  "expectedVersion": "opaque-fs-version",
  "force": false
}
```

响应：
- `200 OK`:
```json
{
  "ok": true,
  "absolutePath": "/path/to/file.yaml",
  "version": "new-opaque-fs-version",
  "bytes": 13
}
```
- 错误码与状态码：
  - `400`: `invalid-request`
  - `403`: `permission-denied`
  - `404`: `not-found`
  - `409`: `conflict`（磁盘版本与 `expectedVersion` 不一致，附带 `currentVersion`）
  - `413`: `too-large`
  - `422`: `not-regular-file`
  - `500`: `write-failed`
