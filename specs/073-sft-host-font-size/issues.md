<!-- Maintained exclusively by speckit-intake. Other commands treat this file as read-only. -->

# Issues: 073-sft-host-font-size

| ID | Date | Phase | Observed | Expected | Classification | Route | Target | Status | Notes | Artifacts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-001 | 2026-12-18 | Plan Review | `hover-mention.ts` 为 `@` 伪元素固定 `height: 20px` 与 `font: var(--dsw-font-xxxs-strong-11)`（11 px），在 DSH 默认正文字号（14 px，文件树名称 13 px / 行高 19.5 px）及更小字号下悬停文件树条目时撑高行高导致样式波动 | `@` 伪元素保持竖直内边距为 0、移除固定 `20px` 高度以免撑高行高，且 `@` 字号始终继承并匹配文件树条目名称字号（`--dsh-content-font-size-secondary`），悬停不引发文件树行高波动 | New Requirement | /speckit-specify | US3, FR-007, SC-004 | Resolved | 已在 `909df73` 完成修复与单测，并在真实 DSH `0.3.0-rc.2` 上实机验证 12/14/18 px 悬停高度变化 `0px`、竖直 padding `0px`、字号匹配文件名与加宽热区命中 | [issues.md](./issues.md), [spec.md](./spec.md), [hover-mention.ts](../../src/client/sidebar-file-tools/hover-mention.ts) |
