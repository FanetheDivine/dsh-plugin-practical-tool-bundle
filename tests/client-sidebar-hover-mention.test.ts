// 「右侧文件栏增强」悬停 @ 单元测试：覆盖提及拼写、宿主引用写入与不可用分支。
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
  MENTION_BUTTON_ATTR,
  MENTION_STYLE_CSS,
  MENTION_STYLE_ID,
  type MentionReference,
  type MutationRecordLike,
  notifyMentionFailure,
  type ObserverLike,
  parseEntryKind,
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
    const { host } = makeHost({ mounted: 'session-b' });
    expect(resolveSidebarSessionId(row, host)).toBe('session-a');

    const orphan = { closest: () => null } as unknown as Element;
    expect(resolveSidebarSessionId(orphan, host)).toBe('session-b');
  });

  it('服务缺失或绑定失效时无法解析输入框', () => {
    const { host } = makeHost({ input: null, binding: undefined });
    expect(resolveSessionInput(host, 'session-a')).toBeUndefined();
    expect(canInsertMention(host, 'session-a', '/repo/app.ts', 'file')).toBe(false);
  });

  it('按宿主原生引用载荷写入文件与文件夹并聚焦输入框', () => {
    const { input, calls } = makeInput();
    const { host } = makeHost({ input });
    const result = insertMention(host, 'session-a', '/repo/src/app.ts', 'file');
    expect(result.ok).toBe(true);
    expect(calls.references).toEqual([
      [
        {
          source: 'reference',
          ref: '@/repo/src/app.ts',
          label: 'app.ts',
          appearance: 'file',
          clipboardText: '@/repo/src/app.ts',
        },
      ],
    ]);
    expect(calls.focus).toBe(1);

    insertMention(host, 'session-a', '/repo/docs', 'directory');
    expect(calls.references[1]).toEqual([
      {
        source: 'reference',
        ref: '@/repo/docs/',
        label: 'docs/',
        appearance: 'folder',
        clipboardText: '@/repo/docs/',
      },
    ]);
  });

  it('输入框不可写或宿主拒绝时不修改草稿', () => {
    const locked = makeInput({ canInsert: false });
    const lockedHost = makeHost({ input: locked.input }).host;
    const lockedResult = insertMention(lockedHost, 'session-a', '/repo/app.ts', 'file');
    expect(lockedResult).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(locked.calls.references).toEqual([]);
    expect(locked.calls.focus).toBe(0);

    const rejected = makeInput({ inserted: false });
    const rejectedHost = makeHost({ input: rejected.input }).host;
    const rejectedResult = insertMention(rejectedHost, 'session-a', '/repo/app.ts', 'file');
    expect(rejectedResult.ok).toBe(false);
    if (!rejectedResult.ok) expect(rejectedResult.reason).toBe('rejected');
    expect(rejected.calls.focus).toBe(0);
  });

  it('非法路径与前缀校验失败不调用宿主写入', () => {
    const { input, calls } = makeInput();
    const { host } = makeHost({ input });
    const invalid = insertMention(host, 'session-a', '/repo/a"b', 'file');
    expect(invalid).toMatchObject({ ok: false, reason: 'invalid-path' });
    expect(calls.references).toEqual([]);

    const missing = makeHost({ input, binding: undefined }).host;
    const unavailable = insertMention(missing, 'session-a', '/repo/app.ts', 'file');
    expect(unavailable).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('宿主抛错时返回失败并保留输入框提示通道', () => {
    const { input } = makeInput({ throws: true });
    const host = makeHost({ input }).host;
    const result = insertMention(host, 'session-a', '/repo/app.ts', 'file');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('error');
      expect(result.input).toBe(input);
    }
  });

  it('失败提示优先走输入框，缺失时回退宿主菜单通知', () => {
    const { input, calls } = makeInput();
    const host = makeHost({ input }).host;
    notifyMentionFailure(host, input, '失败提示');
    expect(calls.notices).toEqual([['error', '失败提示']]);

    const menuNotices: [string, boolean | undefined][] = [];
    const fallbackHost = makeHost({
      notify: (text, success) => menuNotices.push([text, success]),
    }).host;
    const notify = vi.fn();
    const noInput: SessionInputLike = {
      canInsertReferences: () => false,
      addReferences: () => false,
      focus: notify,
    };
    notifyMentionFailure(fallbackHost, noInput, '回退提示');
    expect(menuNotices).toEqual([['回退提示', false]]);
  });
});

/** 简单选择器匹配：支持标签与无值属性选择器，与控制器查询选择器一致。 */
function matchesFakeSelector(node: FakeNode, selector: string): boolean {
  const tag = /^([a-zA-Z][\w-]*)/.exec(selector)?.[1];
  if (tag !== undefined && node.tagName.toLowerCase() !== tag.toLowerCase()) return false;
  const attrs = [...selector.matchAll(/\[([^\]=]+)\]/g)].map((match) => match[1]);
  if (attrs.length === 0) return tag !== undefined;
  return attrs.every((name) => name !== undefined && node.hasAttribute(name));
}

