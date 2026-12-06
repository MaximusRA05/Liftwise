import type Anthropic from '@anthropic-ai/sdk';
import type { AiClient } from './client.js';
import { CHAT_PROMPT, COACH_PROMPT } from './prompts.js';
import { CHAT_TOOLS } from './tools.js';

const URL = 'https://openrouter.ai/api/v1/chat/completions';

export class AiUpstreamError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AiUpstreamError';
  }
}

type Block = { type: string; [k: string]: unknown };
type OaMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: unknown[] }
  | { role: 'tool'; tool_call_id: string; content: string };

function toolResultText(b: Block): string {
  const c = b.content;
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x?.type === 'text').map((x) => x.text).join('\n') : '';
  return b.is_error ? `ERROR: ${text}` : text;
}

export function toOpenAiMessages(system: string, history: Anthropic.Beta.BetaMessageParam[]): OaMessage[] {
  const out: OaMessage[] = [{ role: 'system', content: system }];
  for (const m of history) {
    if (typeof m.content === 'string') {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    const blocks = m.content as unknown as Block[];
    if (m.role === 'user') {
      for (const b of blocks) {
        if (b.type === 'tool_result') {
          out.push({ role: 'tool', tool_call_id: String(b.tool_use_id), content: toolResultText(b) });
        }
      }
      const text = blocks.filter((b) => b.type === 'text').map((b) => String(b.text)).join('\n');
      if (text) out.push({ role: 'user', content: text });
    } else {
      const text = blocks.filter((b) => b.type === 'text').map((b) => String(b.text)).join('\n');
      const calls = blocks
        .filter((b) => b.type === 'tool_use')
        .map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      out.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
    }
  }
  return out;
}

const OA_TOOLS = CHAT_TOOLS.map((t) => ({
  type: 'function' as const,
  function: { name: t.name, description: t.description, parameters: t.input_schema },
}));

export function createOpenRouterClient(opts: { apiKey: string; model: string; fetch?: typeof fetch }): AiClient {
  const doFetch = opts.fetch ?? fetch;
  return {
    async turn({ mode, messages }) {
      const body = {
        model: opts.model,
        max_tokens: 4000,
        messages: toOpenAiMessages(mode === 'chat' ? CHAT_PROMPT : COACH_PROMPT, messages),
        ...(mode === 'chat' ? { tools: OA_TOOLS } : {}),
      };
      let res: Response;
      try {
        res = await doFetch(URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${opts.apiKey}`,
            'Content-Type': 'application/json',
            'X-OpenRouter-Title': 'Liftwise',
          },
          body: JSON.stringify(body),
        });
      } catch {
        throw new AiUpstreamError(502, 'OpenRouter request failed');
      }
      if (!res.ok) throw new AiUpstreamError(res.status === 429 ? 429 : 502, `OpenRouter returned ${res.status}`);
      let data: any;
      try {
        data = await res.json();
      } catch {
        throw new AiUpstreamError(502, 'OpenRouter returned invalid JSON');
      }
      const choice = data?.choices?.[0];
      if (data?.error || !choice) throw new AiUpstreamError(502, 'OpenRouter returned no choices');

      const content: unknown[] = [];
      const text = choice.message?.content;
      if (typeof text === 'string' && text) content.push({ type: 'text', text });
      for (const call of choice.message?.tool_calls ?? []) {
        let input: unknown = {};
        try {
          const parsed = JSON.parse(call.function?.arguments ?? '{}');
          if (parsed && typeof parsed === 'object') input = parsed;
        } catch {
          /* leave {} so the app's validator returns an is_error result */
        }
        content.push({ type: 'tool_use', id: call.id, name: call.function?.name, input });
      }
      const fr = choice.finish_reason;
      const stop_reason =
        fr === 'content_filter' ? 'refusal' : fr === 'tool_calls' ? 'tool_use' : fr === 'length' ? 'max_tokens' : 'end_turn';
      // Anthropic-shaped on purpose: the app and route only read content, stop_reason and usage.
      return {
        id: String(data.id ?? 'openrouter'),
        type: 'message',
        role: 'assistant',
        model: String(data.model ?? opts.model),
        content,
        stop_reason,
        stop_sequence: null,
        usage: { input_tokens: data.usage?.prompt_tokens ?? 0, output_tokens: data.usage?.completion_tokens ?? 0 },
      } as unknown as Anthropic.Beta.BetaMessage;
    },
  };
}
