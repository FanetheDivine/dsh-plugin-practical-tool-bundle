# Issues Log: 077-reorder-row-descriptions

| ID | Date | Stage | Description | Resolution | Category | Routed To | Target | Status | Notes | Refs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-19 | implement | 用户精简 `README.md`「文件能力增强」条目后，`tests/client-selection-info.test.ts` 中对旧 `README.md` 字面句子的断言失败 | 保留用户 `README.md` 修改，调整 `tests/client-selection-info.test.ts` 仅校验 `README.md` 文件能力增强章节及 `rows/sidebar-file-tools/locale` 元数据 | Spec Mismatch | /speckit-specify | FR-002, FR-003, SC-002 | Resolved | 自测发现旧 README 字面断言漂移 | [client-selection-info.test.ts](../../tests/client-selection-info.test.ts) |
