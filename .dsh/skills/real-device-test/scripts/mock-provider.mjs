// 实机测试 mock provider：无网络，固定回复一条文本。
// 模型：mock-model。用途：让 GUI 能完成一次模型回合，不调用任何工具。
// 每次请求都追加到隔离 profile 目录的 requests.jsonl，供事后核对请求内容。
import { appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** profile 目录。脚本复制到隔离 profile 目录后运行，env 可覆盖。 */
export const root = process.env.RDT_PROFILE_DIR ?? dirname(fileURLToPath(import.meta.url));
const dshPkg = process.env.RDT_DSH_PKG;
if (!dshPkg) {
  throw new Error('RDT_DSH_PKG 必填：mock-provider 禁止回退到全局 @deepseek-ai/dsh');
}
const require = createRequire(dshPkg);
const { LlmAdapter } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-llm')));

export const name = 'rdt-mock';
export const inject = ['llm'];

/** 从消息的 text 块拼出纯文本。 */
function textOf(messages) {
  return (messages ?? [])
    .flatMap((message) => message?.content ?? [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('\n');
}

export function apply(ctx) {
  class Mock extends LlmAdapter {
    calls = [];
    providerInfo(id) {
      return { id, name: 'Real device test mock' };
    }
    async listModels(provider) {
      return [{ provider, id: 'mock-model', name: 'mock-model', inputModalities: ['text'] }];
    }
    async resolveModel(provider, model) {
      return { provider, id: model, name: model, inputModalities: ['text'] };
    }
    async *stream(o) {
      if (o.signal?.aborted) {
        yield {
          type: 'finish',
          reason: { kind: 'aborted', failure: { message: 'aborted', code: 'ABORTED' } },
        };
        return;
      }
      this.calls.push(o);
      try {
        appendFileSync(
          join(root, 'requests.jsonl'),
          `${JSON.stringify(o, (k, v) => (k === 'signal' ? undefined : v))}\n`,
        );
      } catch {
        // 记录失败不影响响应
      }
      const messages = o.messages ?? [];
      let triggerIndex = -1;
      for (let idx = messages.length - 1; idx >= 0; idx -= 1) {
        if (
          messages[idx]?.role === 'user' &&
          textOf([messages[idx]]).includes('[RDT_FORCE_TURN_ERROR]')
        ) {
          triggerIndex = idx;
          break;
        }
      }
      if (triggerIndex >= 0) {
        const hasToolAfterTrigger = messages
          .slice(triggerIndex + 1)
          .some((message) => message?.role === 'tool');
        if (hasToolAfterTrigger) {
          yield {
            type: 'finish',
            reason: { kind: 'error', failure: { message: 'mock forced error', code: 'INTERNAL' } },
          };
          return;
        }
        yield {
          type: 'block-end',
          index: 0,
          block: { type: 'text', text: 'mock：第一段回复后出错' },
        };
        yield {
          type: 'block-end',
          index: 1,
          block: {
            type: 'tool-call',
            id: 'rdt-call-1',
            name: 'read',
            arguments: JSON.stringify({ file_path: 'README.md' }),
          },
        };
        yield { type: 'finish', reason: { kind: 'tool-calls' } };
        return;
      }
      const text = 'mock：已收到';
      yield { type: 'block-end', index: 0, block: { type: 'text', text } };
      yield {
        type: 'usage',
        usage: {
          inputTokens: Math.ceil(textOf(o.messages).length / 4) + 1,
          outputTokens: text.length,
        },
      };
      yield { type: 'finish', reason: { kind: 'stop' } };
    }
  }
  const adapter = new Mock();
  ctx.llm.registerAdapter(['mock'], adapter);
  ctx.provide('rdtMock', adapter);
}
