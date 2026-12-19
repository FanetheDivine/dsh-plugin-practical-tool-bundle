// 行为子行测试：五段通用行为约束 section 的注册名称、段序、非空预算与卸载释放。
import { describe, expect, it } from 'vitest';

import { apply, inject, name, SECTIONS } from '../src/codex-behavior/index.ts';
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

  it('按升序注册五段非空系统提示词且不含模板占位或禁用品牌名', () => {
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
    expect(SECTIONS).toHaveLength(5);

    for (const section of host.sections) {
      expect(section.text.trim().length).toBeGreaterThan(0);
      expect(section.text).not.toContain('{{');
      expect(section.text).not.toMatch(/mock-model|GPT-?5|DeepSeek-?V\d|claude|qoder|zcode/i);
    }

    const words = host.sections
      .map((section) => section.text)
      .join(' ')
      .trim()
      .split(/\s+/).length;
    expect(words).toBeGreaterThan(500);
    expect(words).toBeLessThanOrEqual(700);
  });

  it('卸载时释放全部五段注册', () => {
    const host = makeHost();
    apply(host.ctx);
    host.ctx._dispose();
    expect(host.disposed()).toBe(5);
  });
});
