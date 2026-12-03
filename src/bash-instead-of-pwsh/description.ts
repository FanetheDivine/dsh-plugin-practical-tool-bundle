/**
 * 替换后 `bash` 工具的顶层描述与报错提示装饰：
 * 1. 描述写明命令运行在 Windows 本机 Git Bash（MSYS2）、不能通过独立 argv 传参及 MSYS 路径解析/转换注意事项。
 * 2. 前景命令出现非零退出码、超时、信号终止或非中止基础设施错误时，附加一句提醒模型排查 Git Bash 因素的提示，
 *    同时保持末尾 `[exit code: N]` / `[killed by signal: X]` 标记位置不变，兼容宿主终端卡片解析。
 */

/** 标记工具定义已被本模块包装，防止 `tools/change` 触发重复包装。 */
const DECORATED_MARKER = Symbol('dsh-gitbash-decorated');

/** 宿主 `parseExitStatus` 识别的尾部退出状态标记正则。 */
const TRAILING_EXIT_MARKER = /\n(?:\[exit code: \d+\]|\[killed by signal: [^\]\n]+\])$/;

/** 模型可见的 `bash` 顶层描述（英文，与宿主工具描述风格一致）。 */
export const BASH_DESCRIPTION =
  'Execute a bash command (`bash -c`) in local Windows Git Bash (MSYS2) and return its stdout/stderr. ' +
  'Each call runs in a fresh Git Bash process; pass `workdir` instead of using `cd`. ' +
  'Arguments cannot be passed via separate argv; the entire command string is parsed by Git Bash (`bash -c`), so quote and escape carefully. ' +
  'Watch out for Git Bash / MSYS2 path parsing and automatic path conversion: `workdir` takes a native Windows path (`C:\\...`), while inside commands POSIX paths (`/c/...`) and leading-slash flags (such as `/c` or `/api/v1`) may be rewritten into Windows or Git install paths; quote paths containing spaces, and prefix `MSYS_NO_PATHCONV=1` or use double slashes (`//`) when passing literal `/` flags to Windows native executables. ' +
  'Managed `$DSH_*` variables expose current harness environment facts. ' +
  'Long output is truncated to its tail; the full output is saved to a file whose path is reported when available. ' +
  'Provide `description` before `command` in the arguments.';

/** 失败结果与报错消息末尾附加的 Git Bash 排查提示句。 */
export const GIT_BASH_ERROR_HINT =
  "[Note: This command ran in Windows Git Bash (MSYS2). Check whether the error is caused by Git Bash path conversion (e.g. leading '/' rewritten), shell quoting/argv parsing, or Windows/POSIX path differences.]";

/** 前景 `bash` 工具结果值中本模块关心的最小字段。 */
export interface ForegroundBashValueLike {
  readonly kind?: unknown;
  readonly exitCode?: number | null;
  readonly signal?: string | null;
  readonly timedOut?: boolean;
  readonly aborted?: boolean;
}

/** `output.render` 返回的单块内容结构。 */
export interface RenderedBlockLike {
  readonly type?: unknown;
  readonly text?: unknown;
  readonly [key: string]: unknown;
}

/** 可被本模块装饰的 `bash` 工具定义最小结构。 */
export interface BashToolDefinitionLike {
  description?: unknown;
  output?: {
    render?: (args: unknown, value: unknown) => RenderedBlockLike[];
    [key: string]: unknown;
  };
  execute?: (args: unknown, exec?: { readonly signal?: AbortSignal }) => Promise<unknown>;
  [DECORATED_MARKER]?: boolean;
}

/** 判断一条前景 `bash` 执行结果是否需要附带 Git Bash 排查提示。 */
export function shouldAttachGitBashHint(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as ForegroundBashValueLike;
  if (v.kind !== 'foreground') return false;
  if (v.aborted === true) return false;
  if (v.timedOut === true) return true;
  if (v.signal !== null && v.signal !== undefined) return true;
  return typeof v.exitCode === 'number' && v.exitCode !== 0;
}

