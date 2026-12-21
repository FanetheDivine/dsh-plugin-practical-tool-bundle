/**
 * `change_workdir` 工具插件：向所有未受工具白名单限制的预设注册 `change_workdir`，
 * 按会话初始工作区根目录解析并校验子目录路径，调用宿主 `workingDirectory.set()` 持久化切换，
 * 并返回 `{ cwd, workspace }`。
 */
import { HarnessError } from '@deepseek-ai/dsh-llm';

import type { Context } from '../types.ts';
import { isRecord } from '../utils.ts';
import {
  CHANGE_WORKDIR_ERROR_CODES,
  type ChangeWorkdirFsLike,
  resolveWorkspaceTarget,
} from './path.ts';
import { installShellWorkdirSync, type ShellHostContext } from './shell-workdir.ts';

/** 插件名，与能力标识一致。 */
export const name = 'change-workdir';

/** 依赖宿主工具注册表、活跃 Agent 注册表与工作目录服务。 */
export const inject = ['tools', 'agents', 'workingDirectory'];

/** 模型可见工具名。 */
export const CHANGE_WORKDIR_TOOL_NAME = 'change_workdir';

/** 工具顶层描述。 */
export const CHANGE_WORKDIR_DESCRIPTION =
  "Change the session's current working directory to the workspace root or one of its subdirectories. " +
  'Existing shells and running processes keep their own directories.';

/** `path` 参数描述。 */
export const CHANGE_WORKDIR_PATH_DESCRIPTION =
  'Absolute path or path relative to the current working directory. ' +
  'Must resolve to the workspace root or one of its subdirectories. ' +
  'Omit to return to the workspace root.';

/** 切换到子目录时返回的消息文案。 */
export const CHANGE_WORKDIR_CHANGED_MESSAGE = 'Working directory changed';

/** 回到工作区根目录时返回的消息文案。 */
export const CHANGE_WORKDIR_RESET_MESSAGE = 'Working directory reset to workspace root';

/** 目标目录与当前目录一致时返回的消息文案。 */
export function formatUnchangedMessage(cwd: string, workspace: string): string {
  return `You are still in ${cwd}. The workspace root is ${workspace}.`;
}

/** `change_workdir` 工具参数。 */
export interface ChangeWorkdirArgs {
  readonly path?: string | undefined;
}

/** `change_workdir` 工具返回载荷。 */
export interface ChangeWorkdirResult {
  readonly message: string;
  readonly cwd: string;
  readonly workspace: string;
}

/** 会话对象的最小结构。 */
export interface WorkingDirectorySessionLike {
  readonly id?: string;
  readonly header?: {
    readonly cwd?: string;
  };
}

/** 调用 `change_workdir` 的 Agent 最小结构。 */
export interface WorkingDirectoryAgentLike {
  readonly id?: string;
  readonly session?: WorkingDirectorySessionLike;
}

/** 宿主 `workingDirectory` 服务的最小接口。 */
export interface WorkingDirectoryServiceLike {
  readonly defaultDirectory?: string;
  get(session: WorkingDirectorySessionLike): string;
  set(agent: WorkingDirectoryAgentLike, path: string, signal?: AbortSignal): Promise<string>;
}

/** 工具执行上下文最小结构。 */
export interface ChangeWorkdirExecutionLike {
  readonly agent?: WorkingDirectoryAgentLike;
  readonly signal?: AbortSignal;
}

/** 宿主工具定义结构（兼容 `@deepseek-ai/dsh-tools` 校验要求）。 */
export interface ChangeWorkdirToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  readonly output: {
    readonly schema: Record<string, unknown>;
    readonly render: (
      args: unknown,
      value: ChangeWorkdirResult,
    ) => Array<{ readonly type: 'text'; readonly text: string }>;
  };
  readonly execute: (
    args: unknown,
    exec: ChangeWorkdirExecutionLike,
  ) => Promise<ChangeWorkdirResult>;
}

/** 注册 `change_workdir` 所需的宿主工具服务最小接口。 */
interface HostToolsLike {
  register(definition: ChangeWorkdirToolDefinition): () => void;
}

/** 宿主上下文最小视图。 */
interface HostContext extends Context {
  readonly tools: HostToolsLike;
  readonly workingDirectory?: WorkingDirectoryServiceLike;
}

