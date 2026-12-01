// 精简工具 Schema 行测试：纯变换、作用域影子覆盖、PTC 跳过、tools/change 重同步与热卸载恢复。
import { describe, expect, it, vi } from 'vitest';

import {
  type AgentLike,
  apply,
  inject,
  name,
  usesCustomExecutor,
} from '../src/slim-tool-schema/index.ts';
import {
  SLIM_BASH_DESCRIPTION,
  SLIM_PWSH_DESCRIPTION,
  slimToolDefinition,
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
function makeHost(options: { customExecutor?: boolean } = {}) {
  const ctx = makeCtx();
  const baseTools = new Map<string, ToolDefinitionLike>();
  const scopedTools = new Map<AgentLike, Map<string, ToolDefinitionLike>>();
  const liveAgents: AgentLike[] = [];

  const getTool = (toolName: string, scope?: object): ToolDefinitionLike | undefined => {
    if (scope !== undefined) {
      const own = scopedTools.get(scope as AgentLike)?.get(toolName);
      if (own !== undefined) return own;
    }
    return baseTools.get(toolName);
  };

  const makeAgent = (id: string, presetModules: string[] = []): AgentLike => {
    const ownMap = new Map<string, ToolDefinitionLike>();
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

  const agentModules = new WeakMap<object, string[]>();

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
            const mods =
              agentCtx !== undefined && agentModules.has(agentCtx)
                ? (agentModules.get(agentCtx) ?? [])
                : options.customExecutor
                  ? ['@deepseek-ai/dsh-tool-executor-ptc']
                  : [];
            return [{ modules: mods.map((moduleName) => ({ moduleName })) }];
          },
        };
      }
      return undefined;
    },
  });

  return { ctx, baseTools, scopedTools, liveAgents, makeAgent, getTool };
}

describe('slimToolDefinition 纯变换', () => {
  it('移除 bash/pwsh/edit/write 的 sandbox_permissions 与 justification，并精简 bash/pwsh 描述', () => {
    const bash = makeTool(
      'bash',
      'Execute a bash command. Commands may run under a file sandbox; [sandbox: ...]',
      { command: { type: 'string' }, description: { type: 'string' } },
      ['command', 'description'],
    );
    const pwsh = makeTool(
      'pwsh',
      'Execute a PowerShell command. Under the Windows sandbox, ConstrainedLanguage...',
      { command: { type: 'string' }, description: { type: 'string' } },
      ['command', 'description'],
    );
    const edit = makeTool(
      'edit',
      'Edit an existing UTF-8 text file by replacing literal text.',
      { file_path: { type: 'string' }, old_string: { type: 'string' } },
      ['file_path', 'old_string'],
    );
    const write = makeTool(
      'write',
      'Create or fully replace a UTF-8 text file.',
      { file_path: { type: 'string' }, content: { type: 'string' } },
      ['file_path', 'content'],
    );

    const slimBash = slimToolDefinition(bash);
    const slimPwsh = slimToolDefinition(pwsh);
    const slimEdit = slimToolDefinition(edit);
    const slimWrite = slimToolDefinition(write);

    expect(slimBash?.description).toBe(SLIM_BASH_DESCRIPTION);
    expect(slimPwsh?.description).toBe(SLIM_PWSH_DESCRIPTION);
    expect(slimEdit?.description).toBe(edit.description);
    expect(slimWrite?.description).toBe(write.description);

    for (const slim of [slimBash, slimPwsh, slimEdit, slimWrite]) {
      const props = (slim?.parameters.properties ?? {}) as Record<string, unknown>;
      expect(props).not.toHaveProperty('sandbox_permissions');
      expect(props).not.toHaveProperty('justification');
    }
    // 保留 bash/pwsh 的 description 入参字段与必填项
    const bashProps = (slimBash?.parameters.properties ?? {}) as Record<string, unknown>;
    expect(bashProps.description).toBeDefined();
    expect(slimBash?.parameters.required).toEqual(['command', 'description']);
    // 保留原始执行回调与呈现回调引用
    expect(slimBash?.execute).toBe(bash.execute);
    expect(slimBash?.presentCall).toBe(bash.presentCall);
  });

  it('非目标工具或无需变更时返回 undefined', () => {
    const read = makeTool('read', 'Read file', { file_path: { type: 'string' } }, ['file_path']);
    expect(slimToolDefinition(read)).toBeUndefined();

    const cleanEdit: ToolDefinitionLike = {
      name: 'edit',
      description: 'Edit an existing UTF-8 text file by replacing literal text.',
      parameters: { type: 'object', properties: { file_path: { type: 'string' } } },
    };
    expect(slimToolDefinition(cleanEdit)).toBeUndefined();
    expect(stripSandboxParameters(cleanEdit.parameters)).toBe(cleanEdit.parameters);
  });
});

