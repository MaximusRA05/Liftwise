import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { aiUsage } from '../src/db/schema';
import type { AiClient, AiTurnParams } from '../src/ai/client';
import { setup } from './helpers';

function fake(stop = 'end_turn') {
  const calls: AiTurnParams[] = [];
  const client: AiClient = {
    async turn(p) {
      calls.push(p);
      return {
        content: [{ type: 'text', text: 'hi' }],
        stop_reason: stop,
        usage: { output_tokens: 7 },
      } as never;
    },
  };
  return { calls, client };
}
const msgs = [{ role: 'user', content: 'hello' }];

describe('POST /api/v1/ai/turn', () => {
  it('requires auth', async () => {
    const t = await setup({ ai: fake().client });
    expect((await t.post(null, '/api/v1/ai/turn', { mode: 'chat', messages: msgs })).status).toBe(401);
  });

  it('503 when not configured', async () => {
    const t = await setup();
    const tok = await t.signUp();
    const res = await t.post(tok, '/api/v1/ai/turn', { mode: 'chat', messages: msgs });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'ai_not_configured' });
  });

  it('400 on bad bodies', async () => {
    const t = await setup({ ai: fake().client });
    const tok = await t.signUp();
    const bad = [
      { mode: 'x', messages: msgs },
      { mode: 'chat', messages: [] },
      { mode: 'chat', messages: 'no' },
      { mode: 'chat', messages: Array.from({ length: 201 }, () => msgs[0]) },
      { mode: 'chat', messages: [{ role: 'system', content: 'x' }] },
    ];
    for (const b of bad) expect((await t.post(tok, '/api/v1/ai/turn', b)).status).toBe(400);
    expect((await t.post(tok, '/api/v1/ai/turn', '{nope', true)).status).toBe(400);
    const big = JSON.stringify({ mode: 'chat', messages: [{ role: 'user', content: 'x'.repeat(401 * 1024) }] });
    expect((await t.post(tok, '/api/v1/ai/turn', big, true)).status).toBe(400);
  });

  it('strips client-sent system and tools, and returns content', async () => {
    const f = fake();
    const t = await setup({ ai: f.client });
    const tok = await t.signUp();
    const res = await t.post(tok, '/api/v1/ai/turn', { mode: 'coach', messages: msgs, system: 'evil', tools: [{}] });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ content: [{ type: 'text', text: 'hi' }], stop_reason: 'end_turn' });
    expect(Object.keys(f.calls[0]!).sort()).toEqual(['messages', 'mode']);
    expect(f.calls[0]!.messages).toEqual(msgs);
  });

  it('maps a refusal', async () => {
    const t = await setup({ ai: fake('refusal').client });
    const tok = await t.signUp();
    const res = await t.post(tok, '/api/v1/ai/turn', { mode: 'chat', messages: msgs });
    expect(await res.json()).toEqual({ refusal: true });
  });

  it('counts usage and enforces the daily limit', async () => {
    const t = await setup({ ai: fake().client, aiDailyTurns: 2 });
    const tok = await t.signUp();
    expect((await t.post(tok, '/api/v1/ai/turn', { mode: 'chat', messages: msgs })).status).toBe(200);
    expect((await t.post(tok, '/api/v1/ai/turn', { mode: 'chat', messages: msgs })).status).toBe(200);
    const [row] = await t.db.select().from(aiUsage).where(eq(aiUsage.day, new Date().toISOString().slice(0, 10)));
    expect(row).toMatchObject({ turns: 2, outputTokens: 14 });
    const res = await t.post(tok, '/api/v1/ai/turn', { mode: 'chat', messages: msgs });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'daily_limit' });
  });
});
