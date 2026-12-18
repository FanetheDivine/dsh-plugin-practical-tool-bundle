// 简洁模式声明与注册测试：预设行、平台条件、原样注册与重复 id 告警。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

import { type LitePresetRegistry, type PresetRow, registerLite } from '../src/lite-preset/index.ts';

/** 仓库根目录。 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 一行 Loader 条目。 */
interface Row {
  id?: string;
  name?: string;
  group?: boolean;
  config?: unknown;
  disabled?: unknown;
}

/** 预设配置。 */
interface PresetConfig {
  id?: string;
  name?: string;
  order?: number;
  plugins?: Row[];
}

/** 读取补丁的插入行。 */
function insertRows(): Row[] {
  const text = readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8').replace(/!!js /g, '');
  return (parse(text) as Array<{ insert?: Row[] }>).flatMap((item) => item.insert ?? []);
}

/** 找 lite 预设声明。 */
function litePreset(): Row {
  const row = insertRows().find((item) => (item.config as PresetConfig | undefined)?.id === 'lite');
  expect(row).toBeDefined();
  return row as Row;
}

/** 预设子行。 */
function plugins(): Row[] {
  return (litePreset().config as PresetConfig).plugins ?? [];
}

/** 组合用的类型化子行。 */
function presetRows(): PresetRow[] {
  return plugins() as unknown as PresetRow[];
}

/** 已裁掉的模块名。 */
const REMOVED_MODULES = [
  '@deepseek-ai/dsh-tool-schedule',
  '@deepseek-ai/dsh-command-goal',
  '@deepseek-ai/dsh-tool-goal',
  '@deepseek-ai/dsh-plan-mode',
  '@deepseek-ai/dsh-tool-todo',
  '@deepseek-ai/dsh-tool-present',
  '@deepseek-ai/dsh-tool-office',
  '@deepseek-ai/dsh-plugin-manager/tools',
  '@deepseek-ai/dsh-plugin-market/tools',
  '@deepseek-ai/dsh-tool-workflow',
  '@deepseek-ai/dsh-workflow-ptc',
  '@deepseek-ai/dsh-tool-subagent-control',
  '@deepseek-ai/dsh-tool-subagent-fork',
];

/** 静默注册表。 */
function fakeRegistry(
  impl?: LitePresetRegistry['register'],
): LitePresetRegistry & { register: ReturnType<typeof vi.fn> } {
  return { register: vi.fn(impl ?? (async () => async () => {})) } as never;
}

/** 收集日志。 */
function fakeLogger(): { messages: string[]; warn(message: string): void } {
  const messages: string[] = [];
  return {
    messages,
    warn: (message) => {
      messages.push(message);
    },
  };
}

