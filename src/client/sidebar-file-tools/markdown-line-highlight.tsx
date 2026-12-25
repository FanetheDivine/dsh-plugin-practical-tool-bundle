/**
 * 宿主 Markdown 渲染态行号定位与高亮控制器：
 * 通过 `sidebar.right.tab.document.action` 零 UI 挂载于宿主 `MarkdownBody`，
 * 消费 `content` 与 `tab.navigation`，结合 `markdown-line-map.ts` 将目标源码行对应的渲染元素
 * 滚动至视口顶部并施加与宿主一致的 2 秒主题色渐隐高亮。
 */
import { useEffect, useRef } from 'react';
import { lineNavigationTracker, resolveNavigationKey } from './line-navigation.ts';
import { type MarkdownLineTarget, resolveMarkdownLineTarget } from './markdown-line-map.ts';

/** 宿主文档区 Markdown 渲染正文槽位 key。 */
export const MARKDOWN_BODY_ID = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/markdown';

/** 宿主文档区渲染器专属动作槽位名。 */
export const DOCUMENT_ACTION_SLOT = 'sidebar.right.tab.document.action';

/** 渲染态行高亮标记属性名。 */
export const MD_MARK_ATTR = 'data-dsh-sft-md-mark';

/** 交替切换渐隐动画相位的属性名。 */
export const MARK_PHASE_ATTR = 'data-dsh-sft-mark-phase';

/** 行高亮淡出时长（毫秒），与宿主原版保持一致。 */
const MD_MARK_FADE_MS = 2000;

/** 滚动至视口顶部时保留的顶部呼吸间距（像素）。 */
const TOP_SCROLL_PADDING_PX = 12;

/** 等待宿主 Markdown 正文完成 DOM 挂载的最大动画帧重试次数。 */
const MD_REVEAL_MAX_ATTEMPTS = 30;

const activeMarkTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
const activeMarkPhases = new WeakMap<Element, 'a' | 'b'>();

/** 宿主 `sidebar.right.tab.document.action` 槽位传入属性最小视图。 */
export interface MarkdownActionSlotProps {
  readonly content?: {
    readonly kind?: string;
    readonly text?: string;
    readonly eof?: boolean;
  };
  readonly useTabInfo?: () => {
    readonly tab?: {
      readonly id?: string;
      readonly contentId?: string;
      readonly signal?: AbortSignal;
      readonly navigation?: {
        readonly revision?: number;
        readonly params?: Record<string, unknown>;
      };
    };
  };
}

/** 清除指定 Markdown 容器内已有的行高亮标记与定时器。 */
function clearMarkdownMark(markdownContainer: Element): void {
  const prevTimer = activeMarkTimers.get(markdownContainer);
  if (prevTimer !== undefined) {
    clearTimeout(prevTimer);
    activeMarkTimers.delete(markdownContainer);
  }
  const prevMarked = markdownContainer.querySelectorAll(`[${MD_MARK_ATTR}]`);
  for (const el of prevMarked) {
    el.removeAttribute(MD_MARK_ATTR);
    el.removeAttribute(MARK_PHASE_ATTR);
  }
}

/** 在 `[data-document-markdown]` 容器内定位 `MarkdownText` 正文根元素。 */
function findMarkdownTextRoot(markdownContainer: Element): Element | undefined {
  const children = Array.from(markdownContainer.children).filter(
    (child) =>
      !child.hasAttribute('data-document-frontmatter') &&
      !child.classList.contains('dsh-sft-draft-frontmatter'),
  );
  return children[children.length - 1];
}

/** 按 `MarkdownLineTarget` 路径在已渲染的 `[data-document-markdown]` 内定位目标 DOM 元素。 */
export function locateMarkdownTargetElement(
  markdownContainer: Element,
  target: MarkdownLineTarget,
): HTMLElement | undefined {
  if (target.kind === 'frontmatter') {
    const fm = markdownContainer.querySelector<HTMLElement>(
      '[data-document-frontmatter], .dsh-sft-draft-frontmatter',
    );
    return fm ?? undefined;
  }

  let current: Element | undefined = findMarkdownTextRoot(markdownContainer);
  if (current === undefined) return undefined;

  for (const step of target.steps) {
    const node: Element | undefined = current;
    if (node === undefined) return undefined;
    switch (step.kind) {
      case 'block': {
        const blocks: Element[] = Array.from(node.children);
        if (blocks.length === 0) return node as HTMLElement;
        current = blocks[Math.min(step.index, blocks.length - 1)];
        break;
      }
      case 'list-item': {
        const items: Element[] = Array.from(node.children).filter((el) => el.tagName === 'LI');
        if (items.length === 0) return node as HTMLElement;
        current = items[Math.min(step.index, items.length - 1)];
        break;
      }
      case 'nested-list': {
        const lists: Element[] = Array.from(node.children).filter(
          (el) => el.tagName === 'UL' || el.tagName === 'OL',
        );
        if (lists.length === 0) return node as HTMLElement;
        current = lists[Math.min(step.index, lists.length - 1)];
        break;
      }
      case 'table-row': {
        const table: Element | null = node.tagName === 'TABLE' ? node : node.querySelector('table');
        if (table === null) return node as HTMLElement;
        const rows: Element[] = Array.from(table.querySelectorAll('tr'));
        if (rows.length === 0) return node as HTMLElement;
        current = rows[Math.min(step.index, rows.length - 1)];
        break;
      }
      case 'code-line': {
        const pre: Element | null = node.tagName === 'PRE' ? node : node.querySelector('pre');
        if (pre === null) return node as HTMLElement;
        const codeLines = pre.querySelectorAll('.line');
        if (codeLines.length === 0) return node as HTMLElement;
        current = codeLines[Math.min(step.index, codeLines.length - 1)];
        break;
      }
    }
  }

  return current as HTMLElement | undefined;
}

