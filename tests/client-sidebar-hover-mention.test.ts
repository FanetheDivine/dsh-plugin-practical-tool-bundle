// 「右侧文件栏增强」悬停 @ 单元测试：覆盖提及拼写、纯 CSS 伪元素点击隔离、宿主引用写入与不可用分支。
import { describe, expect, it, vi } from 'vitest';

import {
  baseNameOf,
  buildMentionReference,
  canInsertMention,
  type DocumentLike,
  type ElementLike,
  formatPathMention,
  type HostServicesLike,
  insertMention,
  installHoverMentionEnhancement,
  MENTION_STYLE_CSS,
  MENTION_STYLE_ID,
  type MentionReference,
  notifyMentionFailure,
  parseEntryKind,
  resolveMentionAccessoryHit,
  resolveSessionInput,
  resolveSidebarSessionId,
  type SessionInputLike,
} from '../src/client/sidebar-file-tools/hover-mention.ts';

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
    mounted?: string;
    notify?: (text: string, success?: boolean) => void;
  } = {},
) {
  const binding = 'binding' in overrides ? overrides.binding : { ctx: { scope: 'session' } };
  const input = 'input' in overrides ? overrides.input : undefined;
  const services: Record<string, unknown> = {
    sessions: {
      binding: () => binding,
    },
    conversation: {
      input: {
        for: () => input,
      },
    },
    sidebarRight: {
      mounted: { getSnapshot: () => overrides.mounted },
    },
    contextMenus: {
      notify: overrides.notify,
    },
  };
  const host: HostServicesLike = {
    get: (name) => services[name],
  };
  return { host, services };
}

