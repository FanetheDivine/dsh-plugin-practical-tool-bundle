/**
 * 未保存临时草稿的实时富预览渲染器：
 * 在用户未保存的情况下点击顶栏「Markdown」「HTML」「SVG」「CSV/TSV」切换渲染时，
 * 无需先落盘，直接渲染当前正在编辑的临时草稿内容。
 * Markdown 直接复用宿主平台包 `@deepseek-ai/dsh-client-ui-primitives` 的 `MarkdownText`。
 */
import { type MarkdownLabels, MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives';
import { useMemo } from 'react';

const DEFAULT_MARKDOWN_LABELS: MarkdownLabels = {
  code: {
    copyLabel: 'Copy',
    copiedLabel: 'Copied',
  },
  footnotes: 'Footnotes',
};

/** 分离 Markdown 文档顶部的 YAML frontmatter（与宿主 MarkdownBody 行为一致）。 */
export function splitMarkdownFrontmatter(
  text: string,
): { readonly source: string; readonly body: string } | undefined {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (match === null) return undefined;
  return {
    source: match[1] ?? '',
    body: text.slice(match[0].length),
  };
}

/** 轻量 CSV / TSV 行解析器（兼容引号与双引号转义）。 */
export function parseDelimitedRows(
  text: string,
  delimiter: ',' | '\t',
): readonly (readonly string[])[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** 提取路径小写后缀。 */
function extOf(filePath: string): string {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1) : '';
}

/** 未保存草稿富预览容器样式。 */
export const DRAFT_PREVIEW_CSS = `
.dsh-sft-draft-preview-host {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
  overflow: auto;
  background: var(--dsw-alias-bg-base, transparent);
}
.dsh-sft-draft-md {
  box-sizing: border-box;
  width: 100%;
  padding: 20px 24px 32px;
  color: var(--dsw-alias-label-primary, #1f2328);
}
.dsh-sft-draft-frontmatter {
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-subtle, rgba(128, 128, 128, 0.06));
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.08));
  font-family: var(--ds-font-family-code, monospace);
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #61666b);
  overflow-x: auto;
  white-space: pre;
}
.dsh-sft-draft-iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #ffffff;
}
.dsh-sft-draft-svg {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: 24px;
  box-sizing: border-box;
}
.dsh-sft-draft-svg img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.dsh-sft-draft-table-wrap {
  width: 100%;
  height: 100%;
  overflow: auto;
  padding: 12px 16px 24px;
  box-sizing: border-box;
}
.dsh-sft-draft-table {
  border-collapse: collapse;
  width: max-content;
  min-width: 100%;
  font-size: 12.5px;
  color: var(--dsw-alias-label-primary, #1f2328);
}
.dsh-sft-draft-table th,
.dsh-sft-draft-table td {
  padding: 6px 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.1));
  text-align: left;
  vertical-align: top;
  white-space: pre-wrap;
}
.dsh-sft-draft-table thead th {
  font-weight: 600;
  background: var(--dsw-alias-bg-subtle, rgba(128, 128, 128, 0.06));
}
`;

/** 实时渲染当前正在编辑的未保存临时草稿内容。 */
export function DraftRichPreview({ path, text }: { readonly path: string; readonly text: string }) {
  const ext = extOf(path);

  const mdSplit = useMemo(
    () => (ext === 'md' || ext === 'markdown' ? splitMarkdownFrontmatter(text) : undefined),
    [ext, text],
  );

  const keyedTable = useMemo(() => {
    const raw =
      ext === 'csv'
        ? parseDelimitedRows(text, ',')
        : ext === 'tsv'
          ? parseDelimitedRows(text, '\t')
          : undefined;
    if (raw === undefined) return undefined;
    return raw.map((row, rowPos) => ({
      rowKey: `row:${rowPos}:${row.length}`,
      cells: row.map((value, colPos) => ({ cellKey: `col:${rowPos}:${colPos}`, value })),
    }));
  }, [ext, text]);

  if (ext === 'md' || ext === 'markdown') {
    return (
      <div className="dsh-sft-draft-preview-host" data-dsh-sft-draft-preview-body="true">
        <div className="dsh-sft-draft-md" data-document-markdown="true">
          {mdSplit !== undefined ? (
            <pre className="dsh-sft-draft-frontmatter">{mdSplit.source}</pre>
          ) : null}
          <MarkdownText
            text={mdSplit?.body ?? text}
            streaming={false}
            labels={DEFAULT_MARKDOWN_LABELS}
          />
        </div>
      </div>
    );
  }

  if (ext === 'html' || ext === 'htm') {
    return (
      <div className="dsh-sft-draft-preview-host" data-dsh-sft-draft-preview-body="true">
        <iframe
          className="dsh-sft-draft-iframe"
          srcDoc={text}
          sandbox="allow-scripts"
          title={path}
        />
      </div>
    );
  }

  if (ext === 'svg') {
    const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    return (
      <div className="dsh-sft-draft-preview-host" data-dsh-sft-draft-preview-body="true">
        <div className="dsh-sft-draft-svg">
          <img src={src} alt={path} />
        </div>
      </div>
    );
  }

  if (keyedTable !== undefined) {
    const [header, ...body] = keyedTable;
    return (
      <div className="dsh-sft-draft-preview-host" data-dsh-sft-draft-preview-body="true">
        <div className="dsh-sft-draft-table-wrap">
          <table className="dsh-sft-draft-table">
            {header !== undefined ? (
              <thead>
                <tr>
                  {header.cells.map((cell) => (
                    <th key={cell.cellKey}>{cell.value}</th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {body.map((row) => (
                <tr key={row.rowKey}>
                  {row.cells.map((cell) => (
                    <td key={cell.cellKey}>{cell.value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return null;
}
