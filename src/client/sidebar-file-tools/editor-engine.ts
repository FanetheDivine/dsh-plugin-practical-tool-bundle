/**
 * CodeMirror 6 可编辑代码引擎：提供行号、常见语言高亮、折行、行定位、
 * 手动保存与切换注释快捷键，并保持宿主「代码」视图一致的文件内查找面板。
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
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
  EditorSelection,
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
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';
import { classHighlighter, tagHighlighter, tags } from '@lezer/highlight';
import { COMMENT_KEY_BINDINGS, commentLanguageData, toggleComment } from './comment-toggle.ts';
import { registerEditorCommentToggle } from './editor-shortcut-bridge.ts';
import { loadLanguageExtension } from './language-loader.ts';
import { resolveLanguageLabel } from './language-meta.ts';
import { clampLineNumber } from './line-navigation.ts';

/** 内部外部同步事务标记，避免程序重置文档被识别为用户编辑。 */
const externalSync = Annotation.define<boolean>();

/** 补充 classHighlighter 未映射的函数名、标签名与属性名高亮规则。 */
const syntaxTokenHighlighter = tagHighlighter([
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    class: 'tok-function',
  },
  {
    tag: tags.tagName,
    class: 'tok-tagName',
  },
  {
    tag: tags.attributeName,
    class: 'tok-attributeName',
  },
]);

/** 跳转到目标行时使用的临时行高亮载荷，phase 交替切换以重启同行淡出动画。 */
interface LineMarkPayload {
  readonly pos: number;
  readonly phase: 'a' | 'b';
}

/** 跳转到目标行时使用的临时行高亮效果。 */
const markLine = StateEffect.define<LineMarkPayload | null>();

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

/** 更新左侧 Diff 独立列 `→` 替换按钮行号集合的效果。 */
const setDiffApplyLinesEffect = StateEffect.define<ReadonlySet<number>>();

/** 维护左侧 Diff 独立列可向右替换的 1-based 差异行号集合。 */
const diffApplyLinesField = StateField.define<ReadonlySet<number>>({
  create: () => new Set(),
  update(lines, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setDiffApplyLinesEffect)) return effect.value;
    }
    return lines;
  },
});

/**
 * 构造挂载在 `.cm-scroller` 右侧（`.cm-content` 之外）的独立 `→` 操作列插件：
 * 不占用红色差异行背景，按钮与对应差异行精确垂直对齐并随滚动原生同步，字号继承编辑器正文。
 */
function createDiffApplyColumnExtension(
  label: string,
  onApply: (lineNumber: number) => void,
): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      private readonly view: EditorView;
      private readonly col: HTMLDivElement;
      private readonly resizeObserver: ResizeObserver | undefined;
      private scheduled = false;

      constructor(view: EditorView) {
        this.view = view;
        this.col = document.createElement('div');
        this.col.className = 'dsh-sft-diff-arrow-col';
        this.col.setAttribute('data-dsh-sft-diff-arrow-col', 'true');
        view.scrollDOM.appendChild(this.col);
        if (typeof ResizeObserver !== 'undefined') {
          this.resizeObserver = new ResizeObserver(() => this.scheduleSync());
          this.resizeObserver.observe(view.contentDOM);
        }
        this.scheduleSync();
      }

      update(update: ViewUpdate): void {
        const linesChanged = update.transactions.some((tr) =>
          tr.effects.some((ef) => ef.is(setDiffApplyLinesEffect)),
        );
        if (linesChanged || update.docChanged || update.viewportChanged || update.geometryChanged) {
          this.scheduleSync();
        }
      }

      private scheduleSync(): void {
        if (this.scheduled) return;
        this.scheduled = true;
        this.view.requestMeasure({
          read: (view) => {
            const activeLines = view.state.field(diffApplyLinesField);
            const total = view.state.doc.lines;
            const colRect = this.col.getBoundingClientRect();
            const topBase = view.documentTop - colRect.top;
            const contentHeight = view.contentDOM.offsetHeight;
            const entries: Array<{
              readonly line: number;
              readonly top: number;
              readonly height: number;
            }> = [];
            if (activeLines.size > 0 && total > 0) {
              const sorted = [...activeLines]
                .filter((n) => n >= 1 && n <= total)
                .sort((a, b) => a - b);
              for (const n of sorted) {
                const block = view.lineBlockAt(view.state.doc.line(n).from);
                entries.push({
                  line: n,
                  top: topBase + block.top,
                  height: block.height,
                });
              }
            }
            return { contentHeight, entries };
          },
          write: ({ contentHeight, entries }) => {
            this.scheduled = false;
            this.col.style.minHeight = `${Math.max(contentHeight, 1)}px`;
            this.col.replaceChildren();
            for (const entry of entries) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'dsh-sft-diff-arrow';
              btn.textContent = '→';
              btn.title = label;
              btn.setAttribute('aria-label', label);
              btn.setAttribute('data-dsh-sft-diff-apply-line', String(entry.line));
              btn.style.top = `${entry.top}px`;
              btn.style.height = `${entry.height}px`;
              btn.addEventListener('mousedown', (event) => {
                event.preventDefault();
                event.stopPropagation();
              });
              btn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                onApply(entry.line);
              });
              this.col.appendChild(btn);
            }
          },
        });
      }

      destroy(): void {
        this.resizeObserver?.disconnect();
        this.col.remove();
      }
    },
  );
  return [diffApplyLinesField, plugin];
}

