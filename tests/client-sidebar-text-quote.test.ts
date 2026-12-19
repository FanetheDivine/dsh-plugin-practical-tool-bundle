// 「右侧文件栏增强」文本引用纯逻辑单元测试：
// 覆盖路径规范化、1-based 行列换算与钳制、序列化/增量解析、Markdown 源码反查、浮窗几何计算、脏态判定与跳转协调纯逻辑。
import { afterEach, describe, expect, it, vi } from 'vitest';

import { sidebarDraftStore } from '../src/client/sidebar-file-tools/draft-store.ts';
import type { HostServicesLike } from '../src/client/sidebar-file-tools/hover-mention.ts';
import {
  clampLineColRangeToOffsets,
  escapeQuoteBody,
  findNextTextQuote,
  formatQuotePath,
  formatTextQuote,
  formatTextQuoteChipLabel,
  formatTextQuoteLabel,
  isAbsolutePath,
  lineColToClampedOffset,
  normalizeLineEndings,
  offsetToLineCol,
  parseTextQuote,
  resolveAbsoluteQuotePath,
  resolveMarkdownSourceRange,
  TEXT_QUOTE_SOURCE_NAME,
  TEXT_QUOTE_USER_TEXT_ID,
  unescapeQuoteBody,
} from '../src/client/sidebar-file-tools/text-quote-format.ts';
import {
  createTextQuoteUserTextRule,
  formatQuoteTooltip,
  TEXT_QUOTE_USER_TEXT_ORDER,
} from '../src/client/sidebar-file-tools/text-quote-integration.tsx';
import {
  buildFileResourceAddress,
  jumpToTextQuote,
  TextQuoteJumpStore,
  textQuoteJumpStore,
} from '../src/client/sidebar-file-tools/text-quote-jump.ts';
import {
  buildTextQuoteReference,
  computePopoverPosition,
  isFileDirtyForQuote,
} from '../src/client/sidebar-file-tools/text-quote-popover.ts';

afterEach(() => {
  vi.useRealTimers();
  sidebarDraftStore.dispose();
  textQuoteJumpStore.clear();
});

describe('text-quote-format 路径与换行规范化', () => {
  it('统一 CRLF 与孤立 CR 为 LF，保持 LF 与空字符串不变', () => {
    expect(normalizeLineEndings('')).toBe('');
    expect(normalizeLineEndings('a\nb')).toBe('a\nb');
    expect(normalizeLineEndings('a\r\nb\rc\r\n')).toBe('a\nb\nc\n');
  });

  it('区分 POSIX、Windows 盘符、UNC 绝对路径与相对路径', () => {
    expect(isAbsolutePath('/repo/a.ts')).toBe(true);
    expect(isAbsolutePath('C:\\Work\\a.ts')).toBe(true);
    expect(isAbsolutePath('d:/work/a.ts')).toBe(true);
    expect(isAbsolutePath('\\\\server\\share\\a.ts')).toBe(true);
    expect(isAbsolutePath('src/a.ts')).toBe(false);
    expect(isAbsolutePath('./src/a.ts')).toBe(false);
    expect(isAbsolutePath('c:relative.ts')).toBe(false);
    expect(isAbsolutePath('')).toBe(false);
  });

  it('规范化工作区内相对路径，保留工作区外绝对路径且不误剥离同名目录前缀', () => {
    expect(formatQuotePath('././src\\app.ts', '/repo')).toBe('src/app.ts');
    expect(formatQuotePath('/repo/docs/guide.md', '/repo')).toBe('docs/guide.md');
    expect(formatQuotePath('/repo/docs/guide.md', '/repo/')).toBe('docs/guide.md');
    expect(formatQuotePath('C:\\Work\\Proj\\src\\a.ts', 'C:\\Work\\Proj')).toBe('src/a.ts');
    expect(formatQuotePath('c:/work/proj/README.md', 'C:\\Work\\Proj\\')).toBe('README.md');
    expect(formatQuotePath('/repo2/file.txt', '/repo')).toBe('/repo2/file.txt');
    expect(formatQuotePath('/other/file.txt', '/repo')).toBe('/other/file.txt');
    expect(formatQuotePath('/other/file.txt', undefined)).toBe('/other/file.txt');
    expect(formatQuotePath('/other/file.txt', '   ')).toBe('/other/file.txt');
    expect(formatQuotePath('/other/file.txt', '/')).toBe('/other/file.txt');
  });

  it('按工作区目录把相对路径解析为绝对路径，处理空值、Windows 分隔符与无 cwd 场景', () => {
    expect(resolveAbsoluteQuotePath('', '/repo')).toBe('');
    expect(resolveAbsoluteQuotePath('   ', '/repo')).toBe('');
    expect(resolveAbsoluteQuotePath('src/app.ts', '/repo')).toBe('/repo/src/app.ts');
    expect(resolveAbsoluteQuotePath('./README.md', '/repo/')).toBe('/repo/README.md');
    expect(resolveAbsoluteQuotePath('src/a.ts', 'C:\\Work\\Proj')).toBe(
      'C:\\Work\\Proj\\src\\a.ts',
    );
    expect(resolveAbsoluteQuotePath('C:/Work/Proj/README.md', 'C:\\Work\\Proj')).toBe(
      'C:\\Work\\Proj\\README.md',
    );
    expect(resolveAbsoluteQuotePath('/outside/a.txt', '/repo')).toBe('/outside/a.txt');
    expect(resolveAbsoluteQuotePath('./README.md', undefined)).toBe('README.md');
    expect(resolveAbsoluteQuotePath('./docs/a.md', '   ')).toBe('docs/a.md');
  });
});

