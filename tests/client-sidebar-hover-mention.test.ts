// 「右侧文件栏增强」悬停 @ 纯逻辑单元测试：覆盖路径末段提取、@ 提及文本拼写、引用芯片载荷与热区几何命中计算。
import { describe, expect, it } from 'vitest';

import {
  baseNameOf,
  buildMentionReference,
  type ElementLike,
  formatPathMention,
  parseEntryKind,
  type RectLike,
  resolveMentionActionElement,
  resolveMentionActionHit,
  resolveMentionHitBox,
} from '../src/client/sidebar-file-tools/hover-mention.ts';

/** 构造只读矩形几何数据。 */
function rect(left: number, top: number, width: number, height: number): RectLike {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

/** 构造用于结构与几何命中纯函数测试的最小条目描述对象。 */
function makeActionTarget(
  options: {
    readonly entryKind?: string | null;
    readonly entryPath?: string | null;
    readonly entryTag?: string;
    readonly rowTag?: string;
    readonly actionTag?: string;
    readonly inlineHost?: boolean;
    readonly actionIsFirstChild?: boolean;
    readonly actionRect?: RectLike | null;
    readonly labelRect?: RectLike | null;
  } = {},
): ElementLike {
  const entryAttrs = new Map<string, string>();
  const kind = 'entryKind' in options ? options.entryKind : 'file';
  const path = 'entryPath' in options ? options.entryPath : '/repo/src/app.ts';
  if (kind !== null && kind !== undefined) entryAttrs.set('data-files-entry', kind);
  if (path !== null && path !== undefined) entryAttrs.set('data-files-path', path);

  const entry: ElementLike = {
    tagName: options.entryTag ?? 'LI',
    getAttribute: (name) => entryAttrs.get(name) ?? null,
    setAttribute: () => undefined,
    hasAttribute: (name) => entryAttrs.has(name),
  };

  const labelRect = 'labelRect' in options ? options.labelRect : rect(32, 5, 60, 18);
  const label: ElementLike | null =
    labelRect === null
      ? null
      : {
          tagName: 'SPAN',
          getAttribute: () => null,
          setAttribute: () => undefined,
          hasAttribute: () => false,
          getBoundingClientRect: () => labelRect,
        };

  const actionRect = 'actionRect' in options ? options.actionRect : rect(0, 0, 260, 28);
  const row: ElementLike & { firstElementChild?: ElementLike | null } = {
    tagName: options.rowTag ?? 'DIV',
    parentElement: entry,
    getAttribute: (name) =>
      options.inlineHost === true && name === 'data-dsh-sft-inline-host' ? 'rename' : null,
    setAttribute: () => undefined,
    hasAttribute: (name) => options.inlineHost === true && name === 'data-dsh-sft-inline-host',
  };

  const action: ElementLike = {
    tagName: options.actionTag ?? 'BUTTON',
    parentElement: row,
    lastElementChild: label,
    getAttribute: () => null,
    setAttribute: () => undefined,
    hasAttribute: () => false,
    ...(actionRect !== null ? { getBoundingClientRect: () => actionRect } : {}),
  };

  row.firstElementChild = options.actionIsFirstChild === false ? label : action;
  return action;
}

describe('hover-mention 路径末段与 @ 提及拼写', () => {
  it('baseNameOf 提取末段名称，兼容正反斜杠、多重尾分隔符、中文与根路径', () => {
    expect(baseNameOf('/repo/src/app.ts')).toBe('app.ts');
    expect(baseNameOf('C:\\repo\\docs\\')).toBe('docs');
    expect(baseNameOf('C:\\repo/src/nested///')).toBe('nested');
    expect(baseNameOf('README.md')).toBe('README.md');
    expect(baseNameOf('/工作区/中文 目录/说明 (v1).md')).toBe('说明 (v1).md');
    expect(baseNameOf('/')).toBe('');
    expect(baseNameOf('')).toBe('');
  });

  it('formatPathMention 拼写文件与目录提及，处理空格、中文、Windows 与特殊安全字符', () => {
    expect(formatPathMention('/repo/src/app.ts', 'file')).toBe('@/repo/src/app.ts');
    expect(formatPathMention('/repo/docs', 'directory')).toBe('@/repo/docs/');
    expect(formatPathMention('/repo/docs///', 'directory')).toBe('@/repo/docs/');
    expect(formatPathMention('C:\\repo\\docs\\', 'directory')).toBe('@C:\\repo\\docs/');

    // 含空白路径闭合双引号
    expect(formatPathMention('/repo/my docs/a b.md', 'file')).toBe('@"/repo/my docs/a b.md"');
    expect(formatPathMention('/repo/my docs', 'directory')).toBe('@"/repo/my docs/"');
    expect(formatPathMention('C:\\Program Files\\App\\main.ts', 'file')).toBe(
      '@"C:\\Program Files\\App\\main.ts"',
    );

    // 中文、emoji 与常见合法特殊字符
    expect(formatPathMention('/项目/文档/说明.md', 'file')).toBe('@/项目/文档/说明.md');
    expect(formatPathMention('/项目/开发 文档/指南.md', 'file')).toBe('@"/项目/开发 文档/指南.md"');
    expect(formatPathMention('/repo/🚀-notes.md', 'file')).toBe('@/repo/🚀-notes.md');
    expect(formatPathMention("/repo/[draft]/(v1)/a@b#1's+c=2.ts", 'file')).toBe(
      "@/repo/[draft]/(v1)/a@b#1's+c=2.ts",
    );
  });

  it('formatPathMention 拒绝空路径、双引号及 ASCII/C1 控制字符', () => {
    expect(formatPathMention('', 'file')).toBeUndefined();
    expect(formatPathMention('', 'directory')).toBeUndefined();
    expect(formatPathMention('/repo/a"b.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/dir"1', 'directory')).toBeUndefined();
    expect(formatPathMention('/repo/a\0b.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\nb.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\tb.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\u001fb.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\u007fb.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\u009fb.ts', 'file')).toBeUndefined();
  });

  it('buildMentionReference 构造与宿主一致的文件与文件夹引用载荷', () => {
    expect(buildMentionReference('/repo/src/app.ts', 'file')).toEqual({
      source: 'reference',
      ref: '@/repo/src/app.ts',
      label: 'app.ts',
      appearance: 'file',
      clipboardText: '@/repo/src/app.ts',
    });
    expect(buildMentionReference('/repo/my docs', 'directory')).toEqual({
      source: 'reference',
      ref: '@"/repo/my docs/"',
      label: 'my docs/',
      appearance: 'folder',
      clipboardText: '@"/repo/my docs/"',
    });
    expect(buildMentionReference('/项目/中文 文件.md', 'file')).toEqual({
      source: 'reference',
      ref: '@"/项目/中文 文件.md"',
      label: '中文 文件.md',
      appearance: 'file',
      clipboardText: '@"/项目/中文 文件.md"',
    });
    expect(buildMentionReference('/repo/a"b', 'file')).toBeUndefined();
    expect(buildMentionReference('', 'directory')).toBeUndefined();
  });

  it('parseEntryKind 仅接受 file 与 directory', () => {
    expect(parseEntryKind('file')).toBe('file');
    expect(parseEntryKind('directory')).toBe('directory');
    expect(parseEntryKind('other')).toBeUndefined();
    expect(parseEntryKind('FILE')).toBeUndefined();
    expect(parseEntryKind('')).toBeUndefined();
    expect(parseEntryKind(null)).toBeUndefined();
  });
});

describe('hover-mention 结构校验与热区几何命中计算', () => {
  it('resolveMentionActionElement 识别 button/span 主操作元素并排除非受支持节点', () => {
    const fileBtn = makeActionTarget({ entryKind: 'file', entryPath: '/repo/a.ts' });
    expect(resolveMentionActionElement(fileBtn)).toMatchObject({
      action: fileBtn,
      kind: 'file',
      path: '/repo/a.ts',
    });

    const dirSpan = makeActionTarget({
      actionTag: 'span',
      entryKind: 'directory',
      entryPath: '/repo/中文 目录',
    });
    expect(resolveMentionActionElement(dirSpan)).toMatchObject({
      action: dirSpan,
      kind: 'directory',
      path: '/repo/中文 目录',
    });

    // 非法输入、非主标签、非首子元素、重命名行、非 div/li 层级、other 条目与空路径均返回 undefined
    expect(resolveMentionActionElement(null)).toBeUndefined();
    expect(resolveMentionActionElement('button')).toBeUndefined();
    expect(resolveMentionActionElement({})).toBeUndefined();
    expect(resolveMentionActionElement(makeActionTarget({ actionTag: 'DIV' }))).toBeUndefined();
    expect(
      resolveMentionActionElement(makeActionTarget({ actionIsFirstChild: false })),
    ).toBeUndefined();
    expect(resolveMentionActionElement(makeActionTarget({ inlineHost: true }))).toBeUndefined();
    expect(resolveMentionActionElement(makeActionTarget({ rowTag: 'SECTION' }))).toBeUndefined();
    expect(resolveMentionActionElement(makeActionTarget({ entryTag: 'DIV' }))).toBeUndefined();
    expect(resolveMentionActionElement(makeActionTarget({ entryKind: 'other' }))).toBeUndefined();
    expect(resolveMentionActionElement(makeActionTarget({ entryPath: '' }))).toBeUndefined();
    expect(resolveMentionActionElement(makeActionTarget({ entryPath: null }))).toBeUndefined();
  });

  it('resolveMentionHitBox 按默认间距与热区宽度计算精确边界并处理截断与退化矩形', () => {
    // 默认：label.right=92, gap=6 => rawLeft=98, left=max(93, 94)=94, right=min(260, 130)=130
    const normal = makeActionTarget({
      actionRect: rect(0, 0, 260, 28),
      labelRect: rect(32, 5, 60, 18),
    });
    expect(resolveMentionHitBox(normal)).toEqual({
      left: 94,
      right: 130,
      top: 0,
      bottom: 28,
    });

    // 长文件名靠近右边缘：右边界钳制在 actionRect.right (260)
    const truncated = makeActionTarget({
      actionRect: rect(0, 10, 260, 28),
      labelRect: rect(32, 15, 208, 18), // right = 240 -> left = 242, right = min(260, 278) = 260
    });
    expect(resolveMentionHitBox(truncated)).toEqual({
      left: 242,
      right: 260,
      top: 10,
      bottom: 38,
    });

    // 名称占满整行剩余空间 <= 2px 时无有效热区
    const noRoom = makeActionTarget({
      actionRect: rect(0, 0, 260, 28),
      labelRect: rect(32, 5, 226, 18), // right = 258 -> left = 260 >= right = 260
    });
    expect(resolveMentionHitBox(noRoom)).toBeUndefined();

    // 缺失布局矩形或零尺寸矩形返回 undefined
    expect(resolveMentionHitBox(makeActionTarget({ actionRect: null }))).toBeUndefined();
    expect(resolveMentionHitBox(makeActionTarget({ labelRect: null }))).toBeUndefined();
    expect(
      resolveMentionHitBox(makeActionTarget({ actionRect: rect(0, 0, 0, 28) })),
    ).toBeUndefined();
    expect(
      resolveMentionHitBox(makeActionTarget({ actionRect: rect(0, 0, 260, 0) })),
    ).toBeUndefined();
  });

  it('resolveMentionActionHit 精确判定热区四边闭区间边界与非法坐标', () => {
    // 热区为 x ∈ [94, 130], y ∈ [0, 28]
    const target = makeActionTarget({
      entryKind: 'file',
      entryPath: '/repo/src/app.ts',
      actionRect: rect(0, 0, 260, 28),
      labelRect: rect(32, 5, 60, 18),
    });

    // 四角与内部命中
    expect(resolveMentionActionHit(target, 94, 0)?.path).toBe('/repo/src/app.ts');
    expect(resolveMentionActionHit(target, 130, 28)?.path).toBe('/repo/src/app.ts');
    expect(resolveMentionActionHit(target, 112, 14)?.path).toBe('/repo/src/app.ts');

    // 四边外侧 0.5px 均不命中（含名称文字区与右侧空白区）
    expect(resolveMentionActionHit(target, 93.5, 14)).toBeUndefined();
    expect(resolveMentionActionHit(target, 130.5, 14)).toBeUndefined();
    expect(resolveMentionActionHit(target, 112, -0.5)).toBeUndefined();
    expect(resolveMentionActionHit(target, 112, 28.5)).toBeUndefined();
    expect(resolveMentionActionHit(target, 60, 14)).toBeUndefined();
    expect(resolveMentionActionHit(target, 240, 14)).toBeUndefined();

    // 非法坐标值返回 undefined
    expect(resolveMentionActionHit(target, Number.NaN, 14)).toBeUndefined();
    expect(resolveMentionActionHit(target, 112, Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(resolveMentionActionHit(target, '112', 14)).toBeUndefined();
    expect(resolveMentionActionHit(target, 112, undefined)).toBeUndefined();
  });
});