describe('hover-mention 提及拼写与引用载荷', () => {
  it('取路径末段兼容正反斜杠与结尾分隔符', () => {
    expect(baseNameOf('/repo/src/app.ts')).toBe('app.ts');
    expect(baseNameOf('C:\\repo\\docs\\')).toBe('docs');
    expect(baseNameOf('C:\\repo/src/nested/')).toBe('nested');
  });

  it('生成文件与文件夹提及并按空白闭合引号', () => {
    expect(formatPathMention('/repo/src/app.ts', 'file')).toBe('@/repo/src/app.ts');
    expect(formatPathMention('/repo/docs', 'directory')).toBe('@/repo/docs/');
    expect(formatPathMention('/repo/docs/', 'directory')).toBe('@/repo/docs/');
    expect(formatPathMention('/repo/my docs/a b.md', 'file')).toBe('@"/repo/my docs/a b.md"');
    expect(formatPathMention('/repo/my docs', 'directory')).toBe('@"/repo/my docs/"');
  });

  it('拒绝空路径、引号与控制字符', () => {
    expect(formatPathMention('', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a"b.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\nb.ts', 'file')).toBeUndefined();
    expect(formatPathMention('/repo/a\u007fb.ts', 'file')).toBeUndefined();
  });

  it('构造与宿主原生引用一致的文件与文件夹芯片载荷', () => {
    expect(buildMentionReference('/repo/src/app.ts', 'file')).toEqual({
      source: 'reference',
      ref: '@/repo/src/app.ts',
      label: 'app.ts',
      appearance: 'file',
      clipboardText: '@/repo/src/app.ts',
    });
    expect(buildMentionReference('/repo/docs', 'directory')).toEqual({
      source: 'reference',
      ref: '@/repo/docs/',
      label: 'docs/',
      appearance: 'folder',
      clipboardText: '@/repo/docs/',
    });
    expect(buildMentionReference('/repo/a"b', 'file')).toBeUndefined();
  });

  it('只接受文件与文件夹条目类型', () => {
    expect(parseEntryKind('file')).toBe('file');
    expect(parseEntryKind('directory')).toBe('directory');
    expect(parseEntryKind('other')).toBeUndefined();
    expect(parseEntryKind(null)).toBeUndefined();
  });
});

describe('hover-mention 宿主会话与引用写入', () => {
  it('从行祖先读取所属会话，缺失时回退当前挂载会话', () => {
    const holder = { getAttribute: () => 'session-a' };
    const row = {
      closest: (selector: string) => (selector === '[data-sidebar-right-session]' ? holder : null),
    } as unknown as Element;
    const { host } = makeHost({ mounted: 'session-fallback' });
    expect(resolveSidebarSessionId(row, host)).toBe('session-a');

    const detached = { closest: () => null } as unknown as Element;
    expect(resolveSidebarSessionId(detached, host)).toBe('session-fallback');
  });

  it('解析有效输入框并拒绝缺失或接口不完整的绑定', () => {
    const { input } = makeInput();
    expect(resolveSessionInput(makeHost({ input }).host, 's1')).toBe(input);
    expect(resolveSessionInput(makeHost({ binding: undefined, input }).host, 's1')).toBeUndefined();
    expect(resolveSessionInput(makeHost({ input: null }).host, 's1')).toBeUndefined();
  });

  it('按会话输入框能力报告可插入状态', () => {
    const ready = makeInput({ canInsert: true });
    expect(canInsertMention(makeHost({ input: ready.input }).host, 's1', '/repo/a.ts', 'file')).toBe(
      true,
    );
    const locked = makeInput({ canInsert: false });
    expect(canInsertMention(makeHost({ input: locked.input }).host, 's1', '/repo/a.ts', 'file')).toBe(
      false,
    );
    expect(
      canInsertMention(makeHost({ input: ready.input }).host, 's1', '/repo/a"b.ts', 'file'),
    ).toBe(false);
  });

  it('写入成功时插入单个引用并聚焦输入框', () => {
    const { input, calls } = makeInput({ canInsert: true, inserted: true });
    const result = insertMention(makeHost({ input }).host, 's1', '/repo/src/index.ts', 'file');
    expect(result).toEqual({ ok: true, input });
    expect(calls.references).toEqual([
      [
        {
          source: 'reference',
          ref: '@/repo/src/index.ts',
          label: 'index.ts',
          appearance: 'file',
          clipboardText: '@/repo/src/index.ts',
        },
      ],
    ]);
    expect(calls.focus).toBe(1);
  });

  it('不可用、拒绝与抛错分支返回对应原因且不聚焦', () => {
    const locked = makeInput({ canInsert: false });
    expect(insertMention(makeHost({ input: locked.input }).host, 's1', '/repo/a', 'file')).toEqual({
      ok: false,
      reason: 'unavailable',
      input: locked.input,
    });
    expect(locked.calls.focus).toBe(0);

    const rejected = makeInput({ canInsert: true, inserted: false });
    expect(
      insertMention(makeHost({ input: rejected.input }).host, 's1', '/repo/a', 'file'),
    ).toEqual({
      ok: false,
      reason: 'rejected',
      input: rejected.input,
    });
    expect(rejected.calls.focus).toBe(0);

    const broken = makeInput({ throws: true });
    expect(insertMention(makeHost({ input: broken.input }).host, 's1', '/repo/a', 'file')).toEqual({
      ok: false,
      reason: 'error',
      input: broken.input,
    });

    expect(insertMention(makeHost({ input: locked.input }).host, 's1', '', 'file')).toEqual({
      ok: false,
      reason: 'invalid-path',
    });
  });

  it('失败提示优先使用输入框通知并回退到宿主菜单通知', () => {
    const { input, calls } = makeInput();
    const notify = vi.fn();
    const { host } = makeHost({ input, notify });
    notifyMentionFailure(host, input, 'failed');
    expect(calls.notices).toEqual([['error', 'failed']]);
    expect(notify).not.toHaveBeenCalled();

    notifyMentionFailure(host, undefined, 'fallback');
    expect(notify).toHaveBeenCalledWith('fallback', false);
  });
});

/** 简单选择器匹配：支持 `tag[attr1][attr2]` 与 `[attr]`。 */
function matchesFakeSelector(node: FakeNode, selector: string): boolean {
  const tagMatch = /^[a-z]+/i.exec(selector);
  if (tagMatch !== null && node.tagName !== tagMatch[0].toUpperCase()) return false;
  const attrs = [...selector.matchAll(/\[([a-z0-9-]+)\]/gi)].map((match) => match[1]);
  return attrs.every((name) => name !== undefined && node.hasAttribute(name));
}

/** 轻量 DOM 节点桩，覆盖样式注入、树遍历与点击目标识别。 */
class FakeNode implements ElementLike {
  readonly tagName: string;
  readonly attrs = new Map<string, string>();
  readonly children: FakeNode[] = [];
  parentElement: FakeNode | null = null;
  textContent: string | null = '';

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get firstElementChild(): FakeNode | null {
    return this.children[0] ?? null;
  }

  get lastElementChild(): FakeNode | null {
    return this.children[this.children.length - 1] ?? null;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  appendChild(child: FakeNode): FakeNode {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  remove(): void {
    if (this.parentElement === null) return;
    const index = this.parentElement.children.indexOf(this);
    if (index >= 0) this.parentElement.children.splice(index, 1);
    this.parentElement = null;
  }

  closest(selector: string): FakeNode | null {
    let current: FakeNode | null = this;
    while (current !== null) {
      if (matchesFakeSelector(current, selector)) return current;
      current = current.parentElement;
    }
    return null;
  }

  querySelectorAll(selector: string): FakeNode[] {
    const found: FakeNode[] = [];
    const visit = (node: FakeNode): void => {
      for (const child of node.children) {
        if (matchesFakeSelector(child, selector)) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }
}

/** 轻量文档桩，记录监听并支持事件派发。 */
function makeFakeDocument() {
  const root = new FakeNode('document');
  const head = new FakeNode('head');
  const body = new FakeNode('body');
  root.appendChild(head);
  root.appendChild(body);
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const captures = new Map<(event: unknown) => void, boolean>();
  const doc = {
    head,
    getElementById: (id: string): ElementLike | null =>
      root.querySelectorAll('[id]').find((node) => node.getAttribute('id') === id) ?? null,
    createElement: (tag: string): ElementLike => new FakeNode(tag),
    addEventListener: (
      type: string,
      listener: (event: unknown) => void,
      capture?: boolean,
    ): void => {
      let set = listeners.get(type);
      if (set === undefined) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      captures.set(listener, capture === true);
    },
    removeEventListener: (
      type: string,
      listener: (event: unknown) => void,
      capture?: boolean,
    ): void => {
      if (capture === true && captures.get(listener) !== true) return;
      listeners.get(type)?.delete(listener);
      captures.delete(listener);
    },
  } satisfies DocumentLike;
  return {
    doc,
    root,
    head,
    body,
    listeners,
    captures,
    fire: (type: string, event: unknown): void => {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
}

/** 构造贴近宿主 FileTree.tsx 的文件/目录行 DOM 桩。 */
function makeTreeEntry(
  parent: FakeNode,
  kind: 'file' | 'directory' | 'other',
  path: string,
  options: {
    readonly actionTag?: 'button' | 'span';
    readonly accessorySlotWrapper?: boolean;
    readonly accessoryHasContent?: boolean;
    readonly inlineHost?: boolean;
  } = {},
) {
  const li = new FakeNode('li');
  li.setAttribute('data-files-entry', kind);
  li.setAttribute('data-files-path', path);
  const row = new FakeNode('div');
  if (options.inlineHost === true) row.setAttribute('data-dsh-sft-inline-host', 'rename');
  const action = new FakeNode(options.actionTag ?? 'button');
  const name = new FakeNode('span');
  name.textContent = baseNameOf(path);
  action.appendChild(name);
  row.appendChild(action);
  const accessory = new FakeNode('div');
  if (options.accessorySlotWrapper === true) {
    const slotWrap = new FakeNode('span');
    slotWrap.setAttribute('data-slot-factory-children', 'sidebar.files.tree:accessory');
    accessory.appendChild(slotWrap);
  } else if (options.accessoryHasContent === true) {
    const badge = new FakeNode('span');
    badge.textContent = 'M';
    accessory.appendChild(badge);
  }
  row.appendChild(accessory);
  li.appendChild(row);
  parent.appendChild(li);
  return { li, row, action, name, accessory };
}

const TRANSLATIONS: Record<string, string> = {
  'sidebarFileTools.mention.button': '@',
  'sidebarFileTools.mention.addToChat': '添加到对话',
  'sidebarFileTools.mention.unavailable': '当前无法添加到对话',
  'sidebarFileTools.mention.failed': '添加到对话失败',
};

describe('hover-mention 纯 CSS 伪元素控制器', () => {
  it('安装时仅注入伪元素样式与单条 click 监听，不向文件树注入按钮 DOM', () => {
    const { doc, head, body, listeners, captures } = makeFakeDocument();
    const sidebar = new FakeNode('div');
    sidebar.setAttribute('data-sidebar-right-session', 'sess-1');
    body.appendChild(sidebar);
    const fileRow = makeTreeEntry(sidebar, 'file', '/repo/src/app.ts');
    const dirRow = makeTreeEntry(sidebar, 'directory', '/repo/src');

    const { input } = makeInput({ canInsert: true, inserted: true });
    const { host } = makeHost({ input });

    const dispose = installHoverMentionEnhancement({
      host,
      translate: (key) => TRANSLATIONS[key] ?? key,
      document: doc,
    });

    const style = doc.getElementById(MENTION_STYLE_ID);
    expect(style).not.toBeNull();
    expect(style?.textContent).toBe(MENTION_STYLE_CSS);
    expect(MENTION_STYLE_CSS).toContain('content: "@";');
    expect(MENTION_STYLE_CSS).toContain('data-dsh-sft-inline-host');

    // 0 额外 DOM 注入：文件行与目录行的 accessory 内不创建任何子按钮
    expect(fileRow.accessory.children).toHaveLength(0);
    expect(dirRow.accessory.children).toHaveLength(0);
    expect(fileRow.action.children).toHaveLength(1);
    expect(listeners.get('click')?.size).toBe(1);
    expect(listeners.has('mouseover')).toBe(false);
    const clickListener = [...(listeners.get('click') ?? [])][0];
    expect(clickListener !== undefined && captures.get(clickListener)).toBe(true);

    dispose();
    expect(head.children).toHaveLength(0);
    expect(listeners.get('click')?.size).toBe(0);
  });

  it('点击文件或目录行的空 .accessory 阻止冒泡并插入引用，点击行主体不拦截', () => {
    const { doc, body, fire } = makeFakeDocument();
    const sidebar = new FakeNode('div');
    sidebar.setAttribute('data-sidebar-right-session', 'sess-1');
    body.appendChild(sidebar);
    const fileRow = makeTreeEntry(sidebar, 'file', '/repo/src/app.ts');
    const dirRow = makeTreeEntry(sidebar, 'directory', '/repo/docs', {
      accessorySlotWrapper: true,
    });

    const { input, calls } = makeInput({ canInsert: true, inserted: true });
    const { host } = makeHost({ input });

    const dispose = installHoverMentionEnhancement({
      host,
      translate: (key) => TRANSLATIONS[key] ?? key,
      document: doc,
    });

    // 点击文件行主按钮不拦截
    const mainPrevent = vi.fn();
    const mainStop = vi.fn();
    fire('click', {
      target: fileRow.name,
      preventDefault: mainPrevent,
      stopPropagation: mainStop,
    });
    expect(mainPrevent).not.toHaveBeenCalled();
    expect(mainStop).not.toHaveBeenCalled();
    expect(calls.references).toHaveLength(0);

    // 点击文件行尾 .accessory 阻止冒泡并插入文件引用
    const filePrevent = vi.fn();
    const fileStop = vi.fn();
    fire('click', {
      target: fileRow.accessory,
      preventDefault: filePrevent,
      stopPropagation: fileStop,
    });
    expect(filePrevent).toHaveBeenCalledTimes(1);
    expect(fileStop).toHaveBeenCalledTimes(1);
    expect(calls.references[0]?.[0]?.ref).toBe('@/repo/src/app.ts');
    expect(calls.focus).toBe(1);

    // 点击含空局部 slot 包装器的目录行 .accessory 同样生效
    const slotWrap = dirRow.accessory.firstElementChild;
    const dirPrevent = vi.fn();
    const dirStop = vi.fn();
    fire('click', {
      target: slotWrap,
      preventDefault: dirPrevent,
      stopPropagation: dirStop,
    });
    expect(dirPrevent).toHaveBeenCalledTimes(1);
    expect(dirStop).toHaveBeenCalledTimes(1);
    expect(calls.references[1]?.[0]?.ref).toBe('@/repo/docs/');

    dispose();
  });

  it('会话输入框不可用或写入被拒绝时展示对应提示，且排除 other、重命名行与非空 accessory', () => {
    const { doc, body, fire } = makeFakeDocument();
    const sidebar = new FakeNode('div');
    sidebar.setAttribute('data-sidebar-right-session', 'sess-1');
    body.appendChild(sidebar);
    const fileRow = makeTreeEntry(sidebar, 'file', '/repo/a.ts');
    const otherRow = makeTreeEntry(sidebar, 'other', '/repo/fifo');
    const renameRow = makeTreeEntry(sidebar, 'file', '/repo/b.ts', { inlineHost: true });
    const occupiedRow = makeTreeEntry(sidebar, 'file', '/repo/c.ts', {
      accessoryHasContent: true,
    });

    expect(resolveMentionAccessoryHit(otherRow.accessory)).toBeUndefined();
    expect(resolveMentionAccessoryHit(renameRow.accessory)).toBeUndefined();
    expect(resolveMentionAccessoryHit(occupiedRow.accessory)).toBeUndefined();

    const { input, calls } = makeInput({ canInsert: false });
    const { host } = makeHost({ input });
    const dispose = installHoverMentionEnhancement({
      host,
      translate: (key) => TRANSLATIONS[key] ?? key,
      document: doc,
    });

    const prevent = vi.fn();
    const stop = vi.fn();
    fire('click', { target: fileRow.accessory, preventDefault: prevent, stopPropagation: stop });
    expect(prevent).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(calls.notices).toEqual([['error', '当前无法添加到对话']]);

    dispose();
  });
});
