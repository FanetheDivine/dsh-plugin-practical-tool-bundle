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
  MENTION_HOVER_ATTR,
  MENTION_STYLE_CSS,
  MENTION_STYLE_ID,
  type MentionReference,
  notifyMentionFailure,
  parseEntryKind,
  type RectLike,
  resolveMentionActionHit,
  resolveMentionHitBox,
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
    expect(
      canInsertMention(makeHost({ input: ready.input }).host, 's1', '/repo/a.ts', 'file'),
    ).toBe(true);
    const locked = makeInput({ canInsert: false });
    expect(
      canInsertMention(makeHost({ input: locked.input }).host, 's1', '/repo/a.ts', 'file'),
    ).toBe(false);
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

/** 构造最小矩形框。 */
function makeRect(left: number, top: number, width: number, height: number): RectLike {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

/** 轻量 DOM 节点桩，覆盖样式注入、树遍历、布局坐标与点击目标识别。 */
class FakeNode implements ElementLike {
  readonly tagName: string;
  readonly attrs = new Map<string, string>();
  readonly children: FakeNode[] = [];
  parentElement: FakeNode | null = null;
  textContent: string | null = '';
  rect: RectLike = makeRect(0, 0, 0, 0);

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

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  getBoundingClientRect(): RectLike {
    return this.rect;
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

/** 构造贴近宿主 FileTree.tsx 的文件/目录行 DOM 桩，默认行宽 260px、名称止于 x=92px。 */
function makeTreeEntry(
  parent: FakeNode,
  kind: 'file' | 'directory' | 'other',
  path: string,
  options: {
    readonly actionTag?: 'button' | 'span';
    readonly accessorySlotWrapper?: boolean;
    readonly accessoryHasContent?: boolean;
    readonly inlineHost?: boolean;
    readonly nameWidth?: number;
    readonly actionWidth?: number;
  } = {},
) {
  const li = new FakeNode('li');
  li.setAttribute('data-files-entry', kind);
  li.setAttribute('data-files-path', path);
  const row = new FakeNode('div');
  if (options.inlineHost === true) row.setAttribute('data-dsh-sft-inline-host', 'rename');
  const actionWidth = options.actionWidth ?? 260;
  const nameWidth = options.nameWidth ?? 60;
  const action = new FakeNode(options.actionTag ?? 'button');
  action.rect = makeRect(0, 0, actionWidth, 28);
  const icon = new FakeNode('svg');
  icon.rect = makeRect(10, 6, 16, 16);
  const name = new FakeNode('span');
  name.textContent = baseNameOf(path);
  name.rect = makeRect(32, 5, nameWidth, 18);
  action.appendChild(icon);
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
  return { li, row, action, icon, name, accessory };
}

const TRANSLATIONS: Record<string, string> = {
  'sidebarFileTools.mention.button': '@',
  'sidebarFileTools.mention.addToChat': '添加到对话',
  'sidebarFileTools.mention.unavailable': '当前无法添加到对话',
  'sidebarFileTools.mention.failed': '添加到对话失败',
};

describe('hover-mention 主操作元素纯 CSS 伪元素控制器', () => {
  it('安装时将 @ 伪元素挂载于行主操作元素而非 .accessory，0 额外 DOM 节点与 0 MutationObserver', () => {
    const { doc, head, body, listeners, captures } = makeFakeDocument();
    const sidebar = new FakeNode('div');
    sidebar.setAttribute('data-sidebar-right-session', 'sess-1');
    body.appendChild(sidebar);
    const fileRow = makeTreeEntry(sidebar, 'file', '/repo/src/app.ts');
    const dirRow = makeTreeEntry(sidebar, 'directory', '/repo/src');

    const observerCreated = vi.fn();
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor() {
          observerCreated();
        }
        observe() {}
        disconnect() {}
      },
    );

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
    expect(MENTION_STYLE_CSS).toContain('> button:first-child::after');
    expect(MENTION_STYLE_CSS).toContain('> span:first-child::after');
    expect(MENTION_STYLE_CSS).toContain('flex: 0 0 auto;');
    expect(MENTION_STYLE_CSS).toContain('align-self: stretch;');
    expect(MENTION_STYLE_CSS).toContain('min-width: 28px;');
    expect(MENTION_STYLE_CSS).toContain('padding: 0 8px;');
    expect(MENTION_STYLE_CSS).toContain('font: inherit;');
    expect(MENTION_STYLE_CSS).not.toContain('height: 20px;');
    expect(MENTION_STYLE_CSS).not.toContain('--dsw-font-xxxs-strong-11');
    expect(MENTION_STYLE_CSS).toContain(MENTION_HOVER_ATTR);
    expect(MENTION_STYLE_CSS).toContain('data-dsh-sft-inline-host');
    expect(MENTION_STYLE_CSS).not.toContain('div:last-child');

    // 0 额外 DOM 注入且 0 MutationObserver
    expect(observerCreated).not.toHaveBeenCalled();
    expect(fileRow.accessory.children).toHaveLength(0);
    expect(dirRow.accessory.children).toHaveLength(0);
    expect(fileRow.action.children).toHaveLength(2);
    expect(listeners.get('click')?.size).toBe(1);
    expect(listeners.get('pointermove')?.size).toBe(1);
    expect(listeners.get('pointerout')?.size).toBe(1);
    const clickListener = [...(listeners.get('click') ?? [])][0];
    expect(clickListener !== undefined && captures.get(clickListener)).toBe(true);

    dispose();
    expect(head.children).toHaveLength(0);
    expect(listeners.get('click')?.size).toBe(0);
    expect(listeners.get('pointermove')?.size).toBe(0);
    expect(listeners.get('pointerout')?.size).toBe(0);
    vi.unstubAllGlobals();
  });

  it('点击名称右侧 @ 热区阻止冒泡并插入引用，点击名称、图标或行最右端空白区不拦截', () => {
    const { doc, body, fire } = makeFakeDocument();
    const sidebar = new FakeNode('div');
    sidebar.setAttribute('data-sidebar-right-session', 'sess-1');
    body.appendChild(sidebar);
    const fileRow = makeTreeEntry(sidebar, 'file', '/repo/src/app.ts');
    const dirRow = makeTreeEntry(sidebar, 'directory', '/repo/docs', {
      accessoryHasContent: true,
    });
    const unopenableRow = makeTreeEntry(sidebar, 'file', '/repo/assets/logo.png', {
      actionTag: 'span',
      nameWidth: 190,
      actionWidth: 260,
    });

    const { input, calls } = makeInput({ canInsert: true, inserted: true });
    const { host } = makeHost({ input });

    const dispose = installHoverMentionEnhancement({
      host,
      translate: (key) => TRANSLATIONS[key] ?? key,
      document: doc,
    });

    // 名称右边界为 92，加宽热区应落在 [94, 130] 且纵向占满整行高度 [0, 28]
    const box = resolveMentionHitBox(fileRow.action);
    expect(box).toBeDefined();
    expect(box!.left).toBeGreaterThan(fileRow.name.rect.right);
    expect(box!.right).toBeGreaterThanOrEqual(126);
    expect(box!.right).toBeLessThan(140);
    expect(box!.top).toBe(fileRow.action.rect.top);
    expect(box!.bottom).toBe(fileRow.action.rect.bottom);

    // 整行纵向边缘与加宽水平边界（clientX=128, clientY=1）同样命中 @ 热区
    expect(resolveMentionActionHit(fileRow.action, 128, 1)?.path).toBe('/repo/src/app.ts');
    expect(resolveMentionActionHit(fileRow.action, 128, 27)?.path).toBe('/repo/src/app.ts');

    // 点击文件名称 span 不拦截
    const namePrevent = vi.fn();
    const nameStop = vi.fn();
    fire('click', {
      target: fileRow.name,
      clientX: 60,
      clientY: 14,
      preventDefault: namePrevent,
      stopPropagation: nameStop,
    });
    expect(namePrevent).not.toHaveBeenCalled();
    expect(nameStop).not.toHaveBeenCalled();

    // 点击整行最右侧空白（x=240）不拦截，维持宿主打开/展开语义
    const trailingPrevent = vi.fn();
    const trailingStop = vi.fn();
    fire('click', {
      target: fileRow.action,
      clientX: 240,
      clientY: 14,
      preventDefault: trailingPrevent,
      stopPropagation: trailingStop,
    });
    expect(trailingPrevent).not.toHaveBeenCalled();
    expect(trailingStop).not.toHaveBeenCalled();
    expect(calls.references).toHaveLength(0);

    // 点击名称右侧 @ 热区阻止冒泡并插入文件引用
    const filePrevent = vi.fn();
    const fileStop = vi.fn();
    fire('click', {
      target: fileRow.action,
      clientX: 108,
      clientY: 14,
      preventDefault: filePrevent,
      stopPropagation: fileStop,
    });
    expect(filePrevent).toHaveBeenCalledTimes(1);
    expect(fileStop).toHaveBeenCalledTimes(1);
    expect(calls.references[0]?.[0]?.ref).toBe('@/repo/src/app.ts');
    expect(calls.focus).toBe(1);

    // 即使行尾 .accessory 存在内容，目录行名称右侧 @ 热区仍正常命中
    const dirPrevent = vi.fn();
    const dirStop = vi.fn();
    fire('click', {
      target: dirRow.action,
      clientX: 108,
      clientY: 14,
      preventDefault: dirPrevent,
      stopPropagation: dirStop,
    });
    expect(dirPrevent).toHaveBeenCalledTimes(1);
    expect(dirStop).toHaveBeenCalledTimes(1);
    expect(calls.references[1]?.[0]?.ref).toBe('@/repo/docs/');

    // 长文件名截断 + 不可打开文件（span.action），@ 紧随截断处 right=222 右侧 [226, 250] 命中
    const spanPrevent = vi.fn();
    const spanStop = vi.fn();
    fire('click', {
      target: unopenableRow.action,
      clientX: 236,
      clientY: 14,
      preventDefault: spanPrevent,
      stopPropagation: spanStop,
    });
    expect(spanPrevent).toHaveBeenCalledTimes(1);
    expect(spanStop).toHaveBeenCalledTimes(1);
    expect(calls.references[2]?.[0]?.ref).toBe('@/repo/assets/logo.png');

    dispose();
  });

  it('指针悬停 @ 热区自身时设置绿色属性，移出或卸载时自动清除', () => {
    const { doc, body, fire } = makeFakeDocument();
    const sidebar = new FakeNode('div');
    sidebar.setAttribute('data-sidebar-right-session', 'sess-1');
    body.appendChild(sidebar);
    const fileRow = makeTreeEntry(sidebar, 'file', '/repo/src/app.ts');

    const { input } = makeInput({ canInsert: true, inserted: true });
    const { host } = makeHost({ input });

    const dispose = installHoverMentionEnhancement({
      host,
      translate: (key) => TRANSLATIONS[key] ?? key,
      document: doc,
    });

    // 悬停名称文字或行右侧空白时不标绿
    fire('pointermove', { target: fileRow.name, clientX: 60, clientY: 14 });
    expect(fileRow.action.hasAttribute(MENTION_HOVER_ATTR)).toBe(false);
    fire('pointermove', { target: fileRow.action, clientX: 240, clientY: 14 });
    expect(fileRow.action.hasAttribute(MENTION_HOVER_ATTR)).toBe(false);

    // 移入 @ 热区立即标记绿色属性
    fire('pointermove', { target: fileRow.action, clientX: 108, clientY: 14 });
    expect(fileRow.action.getAttribute(MENTION_HOVER_ATTR)).toBe('true');

    // pointerout 离开主操作元素后清除
    fire('pointerout', { target: fileRow.action });
    expect(fileRow.action.hasAttribute(MENTION_HOVER_ATTR)).toBe(false);

    // 再次标绿后直接卸载，清理逻辑也清除残留属性
    fire('pointermove', { target: fileRow.action, clientX: 108, clientY: 14 });
    expect(fileRow.action.getAttribute(MENTION_HOVER_ATTR)).toBe('true');
    dispose();
    expect(fileRow.action.hasAttribute(MENTION_HOVER_ATTR)).toBe(false);
  });

  it('会话输入框不可用时展示对应提示，且排除 other 与重命名行', () => {
    const { doc, body, fire } = makeFakeDocument();
    const sidebar = new FakeNode('div');
    sidebar.setAttribute('data-sidebar-right-session', 'sess-1');
    body.appendChild(sidebar);
    const fileRow = makeTreeEntry(sidebar, 'file', '/repo/a.ts');
    const otherRow = makeTreeEntry(sidebar, 'other', '/repo/fifo', { actionTag: 'span' });
    const renameRow = makeTreeEntry(sidebar, 'file', '/repo/b.ts', { inlineHost: true });

    expect(resolveMentionActionHit(otherRow.action, 108, 14)).toBeUndefined();
    expect(resolveMentionActionHit(renameRow.action, 108, 14)).toBeUndefined();
    expect(resolveMentionActionHit(fileRow.accessory, 108, 14)).toBeUndefined();

    const { input, calls } = makeInput({ canInsert: false });
    const { host } = makeHost({ input });
    const dispose = installHoverMentionEnhancement({
      host,
      translate: (key) => TRANSLATIONS[key] ?? key,
      document: doc,
    });

    const prevent = vi.fn();
    const stop = vi.fn();
    fire('click', {
      target: fileRow.action,
      clientX: 108,
      clientY: 14,
      preventDefault: prevent,
      stopPropagation: stop,
    });
    expect(prevent).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(calls.notices).toEqual([['error', '当前无法添加到对话']]);

    dispose();
  });
});