/** 轻量 DOM 节点桩，覆盖控制器使用的查询、属性与追加操作。 */
class FakeNode implements ElementLike {
  readonly tagName: string;
  readonly attrs = new Map<string, string>();
  readonly children: FakeNode[] = [];
  parentElement: FakeNode | null = null;
  textContent: string | null = '';
  disabled = false;
  type = '';

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get firstElementChild(): FakeNode | null {
    return this.children[0] ?? null;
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
    body,
    documentElement: root,
    getElementById: (id: string): ElementLike | null =>
      root.querySelectorAll(`[id]`).find((node) => node.getAttribute('id') === id) ?? null,
    createElement: (tag: string): ElementLike => new FakeNode(tag),
    querySelectorAll: (selector: string): ElementLike[] => root.querySelectorAll(selector),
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

/** 可由测试控制写入结果的输入框桩。 */
function makeMutableInput() {
  let allowed = true;
  let inserted = true;
  const calls: { references: MentionReference[][]; focus: number; notices: [string, string][] } = {
    references: [],
    focus: 0,
    notices: [],
  };
  const input: SessionInputLike = {
    canInsertReferences: () => allowed,
    addReferences: (references) => {
      calls.references.push([...references]);
      return inserted;
    },
    focus: () => {
      calls.focus += 1;
    },
    notify: (level, text) => {
      calls.notices.push([level, text]);
    },
  };
  return {
    input,
    calls,
    setAllowed: (value: boolean) => {
      allowed = value;
    },
    setInserted: (value: boolean) => {
      inserted = value;
    },
  };
}

/** 可手动触发回调的 MutationObserver 桩。 */
function makeFakeObserver() {
  const instances: Array<{
    callback: (records?: readonly MutationRecordLike[]) => void;
    observed: unknown;
    options: Record<string, unknown> | undefined;
    disconnected: boolean;
  }> = [];
  class FakeObserver implements ObserverLike {
    private readonly record: (typeof instances)[number];

    constructor(callback: (records?: readonly MutationRecordLike[]) => void) {
      this.record = { callback, observed: undefined, options: undefined, disconnected: false };
      instances.push(this.record);
    }

    observe(target: unknown, options: Record<string, unknown>): void {
      this.record.observed = target;
      this.record.options = options;
    }

    disconnect(): void {
      this.record.disconnected = true;
    }
  }
  return { FakeObserver, instances };
}

/** 构造带右侧栏会话与文件树行的测试场景。 */
function makeMentionScene() {
  const { doc, root, head, body, listeners, captures, fire } = makeFakeDocument();
  const session = new FakeNode('div');
  session.setAttribute('data-sidebar-right-session', 'session-a');
  body.appendChild(session);
  const addEntry = (kind: string, path: string, actionTag = 'button') => {
    const li = new FakeNode('li');
    li.setAttribute('data-files-entry', kind);
    li.setAttribute('data-files-path', path);
    const row = new FakeNode('div');
    const main = new FakeNode(actionTag);
    if (actionTag === 'button') main.setAttribute('type', 'button');
    row.appendChild(main);
    row.appendChild(new FakeNode('div'));
    li.appendChild(row);
    session.appendChild(li);
    return { li, row, main };
  };
  const input = makeMutableInput();
  const host = makeHost({ input: input.input }).host;
  const observer = makeFakeObserver();
  let locale = 'zh';
  const translations: Record<string, Record<string, string>> = {
    zh: {
      'sidebarFileTools.mention.button': '@',
      'sidebarFileTools.mention.addToChat': '添加到对话',
      'sidebarFileTools.mention.unavailable': '当前无法添加到对话',
      'sidebarFileTools.mention.failed': '无法添加，请返回对话后重试',
    },
    en: {
      'sidebarFileTools.mention.button': '@',
      'sidebarFileTools.mention.addToChat': 'Add to chat',
      'sidebarFileTools.mention.unavailable': 'Can’t add to chat right now',
      'sidebarFileTools.mention.failed': 'Couldn’t add. Return to the chat and try again.',
    },
  };
  const translate = (key: string): string => translations[locale]?.[key] ?? key;
  const dispose = installHoverMentionEnhancement({
    host,
    translate: translate as never,
    document: doc,
    MutationObserver: observer.FakeObserver,
  });
  return {
    doc,
    root,
    head,
    body,
    listeners,
    captures,
    fire,
    session,
    addEntry,
    input,
    host,
    observer,
    dispose,
    setLocale: (value: 'zh' | 'en') => {
      locale = value;
    },
  };
}

describe('hover-mention 名称右侧按钮与宿主生命周期', () => {
  it('安装时注入仅悬停显示的样式，并把按钮追加到文件与文件夹行主操作元素末尾', () => {
    const scene = makeMentionScene();
    const file = scene.addEntry('file', '/repo/src/app.ts');
    const folder = scene.addEntry('directory', '/repo/docs');
    const spanFile = scene.addEntry('file', '/repo/static.bin', 'span');
    const other = scene.addEntry('other', '/repo/link');
    scene.observer.instances[0]?.callback();

    const style = scene.doc.getElementById(MENTION_STYLE_ID);
    expect(style?.textContent).toBe(MENTION_STYLE_CSS);
    expect(MENTION_STYLE_CSS).toContain('visibility: hidden;');
    expect(MENTION_STYLE_CSS).toContain('background: transparent;');
    expect(MENTION_STYLE_CSS).toContain('box-shadow: none;');
    expect(MENTION_STYLE_CSS).toContain('margin: 0;');
    expect(MENTION_STYLE_CSS).toContain('color: var(--dsw-alias-label-tertiary);');
    expect(MENTION_STYLE_CSS).not.toContain('color: var(--dsw-alias-label-primary);');
    expect(MENTION_STYLE_CSS).toContain(
      '.dsh-sft-mention:hover {\n  background: transparent;\n  box-shadow: none;\n  text-shadow: none;\n  color: var(--dsw-alias-state-success-primary);\n}',
    );
    expect(MENTION_STYLE_CSS).not.toContain(':hover:not(:disabled)');
    expect(MENTION_STYLE_CSS).toContain('  opacity: 0.45;');
    expect(MENTION_STYLE_CSS).not.toContain('interactive-bg-hover');
    expect(MENTION_STYLE_CSS).not.toContain('margin: 0 8px 0 2px;');
    expect(MENTION_STYLE_CSS).toContain('li[data-files-entry="file"] > div:hover .dsh-sft-mention');
    expect(MENTION_STYLE_CSS).toContain(
      'li[data-files-entry="directory"] > div:hover .dsh-sft-mention',
    );
    expect(MENTION_STYLE_CSS).not.toContain('focus-within');
    expect(MENTION_STYLE_CSS).not.toContain('hover: none');

    const fileButtons = file.row.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`);
    const folderButtons = folder.row.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`);
    const spanFileButtons = spanFile.row.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`);
    const otherButtons = other.row.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`);
    expect(fileButtons).toHaveLength(1);
    expect(folderButtons).toHaveLength(1);
    expect(spanFileButtons).toHaveLength(1);
    expect(otherButtons).toHaveLength(0);
    const fileButton = fileButtons[0];
    if (fileButton === undefined) throw new Error('missing file mention button');
    expect(fileButton.tagName).toBe('BUTTON');
    expect(fileButton.getAttribute('type')).toBe('button');
    expect(fileButton.textContent).toBe('@');
    expect(fileButton.getAttribute('title')).toBe('添加到对话');
    expect(fileButton.getAttribute('aria-label')).toBe('添加到对话');
    expect(fileButton.disabled).toBe(false);
    expect(file.row.children.at(-1)).not.toBe(fileButton);
    expect(file.main.children.at(-1)).toBe(fileButton);
    expect(folder.main.children.at(-1)).toBe(folderButtons[0]);
    expect(spanFile.main.children.at(-1)).toBe(spanFileButtons[0]);
    expect(scene.listeners.has('mouseover')).toBe(true);
    expect(scene.listeners.has('click')).toBe(true);
    const clickListener = [...(scene.listeners.get('click') ?? [])][0];
    expect(clickListener).toBeDefined();
    expect(scene.captures.get(clickListener as (event: unknown) => void)).toBe(true);
    expect(scene.listeners.has('contextmenu')).toBe(false);
    scene.dispose();
  });

  it('悬停刷新可用态，点击复用宿主引用写入并阻止行级事件', () => {
    const scene = makeMentionScene();
    const file = scene.addEntry('file', '/repo/src/app.ts');
    scene.observer.instances[0]?.callback();
    const button = scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)[0];
    if (button === undefined) throw new Error('missing mention button');

    scene.input.setAllowed(false);
    scene.fire('mouseover', { target: file.main });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('title')).toBe('当前无法添加到对话');

    let prevented = false;
    let stopped = false;
    const event = {
      target: button,
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      },
    };
    scene.fire('click', event);
    expect(prevented).toBe(true);
    expect(stopped).toBe(true);
    expect(scene.input.calls.references).toEqual([]);
    expect(scene.input.calls.focus).toBe(0);