/** 维护当前行定位装饰的状态字段。 */
const lineMark = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(markLine)) {
        next =
          effect.value === null
            ? Decoration.none
            : Decoration.set([
                Decoration.line({
                  attributes: {
                    'data-textpreview-mark': String(
                      transaction.state.doc.lineAt(effect.value.pos).number,
                    ),
                    'data-dsh-sft-mark-phase': effect.value.phase,
                  },
                }).range(effect.value.pos),
              ]);
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** 导出供语法树测试使用的补充高亮器列表。 */
export const EDITOR_HIGHLIGHTERS = [classHighlighter, syntaxTokenHighlighter] as const;

/** 根据路径后缀异步加载语言名称与对应 CodeMirror 扩展（供异步测试与调用方使用）。 */
export { loadLanguageExtension as resolveEditorLanguage, resolveLanguageLabel };

/** 编辑器非空选区快照（1-based 行列坐标与原文）。 */
export interface CodeEditorSelection {
  readonly startLine: number;
  readonly startCol: number;
  readonly endLine: number;
  readonly endCol: number;
  readonly text: string;
  readonly from: number;
  readonly to: number;
}

/** 选区视口矩形边界。 */
export interface ViewportRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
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
  /** 编辑器主选区变化时回调（折叠为空时传入 null）。 */
  readonly onSelectionChange?: (selection: CodeEditorSelection | null) => void;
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
  private readonly commentLang = new Compartment();
  private currentPath: string;
  private languageEpoch = 0;
  private languageReadyPromise: Promise<void> = Promise.resolve();
  private markTimer: ReturnType<typeof setTimeout> | undefined;
  private markPhase: 'a' | 'b' = 'b';
  private unregisterShortcutToggle: (() => void) | undefined;
  private destroyed = false;

  /**
   * 立即以纯文本模式挂载可编辑 CodeMirror 实例，随后异步按需热注入语言扩展。
   * @param parent - 宿主挂载容器。
   * @param options - 初始文档、路径、折行、只读与事件回调。
   */
  constructor(parent: HTMLElement, options: EditableCodeEditorOptions) {
    this.currentPath = options.path;
    const diffApplyExt: Extension =
      options.onApplyDiffLine !== undefined
        ? createDiffApplyColumnExtension(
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
          EditorState.allowMultipleSelections.of(true),
          diffApplyExt,
          drawSelection(),
          history(),
          indentOnInput(),
          bracketMatching(),
          lineMark,
          diffMark,
          syntaxHighlighting(classHighlighter),
          syntaxHighlighting(syntaxTokenHighlighter),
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
            ...COMMENT_KEY_BINDINGS,
            indentWithTab,
            ...searchKeymap,
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          this.wrapping.of(options.wrap ? EditorView.lineWrapping : []),
          this.editable.of(this.editableExtensions(options.readOnly)),
          this.locale.of(EditorState.phrases.of(options.phrases)),
          this.language.of([]),
          this.commentLang.of(commentLanguageData(options.path)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              if (!update.transactions.every((tr) => tr.annotation(externalSync) === true)) {
                options.onChange(update.state.doc.toString());
              }
            }
            if (
              options.onSelectionChange !== undefined &&
              (update.selectionSet || update.docChanged || update.focusChanged)
            ) {
              const range = update.state.selection.main;
              if (range.empty) {
                options.onSelectionChange(null);
              } else {
                const startLine = update.state.doc.lineAt(range.from);
                const endLine = update.state.doc.lineAt(range.to);
                options.onSelectionChange({
                  startLine: startLine.number,
                  startCol: range.from - startLine.from + 1,
                  endLine: endLine.number,
                  endCol: range.to - endLine.from + 1,
                  text: update.state.doc.sliceString(range.from, range.to),
                  from: range.from,
                  to: range.to,
                });
              }
            }
          }),
        ],
      }),
    });

    this.unregisterShortcutToggle = registerEditorCommentToggle(this.view.contentDOM, () =>
      toggleComment(this.view),
    );
    this.languageReadyPromise = this.loadAndApplyLanguage(options.path);
  }

  /** 按需拉取目标文件语言扩展并在代次有效且未销毁时热注入。 */
  private loadAndApplyLanguage(filePath: string): Promise<void> {
    const epoch = ++this.languageEpoch;
    return loadLanguageExtension(filePath).then(
      ({ extension }) => {
        if (this.destroyed || epoch !== this.languageEpoch) return;
        this.view.dispatch({
          effects: this.language.reconfigure(extension),
        });
      },
      () => {
        // 语言包加载失败时保持纯文本降级态（[]），编辑、保存、查找与行定位不受影响
      },
    );
  }

  /** 等待当前代次的按需语言扩展加载与注入完成（失败时也已安全降级解决）。 */
  whenLanguageReady(): Promise<void> {
    return this.languageReadyPromise;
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

  /** 同步折行、只读状态、本地化查找短语及可选的路径切换。 */
  configure(options: {
    readonly wrap: boolean;
    readonly readOnly: boolean;
    readonly phrases: Record<string, string>;
    readonly path?: string;
  }): void {
    if (this.destroyed) return;
    const reopenSearch = searchPanelOpen(this.view.state);
    const pathChanged = options.path !== undefined && options.path !== this.currentPath;
    if (pathChanged && options.path !== undefined) {
      this.currentPath = options.path;
    }
    this.view.dispatch({
      effects: [
        this.wrapping.reconfigure(options.wrap ? EditorView.lineWrapping : []),
        this.editable.reconfigure(this.editableExtensions(options.readOnly)),
        this.locale.reconfigure(EditorState.phrases.of(options.phrases)),
        ...(pathChanged
          ? [
              this.language.reconfigure([]),
              this.commentLang.reconfigure(commentLanguageData(this.currentPath)),
            ]
          : []),
      ],
    });
    if (pathChanged) {
      this.languageReadyPromise = this.loadAndApplyLanguage(this.currentPath);
    }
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
    const target = clampLineNumber(line, this.view.state.doc.lines);
    const from = this.view.state.doc.line(target).from;
    this.markPhase = this.markPhase === 'a' ? 'b' : 'a';
    this.view.dispatch({
      effects: [
        markLine.of({ pos: from, phase: this.markPhase }),
        EditorView.scrollIntoView(from, { y: 'center' }),
      ],
    });
    if (this.markTimer !== undefined) clearTimeout(this.markTimer);
    this.markTimer = setTimeout(() => {
      if (!this.destroyed) this.view.dispatch({ effects: markLine.of(null) });
    }, MARK_FADE_MS);
  }

  /** 按 1-based 起止行列钳制到当前文档有效边界，居中滚动、选中范围并聚焦编辑器。 */
  selectLineColRange(
    startLine: number,
    startCol: number,
    endLine: number,
    endCol: number,
  ): { readonly from: number; readonly to: number } | undefined {
    if (this.destroyed) return undefined;
    const doc = this.view.state.doc;
    const clampedStartLine = Math.max(1, Math.min(doc.lines, Math.trunc(startLine)));
    const clampedEndLine = Math.max(1, Math.min(doc.lines, Math.trunc(endLine)));
    const sLine = doc.line(clampedStartLine);
    const eLine = doc.line(clampedEndLine);
    const sCol = Math.max(1, Math.min(sLine.length + 1, Math.trunc(startCol)));
    const eCol = Math.max(1, Math.min(eLine.length + 1, Math.trunc(endCol)));
    const startOffset = sLine.from + (sCol - 1);
    const endOffset = eLine.from + (eCol - 1);
    const from = Math.min(startOffset, endOffset);
    const to = Math.max(startOffset, endOffset);
    const range = EditorSelection.range(from, to);
    this.view.dispatch({
      selection: range,
      effects: EditorView.scrollIntoView(range, { y: 'center' }),
    });
    this.view.focus();
    return { from, to };
  }

  /** 读取当前主选区首个可见片段的视口矩形，用于定位浮窗。 */
  getSelectionAnchorRect(): ViewportRect | undefined {
    if (this.destroyed) return undefined;
    const range = this.view.state.selection.main;
    if (range.empty) return undefined;
    const startLine = this.view.state.doc.lineAt(range.from);
    const lineEndPos = Math.min(range.to, startLine.to);
    const startCoords = this.view.coordsAtPos(range.from);
    const endCoords = this.view.coordsAtPos(lineEndPos);
    if (startCoords !== null && endCoords !== null) {
      const left = Math.min(startCoords.left, endCoords.left);
      const right = Math.max(startCoords.right, endCoords.right, left + 1);
      const top = Math.min(startCoords.top, endCoords.top);
      const bottom = Math.max(startCoords.bottom, endCoords.bottom);
      return { left, top, right, bottom };
    }
    if (startCoords !== null) {
      return {
        left: startCoords.left,
        top: startCoords.top,
        right: Math.max(startCoords.right, startCoords.left + 1),
        bottom: startCoords.bottom,
      };
    }
    return undefined;
  }

  /** 将当前非空选区折叠至光标末尾。 */
  clearSelection(): void {
    if (this.destroyed) return;
    const head = this.view.state.selection.main.head;
    this.view.dispatch({ selection: { anchor: head, head } });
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

  /** 销毁编辑器与内部计时器，同时使在途语言热注入失效。 */
  destroy(): void {
    this.destroyed = true;
    this.languageEpoch += 1;
    if (this.markTimer !== undefined) {
      clearTimeout(this.markTimer);
      this.markTimer = undefined;
    }
    this.unregisterShortcutToggle?.();
    this.unregisterShortcutToggle = undefined;
    this.view.destroy();
  }
}
