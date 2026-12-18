/**
 * 右侧文件文本引用的纯逻辑模块：提供 1-based 行列与偏移互转及钳制、工作区相对路径规范化、
 * `[path line:col-line:col](text)` 序列化与增量扫描解析，以及 Markdown 渲染文本反查源码行列范围。
 */

/** 1-based 行列位置。 */
export interface LineCol {
  readonly line: number;
  readonly col: number;
}

/** 1-based 行列区间。 */
export interface LineColRange {
  readonly startLine: number;
  readonly startCol: number;
  readonly endLine: number;
  readonly endCol: number;
}

/** 文件文本引用结构化载荷。 */
export interface TextQuotePayload extends LineColRange {
  readonly path: string;
  readonly text: string;
}

/** 增量解析命中结果。 */
export interface TextQuoteMatch {
  readonly start: number;
  readonly end: number;
  readonly data: TextQuotePayload & {
    readonly label: string;
  };
}

/** Markdown 源码反查辅助上下文。 */
export interface MarkdownMatchContext {
  readonly prefix?: string | undefined;
  readonly suffix?: string | undefined;
  readonly ratio?: number | undefined;
}

/** 宿主输入框与已发送消息共享的文本引用源名称。 */
export const TEXT_QUOTE_SOURCE_NAME = 'dsh-sft-text-quote';

/** `UserTextRule` 规则标识，同时作为 `conversation.user.text.node` 槽位键。 */
export const TEXT_QUOTE_USER_TEXT_ID = 'dsh-sft-text-quote';

/** 引用头部匹配正则：路径与 1-based 起止行列。 */
const QUOTE_HEADER_RE = /^(.+?) (\d+):(\d+)-(\d+):(\d+)$/;

/** 统一把 CRLF / CR 换行规范为 LF，与 CodeMirror 内部文档行偏移保持一致。 */
export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** 判断路径是否为绝对路径（POSIX、Windows 盘符或 UNC）。 */
export function isAbsolutePath(filePath: string): boolean {
  return (
    filePath.startsWith('/') || /^[A-Za-z]:[/\\]/.test(filePath) || filePath.startsWith('\\\\')
  );
}

/** 规范化工作区内相对路径（用于跨 Tab 同一文件对比）；工作区外保留绝对路径。 */
export function formatQuotePath(filePath: string, cwd?: string): string {
  const normalized = filePath.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
  if (!isAbsolutePath(normalized)) return normalized;
  if (cwd === undefined || cwd.trim() === '') return normalized;
  const root = cwd.replace(/\\/g, '/').replace(/\/+$/, '');
  if (root === '') return normalized;
  const windowsRoot = /^[A-Za-z]:\//.test(root) || /^[A-Za-z]:$/.test(root);
  const cmpPath = windowsRoot ? normalized.toLowerCase() : normalized;
  const cmpRoot = windowsRoot ? root.toLowerCase() : root;
  if (cmpPath.startsWith(`${cmpRoot}/`)) {
    return normalized.slice(root.length + 1);
  }
  return normalized;
}

