// 行为子行测试：五段通用行为约束 section 的名称、段序、核心规则、词数预算与卸载释放。
import { describe, expect, it } from 'vitest';

import { apply, inject, name, SECTIONS } from '../src/codex-behavior/index.ts';
import {
  ACTIONS_AND_RISK,
  COMMUNICATION,
  EXECUTION_AND_DECISIONS,
  SCOPE_AND_CHANGES,
  VERIFICATION_AND_HONESTY,
} from '../src/codex-behavior/prompts.ts';
import { makeCtx } from './helpers.ts';

/** 一次 section 注册。 */
interface SectionSpec {
  readonly name: string;
  readonly order: number;
  readonly text: string;
}

/** 在公共模拟 ctx 上补系统提示词服务。 */
function makeHost() {
  const ctx = makeCtx();
  const sections: SectionSpec[] = [];
  let disposed = 0;
  Object.assign(ctx as unknown as Record<string, unknown>, {
    systemPrompt: {
      section(spec: SectionSpec) {
        sections.push(spec);
        return () => {
          disposed += 1;
          return true;
        };
      },
    },
  });
  return { ctx, sections, disposed: () => disposed };
}

/** 按顺序汇总的五段原文常量。 */
const ALL_PROMPTS = [
  SCOPE_AND_CHANGES,
  ACTIONS_AND_RISK,
  EXECUTION_AND_DECISIONS,
  VERIFICATION_AND_HONESTY,
  COMMUNICATION,
] as const;

describe('codex-behavior', () => {
  it('插件名与依赖固定', () => {
    expect(name).toBe('codex-behavior');
    expect(inject).toEqual(['systemPrompt']);
  });

  it('注册五段，名称与段序固定', () => {
    const host = makeHost();
    apply(host.ctx);
    expect(host.sections.map((section) => section.name)).toEqual([
      'codex:scope-changes',
      'codex:actions-risk',
      'codex:execution-decisions',
      'codex:verification-honesty',
      'codex:communication',
    ]);
    expect(host.sections.map((section) => section.order)).toEqual([100, 110, 120, 130, 140]);
  });

  it('文本与常量逐字一致', () => {
    const host = makeHost();
    apply(host.ctx);
    expect(host.sections.map((section) => section.text)).toEqual([...ALL_PROMPTS]);
    expect(SECTIONS.map((section) => section.text)).toEqual([...ALL_PROMPTS]);
  });

  it('文本不含模型插值、模型名与外部产品品牌名', () => {
    for (const text of ALL_PROMPTS) {
      expect(text).not.toContain('{{');
      expect(text).not.toMatch(/mock-model|GPT-?5|DeepSeek-?V\d|claude|qoder|zcode/i);
    }
  });

  it('覆盖核心行为约束且词数控制在预算内', () => {
    expect(SCOPE_AND_CHANGES).toContain('## Scope and changes');
    expect(SCOPE_AND_CHANGES).toMatch(/do not edit until asked/i);
    expect(SCOPE_AND_CHANGES).toMatch(/security vulnerabilities/i);

    expect(ACTIONS_AND_RISK).toContain('## Actions and risk');
    expect(ACTIONS_AND_RISK).toMatch(/confirm before destructive/i);
    expect(ACTIONS_AND_RISK).toMatch(/prompt injection/i);

    expect(EXECUTION_AND_DECISIONS).toContain('## Execution and decisions');
    expect(EXECUTION_AND_DECISIONS).toMatch(/at most twice/i);
    expect(EXECUTION_AND_DECISIONS).toMatch(/hard blockers/i);
    expect(EXECUTION_AND_DECISIONS).toMatch(/subagents for exploration and parallelizable tasks/i);
    expect(EXECUTION_AND_DECISIONS).toMatch(
      /send_message.*message a subagent.*wake an idle or failed subagent/i,
    );
    expect(EXECUTION_AND_DECISIONS).not.toContain('429');

    expect(VERIFICATION_AND_HONESTY).toContain('## Verification and honesty');
    expect(VERIFICATION_AND_HONESTY).toMatch(/real command output and exit code/i);
    expect(VERIFICATION_AND_HONESTY).toMatch(/fabricate URLs/i);

    expect(COMMUNICATION).toContain('## Communication');
    expect(COMMUNICATION).toMatch(/follow-up question does not mean you were wrong/i);
    expect(COMMUNICATION).toMatch(/what changed, what was verified, and what remains open/i);

    const words = ALL_PROMPTS.join(' ').trim().split(/\s+/).length;
    expect(words).toBeGreaterThan(550);
    expect(words).toBeLessThanOrEqual(700);
  });

  it('卸载时释放全部五段注册', () => {
    const host = makeHost();
    apply(host.ctx);
    host.ctx._dispose();
    expect(host.disposed()).toBe(5);
  });
});