/**
 * 把 Git Bash 排查提示插入到渲染文本中。
 * 若末尾存在宿主 `[exit code: N]` 或 `[killed by signal: X]` 标记，则插入该标记之前，
 * 保证宿主 `parseExitStatus` 与终端卡片继续准确解析退出状态。
 * @param text - 宿主渲染出的原始文本。
 * @returns 带提示的文本（已含该提示时原样返回）。
 */
export function appendGitBashHint(text: string): string {
  if (text.includes(GIT_BASH_ERROR_HINT)) return text;
  const match = TRAILING_EXIT_MARKER.exec(text);
  if (match !== null) {
    const body = text.slice(0, match.index);
    const marker = text.slice(match.index);
    const separator = body.length === 0 || body.endsWith('\n') ? '' : '\n';
    return `${body}${separator}${GIT_BASH_ERROR_HINT}${marker}`;
  }
  const separator = text.length === 0 || text.endsWith('\n') ? '' : '\n';
  return `${text}${separator}${GIT_BASH_ERROR_HINT}`;
}

/** 判断异常是否属于用户/调用方主动中止（此类不附加 Git Bash 提示）。 */
function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted === true) return true;
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { readonly code?: unknown; readonly name?: unknown };
  return record.code === 'TOOL_ABORTED' || record.name === 'AbortError';
}

/**
 * 为非中止基础设施错误的消息追加 Git Bash 排查提示，同时保留原错误对象类型、code 与堆栈。
 * @param error - `execute` 抛出的错误。
 * @param signal - 当前工具调用的中止信号。
 * @returns 修饰后的错误对象（中止类错误原样返回）。
 */
export function decorateErrorWithGitBashHint(error: unknown, signal?: AbortSignal): unknown {
  if (isAbortError(error, signal)) return error;
  if (error instanceof Error) {
    if (!error.message.includes(GIT_BASH_ERROR_HINT)) {
      error.message = `${error.message}\n${GIT_BASH_ERROR_HINT}`;
    }
    return error;
  }
  if (typeof error === 'string') {
    return error.includes(GIT_BASH_ERROR_HINT) ? error : `${error}\n${GIT_BASH_ERROR_HINT}`;
  }
  return error;
}

/**
 * 原地装饰会话内由 `dsh-tool-bash` 注册的 `bash` 工具定义：
 * 替换顶层 `description`，并在失败渲染与非中止报错时附加 Git Bash 排查提示。
 * 幂等：同一个定义对象重复调用不会叠加包装。
 * @param definition - 会话里的 `bash` 工具定义。
 */
export function decorateBashTool(definition: BashToolDefinitionLike | undefined): void {
  if (definition === undefined || typeof definition !== 'object' || definition === null) return;
  if (typeof definition.description === 'string') {
    definition.description = BASH_DESCRIPTION;
  }
  if (definition[DECORATED_MARKER] === true) return;
  definition[DECORATED_MARKER] = true;

  if (definition.output !== undefined && typeof definition.output.render === 'function') {
    const originalRender = definition.output.render;
    definition.output.render = (args: unknown, value: unknown): RenderedBlockLike[] => {
      const blocks = originalRender(args, value);
      if (!shouldAttachGitBashHint(value) || !Array.isArray(blocks) || blocks.length === 0) {
        return blocks;
      }
      const next = [...blocks];
      for (let i = next.length - 1; i >= 0; i -= 1) {
        const block = next[i];
        if (block?.type === 'text' && typeof block.text === 'string') {
          next[i] = { ...block, text: appendGitBashHint(block.text) };
          break;
        }
      }
      return next;
    };
  }

  if (typeof definition.execute === 'function') {
    const originalExecute = definition.execute;
    definition.execute = async (args: unknown, exec?: { readonly signal?: AbortSignal }) => {
      try {
        return await originalExecute(args, exec);
      } catch (error) {
        throw decorateErrorWithGitBashHint(error, exec?.signal);
      }
    };
  }
}
