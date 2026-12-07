/**
 * Codex 行为子行：在预设作用域里注册五段通用行为约束系统提示词。
 * 段序 100–140 位于 persona 之后、plan 政策与工具规则之前。
 */

import type { Context } from '../types.ts';
import {
  ACTIONS_AND_RISK,
  COMMUNICATION,
  EXECUTION_AND_DECISIONS,
  SCOPE_AND_CHANGES,
  VERIFICATION_AND_HONESTY,
} from './prompts.ts';

/** 插件名，与 cordis.patch.yml 中预设子行的 id 一致。 */
export const name = 'codex-behavior';

/** 只依赖系统提示词组装。 */
export const inject = ['systemPrompt'];

/** 一段提示词注册。 */
interface PromptSection {
  readonly name: string;
  readonly order: number;
  readonly text: string;
}

/** 五段通用行为约束提示词及其段序。 */
export const SECTIONS: readonly PromptSection[] = [
  { name: 'codex:scope-changes', order: 100, text: SCOPE_AND_CHANGES },
  { name: 'codex:actions-risk', order: 110, text: ACTIONS_AND_RISK },
  { name: 'codex:execution-decisions', order: 120, text: EXECUTION_AND_DECISIONS },
  { name: 'codex:verification-honesty', order: 130, text: VERIFICATION_AND_HONESTY },
  { name: 'codex:communication', order: 140, text: COMMUNICATION },
];

/** 本行用到的宿主上下文。 */
interface HostContext extends Context {
  readonly systemPrompt: {
    section(spec: PromptSection): () => void;
  };
}

/**
 * 插件启用时注册五段提示词，卸载时随 fiber 释放。
 * @param ctx - 预设作用域内的宿主上下文。
 */
export function apply(ctx: Context): void {
  const host = ctx as HostContext;
  for (const section of SECTIONS) {
    ctx.effect(() => host.systemPrompt.section(section), `codex-behavior.${section.name}`);
  }
}
