/**
 * Markdown 源码行号到渲染结构路径的零依赖纯函数映射：
 * 对齐宿主 `MarkdownBody` 与 `MarkdownText` 的 frontmatter 与块级 DOM 结构，
 * 将任意 1-based 源码行号确定性解析为渲染节点定位步骤，供渲染态滚动至顶部与高亮使用。
 */
import { clampLineNumber } from './line-navigation.ts';

/** 1-based 闭合行区间。 */
export interface MarkdownLineSpan {
  readonly startLine: number;
  readonly endLine: number;
}

/** Markdown 列表项节点（含嵌套子块）。 */
export interface MarkdownListItemNode extends MarkdownLineSpan {
  readonly children: readonly MarkdownBlockNode[];
}

/** 与 `MarkdownText` 渲染块一一对应的结构节点。 */
export interface MarkdownBlockNode extends MarkdownLineSpan {
  readonly kind: 'heading' | 'paragraph' | 'list' | 'table' | 'code' | 'blockquote' | 'hr';
  readonly items?: readonly MarkdownListItemNode[];
  readonly rows?: readonly MarkdownLineSpan[];
  readonly codeContentStartLine?: number;
  readonly codeLineCount?: number;
  readonly children?: readonly MarkdownBlockNode[];
}

/** 整篇 Markdown 文档的块级行索引。 */
export interface MarkdownDocumentIndex {
  readonly frontmatter: MarkdownLineSpan | undefined;
  readonly blocks: readonly MarkdownBlockNode[];
  readonly totalLines: number;
}

/** 从 `MarkdownText` 根节点向下查找渲染 DOM 元素的单步描述。 */
export type MarkdownDomStep =
  | { readonly kind: 'block'; readonly index: number }
  | { readonly kind: 'list-item'; readonly index: number }
  | { readonly kind: 'nested-list'; readonly index: number }
  | { readonly kind: 'table-row'; readonly index: number }
  | { readonly kind: 'code-line'; readonly index: number };

/** 源码行号解析后的渲染目标描述。 */
export type MarkdownLineTarget =
  | { readonly kind: 'frontmatter'; readonly resolvedLine: number }
  | {
      readonly kind: 'block';
      readonly steps: readonly MarkdownDomStep[];
      readonly resolvedLine: number;
    };

/** 与宿主 `markdown/frontmatter.ts` 对齐的开头 YAML frontmatter 匹配正则。 */
const FRONTMATTER_RE =
  /^\uFEFF?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/u;

/** ATX 标题行正则。 */
const ATX_HEADING_RE = /^ {0,3}#{1,6}(?:[ \t]+|$)/;

/** Setext 标题下划线正则。 */
const SETEXT_UNDERLINE_RE = /^ {0,3}(?:=+|-+)[ \t]*$/;

/** 分割线正则。 */
const THEMATIC_BREAK_RE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;

/** 围栏代码块起始正则。 */
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** GFM 表格分隔行正则。 */
const TABLE_DELIMITER_RE =
  /^ {0,3}(?:\|[ \t]*:?-{1,}:?[ \t]*\|[ \t]*|\|?[ \t]*:?-{1,}:?[ \t]*(?:\|[ \t]*:?-{1,}:?[ \t]*)+\|?[ \t]*)$/;

/** 无序列表项起始正则。 */
const UL_ITEM_RE = /^( {0,3})([-*+])([ \t]+|$)/;

/** 有序列表项起始正则。 */
const OL_ITEM_RE = /^( {0,3})(\d{1,9})([.)])([ \t]+|$)/;

/** 链接引用定义与脚注定义正则（在 `MarkdownText` 中不占据原地块位）。 */
const DEFINITION_RE = /^ {0,3}\[[^\]]+\]:[ \t]*\S/;
const FOOTNOTE_DEF_RE = /^ {0,3}\[\^[^\]]+\]:/;

/** 判断路径是否属于 Markdown 文档（`.md` / `.markdown`）。 */
export function isMarkdownFilePath(filePath: string): boolean {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return false;
  const ext = base.slice(dot + 1);
  return ext === 'md' || ext === 'markdown';
}

