/**
 * 文本引用的宿主对话集成层：
 * 1. 向 `ctx.inputTriggers` 注册非键盘触发引用源，承接输入框原子芯片的点击跳转与发送序列化；
 * 2. 向 `ctx.uiConversation.userText` 注册解析规则，并向 `conversation.user.text.node` 注册
 *    `ReferenceChip` 节点渲染器，使已发送用户消息中的文本引用同样渲染为可点击原生芯片。
 */
import type { Context } from '@deepseek-ai/cordis';
import { ReferenceChip } from '@deepseek-ai/dsh-client-ui-primitives';
import { NS, type PracticalToolKey } from '../locales.ts';
import { type HostServicesLike, notifyMentionFailure } from './hover-mention.ts';
import type { SidebarRightLike } from './tab-title-and-close.tsx';
import {
  findNextTextQuote,
  formatTextQuoteLabel,
  type LineColRange,
  parseTextQuote,
  TEXT_QUOTE_SOURCE_NAME,
  TEXT_QUOTE_USER_TEXT_ID,
} from './text-quote-format.ts';
import { jumpToTextQuote } from './text-quote-jump.ts';

/** 宿主 `inputTriggers` 服务注册最小接口。 */
export interface InputTriggersLike {
  registerSource(source: {
    readonly trigger: string;
    readonly name: string;
    readonly showGroupTitle?: boolean;
    readonly order?: number;
    candidates(
      session: { readonly sessionId: string },
      request: unknown,
    ): Promise<readonly unknown[]>;
    onPick(request: unknown): undefined;
    openReference(
      session: { readonly sessionId: string },
      reference: { readonly ref: string; readonly appearance?: string },
    ): boolean;
    readonly codec: {
      clipboardText(ref: string): string;
      serialize(ref: string, signal?: AbortSignal): Promise<string>;
    };
  }): () => void;
}

/** 宿主 `uiConversation.userText` 注册表最小接口。 */
export interface UiConversationLike {
  readonly userText?: {
    register(rule: {
      readonly id: string;
      readonly order: number;
      match(
        text: string,
        from: number,
      ):
        | {
            readonly id: string;
            readonly start: number;
            readonly end: number;
            readonly data: TextQuoteNodeData;
          }
        | undefined;
    }): () => void;
  };
}

/** 宿主动态槽位注册接口最小视图。 */
interface UserTextSlotsLike {
  inject(slot: string, callback: () => () => void): () => void;
  register(
    options: {
      readonly name: string;
      readonly key: string;
      readonly priority?: number;
      readonly locale?: typeof NS;
    },
    component: unknown,
  ): () => void;
}

/** `conversation.user.text.node` 槽位消费的文本引用节点数据。 */
export interface TextQuoteNodeData extends LineColRange {
  readonly path: string;
  readonly label: string;
  readonly text: string;
}

/** `conversation.user.text.node` 传入文本引用渲染器的属性结构。 */
export interface TextQuoteUserTextNodeProps {
  readonly node: {
    readonly id: string;
    readonly start: number;
    readonly end: number;
    readonly data: TextQuoteNodeData;
  };
  readonly raw: string;
  readonly interactive?: boolean;
  readonly sessionId?: string;
}

/** 宿主用户消息节点槽位名称。 */
export const USER_TEXT_NODE_SLOT = 'conversation.user.text.node';

/** `UserTextRule` 匹配优先级，高于 `@file`（30）避免被正文中的 `@` 截断。 */
export const TEXT_QUOTE_USER_TEXT_ORDER = 20;

/** 悬停提示展示选中正文时的最大预览字符数。 */
const TOOLTIP_TEXT_MAX_CHARS = 240;

/** 构造芯片悬停提示文本（完整绝对路径行列 + 节选正文）。 */
export function formatQuoteTooltip(data: TextQuoteNodeData): string {
  const snippet =
    data.text.length > TOOLTIP_TEXT_MAX_CHARS
      ? `${data.text.slice(0, TOOLTIP_TEXT_MAX_CHARS)}…`
      : data.text;
  return `${formatTextQuoteLabel(data.path, data)}\n${snippet}`;
}

/** 创建文本引用的 `UserTextRule` 匹配器，供已发送用户消息解析芯片。 */
export function createTextQuoteUserTextRule() {
  return {
    id: TEXT_QUOTE_USER_TEXT_ID,
    order: TEXT_QUOTE_USER_TEXT_ORDER,
    match(text: string, from: number) {
      const found = findNextTextQuote(text, from);
      if (found === undefined) return undefined;
      return {
        id: TEXT_QUOTE_USER_TEXT_ID,
        start: found.start,
        end: found.end,
        data: found.data,
      };
    },
  };
}

/** 触发跳转并在目标文件打开失败时通过宿主提示服务反馈错误。 */
function activateTextQuote(
  host: HostServicesLike,
  translate: (key: PracticalToolKey) => string,
  sessionId: string | undefined,
  target: LineColRange & { readonly path: string },
): boolean {
  const effectiveSessionId =
    sessionId ?? (host.get('sidebarRight') as SidebarRightLike | undefined)?.mounted?.getSnapshot();
  const res = jumpToTextQuote(host, effectiveSessionId, target);
  if (!res.ok) {
    notifyMentionFailure(host, undefined, translate('sidebarFileTools.quote.openFailed'));
    return false;
  }
  return true;
}

