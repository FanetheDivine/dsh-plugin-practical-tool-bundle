# Data Model: 文件能力增强复用 DSH 正文字号与行顺序调整

## Host CSS Tokens Consumed

| Token | Owner | Range / Default | Consumer |
| --- | --- | --- | --- |
| `--dsh-content-font-size` | DSH `dsh-client-ui-theme` (`document.body`) | 10–22 px，默认 `14px` | `<style id="dsh-sft-font-size">` 作用于 `[data-textpreview-body]`、`[data-textpreview-plain]`、`[data-code-preview]`、`.cm-editor`、`pre`、`code` |

## Removed Entities & Interfaces

| Artifact | Former Role | Disposition |
| --- | --- | --- |
| `src/sidebar-file-tools/config.ts` | `sidebar-file-tools` 行 `fontSize` 配置读写与 `configEditor` 持久化 | 删除 |
| `SIDEBAR_FILE_TOOLS_CONFIG_PATH` | `GET/POST /api/dsh-practical-tools/sidebar-file-tools/config` 常量 | 从 `src/rows.ts` 移除 |
| `src/client/sidebar-file-tools/config-panel.tsx` (`client.sft-config.js`) | `plugins.row.config` 配置面板视图与按需分包 | 删除并从 `tsdown.config.ts` 移除 |
| `SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY` | `sidebar-file-tools` 行配置槽位键 | 从 `sft-styles.ts` 移除 |
| `sidebarFileTools.config.*` (16 keys × 2 locales) | 配置页中英文字典词条 | 从 `src/client/locales.ts` 移除 |

## Bundle Row Order (`cordis.patch.yml`)

| Order | Row ID | Has Config Page |
| --- | --- | --- |
| 1 | `dsh-plugin-practical-tool-bundle` | 根行 |
| 2 | `official-features` | 是 |
| 3 | `sidebar-file-tools` | 否 |
| 4..13 | `preset-lite`, `perf-optimization`, `claude-skills`, `restart-button`, `session-sweeper`, `reasoning-reset`, `mobile-touch-ui`, `slim-tool-schema`, `job-background-wait`, `bash-instead-of-pwsh` | 否 |