describe('text-quote-format 行列坐标换算与钳制', () => {
  it('精确互转 1-based 行列坐标，支持 CRLF、小数截断、负值与越界钳制', () => {
    const doc = 'alpha\r\nbeta gamma\r\nend';
    const normalizedLen = 'alpha\nbeta gamma\nend'.length;

    expect(offsetToLineCol('', 0)).toEqual({ line: 1, col: 1 });
    expect(offsetToLineCol(doc, -10)).toEqual({ line: 1, col: 1 });
    expect(offsetToLineCol(doc, 0)).toEqual({ line: 1, col: 1 });
    expect(offsetToLineCol(doc, 5)).toEqual({ line: 1, col: 6 });
    expect(offsetToLineCol(doc, 6)).toEqual({ line: 2, col: 1 });
    expect(offsetToLineCol(doc, 11.9)).toEqual({ line: 2, col: 6 });
    expect(offsetToLineCol(doc, 999)).toEqual({ line: 3, col: 4 });
    expect(offsetToLineCol('ab\n', 3)).toEqual({ line: 2, col: 1 });

    expect(lineColToClampedOffset('', 1, 1)).toBe(0);
    expect(lineColToClampedOffset(doc, 2, 1)).toBe(6);
    expect(lineColToClampedOffset(doc, 2.8, 5.9)).toBe(10);
    expect(lineColToClampedOffset(doc, 99, 999)).toBe(normalizedLen);
    expect(lineColToClampedOffset(doc, 0, -5)).toBe(0);
  });

  it('clampLineColRangeToOffsets 自动排序反向区间并钳制越界坐标', () => {
    const doc = 'alpha\r\nbeta gamma\r\nend';
    expect(
      clampLineColRangeToOffsets(doc, {
        startLine: 2,
        startCol: 1,
        endLine: 2,
        endCol: 5,
      }),
    ).toEqual({ from: 6, to: 10 });

    // 反向输入自动归一为 from <= to
    expect(
      clampLineColRangeToOffsets(doc, {
        startLine: 2,
        startCol: 5,
        endLine: 2,
        endCol: 1,
      }),
    ).toEqual({ from: 6, to: 10 });

    // 越界行列钳制到文档有效尾部
    expect(
      clampLineColRangeToOffsets('hi', {
        startLine: 5,
        startCol: 10,
        endLine: 8,
        endCol: 20,
      }),
    ).toEqual({ from: 2, to: 2 });
  });
});