/** 对齐宿主 `resolveWorkspacePath`：把工作区相对路径解析为完整绝对路径，与 DSH 原生 `@` 保持一致。 */
export function resolveAbsoluteQuotePath(filePath: string, cwd?: string): string {
  const trimmed = filePath.trim();
  if (trimmed === '') return '';
  if (isAbsolutePath(trimmed)) {
    const windowsCwd =
      cwd !== undefined &&
      (/^[A-Za-z]:[/\\]/.test(cwd) || cwd.startsWith('\\\\')) &&
      cwd.includes('\\');
    if (windowsCwd && /^[A-Za-z]:\//.test(trimmed)) {
      return trimmed.replace(/\//g, '\\');
    }
    return trimmed;
  }
  if (cwd === undefined || cwd.trim() === '') {
    return trimmed.replace(/^(?:\.?[/\\])+/, '');
  }
  const windowsStyle =
    (/^[A-Za-z]:[/\\]/.test(cwd) || cwd.startsWith('\\\\')) && cwd.includes('\\');
  const separator = windowsStyle ? '\\' : '/';
  const base = cwd.replace(/[/\\]+$/, '');
  const relative = trimmed.replace(/^(?:\.?[/\\])+/, '');
  const normalizedRelative = windowsStyle
    ? relative.replace(/\//g, '\\')
    : relative.replace(/\\/g, '/');
  return `${base}${separator}${normalizedRelative}`;
}

/** 提取路径末段文件名，兼容 `/` 与 `\` 分隔符。 */
function quoteBasename(filePath: string): string {
  const trimmed = filePath.replace(/[/\\]+$/, '');
  const slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return trimmed.slice(slash + 1);
}

/** 计算 LF 文本内偏移量对应的 1-based 行号与列号。 */
export function offsetToLineCol(text: string, offset: number): LineCol {
  const normalized = normalizeLineEndings(text);
  const clamped = Math.max(0, Math.min(normalized.length, Math.trunc(offset)));
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < clamped; i += 1) {
    if (normalized.charCodeAt(i) === 10) {
      line += 1;
      lineStart = i + 1;
    }
  }
  return { line, col: clamped - lineStart + 1 };
}

/** 把 1-based 行列坐标严格钳制到 LF 文本有效边界并换算为字符偏移。 */
export function lineColToClampedOffset(text: string, line: number, col: number): number {
  const normalized = normalizeLineEndings(text);
  const lines = normalized.split('\n');
  const clampedLine = Math.max(1, Math.min(lines.length, Math.trunc(line)));
  let offset = 0;
  for (let i = 0; i < clampedLine - 1; i += 1) {
    offset += (lines[i]?.length ?? 0) + 1;
  }
  const lineText = lines[clampedLine - 1] ?? '';
  const clampedCol = Math.max(1, Math.min(lineText.length + 1, Math.trunc(col)));
  return offset + (clampedCol - 1);
}

/** 把 1-based 行列范围钳制为有序的 `[from, to]` 偏移对。 */
export function clampLineColRangeToOffsets(
  text: string,
  range: LineColRange,
): { readonly from: number; readonly to: number } {
  const start = lineColToClampedOffset(text, range.startLine, range.startCol);
  const end = lineColToClampedOffset(text, range.endLine, range.endCol);
  return start <= end ? { from: start, to: end } : { from: end, to: start };
}

/** 构造完整引用头：`<path> <startLine>:<startCol>-<endLine>:<endCol>`（用于序列化与悬停提示）。 */
export function formatTextQuoteLabel(path: string, range: LineColRange): string {
  return `${path} ${range.startLine}:${range.startCol}-${range.endLine}:${range.endCol}`;
}

/** 构造芯片展示标签：`<文件名> <startLine>:<startCol>-<endLine>:<endCol>`（与 DSH `@` 芯片一致）。 */
export function formatTextQuoteChipLabel(path: string, range: LineColRange): string {
  const name = quoteBasename(path) || path;
  return `${name} ${range.startLine}:${range.startCol}-${range.endLine}:${range.endCol}`;
}

/** 转义引用正文中的反斜杠与右圆括号，确保 `[header](body)` 可无损解析。 */
export function escapeQuoteBody(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\)/g, '\\)');
}

/** 反转义引用正文中的 `\\` 与 `\)`。 */
export function unescapeQuoteBody(encoded: string): string {
  let out = '';
  for (let i = 0; i < encoded.length; i += 1) {
    const ch = encoded[i];
    if (ch === '\\' && i + 1 < encoded.length) {
      const next = encoded[i + 1];
      if (next === '\\' || next === ')') {
        out += next;
        i += 1;
        continue;
      }
    }
    out += ch ?? '';
  }
  return out;
}

/** 序列化文本引用为 `[<path> <startLine>:<startCol>-<endLine>:<endCol>](<escapedText>)`。 */
export function formatTextQuote(payload: TextQuotePayload): string {
  const label = formatTextQuoteLabel(payload.path, payload);
  return `[${label}](${escapeQuoteBody(payload.text)})`;
}

