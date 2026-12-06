import { describe, expect, it } from 'vitest';
import { AiUpstreamError, createOpenRouterClient } from '../src/ai/openrouter';
import { pickAiProvider } from '../src/config';
import { setup } from './helpers';

function mk(reply: unknown | (() => Response), status = 200) {
  const reqs: { url: string; init: any; body: any }[] = [];
  const f = (async (url: string, init: any) => {
    reqs.push({ url, init, body: JSON.parse(init.body) });
    if (typeof reply === 'function') return (reply as () => Response)();
    return new Response(JSON.stringify(reply), { status });
  }) as unknown as typeof fetch;
  return { reqs, client: createOpenRouterClient({ apiKey: 'sk-secret', model: 'm/x', fetch: f }) };
}
const ok = (message: any, finish_reason = 'stop', usage: any = { completion_tokens: 5 }) => ({
  id: 'g1',
  choices: [{ message, finish_reason }],
  usage,
});

describe('openrouter request', () => {
  it('translates history, puts system first, sends tools in chat only', async () => {
    const { reqs, client } = mk(ok({ content: 'hi' }));
    const history: any[] = [
      { role: 'user', content: 'plan' },
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: 'hmm', signature: 's' },
          { type: 'redacted_thinking', data: 'x' },
          { type: 'text', text: 'looking' },
          { type: 'tool_use', id: 'a', name: 'get_profile', input: {} },
          { type: 'tool_use', id: 'b', name: 'list_exercises', input: { query: 'sq' } },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'also this' },
          { type: 'tool_result', tool_use_id: 'a', content: 'kg' },
          { type: 'tool_result', tool_use_id: 'b', content: [{ type: 'text', text: 'bad' }], is_error: true },
        ],
      },
    ];
    await client.turn({ mode: 'chat', messages: history });
    const r = reqs[0]!;
    expect(r.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(r.init.headers.Authorization).toBe('Bearer sk-secret');
    expect(r.init.headers['X-OpenRouter-Title']).toBe('Liftwise');
    expect(r.body.model).toBe('m/x');
    expect(r.body.max_tokens).toBe(4000);
    expect(r.body.messages[0].role).toBe('system');
    expect(r.body.messages.slice(1)).toEqual([
      { role: 'user', content: 'plan' },
      {
        role: 'assistant',
        content: 'looking',
        tool_calls: [
          { id: 'a', type: 'function', function: { name: 'get_profile', arguments: '{}' } },
          { id: 'b', type: 'function', function: { name: 'list_exercises', arguments: '{"query":"sq"}' } },
        ],
      },
      { role: 'tool', tool_call_id: 'a', content: 'kg' },
      { role: 'tool', tool_call_id: 'b', content: 'ERROR: bad' },
      { role: 'user', content: 'also this' },
    ]);
    expect(r.body.tools.length).toBeGreaterThan(0);
    expect(r.body.tools[0]).toMatchObject({ type: 'function', function: { name: 'get_profile', parameters: expect.any(Object) } });
    expect(JSON.stringify(r.body.tools)).not.toContain('strict');
    expect(r.body.tool_choice).toBeUndefined();

    await client.turn({ mode: 'coach', messages: [{ role: 'user', content: 'x' }] });
    expect(reqs[1]!.body.tools).toBeUndefined();
  });

  it('null content for tool-only assistant turns', async () => {
    const { reqs, client } = mk(ok({ content: 'k' }));
    await client.turn({
      mode: 'chat',
      messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'n', input: {} }] } as any],
    });
    expect(reqs[0]!.body.messages[1].content).toBeNull();
  });
});

describe('openrouter response', () => {
  it('builds text and tool_use blocks', async () => {
    const { client } = mk(
      ok(
        {
          content: 'ok',
          tool_calls: [
            { id: 'c1', type: 'function', function: { name: 'get_profile', arguments: '{"a":1}' } },
            { id: 'c2', type: 'function', function: { name: 'x', arguments: '{nope' } },
          ],
        },
        'tool_calls',
      ),
    );
    const m = await client.turn({ mode: 'chat', messages: [{ role: 'user', content: 'q' }] });
    expect(m.content).toEqual([
      { type: 'text', text: 'ok' },
      { type: 'tool_use', id: 'c1', name: 'get_profile', input: { a: 1 } },
      { type: 'tool_use', id: 'c2', name: 'x', input: {} },
    ]);
    expect(m.stop_reason).toBe('tool_use');
    expect(m.usage.output_tokens).toBe(5);
  });

  it('maps finish reasons and missing usage', async () => {
    for (const [fr, want] of [['length', 'max_tokens'], ['content_filter', 'refusal'], ['stop', 'end_turn'], ['weird', 'end_turn']]) {
      const { client } = mk(ok({ content: 'x' }, fr, null));
      const m = await client.turn({ mode: 'coach', messages: [{ role: 'user', content: 'q' }] });
      expect(m.stop_reason).toBe(want);
      expect(m.usage.output_tokens).toBe(0);
    }
  });
});

describe('openrouter errors', () => {
  const run = (c: ReturnType<typeof mk>['client']) => c.turn({ mode: 'coach', messages: [{ role: 'user', content: 'q' }] });
  it('maps statuses', async () => {
    await expect(run(mk({ error: 'sk-secret' }, 429).client)).rejects.toMatchObject({ status: 429 });
    const e = await run(mk({ error: 'sk-secret boom' }, 500).client).catch((x) => x);
    expect(e).toBeInstanceOf(AiUpstreamError);
    expect(e.status).toBe(502);
    expect(e.message).not.toContain('sk-secret');
  });
  it('network error, error body and no choices are 502', async () => {
    await expect(run(mk(() => { throw new Error('net'); }).client)).rejects.toMatchObject({ status: 502 });
    await expect(run(mk({ error: { message: 'x' } }).client)).rejects.toMatchObject({ status: 502 });
    await expect(run(mk({ choices: [] }).client)).rejects.toMatchObject({ status: 502 });
  });
});

describe('pickAiProvider', () => {
  it('follows the rules', () => {
    expect(pickAiProvider({})).toBeUndefined();
    expect(pickAiProvider({ anthropicKey: 'a', openRouterKey: 'o' })).toBe('anthropic');
    expect(pickAiProvider({ openRouterKey: 'o' })).toBe('openrouter');
    expect(pickAiProvider({ anthropicKey: 'a', openRouterKey: 'o', aiProvider: 'openrouter' })).toBe('openrouter');
    expect(pickAiProvider({ anthropicKey: 'a', aiProvider: 'openrouter' })).toBeUndefined();
    expect(pickAiProvider({ openRouterKey: 'o', aiProvider: 'anthropic' })).toBeUndefined();
  });
});

describe('route', () => {
  it('maps AiUpstreamError', async () => {
    for (const [status, err, want] of [[429, 'rate_limited', 429], [502, 'ai_unavailable', 502]] as const) {
      const t = await setup({ ai: { turn: async () => { throw new AiUpstreamError(status, 'x'); } } });
      const tok = await t.signUp();
      const res = await t.post(tok, '/api/v1/ai/turn', { mode: 'chat', messages: [{ role: 'user', content: 'hi' }] });
      expect(res.status).toBe(want);
      expect(await res.json()).toEqual({ error: err });
    }
  });
});
