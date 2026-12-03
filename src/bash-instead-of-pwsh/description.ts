/**
 * 替换后 `bash` 工具的顶层描述：说明命令由 Git Bash 执行，并给出 Windows 路径注意事项。
 * 系统提示词不再注入 shell 环境说明，环境与路径事实只在这一份描述里。
 */

/** 模型可见的 bash 工具描述（英文，与宿主工具描述风格一致）。 */
export const BASH_DESCRIPTION =
  'Execute a bash command (`bash -c`) in Git Bash and return its stdout/stderr. ' +
  'Each call runs in a fresh Git Bash process; pass `workdir` instead of using `cd`. ' +
  'The `workdir` argument takes a native Windows path (`C:\\...`); inside the command use POSIX paths (`/c/...`) and quote any path containing spaces. ' +
  'Managed `$DSH_*` variables expose current harness environment facts. ' +
  'Long output is truncated to its tail; the full output is saved to a file whose path is reported when available. ' +
  'Provide `description` before `command` in the arguments.';