/** 若当前文档选区位于右侧栏而非对话消息区，点击前清理以免被宿主 ReferenceChip 的选区保护吞掉点击。 */
function clearSidebarDomSelectionIfPresent(doc: Document | null | undefined): void {
  const sel = doc?.getSelection();
  if (sel === null || sel === undefined || sel.isCollapsed || sel.rangeCount === 0) return;
  const anchorNode = sel.anchorNode;
  const anchorEl = anchorNode instanceof Element ? anchorNode : (anchorNode?.parentElement ?? null);
  if (anchorEl?.closest('[data-sidebar-right-session], [data-dsh-sft-editor="true"]') !== null) {
    sel.removeAllRanges();
  }
}

/** 创建已发送用户消息中的文本引用 `ReferenceChip` 渲染组件。 */
export function createTextQuoteUserTextNode(
  host: HostServicesLike,
  translate: (key: PracticalToolKey) => string,
) {
  return function TextQuoteUserTextNode({
    node,
    interactive = false,
    sessionId,
  }: TextQuoteUserTextNodeProps) {
    const data = node.data;
    const onActivate = (): void => {
      activateTextQuote(host, translate, sessionId, data);
    };
    const chip = (
      <ReferenceChip
        appearance="file"
        label={data.label}
        title={formatQuoteTooltip(data)}
        {...(interactive ? { onActivate } : {})}
      />
    );
    if (!interactive) return chip;
    return (
      <span
        data-dsh-sft-quote-chip="true"
        onPointerDown={(event) => {
          clearSidebarDomSelectionIfPresent(event.currentTarget.ownerDocument);
        }}
      >
        {chip}
      </span>
    );
  };
}

/** 注册非键盘触发的 `inputTriggers` 引用源，承接输入框芯片点击跳转与发送序列化。 */
export function mountInputTriggerQuoteSource(
  host: HostServicesLike,
  inputTriggers: InputTriggersLike | undefined,
  translate: (key: PracticalToolKey) => string,
): () => void {
  if (inputTriggers === undefined || typeof inputTriggers.registerSource !== 'function') {
    return () => undefined;
  }
  return inputTriggers.registerSource({
    // 使用非 `/` 非 `@` 哨兵触发符，不介入键盘补全菜单，仅通过 roster.all() 响应芯片点击与序列化
    trigger: '#',
    name: TEXT_QUOTE_SOURCE_NAME,
    showGroupTitle: false,
    order: 999,
    candidates: () => Promise.resolve([]),
    onPick: () => undefined,
    openReference(session, reference) {
      const parsed = parseTextQuote(reference.ref);
      if (parsed === undefined) return false;
      activateTextQuote(host, translate, session.sessionId, parsed);
      return true;
    },
    codec: {
      clipboardText: (ref) => ref,
      serialize: (ref) => Promise.resolve(ref),
    },
  });
}

/** 注册已发送用户消息的 `UserTextRule` 与 `conversation.user.text.node` 槽位渲染器。 */
export function mountUserTextQuoteRenderer(
  host: HostServicesLike,
  uiConversation: UiConversationLike | undefined,
  slots: UserTextSlotsLike | undefined,
  translate: (key: PracticalToolKey) => string,
): () => void {
  if (
    uiConversation?.userText === undefined ||
    typeof uiConversation.userText.register !== 'function'
  ) {
    return () => undefined;
  }
  const disposers: Array<() => void> = [];
  disposers.push(uiConversation.userText.register(createTextQuoteUserTextRule()));
  if (slots !== undefined) {
    const NodeComponent = createTextQuoteUserTextNode(host, translate);
    disposers.push(
      slots.inject(USER_TEXT_NODE_SLOT, () =>
        slots.register(
          {
            name: USER_TEXT_NODE_SLOT,
            key: TEXT_QUOTE_USER_TEXT_ID,
            priority: 100,
            locale: NS,
          },
          NodeComponent,
        ),
      ),
    );
  }
  return () => {
    for (let i = disposers.length - 1; i >= 0; i -= 1) {
      disposers[i]?.();
    }
  };
}

/** 在子插件上下文中按可选依赖安全挂载输入框与已发送消息的文本引用集成。 */
export function installTextQuoteIntegration(
  ctx: Context,
  translate: (key: PracticalToolKey) => string,
): void {
  const host = ctx as unknown as HostServicesLike;
  const slots = (ctx as unknown as { slots?: UserTextSlotsLike }).slots;

  if (typeof ctx.inject === 'function') {
    ctx.inject(['inputTriggers' as never], (subCtx) => {
      const typed = subCtx as unknown as { inputTriggers?: InputTriggersLike };
      subCtx.effect(
        () => mountInputTriggerQuoteSource(host, typed.inputTriggers, translate),
        'dsh-plugin-practical-tool-bundle: sidebar-file-tools text quote input source',
      );
    });
    ctx.inject(['uiConversation' as never], (subCtx) => {
      const typed = subCtx as unknown as { uiConversation?: UiConversationLike };
      subCtx.effect(
        () => mountUserTextQuoteRenderer(host, typed.uiConversation, slots, translate),
        'dsh-plugin-practical-tool-bundle: sidebar-file-tools text quote user text',
      );
    });
    return;
  }

  const typed = ctx as unknown as {
    inputTriggers?: InputTriggersLike;
    uiConversation?: UiConversationLike;
  };
  ctx.effect(
    () => mountInputTriggerQuoteSource(host, typed.inputTriggers, translate),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools text quote input source',
  );
  ctx.effect(
    () => mountUserTextQuoteRenderer(host, typed.uiConversation, slots, translate),
    'dsh-plugin-practical-tool-bundle: sidebar-file-tools text quote user text',
  );
}
