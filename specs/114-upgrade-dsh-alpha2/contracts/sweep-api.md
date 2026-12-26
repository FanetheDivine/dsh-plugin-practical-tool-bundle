# Contract: `POST /api/dsh-practical-tools/sweep`

## Request

- Method: `POST`
- Path: `/api/dsh-practical-tools/sweep`
- Body:

```json
{
  "ids": ["session-a", "session-b"],
  "keepIds": ["session-open"]
}
```

## Response `200 OK`

```json
{
  "ok": true,
  "deleted": 1,
  "skipped": 1,
  "deferred": 0,
  "failed": 0,
  "reasons": {
    "session-open": "kept: shown in the main view"
  },
  "deletedIds": ["session-a"],
  "skippedIds": ["session-open"],
  "deferredIds": [],
  "failedIds": []
}
```

## Error Responses

- `400 Bad Request`: 请求体缺少 `ids` 数组时返回 `{ "ok": false, "error": "body must be {\"ids\": [\"<session id>\", ...]}" }`。
- `503 Service Unavailable`: `workspaceRegistry` 未就绪或不支持 `deleteSession` 时返回 `{ "ok": false, "error": "the Workspace registry is not up; nothing was swept" }`。
