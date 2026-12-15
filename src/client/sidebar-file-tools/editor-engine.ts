/**
 * CodeMirror 6 可编辑代码引擎：提供行号、常见语言高亮、折行、行定位、
 * 手动保存快捷键，并保持宿主「代码」视图一致的文件内查找面板。
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import { bracketMatching, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import {
  closeSearchPanel,
  openSearchPanel,
  search,
  searchKeymap,
  searchPanelOpen,
} from '@codemirror/search';
import {
  Annotation,
  Compartment,
  EditorState,
  type Extension,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  keymap,
  lineNumbers,
  WidgetType,
} from '@codemirror/view';
import { classHighlighter, tagHighlighter, tags } from '@lezer/highlight';

/** 内部外部同步事务标记，避免程序重置文档被识别为用户编辑。 */
const externalSync = Annotation.define<boolean>();

/** 与宿主共享代码配色一致的函数名高亮补充规则。 */
const functionHighlighter = tagHighlighter([
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    class: 'tok-function',
  },
]);

/** 跳转到目标行时使用的临时行高亮效果。 */
const markLine = StateEffect.define<number>();

/** Diff 对比视图的行级差异高亮载荷。 */
interface DiffHighlightSpec {
  readonly lines: ReadonlySet<number>;
  readonly className: string;
}

/** 更新 Diff 差异行装饰的效果。 */
const setDiffHighlight = StateEffect.define<DiffHighlightSpec>();

/** 维护 Diff 差异行高亮装饰的状态字段。 */
const diffMark = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(setDiffHighlight)) {
        const { lines, className } = effect.value;
        if (lines.size === 0) {
          next = Decoration.none;
        } else {
          const total = transaction.state.doc.lines;
          const sorted = [...lines].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
          next = Decoration.set(
            sorted.map((n) =>
              Decoration.line({ class: className }).range(transaction.state.doc.line(n).from),
            ),
          );
        }
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** 行定位闪烁时长，与宿主预览保持一致。 */
const MARK_FADE_MS = 2000;

/** 更新左侧差异行右侧边缘 `→` 替换按钮集合的效果。 */
const setDiffApplyLinesEffect = StateEffect.define<ReadonlySet<number>>();

/** Diff 左侧单行右边缘向右替换箭头控件（紧贴分栏中缝，参考 VS Code Compare 视图）。 */
class DiffApplyArrowWidget extends WidgetType {
  private readonly lineNumber: number;
  private readonly label: string;
  private readonly onApply: (lineNumber: number) => void;

  constructor(lineNumber: number, label: string, onApply: (lineNumber: number) => void) {
    super();
    this.lineNumber = lineNumber;
    this.label = label;
    this.onApply = onApply;
  }

  override eq(other: WidgetType): boolean {
    return other instanceof DiffApplyArrowWidget && other.lineNumber === this.lineNumber;
  }

  override toDOM(): HTMLElement {
    const wrap = document.createElement('span');
    wrap.className = 'dsh-sft-diff-arrow-wrap';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dsh-sft-diff-arrow';
    btn.textContent = '→';
    btn.title = this.label;
    btn.setAttribute('aria-label', this.label);
    btn.setAttribute('data-dsh-sft-diff-apply-line', String(this.lineNumber));
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.onApply(this.lineNumber);
    });
    wrap.appendChild(btn);
    return wrap;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/** 构造挂在每个差异行行尾的右边缘 `→` 箭头装饰扩展。 */
function createDiffApplyWidgetExtension(
  label: string,
  onApply: (lineNumber: number) => void,
): Extension {
  return StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(marks, transaction) {
      let next = marks.map(transaction.changes);
      for (const effect of transaction.effects) {
        if (effect.is(setDiffApplyLinesEffect)) {
          const lines = effect.value;
          if (lines.size === 0) {
            next = Decoration.none;
          } else {
            const total = transaction.state.doc.lines;
            const sorted = [...lines].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
            next = Decoration.set(
              sorted.map((n) =>
                Decoration.widget({
                  widget: new DiffApplyArrowWidget(n, label, onApply),
                  side: 1,
                }).range(transaction.state.doc.line(n).to),
              ),
            );
          }
        }
      }
      return next;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}

/** 维护当前行定位装饰的状态字段。 */
const lineMark = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(markLine)) {
        next =
          effect.value < 0
            ? Decoration.none
            : Decoration.set([
                Decoration.line({
                  attributes: {
                    'data-textpreview-mark': String(
                      transaction.state.doc.lineAt(effect.value).number,
                    ),
                  },
                }).range(effect.value),
              ]);
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** 根据路径后缀返回语言名称与对应 CodeMirror 扩展。 */
export function resolveEditorLanguage(filePath: string): {
  readonly label: string;
  readonly extension: Extension;
} {
  const normalized = filePath.replaceAll('\\', '/').toLowerCase();
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1) : '';
  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      return { label: 'typescript', extension: javascript({ typescript: true }) };
    case 'tsx':
      return { label: 'tsx', extension: javascript({ typescript: true, jsx: true }) };
    case 'js':
    case 'mjs':
    case 'cjs':
      return { label: 'javascript', extension: javascript() };
    case 'jsx':
      return { label: 'jsx', extension: javascript({ jsx: true }) };
    case 'json':
    case 'jsonc':
    case 'jsonl':
      return { label: 'json', extension: json() };
    case 'md':
    case 'markdown':
    case 'mdx':
      return { label: 'markdown', extension: markdown() };
    case 'yaml':
    case 'yml':
      return { label: 'yaml', extension: yaml() };
    case 'html':
    case 'htm':
    case 'xhtml':
      return { label: 'html', extension: html() };
    case 'css':
    case 'scss':
    case 'less':
      return { label: ext, extension: css() };
    case 'py':
    case 'pyw':
    case 'pyi':
      return { label: 'python', extension: python() };
    case 'xml':
    case 'svg':
    case 'xsd':
    case 'xsl':
    case 'plist':
      return { label: ext, extension: xml() };
    case 'sql':
      return { label: 'sql', extension: sql() };
    default:
      return { label: ext || 'text', extension: [] };
  }
}

