# Contract: Sidebar File Operations HTTP API

全部路由归属 `sidebar-file-tools` 宿主功能行，前缀为 `/api/dsh-practical-tools/sidebar-file-tools/ops`，随功能行启停实时装卸。所有响应均为 `application/json; charset=utf-8`，失败响应统一返回 `{ ok: false, error: <code: string>, message: <string> }`。

## 1. `POST /api/dsh-practical-tools/sidebar-file-tools/ops/rename`

同目录重命名文件、文件夹或软链接。

### Request Body
```json
{
  "sessionId": "session-1",
  "path": "/workspace/src/old.ts",
  "newName": "new.ts"
}
```

### Responses
- `200 OK`:
```json
{
  "ok": true,
  "oldPath": "/workspace/src/old.ts",
  "newPath": "/workspace/src/new.ts",
  "kind": "file"
}
```
- `400 Bad Request`: `invalid-request` | `invalid-name` | `workspace-root-protected`
- `403 Forbidden`: `permission-denied`
- `404 Not Found`: `not-found`
- `409 Conflict`: `already-exists`
- `500 Internal Server Error`: `operation-failed`

---

## 2. `POST /api/dsh-practical-tools/sidebar-file-tools/ops/create`

在基准目录下新建单级或多级文件/文件夹（忽略前导 `/`，自动递归创建缺失中间目录）。

### Request Body
```json
{
  "sessionId": "session-1",
  "parentPath": "/workspace/src",
  "relativePath": "/components/ui/button.tsx",
  "kind": "file"
}
```
`kind`: `'file' | 'directory'`

### Responses
- `200 OK`:
```json
{
  "ok": true,
  "createdPath": "/workspace/src/components/ui/button.tsx",
  "kind": "file",
  "createdAncestors": [
    "/workspace/src/components",
    "/workspace/src/components/ui"
  ]
}
```
- `400 Bad Request`: `invalid-request` | `invalid-path` | `not-directory`
- `403 Forbidden`: `permission-denied`
- `404 Not Found`: `not-found`（`parentPath` 不存在）
- `409 Conflict`: `already-exists`
- `500 Internal Server Error`: `operation-failed`

---

## 3. `POST /api/dsh-practical-tools/sidebar-file-tools/ops/delete`

永久删除文件、非空文件夹或软链接自身（严禁删除工作区根目录）。

### Request Body
```json
{
  "sessionId": "session-1",
  "path": "/workspace/tmp/sub"
}
```

### Responses
- `200 OK`:
```json
{
  "ok": true,
  "deletedPath": "/workspace/tmp/sub",
  "kind": "directory"
}
```
`kind`: `'file' | 'directory' | 'symlink'`
- `400 Bad Request`: `invalid-request` | `workspace-root-protected`
- `403 Forbidden`: `permission-denied`
- `404 Not Found`: `not-found`
- `500 Internal Server Error`: `operation-failed`

---

## 4. `POST /api/dsh-practical-tools/sidebar-file-tools/ops/resolve`

解析上方路径栏输入（支持相对路径、标准绝对路径与 Windows 下 `/c/xx` 格式）并校验目标类型。

### Request Body
```json
{
  "sessionId": "session-1",
  "input": "/c/projects/demo/src",
  "baseDir": "/workspace"
}
```

### Responses
- `200 OK`:
```json
{
  "ok": true,
  "absolutePath": "C:/projects/demo/src",
  "kind": "directory",
  "insideWorkspace": false,
  "workspaceRoot": "C:/workspace"
}
```
`kind`: `'file' | 'directory'`
- `400 Bad Request`: `invalid-request` | `invalid-path` | `unsupported-kind`
- `403 Forbidden`: `permission-denied`
- `404 Not Found`: `not-found`
- `500 Internal Server Error`: `operation-failed`

---

## 5. `GET /api/dsh-practical-tools/sidebar-file-tools/ops/list`

列出任意可读目录的直接子条目（支持工作区内与工作区外目录）。

### Query Parameters
- `sessionId` (optional): 会话标识
- `path` (required): 目录绝对路径或相对路径

### Responses
- `200 OK`:
```json
{
  "ok": true,
  "path": "/other-project",
  "entries": [
    {
      "name": "src",
      "path": "/other-project/src",
      "type": "directory",
      "isSymlink": false,
      "hidden": false
    }
  ],
  "truncated": false
}
```
- `400 Bad Request`: `invalid-request` | `not-directory`
- `403 Forbidden`: `permission-denied`
- `404 Not Found`: `not-found`
- `500 Internal Server Error`: `operation-failed`

---

## 6. `GET /api/dsh-practical-tools/sidebar-file-tools/ops/clipboard`

读取宿主本机操作系统剪贴板中的文件/文件夹路径列表（供前端在应用内复制/剪切时抓取 `osSnapshot` 及判断剪贴板可用性）。

### Responses
- `200 OK`:
```json
{
  "ok": true,
  "paths": ["/path/to/file.txt", "/path/to/folder"],
  "supported": true
}
```
系统剪贴板无文件或平台不支持时仍返回 `200 OK` 与 `paths: []`。

---

## 7. `POST /api/dsh-practical-tools/sidebar-file-tools/ops/paste`

将文件与完整嵌套文件夹复制或移动到目标目录；同名自动生成不重名副本；拒绝向自身子目录粘贴。

### Request Body
- 路径模式（应用内复制/剪切或宿主本机剪贴板）：
```json
{
  "sessionId": "session-1",
  "targetDir": "/workspace/assets",
  "mode": "copy",
  "source": "paths",
  "paths": ["/workspace/src/logo.png", "/workspace/templates"]
}
```
- 系统剪贴板直接模式：
```json
{
  "sessionId": "session-1",
  "targetDir": "/workspace/assets",
  "mode": "copy",
  "source": "os-clipboard"
}
```
- 远程浏览器文件上传降级模式（单批上限 32 MiB）：
```json
{
  "sessionId": "session-1",
  "targetDir": "/workspace/assets",
  "mode": "copy",
  "source": "upload",
  "files": [
    {
      "relativePath": "note.txt",
      "contentBase64": "aGVsbG8="
    }
  ]
}
```

### Responses
- `200 OK`:
```json
{
  "ok": true,
  "mode": "copy",
  "items": [
    {
      "sourcePath": "/workspace/src/logo.png",
      "destPath": "/workspace/assets/logo copy.png",
      "kind": "file"
    }
  ]
}
```
- `400 Bad Request`: `invalid-request` | `invalid-path` | `not-directory` | `empty-clipboard` | `self-descendant-cycle`
- `403 Forbidden`: `permission-denied`
- `404 Not Found`: `not-found`（目标目录或源路径不存在）
- `413 Payload Too Large`: `too-large`
- `500 Internal Server Error`: `operation-failed`
