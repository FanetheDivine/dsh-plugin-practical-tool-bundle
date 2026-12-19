// 精简工具 Schema 行测试：参数裁剪纯变换边界、自定义执行器判定、作用域影子同步与卸载恢复。
import { describe, expect, it, vi } from 'vitest';

import { type AgentLike, apply, usesCustomExecutor } from '../src/slim-tool-schema/index.ts';
import {
  isSlimTarget,
  slimToolDefinition,
  stripParameters,
  stripSandboxParameters,
  type ToolDefinitionLike,
} from '../src/slim-tool-schema/transform.ts';
import { makeCtx } from './helpers.ts';

/** 造一个带沙箱提权参数的工具定义。 */
function makeTool(
  toolName: string,
  description: string,
  extraProps: Record<string, unknown> = {},
  required: string[] = ['command', 'description'],
): ToolDefinitionLike {
  const execute = vi.fn(async () => ({ ok: true }));
  const presentCall = vi.fn(() => ({ card: 'terminal' }));
  return {
    name: toolName,
    description,
    parameters: {
      type: 'object',
      properties: {
        ...extraProps,
        sandbox_permissions: { type: 'string', enum: ['workspace-write', 'danger-full-access'] },
        justification: { type: 'string', description: 'why' },
      },
      required,
    },
    output: { schema: { type: 'object' }, render: () => [] },
    execute,
    presentCall,
  };
}

/** 构造可模拟作用域覆盖的工具注册表与宿主上下文。 */
function makeHost() {
  const ctx = makeCtx();
  const baseTools = new Map<string, ToolDefinitionLike>();
  const scopedTools = new Map<AgentLike, Map<string, ToolDefinitionLike>>();
  const agentModules = new WeakMap<object, string[]>();
  const liveAgents: AgentLike[] = [];

  const getTool = (toolName: string, scope?: object): ToolDefinitionLike | undefined => {
    if (scope !== undefined) {
      const own = scopedTools.get(scope as AgentLike)?.get(toolName);
      if (own !== undefined) return own;
    }
    return baseTools.get(toolName);
  };

  const makeAgent = (
    id: string,
    presetModules: string[] = [],
    preRegistered: readonly ToolDefinitionLike[] = [],
  ): AgentLike => {
    const ownMap = new Map<string, ToolDefinitionLike>(preRegistered.map((def) => [def.name, def]));
    const agent: AgentLike = {
      id,
      ctx: {
        ...ctx,
        tools: {
          get: (toolName: string, scope?: object) => getTool(toolName, scope ?? agent),
          register: (def: ToolDefinitionLike) => {
            if (ownMap.has(def.name)) throw new Error(`duplicate ${def.name}`);
            ownMap.set(def.name, def);
            ctx._emit('tools/change');
            return () => {
              if (ownMap.get(def.name) === def) {
                ownMap.delete(def.name);
                ctx._emit('tools/change');
              }
            };
          },
        },
      } as unknown as AgentLike['ctx'],
    };
    scopedTools.set(agent, ownMap);
    agentModules.set(agent.ctx, presetModules);
    return agent;
  };

  Object.assign(ctx as unknown as Record<string, unknown>, {
    tools: {
      get: getTool,
      register: (def: ToolDefinitionLike) => {
        baseTools.set(def.name, def);
        return () => {
          baseTools.delete(def.name);
        };
      },
    },
    agents: {
      list: () => [...liveAgents],
    },
    get(service: string) {
      if (service === 'agentPresets') {
        return {
          inspectCompositions(agentCtx?: object) {
            const mods = agentCtx !== undefined ? (agentModules.get(agentCtx) ?? []) : [];
            return [{ modules: mods.map((moduleName) => ({ moduleName })) }];
          },
        };
      }
      return undefined;
    },
  });

  return { ctx, baseTools, scopedTools, liveAgents, makeAgent, getTool };
}

