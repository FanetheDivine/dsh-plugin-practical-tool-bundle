/**
 * 宿主本机操作系统剪贴板文件路径列表读取器：零第三方原生依赖，
 * 按宿主平台调用系统内置命令读取剪贴板中的本机文件与文件夹路径。
 */
import { execFile as nodeExecFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

/** 默认子进程超时时间（毫秒）。 */
const CLIPBOARD_TIMEOUT_MS = 3000;

/** 默认子进程最大输出缓冲（1 MiB）。 */
const CLIPBOARD_MAX_BUFFER = 1024 * 1024;

/** Windows PowerShell 读取剪贴板文件列表的 UTF-8 JSON 命令。 */
const WIN32_POWERSHELL_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
  'Add-Type -AssemblyName System.Windows.Forms',
  '$list = [System.Windows.Forms.Clipboard]::GetFileDropList()',
  "if ($null -eq $list -or $list.Count -eq 0) { '[]' } else { ConvertTo-Json -Compress -InputObject @($list) }",
].join('; ');

/** macOS JXA 读取剪贴板本地文件 URL 列表的 JSON 命令。 */
const DARWIN_JXA_SCRIPT = [
  'ObjC.import("AppKit");',
  'const pb = $.NSPasteboard.generalPasteboard;',
  'const urls = pb.readObjectsForClassesOptions($([$.NSURL]), $({ NSPasteboardURLReadingFileURLsOnlyKey: true }));',
  'const out = [];',
  'if (urls) { for (let i = 0; i < urls.count; i++) { const p = ObjC.unwrap(urls.objectAtIndex(i).path); if (p) out.push(p); } }',
  'JSON.stringify(out);',
].join(' ');

const execFileAsync = promisify(nodeExecFile);

/** 可注入的命令执行器签名，便于单元测试模拟各平台输出。 */
export type ClipboardExecFile = (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number; windowsHide?: boolean },
) => Promise<{ stdout: string }>;

/** 系统剪贴板读取结果。 */
export interface OsClipboardReadResult {
  readonly paths: readonly string[];
  readonly supported: boolean;
}

/** 剪贴板读取器可选依赖。 */
export interface OsClipboardDeps {
  readonly platform?: NodeJS.Platform;
  readonly execFile?: ClipboardExecFile;
  readonly timeoutMs?: number;
}

/** 解析命令行输出的 JSON 字符串数组。 */
function parseJsonStringArray(stdout: string): string[] {
  const trimmed = stdout.trim();
  if (trimmed === '') return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'string') return parsed.trim() === '' ? [] : [parsed];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
  } catch {
    return [];
  }
}

/** 解析 Linux `text/uri-list` 输出为本机文件路径数组。 */
export function parseUriListToPaths(stdout: string): string[] {
  const out: string[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    if (line.startsWith('file://')) {
      try {
        out.push(fileURLToPath(line));
      } catch {
        try {
          const parsed = new URL(line);
          if (parsed.protocol === 'file:' && parsed.pathname !== '') {
            out.push(decodeURIComponent(parsed.pathname));
          }
        } catch {
          // 忽略非法 file URI
        }
      }
    }
  }
  return out;
}

/** 默认子进程执行封装。 */
async function defaultExecFile(
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number; windowsHide?: boolean },
): Promise<{ stdout: string }> {
  const res = await execFileAsync(file, [...args], {
    encoding: 'utf8',
    timeout: options.timeout,
    maxBuffer: options.maxBuffer,
    windowsHide: options.windowsHide ?? true,
  });
  return { stdout: String(res.stdout ?? '') };
}

/**
 * 读取当前宿主操作系统剪贴板中的文件与文件夹路径列表。
 * @param deps - 可选平台与命令执行器注入（默认使用当前系统环境）。
 * @returns 读取到的本地路径列表及平台支持标志。
 */
export async function readOsClipboardPaths(
  deps: OsClipboardDeps = {},
): Promise<OsClipboardReadResult> {
  const platform = deps.platform ?? process.platform;
  const run = deps.execFile ?? defaultExecFile;
  const opts = {
    timeout: deps.timeoutMs ?? CLIPBOARD_TIMEOUT_MS,
    maxBuffer: CLIPBOARD_MAX_BUFFER,
    windowsHide: true,
  };

  if (platform === 'win32') {
    try {
      const { stdout } = await run(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-STA', '-Command', WIN32_POWERSHELL_SCRIPT],
        opts,
      );
      return { paths: parseJsonStringArray(stdout), supported: true };
    } catch {
      return { paths: [], supported: true };
    }
  }

  if (platform === 'darwin') {
    try {
      const { stdout } = await run(
        'osascript',
        ['-l', 'JavaScript', '-e', DARWIN_JXA_SCRIPT],
        opts,
      );
      return { paths: parseJsonStringArray(stdout), supported: true };
    } catch {
      return { paths: [], supported: true };
    }
  }

  if (platform === 'linux') {
    const candidates: ReadonlyArray<readonly [string, readonly string[]]> = [
      ['wl-paste', ['--no-newline', '--type', 'text/uri-list']],
      ['xclip', ['-o', '-selection', 'clipboard', '-t', 'text/uri-list']],
    ];
    let anyAvailable = false;
    for (const [cmd, args] of candidates) {
      try {
        const { stdout } = await run(cmd, args, opts);
        anyAvailable = true;
        const paths = parseUriListToPaths(stdout);
        if (paths.length > 0) return { paths, supported: true };
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? (err as { code?: unknown }).code
            : undefined;
        if (code !== 'ENOENT') anyAvailable = true;
      }
    }
    return { paths: [], supported: anyAvailable };
  }

  return { paths: [], supported: false };
}
