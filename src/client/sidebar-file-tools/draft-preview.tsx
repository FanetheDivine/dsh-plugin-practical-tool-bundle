/**
 * 未保存临时草稿的实时富预览渲染器：
 * 在用户未保存的情况下点击顶栏「Markdown」「HTML」「SVG」「CSV/TSV」切换渲染时，
 * 无需先落盘，直接渲染当前正在编辑的临时草稿内容。
 * Markdown 直接复用宿主平台包 `@deepseek-ai/dsh-client-ui-primitives` 的 `MarkdownText`。
 */
import { type MarkdownLabels, MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives';
import { useMemo } from 'react';

export { DRAFT_PREVIEW_CSS } from './sft-styles.ts';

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