describe('text-quote-format 引用序列化、转义与增量解析', () => {
  it('格式化完整引用头与芯片短标签，兼容正反斜杠与尾斜杠路径', () => {
    const range = { startLine: 3, startCol: 2, endLine: 5, endCol: 11 };
    expect(formatTextQuoteLabel('docs/my notes/spec 1.md', range)).toBe(
      'docs/my notes/spec 1.md 3:2-5:11',
    );
    expect(formatTextQuoteChipLabel('docs/my notes/spec 1.md', range)).toBe('spec 1.md 3:2-5:11');
    expect(formatTextQuoteChipLabel('C:\\Work\\Proj\\中文 文件.ts', range)).toBe(
      '中文 文件.ts 3:2-5:11',
    );
    expect(formatTextQuoteChipLabel('/', range)).toBe('/ 3:2-5:11');
  });

  it('无损转义与反转义反斜杠、右括号并保留未知转义序列与尾反斜杠', () => {
    expect(escapeQuoteBody('a\\b)c(d')).toBe('a\\\\b\\)c(d');
    expect(unescapeQuoteBody('a\\\\b\\)c(d')).toBe('a\\b)c(d');
    expect(unescapeQuoteBody('\\n\\t\\')).toBe('\\n\\t\\');

    const payload = {
      path: 'docs/my notes/spec 1.md',
      startLine: 3,
      startCol: 2,
      endLine: 5,
      endCol: 11,
      text: 'fn(a, b)\npath\\to\\file) [ok]',
    };
    const serialized = formatTextQuote(payload);
    expect(serialized).toBe(
      '[docs/my notes/spec 1.md 3:2-5:11](fn(a, b\\)\npath\\\\to\\\\file\\) [ok])',
    );
    expect(parseTextQuote(serialized)).toEqual({
      ...payload,
      label: 'spec 1.md 3:2-5:11',
    });
  });

  it('从混合文本中增量扫描多个引用，跳过伪方括号并支持负起点与 @file 共存', () => {
    const q1 = formatTextQuote({
      path: 'README.md',
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: 8,
      text: '看 @src/a.ts',
    });
    const q2 = formatTextQuote({
      path: 'src/index.ts',
      startLine: 10,
      startCol: 3,
      endLine: 12,
      endCol: 5,
      text: 'return (x)\n}',
    });
    const message = `[前缀说明] 先看 @package.json\n[残缺引用\n再对比 ${q1} 和 ${q2} 完成`;

    const first = findNextTextQuote(message, -5);
    expect(first?.data.path).toBe('README.md');
    expect(first?.data.text).toBe('看 @src/a.ts');

    const second = findNextTextQuote(message, first?.end ?? 0);
    expect(second?.data.path).toBe('src/index.ts');
    expect(second?.data.text).toBe('return (x)\n}');
    expect(findNextTextQuote(message, second?.end ?? 0)).toBeUndefined();
  });

  it('拒绝非法行列号、反向范围、空路径、首尾空格、空正文、未闭合括号与多余前后缀', () => {
    expect(parseTextQuote('[README.md 0:1-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md 1:0-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md 3:5-2:1](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md 2:6-2:3](abc)')).toBeUndefined();
    expect(parseTextQuote('[ 1:1-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[ README.md 1:1-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md  1:1-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md\n1:1-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md 1:1-1:5]()')).toBeUndefined();
    expect(parseTextQuote('[README.md 1:1-1:5](unclosed')).toBeUndefined();
    expect(parseTextQuote('[README.md 1:1-1:5](escaped\\)')).toBeUndefined();
    expect(parseTextQuote('[普通链接](https://example.com)')).toBeUndefined();
    expect(parseTextQuote('前缀 [README.md 1:1-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md 1:1-1:5](abc) 后缀')).toBeUndefined();
  });
});

