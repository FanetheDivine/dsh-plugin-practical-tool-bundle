/**
 * 后台任务等待规则的英文原文与定位常量。
 * 本行的替换文本、段名与工具名判据都从这里导出，测试逐字比对。
 */

/** 等待规则，替换宿主 `tool:jobs` 段的文本。 */
export const JOB_WAIT_RULE = `## Background jobs

- When the next step depends on a slow command, start it with \`run_in_background: true\` and end the turn. Put no narration between the start and the turn end.
- Wait for the in-session completion notice. A \`sleep\` or a repeated \`job_output\`/\`job_list\` read costs a step and returns nothing new.
- Read the result with \`job_output\` after its notice, then continue the task.
- While a job runs, keep working on steps that do not depend on its result.
- Before the final answer, collect every still-relevant job with \`job_output\`; \`job_kill\` jobs that stopped mattering.`;

/** 宿主自带的段名，替换按该名称定位并保留原名。 */
export const HOST_SECTION_NAME = 'tool:jobs';

/** 三个后台任务工具：任一可见即视为该会话可用后台任务。 */
export const JOB_TOOL_NAMES = ['job_output', 'job_list', 'job_kill'] as const;
