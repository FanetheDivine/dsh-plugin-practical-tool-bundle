/**
 * 「Agent优化」探针路由：读取协调器与三个能力的运行时计数，
 * 并在测试环境变量开启时提供计数重置与真实 Agent 作用域工具写入压力动作。
 */
import { AGENT_OPTIMIZATION_PROBE_PATH } from '../rows.ts';
import {
  readToolsChangeProbe,
  resetToolsChangeProbe,
  type ToolChangeProbeSnapshot,
} from '../tool-change-coordinator.ts';
import { isRecord, jsonResponse } from '../utils.ts';

/** 探针路由需要的宿主上下文子集。 */
export interface AgentOptimizationProbeHost {
  get?(name: string): unknown;
}

/** 单个 Agent 作用域工具注册表最小结构。 */
interface ProbeToolsLike {
  register(definition: ProbeToolDefinition): unknown;
}

/** 探针压力动作使用的临时工具定义。 */
interface ProbeToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  readonly output: {
    readonly schema: Record<string, unknown>;
    readonly render: () => string;
  };
}

/** 活跃 Agent 最小结构。 */
interface ProbeAgentLike {
  readonly id?: string;
  readonly ctx?: { readonly tools?: ProbeToolsLike };
}

/** 宿主 `agents` 服务最小结构。 */
interface ProbeAgentsLike {
  list(): readonly ProbeAgentLike[];
}

/** 探针压力动作默认迭代次数与上限。 */
const DEFAULT_STRESS_ITERATIONS = 100;
const MAX_STRESS_ITERATIONS = 200;

/** 当前正在执行压力动作的宿主集合。 */
const stressRunning = new WeakSet<object>();

/** 读取宿主 `agents` 服务；缺失或结构不符时返回 `undefined`。 */
function agentsOf(host: AgentOptimizationProbeHost): ProbeAgentsLike | undefined {
  const service = host.get?.('agents');
  if (typeof service !== 'object' || service === null) return undefined;
  const agents = service as Partial<ProbeAgentsLike>;
  return typeof agents.list === 'function' ? (agents as ProbeAgentsLike) : undefined;
}

/** 读取快照，缺失协调状态时返回 `null`。 */
function probeSnapshotOf(agents: ProbeAgentsLike | undefined): ToolChangeProbeSnapshot | null {
  return agents === undefined ? null : readToolsChangeProbe(agents);
}

/** 收集可执行工具注册的活跃 Agent 目标。 */
function stressTargetsOf(
  agents: ProbeAgentsLike,
): Array<(definition: ProbeToolDefinition) => unknown> {
  const targets: Array<(definition: ProbeToolDefinition) => unknown> = [];
  for (const agent of agents.list()) {
    const tools = agent.ctx?.tools;
    if (tools === undefined || typeof tools.register !== 'function') continue;
    targets.push((definition) => tools.register(definition));
  }
  return targets;
}

/** 构造探针 JSON 响应。 */
function probeResponse(body: Record<string, unknown>, status = 200): Response {
  return jsonResponse(body, status);
}

/**
 * 处理探针路由请求。
 * @param request - HTTP 请求。
 * @param host - 根行宿主上下文。
 * @param env - 环境变量，用于门控 POST 动作。
 */
export async function handleAgentOptimizationProbeRequest(
  request: Request,
  host: AgentOptimizationProbeHost,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Response> {
  const agents = agentsOf(host);
  if (request.method === 'GET') {
    const probe = probeSnapshotOf(agents);
    return probeResponse({ ok: true, available: probe !== null, probe });
  }
  if (request.method !== 'POST') {
    return probeResponse({ ok: false, error: 'method not allowed' }, 405);
  }
  if (env.DSH_PRACTICAL_TOOLS_PROBE !== '1') {
    return probeResponse({ ok: false, error: 'probe actions disabled' }, 403);
  }
  if (agents === undefined) {
    return probeResponse({ ok: false, error: 'agents service unavailable' }, 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return probeResponse({ ok: false, error: 'invalid JSON body' }, 400);
  }
  if (!isRecord(body)) {
    return probeResponse({ ok: false, error: 'invalid request body' }, 400);
  }
  if (body.action === 'reset') {
    const probe = resetToolsChangeProbe(agents);
    await Promise.resolve();
    return probeResponse({
      ok: true,
      available: probe !== null,
      probe: probe ?? probeSnapshotOf(agents),
    });
  }
  if (body.action !== 'stress') {
    return probeResponse({ ok: false, error: 'unknown probe action' }, 400);
  }

  const rawIterations = body.iterations;
  const iterations = rawIterations === undefined ? DEFAULT_STRESS_ITERATIONS : rawIterations;
  if (
    typeof iterations !== 'number' ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > MAX_STRESS_ITERATIONS
  ) {
    return probeResponse({ ok: false, error: 'iterations must be an integer from 1 to 200' }, 400);
  }
  if (stressRunning.has(agents)) {
    return probeResponse({ ok: false, error: 'stress action already running' }, 409);
  }
  const targets = stressTargetsOf(agents);
  if (targets.length === 0) {
    return probeResponse({ ok: false, error: 'no active agent' }, 409);
  }

  stressRunning.add(agents);
  const started = performance.now();
  let registered = 0;
  try {
    for (let index = 0; index < iterations; index += 1) {
      for (const register of targets) {
        let dispose: unknown;
        try {
          dispose = register({
            name: 'agent_tools_probe_stress',
            description: 'Temporary tool for runtime probe stress verification',
            parameters: { type: 'object', properties: {} },
            output: {
              schema: { type: 'object', properties: {} },
              render: () => '',
            },
          });
          registered += 1;
        } finally {
          if (typeof dispose === 'function') dispose();
        }
      }
    }
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 25));
    const probe = probeSnapshotOf(agents);
    return probeResponse({
      ok: true,
      available: probe !== null,
      iterations,
      agents: targets.length,
      registered,
      durationMs: performance.now() - started,
      probe,
    });
  } catch (error) {
    return probeResponse(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        probe: probeSnapshotOf(agents),
      },
      500,
    );
  } finally {
    stressRunning.delete(agents);
  }
}

export { AGENT_OPTIMIZATION_PROBE_PATH };