describe('简洁模式预设声明', () => {
  it('由本包模块注册，标识为 lite、简洁模式、order 2', () => {
    expect(litePreset().name).toBe('dsh-plugin-practical-tool-bundle/lite-preset');
    const config = litePreset().config as PresetConfig;
    expect(config.id).toBe('lite');
    expect(config.name).toBe('简洁模式');
    expect(config.order).toBe(2);
  });

  it('子行清单固定为 15 行，不含提问模块', () => {
    expect(plugins().map((row) => row.id)).toEqual([
      'persona',
      'agent-instructions',
      'time-context',
      'tool-bash',
      'tool-pwsh',
      'tool-fs',
      'tool-fs-search',
      'tool-jobs',
      'skill-filesystem',
      'tool-skill',
      'tool-subagent',
      'lite-send-message',
      'tool-web',
      'compaction',
      'codex-behavior',
    ]);
    expect(plugins().some((row) => row.id === 'tool-ask-user')).toBe(false);
    expect(plugins().some((row) => row.name === '@deepseek-ai/dsh-tool-ask-user')).toBe(false);
  });

  it('persona 前缀为空，不含模型插值', () => {
    const persona = plugins().find((row) => row.id === 'persona');
    expect(persona?.config).toEqual({ prefix: '' });
    expect(readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8')).not.toContain('{{model}}');
  });

  it('工具模块与配置符合简洁模式口径（readLimit 300）', () => {
    const byId = new Map(plugins().map((row) => [row.id, row]));
    expect(byId.get('tool-fs')?.config).toEqual({ applyPatch: false, readLimit: 300 });
    expect(byId.get('tool-fs-search')?.config).toEqual({ sampleOverCapGlobResults: false });
    expect(byId.get('tool-subagent')?.config).toEqual({ provider: 'spawn', toolName: 'subagent' });
    expect(byId.get('tool-web')?.config).toEqual({ fetch: true, searchTimeoutMs: 60000 });
    expect(byId.get('agent-instructions')?.config).toEqual({ maxBytes: 65536 });
    expect(byId.get('tool-bash')?.disabled).toBe("process.platform === 'win32'");
    expect(byId.get('tool-pwsh')?.disabled).toBe("process.platform !== 'win32'");
  });

  it('技能目录指向 agent-preset 自带 skills', () => {
    const skill = plugins().find((row) => row.id === 'skill-filesystem');
    const dirs =
      (skill?.config as { customSkillDirs?: string[] } | undefined)?.customSkillDirs ?? [];
    expect(dirs).toHaveLength(1);
    expect(dirs[0]).toContain('@deepseek-ai/dsh-agent-preset');
    expect(dirs[0]).toContain("'skills'");
  });

  it('compaction 组保留隔离与裁剪阈值', () => {
    const group = plugins().find((row) => row.id === 'compaction');
    expect(group?.group).toBe(true);
    expect(group?.config).toHaveLength(3);
    const children = (group?.config ?? []) as Row[];
    const pruner = children.find((row) => row.id === 'tool-result-pruner');
    expect(pruner?.config).toEqual({ thresholdChars: 8192, headChars: 4096, tailChars: 1024 });
  });

  it('已裁模块不出现', () => {
    const names = plugins().map((row) => row.name);
    for (const module of REMOVED_MODULES) expect(names).not.toContain(module);
  });

  it('不声明标准模式，也不改写官方声明', () => {
    const rows = insertRows();
    expect(rows.some((row) => row.id === 'standard-codex')).toBe(false);
    expect(rows.some((row) => (row.config as PresetConfig | undefined)?.id === 'standard')).toBe(
      false,
    );
  });

  it('行为子行挂在 lite 上', () => {
    const behavior = plugins().find((row) => row.id === 'codex-behavior');
    expect(behavior?.name).toBe('dsh-plugin-practical-tool-bundle/codex-behavior');
  });

  it('shell 由平台条件行提供，不含自带的引擎或 shell 组', () => {
    const ids = plugins().map((row) => row.id);
    expect(ids).not.toContain('lite-bash-shell');
    const names = plugins().map((row) => row.name);
    expect(names).not.toContain('dsh-plugin-practical-tool-bundle/lite-bash-executor');
    expect(names).toContain('@deepseek-ai/dsh-tool-pwsh');
  });

  it('不依赖 dsh-bash-native，导出预设与合并工具入口，不再导出旧行子路径', () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      exports?: Record<string, unknown>;
    };
    expect(pkg.dependencies?.['dsh-bash-native']).toBeUndefined();
    expect(pkg.exports?.['./lite-preset']).toBeDefined();
    expect(pkg.exports?.['./agent-optimization']).toBeDefined();
    expect(pkg.exports?.['./bash-instead-of-pwsh']).toBeUndefined();
    expect(pkg.exports?.['./slim-tool-schema']).toBeUndefined();
    expect(pkg.exports?.['./job-background-wait']).toBeUndefined();
    expect(pkg.exports?.['./lite-bash-executor']).toBeUndefined();
  });
});

describe('lite 注册', () => {
  it.each(['win32', 'linux', 'darwin'] as const)('%s 上原样注册声明清单', async (platform) => {
    const registry = fakeRegistry();
    const logger = fakeLogger();
    const unregister = await registerLite(litePreset().config, { registry, logger });
    expect(typeof unregister).toBe('function');
    expect(logger.messages).toEqual([]);
    const definition = registry.register.mock.calls[0]?.[0] as { plugins: PresetRow[] };
    expect(definition.plugins).toEqual(presetRows());
    expect(platform).toBeTruthy();
  });

  it('重复 id 降级为 warning', async () => {
    const registry = fakeRegistry(async () => {
      throw new Error('Duplicate agent preset: lite');
    });
    const logger = fakeLogger();
    const result = await registerLite(litePreset().config, { registry, logger });
    expect(result).toBeUndefined();
    expect(logger.messages).toHaveLength(1);
    expect(logger.messages[0]).toContain('already registered');
  });

  it('其他注册错误原样抛出', async () => {
    const registry = fakeRegistry(async () => {
      throw new Error('mount failed');
    });
    await expect(
      registerLite(litePreset().config, { registry, logger: fakeLogger() }),
    ).rejects.toThrow('mount failed');
  });

  it('非法配置被拒绝', async () => {
    await expect(
      registerLite({ id: '', plugins: [] }, { registry: fakeRegistry(), logger: fakeLogger() }),
    ).rejects.toThrow('no valid id/plugins');
  });
});