/** 在渲染态 Markdown 容器内将指定源码行对应的元素滚动至视口顶部并施加 2 秒渐隐高亮。 */
export function revealMarkdownRenderedLine(options: {
  readonly markdownContainer: Element;
  readonly scrollport: HTMLElement | null;
  readonly source: string;
  readonly line: number;
}): boolean {
  const target = resolveMarkdownLineTarget(options.source, options.line);
  if (target === undefined) return false;

  const element = locateMarkdownTargetElement(options.markdownContainer, target);
  if (element === undefined) return false;

  clearMarkdownMark(options.markdownContainer);

  const prevPhase = activeMarkPhases.get(options.markdownContainer) ?? 'b';
  const nextPhase: 'a' | 'b' = prevPhase === 'a' ? 'b' : 'a';
  activeMarkPhases.set(options.markdownContainer, nextPhase);

  element.setAttribute(MD_MARK_ATTR, String(target.resolvedLine));
  element.setAttribute(MARK_PHASE_ATTR, nextPhase);

  if (options.scrollport !== null) {
    const bodyRect = options.scrollport.getBoundingClientRect();
    const targetRect = element.getBoundingClientRect();
    options.scrollport.scrollTop = Math.max(
      0,
      options.scrollport.scrollTop + (targetRect.top - bodyRect.top) - TOP_SCROLL_PADDING_PX,
    );
  }

  const timer = setTimeout(() => {
    element.removeAttribute(MD_MARK_ATTR);
    element.removeAttribute(MARK_PHASE_ATTR);
    if (activeMarkTimers.get(options.markdownContainer) === timer) {
      activeMarkTimers.delete(options.markdownContainer);
    }
  }, MD_MARK_FADE_MS);
  activeMarkTimers.set(options.markdownContainer, timer);
  return true;
}

/**
 * 宿主 Markdown 渲染态的零 UI 行号定位控制器：
 * 响应对话区 Markdown 文件行号链接点击，驱动分页加载并将对应元素滚动至顶部高亮。
 */
export function MarkdownLineHighlighter(props: MarkdownActionSlotProps) {
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const tabInfo = props.useTabInfo?.();
  const contentId = tabInfo?.tab?.contentId ?? '';
  const tabSignal = tabInfo?.tab?.signal;
  const navKey = resolveNavigationKey(tabInfo?.tab?.id, contentId);
  const navRevision = tabInfo?.tab?.navigation?.revision;
  const targetLineRaw = tabInfo?.tab?.navigation?.params?.line;
  const contentKind = props.content?.kind;
  const text = contentKind === 'text' ? (props.content?.text ?? '') : '';
  const eof = contentKind === 'text' && props.content?.eof === true;

  useEffect(() => {
    if (contentKind !== 'text') return;
    lineNavigationTracker.bindSignal(navKey, tabSignal);
    const loadedLines = text.length === 0 ? 0 : text.split(/\r?\n/).length;
    const action = lineNavigationTracker.plan({
      key: navKey,
      revision: navRevision,
      rawLine: targetLineRaw,
      draftLoaded: text.length > 0 || eof,
      draftFailed: false,
      editorReady: true,
      previewDraft: false,
    });

    if (action.kind === 'noop' || action.kind === 'wait') return;
    if (action.kind === 'settle') {
      lineNavigationTracker.commit(navKey, action.revision);
      return;
    }
    if (action.kind !== 'reveal') return;

    const frame = anchorRef.current?.closest('[data-textpreview-url]');
    const scrollport = frame?.querySelector<HTMLElement>('[data-textpreview-body]') ?? null;

    // 若目标行超出已加载分页且未到 EOF，滚动到底部触发宿主 TextPreview 分页加载下一页
    if (!eof && action.line > loadedLines) {
      if (scrollport !== null) {
        scrollport.scrollTop = scrollport.scrollHeight;
      }
      return;
    }

    // 空 Markdown 文档在 EOF 后不存在可高亮块，直接结算避免无意义帧等待
    if (eof && resolveMarkdownLineTarget(text, action.line) === undefined) {
      lineNavigationTracker.commit(navKey, action.revision, action.line);
      return;
    }

    let rafId = 0;
    let cancelled = false;
    const tryReveal = (attemptsLeft: number): void => {
      if (cancelled) return;
      const latestFrame = anchorRef.current?.closest('[data-textpreview-url]');
      const mdContainer = latestFrame?.querySelector('[data-document-markdown]');
      const latestScrollport =
        latestFrame?.querySelector<HTMLElement>('[data-textpreview-body]') ?? null;
      if (mdContainer !== null && mdContainer !== undefined) {
        const revealed = revealMarkdownRenderedLine({
          markdownContainer: mdContainer,
          scrollport: latestScrollport,
          source: text,
          line: action.line,
        });
        if (revealed) {
          lineNavigationTracker.commit(navKey, action.revision, action.line);
          return;
        }
      }
      if (attemptsLeft > 0) {
        rafId = requestAnimationFrame(() => tryReveal(attemptsLeft - 1));
      }
    };
    // 双帧等待宿主 TextPreview 完成 navigated 后的滚动恢复，再在有限帧窗口内等待正文就绪并高亮
    rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      rafId = requestAnimationFrame(() => tryReveal(MD_REVEAL_MAX_ATTEMPTS));
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [contentKind, eof, navKey, navRevision, tabSignal, targetLineRaw, text]);

  return <span ref={anchorRef} hidden data-dsh-sft-md-nav="true" />;
}