describe('resolveMarkdownSourceRange Markdown 渲染文本反查源码', () => {
  it('直接定位精确单行、多行、CRLF 与含首尾空白的选中文本', () => {
    const md = '# 标题\r\n\r\n第一段普通内容。\r\n第二行内容。\r\n';
    expect(resolveMarkdownSourceRange(md, '第一段普通内容。')).toEqual({
      startLine: 3,
      startCol: 1,
      endLine: 3,
      endCol: 9,
      text: '第一段普通内容。',
    });
    expect(resolveMarkdownSourceRange(md, '  第一段普通内容。\r\n第二行内容。  ')).toEqual({
      startLine: 3,
      startCol: 1,
      endLine: 4,
      endCol: 7,
      text: '第一段普通内容。\n第二行内容。',
    });
  });

  it('在存在多处重复文本时借助前后文与相对位置区分目标行', () => {
    const md = '## 第一节\n\n重复句子\n\n## 第二节\n\n前导线索 重复句子 尾随线索\n';
    const hit = resolveMarkdownSourceRange(md, '重复句子', {
      prefix: '第二节 前导线索 ',
      suffix: ' 尾随线索',
      ratio: 0.75,
    });
    expect(hit).toEqual({
      startLine: 7,
      startCol: 6,
      endLine: 7,
      endCol: 10,
      text: '重复句子',
    });
  });

  it('跨列表、引用、任务清单、粗体、删除线、链接与图片反查源码范围', () => {
    const md = [
      '- [x] 支持 **直接编辑** 与 `Ctrl+S` 保存，详见 [文档](https://example.com/a_(b))。',
      '> 提示：查看 ![预览图](img.png) 与 \\*转义星号\\*。',
    ].join('\n');

    const hit1 = resolveMarkdownSourceRange(md, '支持 直接编辑 与 Ctrl+S 保存，详见 文档。');
    expect(hit1?.startLine).toBe(1);
    expect(hit1?.startCol).toBe(7);
    expect(hit1?.text).toBe(
      '支持 **直接编辑** 与 `Ctrl+S` 保存，详见 [文档](https://example.com/a_(b))。',
    );

    const hit2 = resolveMarkdownSourceRange(md, '提示：查看 预览图 与 *转义星号*。');
    expect(hit2?.startLine).toBe(2);
    expect(hit2?.text).toBe('提示：查看 ![预览图](img.png) 与 \\*转义星号\\*。');
  });

  it('行内代码（单/多反引号）内字面符号、词内下划线与未配对星号按字面反查', () => {
    const md1 =
      '   - Change the session working directory to `WORKTREE_PATH` if you can; otherwise ensure every\n';
    expect(resolveMarkdownSourceRange(md1, 'y to WORKTREE_PATH if')).toEqual({
      startLine: 1,
      startCol: 41,
      endLine: 1,
      endCol: 64,
      text: 'y to `WORKTREE_PATH` if',
    });

    const md2 = 'Use `snake_case *star* ~tilde~ [x](y)` now.\n';
    expect(resolveMarkdownSourceRange(md2, 'Use snake_case *star* ~tilde~ [x](y) now.')).toEqual({
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: md2.length,
      text: 'Use `snake_case *star* ~tilde~ [x](y)` now.',
    });

    const md3 = 'Run ``code `with` _under_`` now.\n';
    expect(resolveMarkdownSourceRange(md3, 'Run code `with` _under_ now.')?.text).toBe(
      'Run ``code `with` _under_`` now.',
    );

    const md4 = '- **bold** snake_case a*b and ~~del~~ ~one done\n';
    expect(resolveMarkdownSourceRange(md4, 'bold snake_case a*b and del ~one done')).toEqual({
      startLine: 1,
      startCol: 5,
      endLine: 1,
      endCol: md4.length,
      text: 'bold** snake_case a*b and ~~del~~ ~one done',
    });
  });

  it('含行内代码的重复文本借助前后文选择正确候选', () => {
    const md = '## 第一节\n\n值 `a_b` 尾\n\n## 第二节\n\n前文 值 `a_b` 尾 后文\n';
    const hit = resolveMarkdownSourceRange(md, '值 a_b 尾', {
      prefix: '第二节 前文 ',
      suffix: ' 后文',
      ratio: 0.85,
    });
    expect(hit?.startLine).toBe(7);
    expect(hit?.text).toBe('值 `a_b` 尾');
  });

  it('空白或无法匹配的内容返回 undefined', () => {
    expect(resolveMarkdownSourceRange('# hello', '')).toBeUndefined();
    expect(resolveMarkdownSourceRange('# hello', '   \n\t  ')).toBeUndefined();
    expect(resolveMarkdownSourceRange('# hello', '完全不存在的句子')).toBeUndefined();
  });
});