/** 解析调用会话的初始工作区根目录。 */
export function resolveSessionWorkspaceRoot(
  workingDirectory: WorkingDirectoryServiceLike,
  agent: WorkingDirectoryAgentLike,
): string {
  const headerCwd = agent.session?.header?.cwd;
  if (typeof headerCwd === 'string' && headerCwd.trim() !== '') {
    return headerCwd;
  }
  const defaultDir = workingDirectory.defaultDirectory;
  if (typeof defaultDir === 'string' && defaultDir.trim() !== '') {
    return defaultDir;
  }
  if (agent.session !== undefined) {
    return workingDirectory.get(agent.session);
  }
  throw new HarnessError(
    'change_workdir: workspace root is unavailable',
    CHANGE_WORKDIR_ERROR_CODES.WORKING_DIRECTORY_UNAVAILABLE,
  );
}

/**
 * 构造 `change_workdir` 工具定义。
 * @param getServices - 动态读取宿主 `workingDirectory` 与可选 `fs` 服务。
 */
export function createChangeWorkdirTool(
  getServices: () => {
    readonly workingDirectory: WorkingDirectoryServiceLike | undefined;
    readonly fs: ChangeWorkdirFsLike | undefined;
  },
): ChangeWorkdirToolDefinition {
  return {
    name: CHANGE_WORKDIR_TOOL_NAME,
    description: CHANGE_WORKDIR_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: CHANGE_WORKDIR_PATH_DESCRIPTION,
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          message: {
            type: 'string',
            description: 'Confirmation message.',
          },
          cwd: {
            type: 'string',
            description: 'Current absolute working directory.',
          },
          workspace: {
            type: 'string',
            description: 'Workspace root absolute directory.',
          },
        },
        required: ['message', 'cwd', 'workspace'],
      },
      render: (_args, value) => [{ type: 'text', text: value.message }],
    },
    async execute(rawArgs, exec) {
      const agent = exec?.agent;
      if (agent === undefined || agent.session === undefined) {
        throw new HarnessError(
          'change_workdir requires a calling agent Session',
          CHANGE_WORKDIR_ERROR_CODES.TOOL_CONTEXT_UNAVAILABLE,
        );
      }
      if (rawArgs !== undefined && !isRecord(rawArgs)) {
        throw new HarnessError(
          'change_workdir: arguments must be an object',
          CHANGE_WORKDIR_ERROR_CODES.INVALID_ARGS,
        );
      }
      const { workingDirectory, fs } = getServices();
      if (workingDirectory === undefined) {
        throw new HarnessError(
          'change_workdir: workingDirectory service is unavailable',
          CHANGE_WORKDIR_ERROR_CODES.TOOL_CONTEXT_UNAVAILABLE,
        );
      }

      const workspaceRoot = resolveSessionWorkspaceRoot(workingDirectory, agent);
      const currentDirectory = workingDirectory.get(agent.session);
      const rawPath = isRecord(rawArgs) ? rawArgs.path : undefined;
      const { targetPath, workspacePath, currentPath } = await resolveWorkspaceTarget(
        rawPath,
        workspaceRoot,
        {
          currentDirectory,
          ...(fs !== undefined ? { fs } : {}),
          ...(exec.signal !== undefined ? { signal: exec.signal } : {}),
        },
      );
      const unchanged = targetPath === currentPath;
      const cwd = await workingDirectory.set(agent, targetPath, exec.signal);
      const message = unchanged
        ? formatUnchangedMessage(cwd, workspacePath)
        : targetPath === workspacePath
          ? CHANGE_WORKDIR_RESET_MESSAGE
          : CHANGE_WORKDIR_CHANGED_MESSAGE;
      return {
        message,
        cwd,
        workspace: workspacePath,
      };
    },
  };
}

/**
 * 启用 `change_workdir` 工具并在停用时自动注销。
 * @param ctx - 宿主上下文。
 */
export function apply(ctx: Context): void {
  const host = ctx as HostContext;
  const tool = createChangeWorkdirTool(() => ({
    workingDirectory:
      typeof host.get === 'function'
        ? (host.get('workingDirectory' as never) as WorkingDirectoryServiceLike | undefined)
        : host.workingDirectory,
    fs:
      typeof host.get === 'function'
        ? (host.get('fs' as never) as ChangeWorkdirFsLike | undefined)
        : undefined,
  }));
  ctx.effect(() => host.tools.register(tool), 'change-workdir: host tool registration');
  ctx.effect(
    () => installShellWorkdirSync(host as unknown as ShellHostContext),
    'change-workdir: strip bash/pwsh workdir',
  );
}