interface ListMarkerInfo {
  readonly ordered: boolean;
  readonly marker: string;
  readonly indent: number;
  readonly contentIndent: number;
  readonly rest: string;
}

/** 识别列表项起始标记与正文缩进列宽。 */
function matchListMarker(line: string): ListMarkerInfo | undefined {
  const ul = UL_ITEM_RE.exec(line);
  if (ul !== null) {
    const lead = ul[1] ?? '';
    const marker = ul[2] ?? '-';
    const gap = ul[3] ?? '';
    const contentIndent = lead.length + marker.length + Math.max(1, gap.length);
    return {
      ordered: false,
      marker,
      indent: lead.length,
      contentIndent,
      rest: line.slice(lead.length + marker.length + gap.length),
    };
  }
  const ol = OL_ITEM_RE.exec(line);
  if (ol !== null) {
    const lead = ol[1] ?? '';
    const digits = ol[2] ?? '1';
    const punct = ol[3] ?? '.';
    const gap = ol[4] ?? '';
    const contentIndent = lead.length + digits.length + punct.length + Math.max(1, gap.length);
    return {
      ordered: true,
      marker: punct,
      indent: lead.length,
      contentIndent,
      rest: line.slice(lead.length + digits.length + punct.length + gap.length),
    };
  }
  return undefined;
}

/** 计算行首前导空格数（制表符按 4 列计）。 */
function leadingIndent(line: string): number {
  let width = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === ' ') width += 1;
    else if (ch === '\t') width += 4 - (width % 4);
    else break;
  }
  return width;
}

/** 剥离行首至多 `maxSpaces` 列缩进。 */
function stripIndent(line: string, maxSpaces: number): string {
  let width = 0;
  let idx = 0;
  while (idx < line.length && width < maxSpaces) {
    const ch = line[idx];
    if (ch === ' ') {
      width += 1;
      idx += 1;
    } else if (ch === '\t') {
      width += 4 - (width % 4);
      idx += 1;
    } else {
      break;
    }
  }
  return line.slice(idx);
}

/** 检测围栏代码块起始行（反引号围栏的 info 字符串不得含反引号）。 */
function matchFenceOpen(
  line: string,
): { readonly char: '`' | '~'; readonly len: number } | undefined {
  const m = FENCE_OPEN_RE.exec(line);
  if (m === null) return undefined;
  const fence = m[1] ?? '';
  const info = m[2] ?? '';
  const char = fence[0] === '~' ? '~' : '`';
  if (char === '`' && info.includes('`')) return undefined;
  return { char, len: fence.length };
}

/** 检测围栏代码块闭合行。 */
function isFenceClose(line: string, char: '`' | '~', minLen: number): boolean {
  const trimmed = line.replace(/^ {0,3}/, '');
  let count = 0;
  while (count < trimmed.length && trimmed[count] === char) count += 1;
  if (count < minLen) return false;
  return /^[ \t]*$/.test(trimmed.slice(count));
}

/** 判断指定行是否为 GFM 表格起始（本行含 `|` 且下一行为分隔行）。 */
function isTableStart(lines: readonly string[], idx: number): boolean {
  const header = lines[idx] ?? '';
  const delim = lines[idx + 1];
  if (delim === undefined || !header.includes('|')) return false;
  return TABLE_DELIMITER_RE.test(delim);
}

/** 判断行是否会中断当前段落。 */
function interruptsParagraph(lines: readonly string[], idx: number): boolean {
  const line = lines[idx] ?? '';
  if (line.trim() === '') return true;
  if (matchFenceOpen(line) !== undefined) return true;
  if (ATX_HEADING_RE.test(line)) return true;
  if (THEMATIC_BREAK_RE.test(line)) return true;
  if (/^ {0,3}>/.test(line)) return true;
  if (matchListMarker(line) !== undefined) return true;
  if (isTableStart(lines, idx)) return true;
  return false;
}