describe('参数裁剪纯变换', () => {
  it('isSlimTarget 仅匹配四个目标工具名且区分大小写', () => {
    for (const target of ['bash', 'pwsh', 'edit', 'write']) {
      expect(isSlimTarget(target)).toBe(true);
    }
    for (const other of ['read', 'glob', 'grep', 'BASH', 'edit_file', '']) {
      expect(isSlimTarget(other)).toBe(false);
    }
  });

  it('移除 properties 与 required 中的沙箱提权字段，不修改原对象且保留嵌套同名属性', () => {
    const nestedOptions = {
      type: 'object',
      properties: {
        sandbox_permissions: { type: 'string' },
        justification: { type: 'string' },
      },
      required: ['justification'],
    };
    const original: Record<string, unknown> = {
      type: 'object',
      additionalProperties: false,
      properties: {
        command: { type: 'string' },
        options: nestedOptions,
        sandbox_permissions: { type: 'string' },
        justification: { type: 'string' },
      },
      required: ['command', 'sandbox_permissions', 'justification'],
    };

    const slimmed = stripSandboxParameters(original);
    expect(slimmed).not.toBe(original);
    expect(slimmed.additionalProperties).toBe(false);
    const props = slimmed.properties as Record<string, unknown>;
    expect(Object.keys(props)).toEqual(['command', 'options']);
    expect(props.options).toBe(nestedOptions);
    expect(slimmed.required).toEqual(['command']);

    // 原对象及数组未被原地修改
    expect(Object.keys(original.properties as Record<string, unknown>)).toEqual([
      'command',
      'options',
      'sandbox_permissions',
      'justification',
    ]);
    expect(original.required).toEqual(['command', 'sandbox_permissions', 'justification']);

    // 再次裁剪保持幂等并返回同一引用
    expect(stripSandboxParameters(slimmed)).toBe(slimmed);
  });

  it('仅 required 含被删字段、required 全被清空或含非字符串项时均正确处理', () => {
    const requiredOnly = {
      type: 'object',
      properties: { command: { type: 'string' } },
      required: ['sandbox_permissions', 42, 'justification'],
    };
    const result = stripSandboxParameters(requiredOnly);
    expect(result).not.toBe(requiredOnly);
    expect(result.properties).toBe(requiredOnly.properties);
    expect(result.required).toEqual([42]);

    const allRemoved = {
      type: 'object',
      properties: { justification: { type: 'string' } },
      required: ['justification'],
    };
    const emptied = stripSandboxParameters(allRemoved);
    expect(emptied.properties).toEqual({});
    expect(emptied.required).toEqual([]);
  });

  it('空 schema、非法 properties/required 与空 removedKeys 原样返回原引用', () => {
    const cases: Record<string, unknown>[] = [
      {},
      { type: 'object' },
      { type: 'object', properties: null, required: 'invalid' },
      { type: 'object', properties: ['sandbox_permissions'], required: null },
      { type: 'object', properties: {}, required: [] },
    ];
    for (const schema of cases) {
      expect(stripSandboxParameters(schema)).toBe(schema);
    }

    const withSandbox = {
      type: 'object',
      properties: { sandbox_permissions: { type: 'string' } },
      required: ['sandbox_permissions'],
    };
    expect(stripParameters(withSandbox, [])).toBe(withSandbox);
  });

  it('slimToolDefinition 对四类目标工具裁剪参数并保留顶层描述与全部运行时成员', () => {
    const definitions = [
      makeTool('bash', 'Original bash description', {
        command: { type: 'string' },
        description: { type: 'string' },
      }),
      makeTool('pwsh', 'Original pwsh description', {
        command: { type: 'string' },
        description: { type: 'string' },
      }),
      makeTool('edit', 'Original edit description', { file_path: { type: 'string' } }, [
        'file_path',
        'justification',
      ]),
      makeTool('write', 'Original write description', { file_path: { type: 'string' } }, [
        'file_path',
      ]),
    ];

    for (const tool of definitions) {
      const extended = { ...tool, isConcurrencySafe: false };
      const slimmed = slimToolDefinition(extended);
      if (slimmed === undefined) {
        expect.unreachable(`expected ${tool.name} to be slimmed`);
      }
      expect(slimmed.description).toBe(tool.description);
      expect(slimmed.execute).toBe(tool.execute);
      expect(slimmed.presentCall).toBe(tool.presentCall);
      expect(slimmed.output).toBe(tool.output);
      expect(slimmed.isConcurrencySafe).toBe(false);

      const props = (slimmed.parameters.properties ?? {}) as Record<string, unknown>;
      expect(props).not.toHaveProperty('sandbox_permissions');
      expect(props).not.toHaveProperty('justification');
      expect(slimmed.parameters.required).not.toContain('justification');
      expect(slimmed.parameters.required).not.toContain('sandbox_permissions');

      // 对已裁剪定义再次执行返回 undefined（幂等）
      expect(slimToolDefinition(slimmed)).toBeUndefined();
    }

    const bashSlim = slimToolDefinition(definitions[0]);
    const bashProps = (bashSlim?.parameters.properties ?? {}) as Record<string, unknown>;
    expect(bashProps.description).toBeDefined();
    expect(bashSlim?.parameters.required).toEqual(['command', 'description']);
  });

  it('非目标工具或不含沙箱参数的目标工具返回 undefined', () => {
    const read = makeTool('read', 'Read file', { file_path: { type: 'string' } }, ['file_path']);
    expect(slimToolDefinition(read)).toBeUndefined();

    const cleanBash: ToolDefinitionLike = {
      name: 'bash',
      description: 'Custom bash description.',
      parameters: { type: 'object', properties: { command: { type: 'string' } } },
    };
    expect(slimToolDefinition(cleanBash)).toBeUndefined();
  });
});

