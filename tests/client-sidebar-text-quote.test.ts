// 「右侧文件栏增强」选中文本引用与点击跳转单元测试：
// 覆盖 1-based 行列换算与钳制、序列化/增量解析、Markdown 源码反查、浮窗定位与未保存抑制、跳转协调与宿主集成。
import { afterEach, describe, expect, it, vi } from 'vitest';

import { zh } from '../src/client/locales.ts';
import { sidebarDraftStore } from '../src/client/sidebar-file-tools/draft-store.ts';
import type {
  HostServicesLike,
  MentionReference,
  SessionInputLike,
} from '../src/client/sidebar-file-tools/hover-mention.ts';
import {
  clampLineColRangeToOffsets,
  escapeQuoteBody,
  findNextTextQuote,
  formatQuotePath,
  formatTextQuote,
  formatTextQuoteChipLabel,
  formatTextQuoteLabel,
  lineColToClampedOffset,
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
  mountInputTriggerQuoteSource,
  mountUserTextQuoteRenderer,
  TEXT_QUOTE_USER_TEXT_ORDER,
  USER_TEXT_NODE_SLOT,
} from '../src/client/sidebar-file-tools/text-quote-integration.tsx';
import {
  buildFileResourceAddress,
  jumpToTextQuote,
  resolveSessionCwd,
  TextQuoteJumpStore,
  textQuoteJumpStore,
} from '../src/client/sidebar-file-tools/text-quote-jump.ts';
import {
  buildTextQuoteReference,
  computePopoverPosition,
  insertTextQuote,
  isFileDirtyForQuote,
  QUOTE_POPOVER_STYLE_CSS,
} from '../src/client/sidebar-file-tools/text-quote-popover.ts';

/** 构造最小宿主输入框桩。 */
function makeInput(options: { canInsert?: boolean; inserted?: boolean; throws?: boolean } = {}) {
  const calls: { references: MentionReference[][]; focus: number; notices: [string, string][] } = {
    references: [],
    focus: 0,
    notices: [],
  };
  const input: SessionInputLike = {
    canInsertReferences: () => {
      if (options.throws === true) throw new Error('locked');
      return options.canInsert ?? true;
    },
    addReferences: (references) => {
      if (options.throws === true) throw new Error('failed');
      calls.references.push([...references]);
      return options.inserted ?? true;
    },
    focus: () => {
      calls.focus += 1;
    },
    notify: (level, text) => {
      calls.notices.push([level, text]);
    },
  };
  return { input, calls };
}

/** 构造只提供所需服务的宿主桩。 */
function makeHost(
  overrides: {
    input?: SessionInputLike | null;
    binding?: { ctx: unknown } | undefined;
    cwd?: string;
    sessionId?: string;
    openResource?: (address: string, options?: { readonly revealIfOpened?: boolean }) => void;
    notify?: (text: string, success?: boolean) => void;
  } = {},
) {
  const sessionId = overrides.sessionId ?? 'sess-1';
  const binding = 'binding' in overrides ? overrides.binding : { ctx: { scope: 'session' } };
  const input = 'input' in overrides ? overrides.input : undefined;
  const opened: Array<{ address: string; options?: { readonly revealIfOpened?: boolean } }> = [];
  const openResource =
    overrides.openResource ??
    ((address: string, options?: { readonly revealIfOpened?: boolean }) => {
      opened.push({ address, options });
    });
  const services: Record<string, unknown> = {
    sessions: {
      binding: () => binding,
      list: {
        getSnapshot: () => ({
          byId: {
            [sessionId]: overrides.cwd !== undefined ? { cwd: overrides.cwd } : {},
          },
        }),
      },
    },
    conversation: {
      input: {
        for: () => input,
      },
    },
    sidebarRight: {
      mounted: { getSnapshot: () => sessionId },
      openResource,
    },
    contextMenus: {
      notify: overrides.notify,
    },
  };
  const host: HostServicesLike = {
    get: (name) => services[name],
  };
  return { host, opened };
}