describe('slim-tool-schema 插件生命周期', () => {
  it('插件名与依赖固定', () => {
    expect(name).toBe('slim-tool-schema');
    expect(inject).toEqual(['tools', 'agents']);
  });

  it('对已有与新建 native 会话注册作用域影子，跳过 PTC 会话，并在卸载时无损恢复', () => {
    const host = makeHost();
    const bash = makeTool('bash', 'Verbose bash with [sandbox: denied]', {
      command: { type: 'string' },
      description: { type: 'string' },
    });
    const edit = makeTool('edit', 'Edit file.', { file_path: { type: 'string' } }, ['file_path']);
    host.baseTools.set('bash', bash);
    host.baseTools.set('edit', edit);

    const existingNative = host.makeAgent('session-1', ['@deepseek-ai/dsh-tool-bash']);
    const ptcAgent = host.makeAgent('session-ptc', ['@deepseek-ai/dsh-tool-executor-ptc']);
    host.liveAgents.push(existingNative, ptcAgent);

    apply(host.ctx);

    // 已有 native 会话被裁剪
    expect(host.getTool('bash', existingNative)?.description).toBe(SLIM_BASH_DESCRIPTION);
    const editProps = (host.getTool('edit', existingNative)?.parameters.properties ?? {}) as Record<
      string,
      unknown
    >;
    expect(editProps.sandbox_permissions).toBeUndefined();

    // PTC 会话自动跳过，保留原始定义
    expect(usesCustomExecutor(host.ctx, ptcAgent)).toBe(true);
    expect(host.getTool('bash', ptcAgent)).toBe(bash);

    // 新建 native 会话通过 agent/created 自动获得裁剪
    const newNative = host.makeAgent('session-2', ['@deepseek-ai/dsh-tool-bash']);
    host.liveAgents.push(newNative);
    host.ctx._emit('agent/created', { agent: newNative });
    expect(host.getTool('bash', newNative)?.description).toBe(SLIM_BASH_DESCRIPTION);

    // 底层工具重注册（例如 jobs 服务变化导致 bash 重建）时同步刷新影子
    const updatedBash = makeTool('bash', 'Updated bash with [sandbox: denied]', {
      command: { type: 'string' },
      description: { type: 'string' },
      run_in_background: { type: 'boolean' },
    });
    host.baseTools.set('bash', updatedBash);
    host.ctx._emit('tools/change');
    const updatedProps = (host.getTool('bash', newNative)?.parameters.properties ?? {}) as Record<
      string,
      unknown
    >;
    expect(updatedProps.run_in_background).toBeDefined();
    expect(host.getTool('bash', newNative)?.description).toBe(SLIM_BASH_DESCRIPTION);

    // 停用本行时释放全部影子，立刻恢复官方原始定义
    host.ctx._dispose();
    expect(host.getTool('bash', existingNative)).toBe(updatedBash);
    expect(host.getTool('edit', existingNative)).toBe(edit);
    expect(host.getTool('bash', newNative)).toBe(updatedBash);
  });

  it('会话销毁时释放对应影子且不影响其他会话', () => {
    const host = makeHost();
    host.baseTools.set(
      'write',
      makeTool('write', 'Write file.', { file_path: { type: 'string' } }, ['file_path']),
    );
    const a1 = host.makeAgent('s1');
    const a2 = host.makeAgent('s2');
    host.liveAgents.push(a1, a2);

    apply(host.ctx);
    expect(host.scopedTools.get(a1)?.size).toBe(1);
    expect(host.scopedTools.get(a2)?.size).toBe(1);

    host.ctx._emit('agent/disposed', { agent: a1 });
    expect(host.scopedTools.get(a1)?.size).toBe(0);
    expect(host.scopedTools.get(a2)?.size).toBe(1);
  });
});