describe('usesCustomExecutor 判定边界', () => {
  it('识别非原生 executor/registry 模块，原生模块、缺失服务与异常均返回 false', () => {
    const host = makeHost();
    const ptcExecutor = host.makeAgent('ptc-1', ['@deepseek-ai/dsh-tool-executor-ptc']);
    const ptcRegistry = host.makeAgent('ptc-2', ['@deepseek-ai/dsh-tool-registry-ptc']);
    const nativeExecutor = host.makeAgent('native-1', [
      '@deepseek-ai/dsh-tool-executor-native',
      '@deepseek-ai/dsh-tool-registry-native',
    ]);
    const plain = host.makeAgent('plain', ['@deepseek-ai/dsh-tool-bash']);

    expect(usesCustomExecutor(host.ctx, ptcExecutor)).toBe(true);
    expect(usesCustomExecutor(host.ctx, ptcRegistry)).toBe(true);
    expect(usesCustomExecutor(host.ctx, nativeExecutor)).toBe(false);
    expect(usesCustomExecutor(host.ctx, plain)).toBe(false);

    const noServiceCtx = { get: () => undefined } as unknown as Parameters<
      typeof usesCustomExecutor
    >[0];
    expect(usesCustomExecutor(noServiceCtx, ptcExecutor)).toBe(false);

    const throwingCtx = {
      get: () => ({
        inspectCompositions() {
          throw new Error('broken presets');
        },
      }),
    } as unknown as Parameters<typeof usesCustomExecutor>[0];
    expect(usesCustomExecutor(throwingCtx, ptcExecutor)).toBe(false);
  });
});