/** 创建可编辑代码引擎时的配置参数。 */
export interface EditableCodeEditorOptions {
  readonly text: string;
  readonly path: string;
  readonly wrap: boolean;
  readonly readOnly: boolean;
  readonly phrases: Record<string, string>;
  readonly onChange: (value: string) => void;
  readonly onSave: () => void;
  /** 仅 Diff 左侧只读面板传入：在差异行旁渲染 VS Code 风格向右替换箭头（`→`）。 */
  readonly onApplyDiffLine?: (lineNumber: number) => void;
  readonly applyDiffLineLabel?: string;
}

/** 封装单个 CodeMirror 6 可编辑实例，负责文档同步、折行、只读切换、查找面板与滚动定位。 */
export class EditableCodeEditor {
  readonly view: EditorView;
  private readonly wrapping = new Compartment();
  private readonly editable = new Compartment();
  private readonly locale = new Compartment();
  private readonly language = new Compartment();
  private markTimer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  /**
   * 挂载可编辑 CodeMirror 实例到容器节点。
   * @param parent - 宿主挂载容器。
   * @param options - 初始文档、语言、折行、只读与事件回调。
   */
  constructor(parent: HTMLElement, options: EditableCodeEditorOptions) {
    const lang = resolveEditorLanguage(options.path);
    const diffApplyExt: Extension =
      options.onApplyDiffLine !== undefined
        ? createDiffApplyWidgetExtension(
            options.applyDiffLineLabel ?? 'Apply line to right',
            options.onApplyDiffLine,
          )
        : [];

    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: options.text,
        extensions: [
          lineNumbers(),
          diffApplyExt,
          drawSelection(),
          history(),
          indentOnInput(),
          bracketMatching(),
          lineMark,
          diffMark,
          syntaxHighlighting(classHighlighter),
          syntaxHighlighting(functionHighlighter),
          search({ top: true }),
          keymap.of([
            {
              key: 'Mod-s',
              preventDefault: true,
              run: () => {
                options.onSave();
                return true;
              },
            },
            indentWithTab,
            ...searchKeymap,
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          this.wrapping.of(options.wrap ? EditorView.lineWrapping : []),
          this.editable.of(this.editableExtensions(options.readOnly)),
          this.locale.of(EditorState.phrases.of(options.phrases)),
          this.language.of(lang.extension),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            if (update.transactions.every((tr) => tr.annotation(externalSync) === true)) return;
            options.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
  }

  /** 生成只读或可编辑扩展组合。 */
  private editableExtensions(readOnly: boolean): Extension {
    return readOnly
      ? [EditorState.readOnly.of(true), EditorView.editable.of(false)]
      : [EditorState.readOnly.of(false), EditorView.editable.of(true)];
  }

  /** 读取当前完整文本。 */
  getValue(): string {
    return this.view.state.doc.toString();
  }

  /** 用磁盘内容替换编辑器文档，不触发用户编辑脏标记。 */
  setDoc(text: string): void {
    if (this.destroyed) return;
    const current = this.view.state.doc.toString();
    if (current === text) return;
    this.view.dispatch({
      changes: { from: 0, to: current.length, insert: text },
      annotations: externalSync.of(true),
    });
  }

  /** 以普通用户编辑事务替换文档（进入撤销栈支持 Ctrl/Cmd+Z，并触发 onChange）。 */
  replaceDocAsUserEdit(text: string): void {
    if (this.destroyed) return;
    const current = this.view.state.doc.toString();
    if (current === text) return;
    this.view.dispatch({
      changes: { from: 0, to: current.length, insert: text },
    });
  }

  /** 同步折行、只读状态与本地化查找短语。 */
  configure(options: {
    readonly wrap: boolean;
    readonly readOnly: boolean;
    readonly phrases: Record<string, string>;
  }): void {
    if (this.destroyed) return;
    const reopenSearch = searchPanelOpen(this.view.state);
    this.view.dispatch({
      effects: [
        this.wrapping.reconfigure(options.wrap ? EditorView.lineWrapping : []),
        this.editable.reconfigure(this.editableExtensions(options.readOnly)),
        this.locale.reconfigure(EditorState.phrases.of(options.phrases)),
      ],
    });
    if (reopenSearch) {
      closeSearchPanel(this.view);
      openSearchPanel(this.view);
    }
  }

  /** 打开宿主代码视图一致的顶部文件内查找面板。 */
  openSearch(): void {
    if (this.destroyed) return;
    openSearchPanel(this.view);
  }

  /** 滚动并临时高亮指定的 1-based 行号。 */
  revealLine(line: number): void {
    if (this.destroyed) return;
    const count = this.view.state.doc.lines;
    const target = Math.max(1, Math.min(count, Math.trunc(line)));
    const from = this.view.state.doc.line(target).from;
    this.view.dispatch({
      effects: [markLine.of(from), EditorView.scrollIntoView(from, { y: 'center' })],
    });
    if (this.markTimer !== undefined) clearTimeout(this.markTimer);
    this.markTimer = setTimeout(() => {
      if (!this.destroyed) this.view.dispatch({ effects: markLine.of(-1) });
    }, MARK_FADE_MS);
  }

  /** 更新 Diff 视图中的差异行高亮集合。 */
  setDiffLines(lines: ReadonlySet<number>, className: string): void {
    if (this.destroyed) return;
    this.view.dispatch({ effects: setDiffHighlight.of({ lines, className }) });
  }

  /** 更新 Diff 左侧可向右替换的差异行号集合（渲染 `→` 按钮）。 */
  setDiffApplyLines(lines: ReadonlySet<number>): void {
    if (this.destroyed) return;
    this.view.dispatch({ effects: setDiffApplyLinesEffect.of(lines) });
  }

  /** 恢复保存的垂直滚动位置。 */
  restoreScroll(top: number): void {
    if (this.destroyed) return;
    this.view.scrollDOM.scrollTop = Math.max(0, top);
  }

  /** 销毁编辑器与内部计时器。 */
  destroy(): void {
    this.destroyed = true;
    if (this.markTimer !== undefined) {
      clearTimeout(this.markTimer);
      this.markTimer = undefined;
    }
    this.view.destroy();
  }
}