describe('text-quote-popover 浮窗几何、引用载荷与脏态判定', () => {
  it('computePopoverPosition 优先置顶居中，空间不足落至下方并钳制在可视边界内', () => {
    const visible = { left: 100, top: 50, right: 600, bottom: 500 };
    const size = { width: 80, height: 28 };

    // 锚点上方空间充足：置于 anchor.top - 8 - 28 = 164
    expect(
      computePopoverPosition({ left: 260, top: 200, right: 340, bottom: 220 }, visible, size),
    ).toEqual({ left: 260, top: 164, visible: true });

    // 锚点上方空间不足：落至 anchor.bottom + 8 = 88
    expect(
      computePopoverPosition({ left: 260, top: 60, right: 340, bottom: 80 }, visible, size),
    ).toEqual({ left: 260, top: 88, visible: true });

    // 靠近左边界与右边界时水平钳制
    expect(
      computePopoverPosition({ left: 100, top: 200, right: 120, bottom: 220 }, visible, size),
    ).toEqual({ left: 100, top: 164, visible: true });
    expect(
      computePopoverPosition({ left: 580, top: 200, right: 600, bottom: 220 }, visible, size),
    ).toEqual({ left: 520, top: 164, visible: true });

    // 部分水平越出可视区：基于交集 [100, 200] 居中 -> (100 + 200 - 80) / 2 = 110
    expect(
      computePopoverPosition({ left: 0, top: 200, right: 200, bottom: 220 }, visible, size),
    ).toEqual({ left: 110, top: 164, visible: true });

    // 上下均越出极矮可视区时垂直钳制到 maxTop
    expect(
      computePopoverPosition(
        { left: 260, top: 55, right: 340, bottom: 75 },
        { left: 100, top: 50, right: 600, bottom: 90 },
        size,
      ),
    ).toEqual({ left: 260, top: 62, visible: true });
  });

  it('computePopoverPosition 在无交集或退化可视区时返回不可见', () => {
    const visible = { left: 100, top: 50, right: 600, bottom: 500 };
    const size = { width: 80, height: 28 };

    // 锚点完全在可视区下方、上方、左侧或仅贴边零重叠
    expect(
      computePopoverPosition({ left: 260, top: 520, right: 340, bottom: 540 }, visible, size),
    ).toEqual({ left: 0, top: 0, visible: false });
    expect(
      computePopoverPosition({ left: 260, top: 10, right: 340, bottom: 50 }, visible, size),
    ).toEqual({ left: 0, top: 0, visible: false });
    expect(
      computePopoverPosition({ left: 10, top: 200, right: 100, bottom: 220 }, visible, size),
    ).toEqual({ left: 0, top: 0, visible: false });

    // 可视区宽或高 <= 0
    expect(
      computePopoverPosition(
        { left: 260, top: 200, right: 340, bottom: 220 },
        { left: 200, top: 50, right: 200, bottom: 500 },
        size,
      ),
    ).toEqual({ left: 0, top: 0, visible: false });
    expect(
      computePopoverPosition(
        { left: 260, top: 200, right: 340, bottom: 220 },
        { left: 100, top: 200, right: 600, bottom: 180 },
        size,
      ),
    ).toEqual({ left: 0, top: 0, visible: false });
  });

  it('buildTextQuoteReference 构造原生引用芯片载荷并拒绝空路径或空文本', () => {
    const ref = buildTextQuoteReference({
      path: 'C:\\Work\\Proj\\docs\\README.md',
      startLine: 9,
      startCol: 1,
      endLine: 9,
      endCol: 7,
      text: '默认显示隐藏)',
    });
    expect(ref).toEqual({
      source: TEXT_QUOTE_SOURCE_NAME,
      ref: '[C:\\Work\\Proj\\docs\\README.md 9:1-9:7](默认显示隐藏\\))',
      label: 'README.md 9:1-9:7',
      appearance: 'file',
      clipboardText: '[C:\\Work\\Proj\\docs\\README.md 9:1-9:7](默认显示隐藏\\))',
    });

    expect(
      buildTextQuoteReference({
        path: '   ',
        startLine: 1,
        startCol: 1,
        endLine: 1,
        endCol: 2,
        text: 'a',
      }),
    ).toBeUndefined();
    expect(
      buildTextQuoteReference({
        path: 'a.ts',
        startLine: 1,
        startCol: 1,
        endLine: 1,
        endCol: 1,
        text: '',
      }),
    ).toBeUndefined();
  });

  it('isFileDirtyForQuote 按草稿与磁盘内容实时判定脏态', () => {
    const address = 'dsh-resource://file/session/sess-1/README.md';
    expect(isFileDirtyForQuote(address)).toBe(false);

    sidebarDraftStore.ensureDraft(address, 'hello world', false);
    expect(isFileDirtyForQuote(address)).toBe(false);

    sidebarDraftStore.updateDraftText(address, 'hello world!');
    expect(isFileDirtyForQuote(address)).toBe(true);

    sidebarDraftStore.updateDraftText(address, 'hello world');
    expect(isFileDirtyForQuote(address)).toBe(false);
  });
});