/** 递归解析一组 Markdown 行对应的渲染块列表。 */
function parseBlocks(lines: readonly string[], baseLine: number): MarkdownBlockNode[] {
  const blocks: MarkdownBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // 1. 围栏代码块
    const fence = matchFenceOpen(line);
    if (fence !== undefined) {
      const startIdx = i;
      i += 1;
      let closed = false;
      while (i < lines.length) {
        if (isFenceClose(lines[i] ?? '', fence.char, fence.len)) {
          closed = true;
          i += 1;
          break;
        }
        i += 1;
      }
      const endIdx = i - 1;
      const startLine = baseLine + startIdx;
      const endLine = baseLine + endIdx;
      const codeLineCount = Math.max(0, closed ? endLine - startLine - 1 : endLine - startLine);
      blocks.push({
        kind: 'code',
        startLine,
        endLine,
        codeContentStartLine: startLine + 1,
        codeLineCount,
      });
      continue;
    }

    // 2. ATX 标题
    if (ATX_HEADING_RE.test(line)) {
      const lineNo = baseLine + i;
      blocks.push({ kind: 'heading', startLine: lineNo, endLine: lineNo });
      i += 1;
      continue;
    }

    // 3. 分割线
    if (THEMATIC_BREAK_RE.test(line)) {
      const lineNo = baseLine + i;
      blocks.push({ kind: 'hr', startLine: lineNo, endLine: lineNo });
      i += 1;
      continue;
    }

    // 4. 引用块
    if (/^ {0,3}>/.test(line)) {
      const startIdx = i;
      const innerLines: string[] = [];
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        if (/^ {0,3}>/.test(cur)) {
          innerLines.push(cur.replace(/^ {0,3}> ?/, ''));
          i += 1;
          continue;
        }
        break;
      }
      const startLine = baseLine + startIdx;
      const endLine = baseLine + i - 1;
      blocks.push({
        kind: 'blockquote',
        startLine,
        endLine,
        children: parseBlocks(innerLines, startLine),
      });
      continue;
    }

    // 5. 列表（含嵌套列表）
    const listStart = matchListMarker(line);
    if (listStart !== undefined) {
      const listStartIdx = i;
      const items: MarkdownListItemNode[] = [];
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        const itemMarker = matchListMarker(cur);
        if (
          itemMarker === undefined ||
          itemMarker.ordered !== listStart.ordered ||
          itemMarker.marker !== listStart.marker ||
          itemMarker.indent > listStart.indent + 1
        ) {
          break;
        }
        const itemStartIdx = i;
        const itemBody: string[] = [itemMarker.rest];
        i += 1;
        while (i < lines.length) {
          const next = lines[i] ?? '';
          if (next.trim() === '') {
            // 向后窥视是否属于同一列表项的缩进续行或同级下一列表项
            let look = i + 1;
            while (look < lines.length && (lines[look] ?? '').trim() === '') look += 1;
            const afterBlank = lines[look];
            if (afterBlank === undefined) break;
            if (leadingIndent(afterBlank) >= itemMarker.contentIndent) {
              while (i < look) {
                itemBody.push('');
                i += 1;
              }
              continue;
            }
            const nextItem = matchListMarker(afterBlank);
            if (
              nextItem !== undefined &&
              nextItem.ordered === listStart.ordered &&
              nextItem.marker === listStart.marker &&
              nextItem.indent <= listStart.indent + 1
            ) {
              i = look;
            }
            break;
          }
          const indent = leadingIndent(next);
          if (indent >= itemMarker.contentIndent) {
            itemBody.push(stripIndent(next, itemMarker.contentIndent));
            i += 1;
            continue;
          }
          // 同级列表项或其他块级结构结束当前项
          const nextMarker = matchListMarker(next);
          if (nextMarker !== undefined && indent <= listStart.indent + 1) break;
          if (
            matchFenceOpen(next) !== undefined ||
            ATX_HEADING_RE.test(next) ||
            THEMATIC_BREAK_RE.test(next) ||
            /^ {0,3}>/.test(next)
          ) {
            break;
          }
          // 惰性续行
          itemBody.push(next.trimStart());
          i += 1;
        }
        // 去掉列表项末尾多余空行，保留精确的 endLine
        let trimEnd = itemBody.length;
        while (trimEnd > 1 && (itemBody[trimEnd - 1] ?? '').trim() === '') trimEnd -= 1;
        const itemStartLine = baseLine + itemStartIdx;
        const itemEndLine = itemStartLine + trimEnd - 1;
        items.push({
          startLine: itemStartLine,
          endLine: itemEndLine,
          children: parseBlocks(itemBody.slice(0, trimEnd), itemStartLine),
        });
      }
      const listStartLine = baseLine + listStartIdx;
      const listEndLine = items[items.length - 1]?.endLine ?? listStartLine;
      blocks.push({
        kind: 'list',
        startLine: listStartLine,
        endLine: listEndLine,
        items,
      });
      continue;
    }

    // 6. GFM 表格
    if (isTableStart(lines, i)) {
      const headerLine = baseLine + i;
      const rows: MarkdownLineSpan[] = [{ startLine: headerLine, endLine: headerLine }];
      i += 2; // 跳过表头行与分隔行
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        if (cur.trim() === '' || !cur.includes('|')) break;
        if (
          matchFenceOpen(cur) !== undefined ||
          ATX_HEADING_RE.test(cur) ||
          THEMATIC_BREAK_RE.test(cur) ||
          /^ {0,3}>/.test(cur) ||
          matchListMarker(cur) !== undefined
        ) {
          break;
        }
        const rowLine = baseLine + i;
        rows.push({ startLine: rowLine, endLine: rowLine });
        i += 1;
      }
      const endLine = rows[rows.length - 1]?.endLine ?? headerLine + 1;
      blocks.push({
        kind: 'table',
        startLine: headerLine,
        endLine,
        rows,
      });
      continue;
    }

    // 7. 链接引用定义与脚注定义：不在原地产生可见块
    if (FOOTNOTE_DEF_RE.test(line)) {
      i += 1;
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        if (cur.trim() === '' || leadingIndent(cur) >= 2) {
          if (cur.trim() === '') {
            const next = lines[i + 1];
            if (next === undefined || leadingIndent(next) < 2) break;
          }
          i += 1;
        } else {
          break;
        }
      }
      continue;
    }
    if (DEFINITION_RE.test(line)) {
      i += 1;
      continue;
    }

    // 8. 段落或 Setext 标题
    const paraStartIdx = i;
    i += 1;
    let isSetext = false;
    while (i < lines.length) {
      const cur = lines[i] ?? '';
      if (SETEXT_UNDERLINE_RE.test(cur)) {
        isSetext = true;
        i += 1;
        break;
      }
      if (interruptsParagraph(lines, i)) break;
      i += 1;
    }
    blocks.push({
      kind: isSetext ? 'heading' : 'paragraph',
      startLine: baseLine + paraStartIdx,
      endLine: baseLine + i - 1,
    });
  }

  return blocks;
}

