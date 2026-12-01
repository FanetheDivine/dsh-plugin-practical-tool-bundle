// 行为子行测试：两段精简 section 的名称、段序、证据闭环规则与词数上限。
import { describe, expect, it } from 'vitest';

import { apply, inject, name, SECTIONS } from '../src/codex-behavior/index.ts';
import { CONCISE_UPDATES, EVIDENCE_AND_STOP_LOSS } from '../src/codex-behavior/prompts.ts';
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

describe('codex-behavior', () => {
  it('插件名与依赖固定', () => {
    expect(name).toBe('codex-behavior');
    expect(inject).toEqual(['systemPrompt']);
  });

  it('注册两段，名称与段序固定', () => {
    const host = makeHost();
    apply(host.ctx);
    expect(host.sections.map((section) => section.name)).toEqual([
      'codex:concise-updates',
      'codex:evidence-stop-loss',
    ]);
    expect(host.sections.map((section) => section.order)).toEqual([100, 110]);
  });

  it('文本与常量逐字一致', () => {
    const host = makeHost();
    apply(host.ctx);
    expect(host.sections.map((section) => section.text)).toEqual([
      CONCISE_UPDATES,
      EVIDENCE_AND_STOP_LOSS,
    ]);
    expect(SECTIONS.map((section) => section.text)).toEqual([
      CONCISE_UPDATES,
      EVIDENCE_AND_STOP_LOSS,
    ]);
  });

  it('文本不含模型插值与模型名', () => {
    for (const text of [CONCISE_UPDATES, EVIDENCE_AND_STOP_LOSS]) {
      expect(text).not.toContain('{{');
      expect(text).not.toMatch(/mock-model|GPT-?5|DeepSeek-?V\d|claude/i);
    }
  });

  it('包含证据闭环与止损收敛规则，且词数控制在精简目标内', () => {
    expect(CONCISE_UPDATES).toContain('## Concise updates');
    expect(EVIDENCE_AND_STOP_LOSS).toContain('## Evidence and stop-loss');
    expect(EVIDENCE_AND_STOP_LOSS).toMatch(/real command output and exit code/i);
    expect(EVIDENCE_AND_STOP_LOSS).toMatch(/at most twice/i);
    const words = `${CONCISE_UPDATES} ${EVIDENCE_AND_STOP_LOSS}`.trim().split(/\s+/).length;
    expect(words).toBeLessThan(120);
  });

  it('卸载时释放两段注册', () => {
    const host = makeHost();
    apply(host.ctx);
    host.ctx._dispose();
    expect(host.disposed()).toBe(2);
  });
});