describe('text-quote-jump 与 text-quote-integration 纯逻辑协调', () => {
  it('buildFileResourceAddress 构造会话相对、工作区裁切、工作区外与无会话绝对资源地址', () => {
    expect(buildFileResourceAddress('sess-1', '/repo', './docs/a b.md')).toBe(
      'dsh-resource://file/session/sess-1/docs/a%20b.md',
    );
    expect(buildFileResourceAddress('sess-1', 'C:\\repo', 'C:\\repo\\src\\index.ts')).toBe(
      'dsh-resource://file/session/sess-1/src/index.ts',
    );
    expect(buildFileResourceAddress('sess-1', 'C:\\repo', 'c:/repo')).toBe(
      'dsh-resource://file/session/sess-1/',
    );
    expect(buildFileResourceAddress('sess-1', '/repo', '/outside/a.txt')).toBe(
      'dsh-resource://file/session/sess-1//outside/a.txt',
    );
    expect(buildFileResourceAddress(undefined, undefined, 'C:\\outside\\a.txt')).toBe(
      'dsh-resource://file/absolute/C:/outside/a.txt',
    );
    expect(buildFileResourceAddress('  ', undefined, '/etc/hosts')).toBe(
      'dsh-resource://file/absolute/etc/hosts',
    );
    expect(buildFileResourceAddress(undefined, undefined, '\\\\server\\share\\file.txt')).toBe(
      'dsh-resource://file/absolute//server/share/file.txt',
    );
  });

  it('TextQuoteJumpStore 支持地址匹配、订阅通知、幂等消费、覆盖更新与 TTL 过期清理', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const store = new TextQuoteJumpStore();
    const events: number[] = [];
    const unsubscribe = store.subscribe(() => events.push(store.getRevision()));

    const first = store.requestJump({
      address: 'dsh-resource://file/session/s1/README.md',
      path: 'README.md',
      startLine: 2,
      startCol: 1,
      endLine: 3,
      endCol: 5,
    });
    expect(store.peekForAddress('dsh-resource://file/session/s1/other.md')).toBeUndefined();
    expect(store.peekForAddress('dsh-resource://file/session/s1/README.md')).toEqual(first);

    // 传入不匹配的 id 不会误消费
    store.consume(first.id + 99);
    expect(store.peekForAddress('dsh-resource://file/session/s1/README.md')).toEqual(first);

    // 消费匹配 id 且重复消费幂等
    store.consume(first.id);
    const revAfterConsume = store.getRevision();
    store.consume(first.id);
    expect(store.getRevision()).toBe(revAfterConsume);
    expect(store.peekForAddress('dsh-resource://file/session/s1/README.md')).toBeUndefined();

    // 超过 10 秒 TTL 自动过期返回 undefined
    store.requestJump({
      address: 'dsh-resource://file/session/s1/README.md',
      path: 'README.md',
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: 2,
    });
    vi.advanceTimersByTime(10_001);
    expect(store.peekForAddress('dsh-resource://file/session/s1/README.md')).toBeUndefined();

    // 取消订阅后不再收到通知；空存储 clear 为 noop
    const notifiedBeforeUnsub = events.length;
    unsubscribe();
    store.clear();
    expect(events).toHaveLength(notifiedBeforeUnsub);
  });

  it('jumpToTextQuote 复用已打开同文件 Tab、缺服务时返回失败并在打开异常时回滚待处理跳转', () => {
    const emptyHost: HostServicesLike = { get: () => undefined };
    expect(
      jumpToTextQuote(emptyHost, 'sess-1', {
        path: 'a.ts',
        startLine: 1,
        startCol: 1,
        endLine: 1,
        endCol: 2,
      }),
    ).toEqual({ ok: false });

    // 复用已打开同文件 Tab（Windows 大小写不敏感 + 相对/绝对等价）
    const opened: Array<{ address: string; options?: { readonly revealIfOpened?: boolean } }> = [];
    const reuseHost: HostServicesLike = {
      get: (name) => {
        if (name === 'sessions') {
          return {
            list: {
              getSnapshot: () => ({ byId: { 'sess-1': { cwd: 'D:\\Work\\Repo' } } }),
            },
          };
        }
        if (name === 'sidebarRight') {
          return {
            tabsIn: () => [
              {
                id: 'tab-1',
                kind: 'documentpreview',
                contentId: 'dsh-resource://file/session/sess-1/D:/Work/Repo/README.md',
                title: 'README.md',
              },
            ],
            openResource: (address: string, options?: { readonly revealIfOpened?: boolean }) => {
              opened.push({ address, options });
            },
          };
        }
        return undefined;
      },
    };
    const reuseResult = jumpToTextQuote(reuseHost, 'sess-1', {
      path: 'README.md',
      startLine: 9,
      startCol: 4,
      endLine: 9,
      endCol: 17,
    });
    expect(reuseResult).toEqual({
      ok: true,
      address: 'dsh-resource://file/session/sess-1/D:/Work/Repo/README.md',
    });
    expect(opened).toEqual([
      {
        address: 'dsh-resource://file/session/sess-1/D:/Work/Repo/README.md',
        options: { revealIfOpened: true },
      },
    ]);
    expect(
      textQuoteJumpStore.peekForAddress(
        'dsh-resource://file/session/sess-1/D:/Work/Repo/README.md',
      ),
    ).toBeDefined();

    // openResource 抛错时清理已登记的待处理跳转
    const failHost: HostServicesLike = {
      get: (name) =>
        name === 'sidebarRight'
          ? {
              openResource: () => {
                throw new Error('cannot open');
              },
            }
          : undefined,
    };
    expect(
      jumpToTextQuote(failHost, 'sess-1', {
        path: 'missing.ts',
        startLine: 1,
        startCol: 1,
        endLine: 1,
        endCol: 2,
      }),
    ).toEqual({ ok: false });
    expect(
      textQuoteJumpStore.peekForAddress('dsh-resource://file/session/sess-1/missing.ts'),
    ).toBeUndefined();
  });

  it('createTextQuoteUserTextRule 优先级高于 @file 并按偏移匹配用户消息中的引用', () => {
    const rule = createTextQuoteUserTextRule();
    expect(rule.id).toBe(TEXT_QUOTE_USER_TEXT_ID);
    expect(rule.order).toBe(TEXT_QUOTE_USER_TEXT_ORDER);
    expect(rule.order).toBeLessThan(30);

    const sample = formatTextQuote({
      path: 'C:\\Work\\Proj\\src\\a.ts',
      startLine: 2,
      startCol: 1,
      endLine: 2,
      endCol: 6,
      text: 'const',
    });
    const text = `请看 ${sample} 结束`;
    const matched = rule.match(text, 0);
    expect(matched).toEqual({
      id: TEXT_QUOTE_USER_TEXT_ID,
      start: 3,
      end: 3 + sample.length,
      data: {
        path: 'C:\\Work\\Proj\\src\\a.ts',
        startLine: 2,
        startCol: 1,
        endLine: 2,
        endCol: 6,
        label: 'a.ts 2:1-2:6',
        text: 'const',
      },
    });
    expect(rule.match(text, matched?.end ?? 0)).toBeUndefined();
  });

  it('formatQuoteTooltip 在 240 字符阈值内原样展示，超出时截断并追加省略号', () => {
    const exact = 'a'.repeat(240);
    expect(
      formatQuoteTooltip({
        path: 'src/a.ts',
        startLine: 1,
        startCol: 1,
        endLine: 1,
        endCol: 4,
        label: 'a.ts 1:1-1:4',
        text: exact,
      }),
    ).toBe(`src/a.ts 1:1-1:4\n${exact}`);

    const overflow = 'x'.repeat(241);
    expect(
      formatQuoteTooltip({
        path: 'C:\\Work\\Proj\\a.ts',
        startLine: 1,
        startCol: 1,
        endLine: 1,
        endCol: 4,
        label: 'a.ts 1:1-1:4',
        text: overflow,
      }),
    ).toBe(`C:\\Work\\Proj\\a.ts 1:1-1:4\n${'x'.repeat(240)}…`);
  });
});