/** 扫描 Markdown 源码并构建 1-based 块级行索引。 */
export function indexMarkdownBlocks(source: string): MarkdownDocumentIndex {
  if (source.length === 0) {
    return { frontmatter: undefined, blocks: [], totalLines: 0 };
  }
  const allLines = source.split(/\r?\n/);
  const totalLines = allLines.length;

  let frontmatter: MarkdownLineSpan | undefined;
  let bodyStartLine = 1;
  let bodyText = source;

  const fmMatch = FRONTMATTER_RE.exec(source);
  if (fmMatch !== null) {
    const matched = fmMatch[0].replace(/\r?\n$/, '');
    const fmLines = matched.split(/\r?\n/).length;
    frontmatter = { startLine: 1, endLine: fmLines };
    bodyStartLine = fmLines + 1;
    bodyText = source.slice(fmMatch[0].length);
  }

  const bodyLines = bodyText.length === 0 ? [] : bodyText.split(/\r?\n/);
  const blocks = parseBlocks(bodyLines, bodyStartLine);
  return { frontmatter, blocks, totalLines };
}

/** 在列表项内部递归解析嵌套列表定位步骤。 */
function resolveInList(
  items: readonly MarkdownListItemNode[],
  targetLine: number,
  steps: MarkdownDomStep[],
): number {
  let itemIdx = items.findIndex(
    (item) => targetLine >= item.startLine && targetLine <= item.endLine,
  );
  let resolvedLine = targetLine;
  if (itemIdx < 0) {
    const nextIdx = items.findIndex((item) => item.startLine > targetLine);
    itemIdx = nextIdx >= 0 ? nextIdx : items.length - 1;
    const chosen = items[itemIdx];
    if (chosen !== undefined) {
      resolvedLine = nextIdx >= 0 ? chosen.startLine : chosen.endLine;
    }
  }
  const item = items[itemIdx];
  if (item === undefined) return resolvedLine;
  steps.push({ kind: 'list-item', index: itemIdx });

  let nestedListIndex = 0;
  for (const child of item.children) {
    if (child.kind !== 'list') continue;
    if (
      resolvedLine >= child.startLine &&
      resolvedLine <= child.endLine &&
      child.items !== undefined &&
      child.items.length > 0
    ) {
      steps.push({ kind: 'nested-list', index: nestedListIndex });
      return resolveInList(child.items, resolvedLine, steps);
    }
    nestedListIndex += 1;
  }
  return resolvedLine;
}