afterEach(() => {
  sidebarDraftStore.dispose();
  textQuoteJumpStore.clear();
});

describe('text-quote-format 行列换算、序列化与解析', () => {
  it('规范化工作区内相对路径并保留工作区外绝对路径', () => {
    expect(formatQuotePath('./src/app.ts', '/repo')).toBe('src/app.ts');
    expect(formatQuotePath('/repo/docs/guide.md', '/repo')).toBe('docs/guide.md');
    expect(formatQuotePath('C:\\Work\\Proj\\src\\a.ts', 'C:\\Work\\Proj')).toBe('src/a.ts');
    expect(formatQuotePath('c:/work/proj/README.md', 'C:\\Work\\Proj\\')).toBe('README.md');
    expect(formatQuotePath('/other/file.txt', '/repo')).toBe('/other/file.txt');
  });

  it('按宿主 @ 规则把相对路径解析为完整绝对路径，已有绝对路径保持绝对形式', () => {
    expect(resolveAbsoluteQuotePath('src/app.ts', '/repo')).toBe('/repo/src/app.ts');
    expect(resolveAbsoluteQuotePath('./README.md', '/repo/')).toBe('/repo/README.md');
    expect(resolveAbsoluteQuotePath('src/a.ts', 'C:\\Work\\Proj')).toBe(
      'C:\\Work\\Proj\\src\\a.ts',
    );
    expect(resolveAbsoluteQuotePath('C:/Work/Proj/README.md', 'C:\\Work\\Proj')).toBe(
      'C:\\Work\\Proj\\README.md',
    );
    expect(resolveAbsoluteQuotePath('/outside/a.txt', '/repo')).toBe('/outside/a.txt');
    expect(resolveAbsoluteQuotePath('README.md', undefined)).toBe('README.md');
  });

  it('精确互转 1-based 行列坐标并严格钳制越界范围', () => {
    const doc = 'alpha\r\nbeta gamma\r\nend';
    expect(offsetToLineCol(doc, 0)).toEqual({ line: 1, col: 1 });
    expect(offsetToLineCol(doc, 5)).toEqual({ line: 1, col: 6 });
    expect(offsetToLineCol(doc, 6)).toEqual({ line: 2, col: 1 });
    expect(offsetToLineCol(doc, 11)).toEqual({ line: 2, col: 6 });

    expect(lineColToClampedOffset(doc, 2, 1)).toBe(6);
    expect(lineColToClampedOffset(doc, 99, 999)).toBe('alpha\nbeta gamma\nend'.length);
    expect(lineColToClampedOffset(doc, 0, -5)).toBe(0);

    expect(
      clampLineColRangeToOffsets(doc, {
        startLine: 2,
        startCol: 1,
        endLine: 2,
        endCol: 5,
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

  it('无损转义、序列化与往返解析含换行、括号、反斜杠与空格路径的引用', () => {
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
    expect(escapeQuoteBody('a\\b)c')).toBe('a\\\\b\\)c');
    expect(unescapeQuoteBody('a\\\\b\\)c')).toBe('a\\b)c');

    const parsed = parseTextQuote(serialized);
    expect(parsed).toEqual({
      ...payload,
      label: formatTextQuoteChipLabel(payload.path, payload),
    });
    expect(parsed?.label).toBe('spec 1.md 3:2-5:11');
    expect(formatTextQuoteLabel(payload.path, payload)).toBe('docs/my notes/spec 1.md 3:2-5:11');
  });

  it('从混合对话文本中增量扫描多个文本引用并与 @file 共存', () => {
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
    const message = `先看 @package.json 再对比 ${q1} 和 ${q2} 完成`;

    const first = findNextTextQuote(message, 0);
    expect(first?.data.path).toBe('README.md');
    expect(first?.data.text).toBe('看 @src/a.ts');

    const second = findNextTextQuote(message, first?.end ?? 0);
    expect(second?.data.path).toBe('src/index.ts');
    expect(second?.data.text).toBe('return (x)\n}');
    expect(findNextTextQuote(message, second?.end ?? 0)).toBeUndefined();
  });

  it('忽略非法引用语法与空正文', () => {
    expect(parseTextQuote('[README.md 0:1-1:5](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md 3:5-2:1](abc)')).toBeUndefined();
    expect(parseTextQuote('[README.md 1:1-1:5]()')).toBeUndefined();
    expect(parseTextQuote('[README.md 1:1-1:5](unclosed')).toBeUndefined();
    expect(parseTextQuote('[普通链接](https://example.com)')).toBeUndefined();
  });
});

describe('resolveMarkdownSourceRange Markdown 渲染文本反查源码', () => {
  it('直接定位精确单行与多行文本', () => {
    const md = '# 标题\n\n第一段普通内容。\n第二行内容。\n';
    const hit = resolveMarkdownSourceRange(md, '第一段普通内容。');
    expect(hit).toEqual({
      startLine: 3,
      startCol: 1,
      endLine: 3,
      endCol: 9,
      text: '第一段普通内容。',
    });
  });

  it('在存在多处重复文本时借助前后文与相对位置区分目标行', () => {
    const md = '## 第一节\n\n重复句子\n\n## 第二节\n\n前导线索 重复句子 尾随线索\n';
    const hit = resolveMarkdownSourceRange(md, '重复句子', {
      prefix: '第二节 前导线索 ',
      suffix: ' 尾随线索',
      ratio: 0.75,
    });
    expect(hit?.startLine).toBe(7);
    expect(hit?.text).toBe('重复句子');
  });

  it('跨粗体、行内代码、链接与列表语法反查源码行列范围', () => {
    const md = '- 支持 **直接编辑** 与 `Ctrl+S` 保存，详见 [文档](https://example.com)。\n';
    const hit = resolveMarkdownSourceRange(md, '支持 直接编辑 与 Ctrl+S 保存，详见 文档');
    expect(hit).toBeDefined();
    expect(hit?.startLine).toBe(1);
    expect(hit?.startCol).toBe(3);
    expect(hit?.text).toContain('**直接编辑**');
    expect(hit?.text).toContain('`Ctrl+S`');
  });

  it('定位跨普通正文与行内代码的选区', () => {
    const md =
      '   - Change the session working directory to `WORKTREE_PATH` if you can; otherwise ensure every\n';
    const hit = resolveMarkdownSourceRange(md, 'y to WORKTREE_PATH if');
    expect(hit).toEqual({
      startLine: 1,
      startCol: 41,
      endLine: 1,
      endCol: 64,
      text: 'y to `WORKTREE_PATH` if',
    });
  });

  it('行内代码内的字面符号与类链接文本按字面反查', () => {
    const md = 'Use `snake_case *star* ~tilde~ [x](y)` now.\n';
    const hit = resolveMarkdownSourceRange(md, 'Use snake_case *star* ~tilde~ [x](y) now.');
    expect(hit).toEqual({
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: md.length,
      text: 'Use `snake_case *star* ~tilde~ [x](y)` now.',
    });
  });

  it('多反引号行内代码保留内部反引号', () => {
    const md = 'Run ``code `with` _under_`` now.\n';
    const hit = resolveMarkdownSourceRange(md, 'Run code `with` _under_ now.');
    expect(hit?.text).toBe('Run ``code `with` _under_`` now.');
  });

  it('普通正文词内下划线与未配对星号保持字面', () => {
    const md = '- **bold** snake_case a*b and ~~del~~ done\n';
    const hit = resolveMarkdownSourceRange(md, 'bold snake_case a*b and del done');
    expect(hit?.startLine).toBe(1);
    expect(hit?.startCol).toBe(5);
    expect(hit?.text).toBe('bold** snake_case a*b and ~~del~~ done');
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
    expect(resolveMarkdownSourceRange('# hello', '   ')).toBeUndefined();
    expect(resolveMarkdownSourceRange('# hello', '完全不存在的句子')).toBeUndefined();
  });
});

describe('text-quote-popover 定位、插入与未保存抑制', () => {
  it('复用 DSH 胶囊浮动样式令牌', () => {
    expect(QUOTE_POPOVER_STYLE_CSS).toContain('--dsw-alias-button-floating-fill');
    expect(QUOTE_POPOVER_STYLE_CSS).toContain('--dsw-alias-button-floating-hover');
    expect(QUOTE_POPOVER_STYLE_CSS).toContain('border-radius: 999px');
  });

  it('优先在选区上方 8px 居中定位，顶部空间不足时落至下方', () => {
    const visible = { left: 100, top: 50, right: 600, bottom: 500 };
    const size = { width: 80, height: 28 };

    const above = computePopoverPosition(
      { left: 260, top: 200, right: 340, bottom: 220 },
      visible,
      size,
    );
    expect(above).toEqual({ left: 260, top: 164, visible: true });

    const below = computePopoverPosition(
      { left: 260, top: 60, right: 340, bottom: 80 },
      visible,
      size,
    );
    expect(below).toEqual({ left: 260, top: 88, visible: true });

    const hidden = computePopoverPosition(
      { left: 260, top: 520, right: 340, bottom: 540 },
      visible,
      size,
    );
    expect(hidden.visible).toBe(false);
  });

  it('构造原子引用芯片并通过宿主输入框写入光标处且聚焦', () => {
    const { input, calls } = makeInput();
    const { host } = makeHost({ input });
    const payload = {
      path: 'C:\\Work\\Proj\\docs\\README.md',
      startLine: 9,
      startCol: 1,
      endLine: 9,
      endCol: 7,
      text: '默认显示隐藏',
    };
    const ref = buildTextQuoteReference(payload);
    expect(ref?.source).toBe(TEXT_QUOTE_SOURCE_NAME);
    expect(ref?.appearance).toBe('file');
    expect(ref?.label).toBe('README.md 9:1-9:7');
    expect(ref?.ref).toBe('[C:\\Work\\Proj\\docs\\README.md 9:1-9:7](默认显示隐藏)');
    expect(ref?.clipboardText).toBe('[C:\\Work\\Proj\\docs\\README.md 9:1-9:7](默认显示隐藏)');

    const res = insertTextQuote(host, 'sess-1', payload);
    expect(res.ok).toBe(true);
    expect(calls.references).toHaveLength(1);
    expect(calls.references[0]?.[0]).toEqual(ref);
    expect(calls.focus).toBe(1);
  });

  it('输入框不可插入或抛错时返回失败且不聚焦', () => {
    const blocked = makeInput({ canInsert: false });
    const { host: hostBlocked } = makeHost({ input: blocked.input });
    const payload = {
      path: 'a.ts',
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: 4,
      text: 'abc',
    };
    expect(insertTextQuote(hostBlocked, 'sess-1', payload)).toMatchObject({
      ok: false,
      reason: 'unavailable',
    });
    expect(blocked.calls.references).toHaveLength(0);
    expect(blocked.calls.focus).toBe(0);

    const rejected = makeInput({ inserted: false });
    const { host: hostRejected } = makeHost({ input: rejected.input });
    expect(insertTextQuote(hostRejected, 'sess-1', payload)).toMatchObject({
      ok: false,
      reason: 'rejected',
    });
  });

  it('文件存在未保存草稿时严格判定为脏态以抑制浮窗', () => {
    const address = 'dsh-resource://file/session/sess-1/README.md';
    sidebarDraftStore.ensureDraft(address, 'hello world', false);
    expect(isFileDirtyForQuote(address)).toBe(false);

    sidebarDraftStore.updateDraftText(address, 'hello world!');
    expect(isFileDirtyForQuote(address)).toBe(true);

    sidebarDraftStore.updateDraftText(address, 'hello world');
    expect(isFileDirtyForQuote(address)).toBe(false);
  });
});

describe('text-quote-jump 与 text-quote-integration 宿主集成', () => {
  it('按宿主规则构造相对路径与绝对路径文件资源地址', () => {
    expect(buildFileResourceAddress('sess-1', '/repo', 'docs/a b.md')).toBe(
      'dsh-resource://file/session/sess-1/docs/a%20b.md',
    );
    expect(buildFileResourceAddress('sess-1', 'C:\\repo', 'C:\\repo\\src\\index.ts')).toBe(
      'dsh-resource://file/session/sess-1/src/index.ts',
    );
    expect(buildFileResourceAddress(undefined, undefined, 'C:\\outside\\a.txt')).toBe(
      'dsh-resource://file/absolute/C:/outside/a.txt',
    );
  });

  it('TextQuoteJumpStore 仅匹配目标地址且幂等消费', () => {
    const store = new TextQuoteJumpStore();
    const pending = store.requestJump({
      address: 'dsh-resource://file/session/s1/README.md',
      path: 'README.md',
      startLine: 2,
      startCol: 1,
      endLine: 3,
      endCol: 5,
    });
    expect(store.peekForAddress('dsh-resource://file/session/s1/other.md')).toBeUndefined();
    expect(store.peekForAddress('dsh-resource://file/session/s1/README.md')).toEqual(pending);
    store.consume(pending.id);
    expect(store.peekForAddress('dsh-resource://file/session/s1/README.md')).toBeUndefined();
  });

  it('jumpToTextQuote 打开目标文件并在 openResource 抛错时清理待处理跳转', () => {
    const { host, opened } = makeHost({ cwd: '/repo' });
    const res = jumpToTextQuote(host, 'sess-1', {
      path: 'src/a.ts',
      startLine: 4,
      startCol: 2,
      endLine: 4,
      endCol: 9,
    });
    expect(res).toEqual({
      ok: true,
      address: 'dsh-resource://file/session/sess-1/src/a.ts',
    });
    expect(opened).toEqual([
      {
        address: 'dsh-resource://file/session/sess-1/src/a.ts',
        options: { revealIfOpened: true },
      },
    ]);
    expect(
      textQuoteJumpStore.peekForAddress('dsh-resource://file/session/sess-1/src/a.ts'),
    ).toBeDefined();

    const { host: failHost } = makeHost({
      openResource: () => {
        throw new Error('cannot open');
      },
    });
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

  it('jumpToTextQuote 优先复用已打开同文件 Tab 的资源地址避免重复新开 Tab', () => {
    const opened: string[] = [];
    const host: HostServicesLike = {
      get: (name) => {
        if (name === 'sessions') {
          return {
            list: {
              getSnapshot: () => ({
                byId: { 'sess-1': { cwd: 'D:\\Work\\Repo' } },
              }),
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
            openResource: (address: string) => {
              opened.push(address);
            },
          };
        }
        return undefined;
      },
    };
    const res = jumpToTextQuote(host, 'sess-1', {
      path: 'README.md',
      startLine: 9,
      startCol: 4,
      endLine: 9,
      endCol: 17,
    });
    expect(res).toEqual({
      ok: true,
      address: 'dsh-resource://file/session/sess-1/D:/Work/Repo/README.md',
    });
    expect(opened).toEqual(['dsh-resource://file/session/sess-1/D:/Work/Repo/README.md']);
  });

  it('注册非键盘触发 inputTriggers 引用源并支持芯片点击与序列化', async () => {
    const registered: Array<{
      trigger: string;
      name: string;
      candidates: (session: { sessionId: string }, req: unknown) => Promise<readonly unknown[]>;
      openReference: (session: { sessionId: string }, ref: { ref: string }) => boolean;
      codec: {
        clipboardText: (ref: string) => string;
        serialize: (ref: string) => Promise<string>;
      };
    }> = [];
    const disposeSpy = vi.fn();
    const { host, opened } = makeHost({ cwd: '/repo' });

    const dispose = mountInputTriggerQuoteSource(
      host,
      {
        registerSource: (source) => {
          registered.push(source);
          return disposeSpy;
        },
      },
      (key) => zh[key],
    );

    expect(registered).toHaveLength(1);
    const src = registered[0];
    expect(src?.name).toBe(TEXT_QUOTE_SOURCE_NAME);
    expect(src?.trigger).not.toBe('@');
    expect(src?.trigger).not.toBe('/');
    expect(await src?.candidates({ sessionId: 'sess-1' }, {})).toEqual([]);

    const raw = formatTextQuote({
      path: 'README.md',
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: 4,
      text: 'DSH',
    });
    expect(src?.codec.clipboardText(raw)).toBe(raw);
    expect(await src?.codec.serialize(raw)).toBe(raw);
    expect(src?.openReference({ sessionId: 'sess-1' }, { ref: raw })).toBe(true);
    expect(opened[0]?.address).toBe('dsh-resource://file/session/sess-1/README.md');
    expect(src?.openReference({ sessionId: 'sess-1' }, { ref: 'not-a-quote' })).toBe(false);

    dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it('注册 UserTextRule 与 conversation.user.text.node 槽位并可完整卸载', () => {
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
    const matched = rule.match(`请看 ${sample}`, 0);
    expect(matched?.id).toBe(TEXT_QUOTE_USER_TEXT_ID);
    expect(matched?.data.path).toBe('C:\\Work\\Proj\\src\\a.ts');
    expect(matched?.data.label).toBe('a.ts 2:1-2:6');

    const tooltip = formatQuoteTooltip({
      path: 'C:\\Work\\Proj\\a.ts',
      startLine: 1,
      startCol: 1,
      endLine: 1,
      endCol: 4,
      label: 'a.ts 1:1-1:4',
      text: 'x'.repeat(300),
    });
    expect(tooltip).toContain('C:\\Work\\Proj\\a.ts 1:1-1:4');
    expect(tooltip).toContain('…');

    const offRule = vi.fn();
    const offSlot = vi.fn();
    const registeredSlots: Array<{ name: string; key: string }> = [];
    const { host } = makeHost();

    const dispose = mountUserTextQuoteRenderer(
      host,
      {
        userText: {
          register: () => offRule,
        },
      },
      {
        inject: (_slot, cb) => cb(),
        register: (opts) => {
          registeredSlots.push({ name: opts.name, key: opts.key });
          return offSlot;
        },
      },
      (key) => zh[key],
    );

    expect(registeredSlots).toEqual([{ name: USER_TEXT_NODE_SLOT, key: TEXT_QUOTE_USER_TEXT_ID }]);
    dispose();
    expect(offSlot).toHaveBeenCalledTimes(1);
    expect(offRule).toHaveBeenCalledTimes(1);
  });

  it('resolveSessionCwd 优先读取 workingDirectory 投影并回退初始 cwd', () => {
    const host: HostServicesLike = {
      get: (name) =>
        name === 'sessions'
          ? {
              list: {
                getSnapshot: () => ({
                  projectionsBySession: {
                    'sess-1': { values: { workingDirectory: '/repo/worktrees/feature' } },
                  },
                  byId: { 'sess-1': { cwd: '/repo' } },
                }),
              },
            }
          : undefined,
    };
    expect(resolveSessionCwd(host, 'sess-1')).toBe('/repo/worktrees/feature');
    const fallback: HostServicesLike = {
      get: (name) =>
        name === 'sessions'
          ? { list: { getSnapshot: () => ({ byId: { 'sess-1': { cwd: 'D:\\Work\\Repo' } } }) } }
          : undefined,
    };
    expect(resolveSessionCwd(fallback, 'sess-1')).toBe('D:\\Work\\Repo');
    expect(resolveSessionCwd(fallback, undefined)).toBeUndefined();
  });
});