/** 校验并解析单个头部字符串（`<path> <startLine>:<startCol>-<endLine>:<endCol>`）。 */
function parseQuoteHeader(
  header: string,
): (LineColRange & { readonly path: string; readonly label: string }) | undefined {
  if (header.includes('\n') || header.includes('\r')) return undefined;
  const match = QUOTE_HEADER_RE.exec(header);
  if (match === null) return undefined;
  const path = match[1] ?? '';
  if (path.trim() === '' || path.startsWith(' ') || path.endsWith(' ')) return undefined;
  const startLine = Number.parseInt(match[2] ?? '', 10);
  const startCol = Number.parseInt(match[3] ?? '', 10);
  const endLine = Number.parseInt(match[4] ?? '', 10);
  const endCol = Number.parseInt(match[5] ?? '', 10);
  if (
    !Number.isSafeInteger(startLine) ||
    !Number.isSafeInteger(startCol) ||
    !Number.isSafeInteger(endLine) ||
    !Number.isSafeInteger(endCol) ||
    startLine < 1 ||
    startCol < 1 ||
    endLine < 1 ||
    endCol < 1
  ) {
    return undefined;
  }
  if (startLine > endLine || (startLine === endLine && startCol > endCol)) {
    return undefined;
  }
  return {
    path,
    startLine,
    startCol,
    endLine,
    endCol,
    label: formatTextQuoteChipLabel(path, { startLine, startCol, endLine, endCol }),
  };
}

/** 从文本 `from` 偏移起线性扫描下一处完整合法的文本引用，供宿主 `UserTextRule` 使用。 */
export function findNextTextQuote(text: string, from: number): TextQuoteMatch | undefined {
  let cursor = Math.max(0, from);
  while (cursor < text.length) {
    const openBracket = text.indexOf('[', cursor);
    if (openBracket < 0) return undefined;
    const lineEnd = text.indexOf('\n', openBracket + 1);
    const searchLimit = lineEnd < 0 ? text.length : lineEnd;
    const closeToken = text.indexOf('](', openBracket + 1);
    if (closeToken < 0 || closeToken >= searchLimit) {
      cursor = openBracket + 1;
      continue;
    }
    const header = text.slice(openBracket + 1, closeToken);
    const parsedHeader = parseQuoteHeader(header);
    if (parsedHeader === undefined) {
      cursor = openBracket + 1;
      continue;
    }
    const bodyStart = closeToken + 2;
    let escaped = false;
    let closeParen = -1;
    for (let i = bodyStart; i < text.length; i += 1) {
      const ch = text[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === ')') {
        closeParen = i;
        break;
      }
    }
    if (closeParen <= bodyStart) {
      cursor = openBracket + 1;
      continue;
    }
    const rawBody = text.slice(bodyStart, closeParen);
    return {
      start: openBracket,
      end: closeParen + 1,
      data: {
        ...parsedHeader,
        text: unescapeQuoteBody(rawBody),
      },
    };
  }
  return undefined;
}

/** 解析完整的单个文本引用字符串，前后含多余内容或格式无效时返回 undefined。 */
export function parseTextQuote(raw: string): TextQuoteMatch['data'] | undefined {
  const match = findNextTextQuote(raw, 0);
  if (match === undefined || match.start !== 0 || match.end !== raw.length) return undefined;
  return match.data;
}