    scene.input.setAllowed(true);
    scene.setLocale('en');
    scene.fire('mouseover', { target: file.main });
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe('@');
    expect(button.getAttribute('title')).toBe('Add to chat');
    scene.fire('click', event);
    expect(scene.input.calls.references).toEqual([
      [
        {
          source: 'reference',
          ref: '@/repo/src/app.ts',
          label: 'app.ts',
          appearance: 'file',
          clipboardText: '@/repo/src/app.ts',
        },
      ],
    ]);
    expect(scene.input.calls.focus).toBe(1);
    scene.dispose();
  });

  it('宿主拒绝写入时保持草稿并提供失败提示', () => {
    const scene = makeMentionScene();
    const folder = scene.addEntry('directory', '/repo/my docs');
    scene.observer.instances[0]?.callback();
    const button = scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)[0];
    if (button === undefined) throw new Error('missing mention button');
    scene.input.setInserted(false);
    scene.fire('mouseover', { target: folder.main });
    scene.fire('click', { target: button });
    expect(scene.input.calls.references).toEqual([
      [
        {
          source: 'reference',
          ref: '@"/repo/my docs/"',
          label: 'my docs/',
          appearance: 'folder',
          clipboardText: '@"/repo/my docs/"',
        },
      ],
    ]);
    expect(scene.input.calls.focus).toBe(0);
    expect(scene.input.calls.notices).toEqual([['error', '无法添加，请返回对话后重试']]);
    scene.dispose();
  });

  it('行重渲染移除按钮后观察器补齐，卸载后彻底清理且不影响行内容', () => {
    const scene = makeMentionScene();
    const file = scene.addEntry('file', '/repo/src/app.ts');
    scene.observer.instances[0]?.callback();
    const first = scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)[0];
    if (first === undefined) throw new Error('missing mention button');
    expect(scene.observer.instances[0]?.options).toMatchObject({
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-files-entry', 'data-files-path'],
    });
    first.remove();
    expect(scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)).toHaveLength(0);
    scene.observer.instances[0]?.callback();
    expect(scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)).toHaveLength(1);

    const mainBefore = file.main.getAttribute('type');
    scene.dispose();
    expect(scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)).toHaveLength(0);
    expect(scene.doc.getElementById(MENTION_STYLE_ID)).toBeNull();
    expect(scene.observer.instances[0]?.disconnected).toBe(true);
    expect(scene.listeners.get('mouseover')?.size ?? 0).toBe(0);
    expect(scene.listeners.get('click')?.size ?? 0).toBe(0);
    expect(file.main.getAttribute('type')).toBe(mainBefore);
    expect(scene.doc.querySelectorAll('li[data-files-entry][data-files-path]')).toHaveLength(1);

    scene.addEntry('directory', '/repo/docs');
    scene.observer.instances[0]?.callback();
    expect(scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)).toHaveLength(0);
    scene.dispose();
  });

  it('独立后再次安装可重新注入按钮与样式', () => {
    const first = makeMentionScene();
    first.dispose();
    const second = makeMentionScene();
    second.addEntry('file', '/repo/README.md');
    second.observer.instances[0]?.callback();
    expect(second.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)).toHaveLength(1);
    expect(second.doc.getElementById(MENTION_STYLE_ID)).not.toBeNull();
    second.dispose();
  });

  it('MutationRecord 过滤忽略自身按钮与无关变更，局部子树批量扫描且同会话仅探测一次能力', async () => {
    const scene = makeMentionScene();
    const docQuerySpy = vi.spyOn(scene.doc, 'querySelectorAll');
    const canInsertSpy = vi.spyOn(scene.input.input, 'canInsertReferences');

    // 1. 传入自身按钮与无关节点变更，不应触发全量 document.querySelectorAll
    const ownBtn = scene.doc.createElement('button');
    ownBtn.setAttribute(MENTION_BUTTON_ATTR, 'true');
    const chatNode = scene.doc.createElement('div');
    scene.observer.instances[0]?.callback([
      { type: 'childList', target: scene.body, addedNodes: [ownBtn, chatNode], removedNodes: [] },
    ]);
    await Promise.resolve();
    expect(docQuerySpy).not.toHaveBeenCalled();

    // 2. 批量新增 6 个文件树条目（打包在同一微任务批次），仅局部处理且 canInsertReferences 只调用 1 次
    const entries = Array.from(
      { length: 6 },
      (_, i) => scene.addEntry('file', `/repo/src/item-${i}.ts`).li,
    );
    scene.observer.instances[0]?.callback([
      { type: 'childList', target: scene.session, addedNodes: entries, removedNodes: [] },
    ]);
    await Promise.resolve();

    expect(docQuerySpy).not.toHaveBeenCalled();
    expect(canInsertSpy).toHaveBeenCalledTimes(1);
    expect(scene.doc.querySelectorAll(`[${MENTION_BUTTON_ATTR}]`)).toHaveLength(6);
    scene.dispose();
  });
});