/** 在一组同级块中查找并填充目标定位步骤。 */
function resolveInBlockList(
  blocks: readonly MarkdownBlockNode[],
  targetLine: number,
  steps: MarkdownDomStep[],
): number {
  let blockIdx = blocks.findIndex(
    (block) => targetLine >= block.startLine && targetLine <= block.endLine,
  );
  let resolvedLine = targetLine;
  if (blockIdx < 0) {
    const nextIdx = blocks.findIndex((block) => block.startLine > targetLine);
    blockIdx = nextIdx >= 0 ? nextIdx : blocks.length - 1;
    const chosen = blocks[blockIdx];
    if (chosen !== undefined) {
      resolvedLine = nextIdx >= 0 ? chosen.startLine : chosen.endLine;
    }
  }
  const block = blocks[blockIdx];
  if (block === undefined) return resolvedLine;
  steps.push({ kind: 'block', index: blockIdx });

  if (
    block.kind === 'code' &&
    block.codeContentStartLine !== undefined &&
    (block.codeLineCount ?? 0) > 0
  ) {
    const offset = resolvedLine - block.codeContentStartLine;
    if (offset >= 0 && offset < (block.codeLineCount ?? 0)) {
      steps.push({ kind: 'code-line', index: offset });
    }
    return resolvedLine;
  }

  if (block.kind === 'table' && block.rows !== undefined && block.rows.length > 0) {
    const header = block.rows[0];
    if (header !== undefined && resolvedLine <= header.endLine + 1) {
      steps.push({ kind: 'table-row', index: 0 });
      return header.startLine;
    }
    let rowIdx = block.rows.findIndex(
      (row) => resolvedLine >= row.startLine && resolvedLine <= row.endLine,
    );
    if (rowIdx < 0) {
      const nextRow = block.rows.findIndex((row) => row.startLine > resolvedLine);
      rowIdx = nextRow >= 0 ? nextRow : block.rows.length - 1;
    }
    const row = block.rows[rowIdx];
    steps.push({ kind: 'table-row', index: rowIdx });
    return row?.startLine ?? resolvedLine;
  }

  if (block.kind === 'blockquote' && block.children !== undefined && block.children.length > 0) {
    return resolveInBlockList(block.children, resolvedLine, steps);
  }

  if (block.kind === 'list' && block.items !== undefined && block.items.length > 0) {
    return resolveInList(block.items, resolvedLine, steps);
  }

  return resolvedLine;
}

/** 将 1-based Markdown 源码行号解析为对应的渲染目标描述。 */
export function resolveMarkdownLineTarget(
  source: string,
  line: number,
): MarkdownLineTarget | undefined {
  const index = indexMarkdownBlocks(source);
  if (index.frontmatter === undefined && index.blocks.length === 0) return undefined;

  const targetLine = clampLineNumber(line, Math.max(1, index.totalLines));
  if (index.frontmatter !== undefined && targetLine <= index.frontmatter.endLine) {
    return { kind: 'frontmatter', resolvedLine: targetLine };
  }
  if (index.blocks.length === 0) {
    return index.frontmatter !== undefined
      ? { kind: 'frontmatter', resolvedLine: index.frontmatter.endLine }
      : undefined;
  }

  const steps: MarkdownDomStep[] = [];
  const resolvedLine = resolveInBlockList(index.blocks, targetLine, steps);
  return { kind: 'block', steps, resolvedLine };
}