/** 剥离常见 Markdown 装饰符号并压缩空白，用于上下文相似度评分。 */
function stripForScore(text: string): string {
  return text
    .replace(/[*_`~#[\]()>\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 计算候选源码区间与渲染态上下文的匹配得分（分值越高越匹配）。 */
function scoreCandidate(
  source: string,
  start: number,
  end: number,
  context: MarkdownMatchContext,
): number {
  let score = 0;
  if (context.prefix !== undefined && context.prefix.length > 0) {
    const want = stripForScore(context.prefix).slice(-40);
    const have = stripForScore(source.slice(Math.max(0, start - 160), start));
    let matched = 0;
    while (
      matched < want.length &&
      matched < have.length &&
      want[want.length - 1 - matched] === have[have.length - 1 - matched]
    ) {
      matched += 1;
    }
    score += matched * 4;
  }
  if (context.suffix !== undefined && context.suffix.length > 0) {
    const want = stripForScore(context.suffix).slice(0, 40);
    const have = stripForScore(source.slice(end, Math.min(source.length, end + 160)));
    let matched = 0;
    while (matched < want.length && matched < have.length && want[matched] === have[matched]) {
      matched += 1;
    }
    score += matched * 4;
  }
  if (context.ratio !== undefined && Number.isFinite(context.ratio) && source.length > 0) {
    const candidateRatio = start / source.length;
    score -= Math.abs(candidateRatio - context.ratio) * 20;
  }
  return score;
}

/** 查找子串在源文本中的全部命中区间。 */
function findAllOccurrences(
  source: string,
  needle: string,
): Array<{ readonly start: number; readonly end: number }> {
  if (needle.length === 0) return [];
  const hits: Array<{ readonly start: number; readonly end: number }> = [];
  let idx = 0;
  while (idx <= source.length - needle.length) {
    const found = source.indexOf(needle, idx);
    if (found < 0) break;
    hits.push({ start: found, end: found + needle.length });
    idx = found + 1;
  }
  return hits;
}

/** 强调与删除线分隔符运行。 */
interface EmphasisDelimiterRun {
  readonly char: '*' | '_' | '~';
  readonly start: number;
  readonly end: number;
  readonly canOpen: boolean;
  readonly canClose: boolean;
  matched: boolean;
}

/** 可见文本投影片段。 */
type ProjectionSegment =
  | { readonly kind: 'literal'; readonly start: number; readonly end: number }
  | { readonly kind: 'syntax'; readonly start: number; readonly end: number }
  | { readonly kind: 'delimiter'; readonly run: EmphasisDelimiterRun };

/** 链接标签闭合位置与目标地址结束位置。 */
interface LinkLabelClosure {
  readonly closeIndex: number;
  readonly urlEnd: number;
}

/** 投影主循环需要单独处理的行内特殊字符。 */
const MARKDOWN_SPECIAL_CHAR_RE = /[\n\\`*_~[\]!]/;

/** 判断字符是否为 Unicode 字母或数字。 */
function isAlphanumericChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

/** 判断字符是否不存在或为空白。 */
function isWhitespaceChar(ch: string | undefined): boolean {
  return ch === undefined || /\s/.test(ch);
}

/** 构建去除常见 Markdown 标记后的可见文本流及每个字符回指源码偏移的映射表。 */
function projectMarkdownVisibleText(source: string): {
  readonly text: string;
  readonly offsets: readonly number[];
} {
  const segments: ProjectionSegment[] = [];
  const delimiterRuns: EmphasisDelimiterRun[] = [];
  const linkClosures: LinkLabelClosure[] = [];
  let i = 0;
  let atLineStart = true;

  const addLiteral = (start: number, end: number): void => {
    if (start >= end) return;
    const last = segments[segments.length - 1];
    if (last !== undefined && last.kind === 'literal' && last.end === start) {
      segments[segments.length - 1] = { kind: 'literal', start: last.start, end };
      return;
    }
    segments.push({ kind: 'literal', start, end });
  };

  const addSyntax = (start: number, end: number): void => {
    if (start >= end) return;
    const last = segments[segments.length - 1];
    if (last !== undefined && last.kind === 'syntax' && last.end === start) {
      segments[segments.length - 1] = { kind: 'syntax', start: last.start, end };
      return;
    }
    segments.push({ kind: 'syntax', start, end });
  };

  const addDelimiterRun = (start: number, end: number): void => {
    const ch = source[start] as '*' | '_' | '~';
    const prev = start > 0 ? source[start - 1] : undefined;
    const next = end < source.length ? source[end] : undefined;
    const underscore = ch === '_';
    const canOpen = !isWhitespaceChar(next) && (!underscore || !isAlphanumericChar(prev));
    const canClose = !isWhitespaceChar(prev) && (!underscore || !isAlphanumericChar(next));
    const run: EmphasisDelimiterRun = {
      char: ch,
      start,
      end,
      canOpen,
      canClose,
      matched: false,
    };
    delimiterRuns.push(run);
    segments.push({ kind: 'delimiter', run });
  };

  while (i < source.length) {
    const linkClosure = linkClosures[linkClosures.length - 1];
    if (linkClosure !== undefined && linkClosure.closeIndex === i) {
      addSyntax(i, linkClosure.urlEnd);
      linkClosures.pop();
      i = linkClosure.urlEnd;
      continue;
    }

    if (atLineStart) {
      // 跳过缩进、标题 `#`、引用 `>` 与列表符号 `- ` / `* ` / `+ ` / `1. `
      const slice = source.slice(i);
      const blockPrefix =
        /^(?:[ \t]*)(?:#{1,6}[ \t]+|(?:>[ \t]*)+|(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/.exec(
          slice,
        );
      if (blockPrefix !== null) {
        const prefixLen = blockPrefix[0].length;
        addSyntax(i, i + prefixLen);
        i += prefixLen;
        atLineStart = false;
        continue;
      }
      atLineStart = false;
    }

    const ch = source[i] ?? '';
    if (ch === '\n') {
      addLiteral(i, i + 1);
      i += 1;
      atLineStart = true;
      continue;
    }
    // 跳过反斜杠转义符，保留被转义字符本身
    if (
      ch === '\\' &&
      i + 1 < source.length &&
      /[\\`*_{}[\]()#+\-.!~|]/.test(source[i + 1] ?? '')
    ) {
      addSyntax(i, i + 1);
      addLiteral(i + 1, i + 2);
      i += 2;
      continue;
    }
    // 行内代码按等长反引号运行成对包裹，内容原样进入可见文本
    if (ch === '`') {
      let runEnd = i + 1;
      while (runEnd < source.length && source[runEnd] === '`') runEnd += 1;
      const runLen = runEnd - i;
      let closeStart = -1;
      let cursor = runEnd;
      while (cursor < source.length) {
        if (source[cursor] === '`') {
          let closeEnd = cursor + 1;
          while (closeEnd < source.length && source[closeEnd] === '`') closeEnd += 1;
          if (closeEnd - cursor === runLen) {
            closeStart = cursor;
            break;
          }
          cursor = closeEnd;
        } else {
          cursor += 1;
        }
      }
      if (closeStart >= 0) {
        addSyntax(i, runEnd);
        addLiteral(runEnd, closeStart);
        addSyntax(closeStart, closeStart + runLen);
        i = closeStart + runLen;
        continue;
      }
      addLiteral(i, runEnd);
      i = runEnd;
      continue;
    }
    // 处理 Markdown 链接/图片 `[label](url)`：保留可见标签，跳过语法定界符与目标地址
    if (ch === '[' || (ch === '!' && source[i + 1] === '[')) {
      const bracketOpen = ch === '!' ? i + 1 : i;
      const bracketClose = source.indexOf('](', bracketOpen + 1);
      if (bracketClose > bracketOpen) {
        const lineBreak = source.indexOf('\n', bracketOpen + 1);
        if (lineBreak < 0 || lineBreak > bracketClose) {
          let depth = 1;
          let urlEnd = bracketClose + 2;
          while (urlEnd < source.length && depth > 0) {
            const c = source[urlEnd];
            if (c === '(') depth += 1;
            else if (c === ')') depth -= 1;
            else if (c === '\n') break;
            urlEnd += 1;
          }
          if (depth === 0) {
            addSyntax(i, bracketOpen + 1);
            linkClosures.push({ closeIndex: bracketClose, urlEnd });
            i = bracketOpen + 1;
            continue;
          }
        }
      }
    }
    // 收集强调与删除线分隔符运行，配对成功后才从可见文本剥除
    if (ch === '*' || ch === '_' || ch === '~') {
      let runEnd = i + 1;
      while (runEnd < source.length && source[runEnd] === ch) runEnd += 1;
      if (ch === '~' && runEnd - i < 2) {
        addLiteral(i, runEnd);
      } else {
        addDelimiterRun(i, runEnd);
      }
      i = runEnd;
      continue;
    }
    let next = i + 1;
    while (next < source.length && !MARKDOWN_SPECIAL_CHAR_RE.test(source[next] ?? '')) {
      next += 1;
    }
    addLiteral(i, next);
    i = next;
  }

  const openRuns: EmphasisDelimiterRun[] = [];
  for (const run of delimiterRuns) {
    if (run.canClose) {
      for (let k = openRuns.length - 1; k >= 0; k -= 1) {
        const opener = openRuns[k];
        if (opener === undefined || opener.char !== run.char) continue;
        opener.matched = true;
        run.matched = true;
        openRuns.length = k;
        break;
      }
    }
    if (!run.matched && run.canOpen) {
      openRuns.push(run);
    }
  }

  const chars: string[] = [];
  const offsets: number[] = [];
  const pushChar = (ch: string, offset: number): void => {
    const isWs = /\s/.test(ch);
    if (isWs) {
      if (chars.length === 0 || chars[chars.length - 1] === ' ') return;
      chars.push(' ');
      offsets.push(offset);
      return;
    }
    chars.push(ch);
    offsets.push(offset);
  };

  for (const segment of segments) {
    if (segment.kind === 'syntax') continue;
    if (segment.kind === 'delimiter') {
      if (segment.run.matched) continue;
      for (let k = segment.run.start; k < segment.run.end; k += 1) {
        pushChar(source[k] ?? '', k);
      }
      continue;
    }
    for (let k = segment.start; k < segment.end; k += 1) {
      pushChar(source[k] ?? '', k);
    }
  }

  return { text: chars.join(''), offsets };
}

/**
 * 将 Markdown 渲染预览态中选中的可见文本反查为源码中的 1-based 起止行列范围与源码原文。
 * 先尝试精确子串匹配，未命中时再走去除 Markdown 标记与空白归一化的容错反查。
 */
export function resolveMarkdownSourceRange(
  source: string,
  selectedText: string,
  context: MarkdownMatchContext = {},
): (LineColRange & { readonly text: string }) | undefined {
  const normalizedSource = normalizeLineEndings(source);
  const normalizedSelection = normalizeLineEndings(selectedText);
  if (normalizedSelection.trim() === '') return undefined;

  const pickBest = (
    hits: ReadonlyArray<{ readonly start: number; readonly end: number }>,
  ): { readonly start: number; readonly end: number } | undefined => {
    if (hits.length === 0) return undefined;
    let best = hits[0];
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const hit of hits) {
      const score = scoreCandidate(normalizedSource, hit.start, hit.end, context);
      if (score > bestScore) {
        bestScore = score;
        best = hit;
      }
    }
    return best;
  };

  // 第一阶段：精确子串匹配（优先原文，其次去首尾空白）
  let best = pickBest(findAllOccurrences(normalizedSource, normalizedSelection));
  if (best === undefined) {
    const trimmed = normalizedSelection.trim();
    if (trimmed !== normalizedSelection) {
      best = pickBest(findAllOccurrences(normalizedSource, trimmed));
    }
  }

  // 第二阶段：跨 Markdown 语法与换行差异的可见流映射匹配
  if (best === undefined) {
    const collapsedNeedle = normalizedSelection.replace(/\s+/g, ' ').trim();
    if (collapsedNeedle.length > 0) {
      const projected = projectMarkdownVisibleText(normalizedSource);
      const visHits = findAllOccurrences(projected.text, collapsedNeedle);
      const mappedHits: Array<{ readonly start: number; readonly end: number }> = [];
      for (const hit of visHits) {
        const srcStart = projected.offsets[hit.start];
        const srcLast = projected.offsets[hit.end - 1];
        if (srcStart !== undefined && srcLast !== undefined && srcLast >= srcStart) {
          mappedHits.push({ start: srcStart, end: srcLast + 1 });
        }
      }
      best = pickBest(mappedHits);
    }
  }

  if (best === undefined || best.end <= best.start) return undefined;
  const startPos = offsetToLineCol(normalizedSource, best.start);
  const endPos = offsetToLineCol(normalizedSource, best.end);
  return {
    startLine: startPos.line,
    startCol: startPos.col,
    endLine: endPos.line,
    endCol: endPos.col,
    text: normalizedSource.slice(best.start, best.end),
  };
}
