// 简洁模式预设注册与生命周期测试：registerLite 与 apply 的配置校验、透传、重复降级与注销边界。
import { describe, expect, it, vi } from 'vitest';

import {
  apply,
  type LitePresetConfig,
  type LitePresetRegistry,
  registerLite,
} from '../src/lite-preset.ts';
import { makeCtx } from './helpers.ts';

/** 构造可观测的预设注册表。 */
function makeRegistry(impl?: LitePresetRegistry['register']) {
  const unregister = vi.fn(async () => undefined);
  const register = vi.fn(impl ?? (async () => unregister));
  return {
    registry: { register } as LitePresetRegistry,
    register,
    unregister,
  };
}

/** 构造可观测的日志器。 */
function makeLogger() {
  const messages: string[] = [];
  return {
    messages,
    warn: vi.fn((message: string) => {
      messages.push(message);
    }),
  };
}

/** 构造最小合法预设配置。 */
function makeValidConfig(overrides: Partial<LitePresetConfig> = {}): LitePresetConfig {
  return {
    id: 'custom-lite',
    plugins: [{ id: 'tool-fs', name: '@example/tool-fs' }],
    ...overrides,
  };
}

describe('registerLite', () => {
  it('正常配置原样透传注册表并返回对应注销函数', async () => {
    const { registry, register, unregister } = makeRegistry();
    const logger = makeLogger();
    const config: LitePresetConfig = {
      id: 'dynamic-preset',
      name: '动态预设',
      description: '动态描述',
      order: 9,
      plugins: [
        {
          id: 'shell-row',
          name: '@example/shell',
          disabled: { __jsExpr: "process.platform === 'win32'" },
          config: { timeoutMs: 12000 },
        },
        {
          id: 'group-row',
          name: '@example/group',
          group: true,
          isolate: { tools: true },
          disabled: false,
          config: [{ id: 'child-1', name: '@example/child-1' }],
        },
      ],
    };

    const dispose = await registerLite(config, { registry, logger });

    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0]?.[0]).toBe(config);
    expect(register.mock.calls[0]?.[0]).toEqual(config);
    expect(dispose).toBe(unregister);
    expect(logger.messages).toEqual([]);

    await dispose?.();
    expect(unregister).toHaveBeenCalledTimes(1);
  });

  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['null', null],
    ['字符串', 'lite'],
    ['数字', 42],
    ['空对象', {}],
    ['缺少 id', { plugins: [{ id: 'a', name: 'mod-a' }] }],
    ['非字符串 id', { id: 100, plugins: [{ id: 'a', name: 'mod-a' }] }],
    ['空字符串 id', { id: '', plugins: [{ id: 'a', name: 'mod-a' }] }],
    ['全空白 id', { id: '   \t ', plugins: [{ id: 'a', name: 'mod-a' }] }],
    ['缺少 plugins', { id: 'lite' }],
    ['非数组 plugins', { id: 'lite', plugins: { id: 'a', name: 'mod-a' } }],
    ['空数组 plugins', { id: 'lite', plugins: [] }],
    ['plugins 含 null 元素', { id: 'lite', plugins: [null] }],
    ['子行缺少 id', { id: 'lite', plugins: [{ name: 'mod-a' }] }],
    ['子行 id 为空串', { id: 'lite', plugins: [{ id: '', name: 'mod-a' }] }],
    ['子行 id 非字符串', { id: 'lite', plugins: [{ id: 1, name: 'mod-a' }] }],
    ['子行缺少 name', { id: 'lite', plugins: [{ id: 'a' }] }],
    ['子行 name 为空串', { id: 'lite', plugins: [{ id: 'a', name: '' }] }],
    ['子行 name 非字符串', { id: 'lite', plugins: [{ id: 'a', name: true }] }],
    [
      '合法子行混入非法子行',
      {
        id: 'lite',
        plugins: [
          { id: 'ok', name: 'mod-ok' },
          { id: 'bad', name: '' },
        ],
      },
    ],
  ])('非法配置（%s）抛出固定错误且不调用注册表', async (_label, invalidConfig) => {
    const { registry, register } = makeRegistry();
    const logger = makeLogger();

    await expect(registerLite(invalidConfig, { registry, logger })).rejects.toThrow(
      new Error('lite-preset: the preset row carries no valid id/plugins'),
    );
    expect(register).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('重复 id 按动态配置 id 降级为 warning 并返回 undefined', async () => {
    const config = makeValidConfig({ id: 'preset-alpha' });
    const { registry } = makeRegistry(async () => {
      throw new Error('Duplicate agent preset: preset-alpha');
    });
    const logger = makeLogger();

    const result = await registerLite(config, { registry, logger });

    expect(result).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.messages[0]).toContain('preset-alpha');
    expect(logger.messages[0]).toContain('already registered');
  });

  it('重复错误中的 id 与当前配置不一致时原样抛出', async () => {
    const config = makeValidConfig({ id: 'preset-alpha' });
    const mismatchError = new Error('Duplicate agent preset: preset-beta');
    const { registry } = makeRegistry(async () => {
      throw mismatchError;
    });
    const logger = makeLogger();

    await expect(registerLite(config, { registry, logger })).rejects.toBe(mismatchError);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('非 Error 类型的拒绝值不按重复 id 降级并原样抛出', async () => {
    const config = makeValidConfig({ id: 'preset-alpha' });
    const { registry } = makeRegistry(async () => {
      throw 'Duplicate agent preset: preset-alpha';
    });
    const logger = makeLogger();

    await expect(registerLite(config, { registry, logger })).rejects.toBe(
      'Duplicate agent preset: preset-alpha',
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('其他注册表错误原样传播且不写告警', async () => {
    const config = makeValidConfig();
    const mountError = new Error('mount failed');
    const { registry } = makeRegistry(async () => {
      throw mountError;
    });
    const logger = makeLogger();

    await expect(registerLite(config, { registry, logger })).rejects.toBe(mountError);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe('apply', () => {
  it('启用时注册预设，卸载时注销且重复卸载幂等', async () => {
    const ctx = makeCtx();
    const { registry, register, unregister } = makeRegistry();
    Object.assign(ctx as unknown as Record<string, unknown>, { agentPresets: registry });
    const config = makeValidConfig({ id: 'apply-lite', order: 5 });

    await apply(ctx, config);
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith(config);
    expect(unregister).not.toHaveBeenCalled();

    ctx._dispose();
    expect(unregister).toHaveBeenCalledTimes(1);

    ctx._dispose();
    expect(unregister).toHaveBeenCalledTimes(1);
  });

  it('重复 id 时通过 ctx.logger 记录告警且不挂注销清理', async () => {
    const ctx = makeCtx();
    const { registry } = makeRegistry(async () => {
      throw new Error('Duplicate agent preset: dup-id');
    });
    Object.assign(ctx as unknown as Record<string, unknown>, { agentPresets: registry });

    await expect(apply(ctx, makeValidConfig({ id: 'dup-id' }))).resolves.toBeUndefined();
    expect(ctx._loggerCalls).toHaveLength(1);
    expect(ctx._loggerCalls[0]?.level).toBe('warn');
    expect(String(ctx._loggerCalls[0]?.args[0])).toContain('dup-id');
    expect(() => ctx._dispose()).not.toThrow();
  });

  it('ctx.logger 缺失时遇到重复 id 仍静默降级不抛错', async () => {
    const ctx = makeCtx();
    const { registry } = makeRegistry(async () => {
      throw new Error('Duplicate agent preset: silent-id');
    });
    Object.assign(ctx as unknown as Record<string, unknown>, {
      agentPresets: registry,
      logger: undefined,
    });

    await expect(apply(ctx, makeValidConfig({ id: 'silent-id' }))).resolves.toBeUndefined();
  });

  it('缺失配置或注册表异常时拒绝且不挂载清理函数', async () => {
    const ctx = makeCtx();
    const { registry, register } = makeRegistry();
    Object.assign(ctx as unknown as Record<string, unknown>, { agentPresets: registry });

    await expect(apply(ctx)).rejects.toThrow(
      new Error('lite-preset: the preset row carries no valid id/plugins'),
    );
    expect(register).not.toHaveBeenCalled();

    const boom = new Error('registry unavailable');
    const failing = makeRegistry(async () => {
      throw boom;
    });
    Object.assign(ctx as unknown as Record<string, unknown>, { agentPresets: failing.registry });
    await expect(apply(ctx, makeValidConfig())).rejects.toBe(boom);
    expect(() => ctx._dispose()).not.toThrow();
  });

  it('apply 声明 cordis.group 标记以保留 plugins 内的延迟求值表达式', () => {
    expect(Reflect.get(apply, Symbol.for('cordis.group'))).toBe(true);
  });
});