describe('slim-tool-schema 生命周期与卸载恢复', () => {
  it('对已有与新建 native 会话注册影子，跳过 PTC 会话，并在 tools/change 重同步与卸载时无损恢复', async () => {
    const host = makeHost();
    const bash = makeTool('bash', 'Original bash description', {
      command: { type: 'string' },
      description: { type: 'string' },
    });
    const edit = makeTool('edit', 'Edit file.', { file_path: { type: 'string' } }, ['file_path']);
    host.baseTools.set('bash', bash);
    host.baseTools.set('edit', edit);

    const existingNative = host.makeAgent('session-1', ['@deepseek-ai/dsh-tool-bash']);
    const ptcAgent = host.makeAgent('session-ptc', ['@deepseek-ai/dsh-tool-executor-ptc']);
    const ptcRegistryAgent = host.makeAgent('session-ptc-registry', [
      '@deepseek-ai/dsh-tool-registry-ptc',
    ]);
    host.liveAgents.push(existingNative, ptcAgent, ptcRegistryAgent);

    apply(host.ctx);

    // 已有 native 会话裁剪参数并保留顶层描述
    expect(host.getTool('bash', existingNative)?.description).toBe(bash.description);
    const bashProps = (host.getTool('bash', existingNative)?.parameters.properties ?? {}) as Record<
      string,
      unknown
    >;
    expect(bashProps.sandbox_permissions).toBeUndefined();
    expect(bashProps.justification).toBeUndefined();
    const editProps = (host.getTool('edit', existingNative)?.parameters.properties ?? {}) as Record<
      string,
      unknown
    >;
    expect(editProps.sandbox_permissions).toBeUndefined();

    // PTC 会话自动跳过，保留原始定义
    expect(host.getTool('bash', ptcAgent)).toBe(bash);
    expect(host.getTool('bash', ptcRegistryAgent)).toBe(bash);

    // 新建 native 会话通过 agent/created 获得裁剪；缺 agent 的事件静默忽略
    const newNative = host.makeAgent('session-2', ['@deepseek-ai/dsh-tool-bash']);
    host.liveAgents.push(newNative);
    host.ctx._emit('agent/created', {});
    host.ctx._emit('agent/created', { agent: newNative });
    expect(host.getTool('bash', newNative)?.description).toBe(bash.description);
    const newNativeProps = (host.getTool('bash', newNative)?.parameters.properties ?? {}) as Record<
      string,
      unknown
    >;
    expect(newNativeProps.sandbox_permissions).toBeUndefined();

    // 底层工具重注册后同步刷新影子
    const updatedBash = makeTool('bash', 'Updated bash description', {
      command: { type: 'string' },
      description: { type: 'string' },
      run_in_background: { type: 'boolean' },
    });
    host.baseTools.set('bash', updatedBash);
    host.ctx._emit('tools/change');
    await Promise.resolve();
    const updatedProps = (host.getTool('bash', newNative)?.parameters.properties ?? {}) as Record<
      string,
      unknown
    >;
    expect(updatedProps.run_in_background).toBeDefined();
    expect(updatedProps.sandbox_permissions).toBeUndefined();
    expect(host.getTool('bash', newNative)?.description).toBe(updatedBash.description);

    // 卸载后全部恢复官方原始定义
    host.ctx._dispose();
    expect(host.getTool('bash', existingNative)).toBe(updatedBash);
    expect(host.getTool('edit', existingNative)).toBe(edit);
    expect(host.getTool('bash', newNative)).toBe(updatedBash);
  });

  it('会话销毁仅释放自身影子，且作用域存在同名私有工具时跳过冲突不阻断其余工具', () => {
    const host = makeHost();
    const write = makeTool('write', 'Write file.', { file_path: { type: 'string' } }, [
      'file_path',
    ]);
    const edit = makeTool('edit', 'Edit file.', { file_path: { type: 'string' } }, ['file_path']);
    host.baseTools.set('write', write);
    host.baseTools.set('edit', edit);

    const privateWrite: ToolDefinitionLike = {
      name: 'write',
      description: 'Private write',
      parameters: {
        type: 'object',
        properties: { file_path: { type: 'string' }, sandbox_permissions: { type: 'string' } },
      },
    };
    const a1 = host.makeAgent('s1', [], [privateWrite]);
    const a2 = host.makeAgent('s2');
    host.liveAgents.push(a1, a2);

    expect(() => apply(host.ctx)).not.toThrow();
    // a1 的私有 write 冲突被跳过，但 edit 影子仍正常注册
    expect(host.getTool('write', a1)).toBe(privateWrite);
    const a1EditProps = (host.getTool('edit', a1)?.parameters.properties ?? {}) as Record<
      string,
      unknown
    >;
    expect(a1EditProps.sandbox_permissions).toBeUndefined();
    expect(host.scopedTools.get(a2)?.size).toBe(2);

    host.ctx._emit('agent/disposed', {});
    host.ctx._emit('agent/disposed', { agent: a1 });
    expect(host.scopedTools.get(a1)?.has('edit')).toBe(false);
    expect(host.scopedTools.get(a2)?.size).toBe(2);
  });
});
