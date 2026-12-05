import { beforeAll, describe, expect, it } from 'vitest';
import { count, eq } from 'drizzle-orm';
import { syncRows } from '../src/db/schema';
import { del, row, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
let a: string;
beforeAll(async () => {
  t = await setup();
  a = await t.signUp();
});

describe('auth', () => {
  it('signs up, serves /me with bearer, 401 without', async () => {
    const res = await t.app.request('/api/v1/me', { headers: { Authorization: `Bearer ${a}` } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email: expect.stringContaining('@'), name: expect.any(String) });
    expect((await t.app.request('/api/v1/me')).status).toBe(401);
    expect((await t.post(null, '/api/v1/sync', {})).status).toBe(401);
  });
});

describe('sync', () => {
  it('push then pull returns rows with increasing revs and a stable cursor', async () => {
    const tok = await t.signUp();
    const first = await t.sync(tok, { rows: [row('a', 1), row('b', 2), row('c', 3)] });
    expect(first.status).toBe(200);
    const pull = await t.sync(tok, { since: 0 });
    expect(pull.body.rows.map((r: any) => r.id)).toEqual(['a', 'b', 'c']);
    expect(pull.body.more).toBe(false);
    expect(pull.body.rev).toBeGreaterThan(0);
    const next = await t.sync(tok, { since: pull.body.rev });
    expect(next.body.rows).toEqual([]);
    expect(next.body.rev).toBe(pull.body.rev);
  });

  it('older updatedAt ignored, newer replaces', async () => {
    const tok = await t.signUp();
    await t.sync(tok, { rows: [row('x', 10, { v: 'ten' })] });
    await t.sync(tok, { rows: [row('x', 5, { v: 'five' })] });
    let p = await t.sync(tok, {});
    expect(p.body.rows[0].data).toEqual({ v: 'ten' });
    await t.sync(tok, { rows: [row('x', 20, { v: 'twenty' })] });
    p = await t.sync(tok, {});
    expect(p.body.rows).toHaveLength(1);
    expect(p.body.rows[0].data).toEqual({ v: 'twenty' });
  });

  it('tombstones: newer deletes, older ignored; stale row ignored, newer revives', async () => {
    const tok = await t.signUp();
    await t.sync(tok, { rows: [row('x', 10)] });
    await t.sync(tok, { deletes: [del('x', 5)] });
    let p = await t.sync(tok, {});
    expect(p.body.rows).toHaveLength(1);
    expect(p.body.deletes).toHaveLength(0);

    await t.sync(tok, { deletes: [del('x', 10)] });
    p = await t.sync(tok, {});
    expect(p.body.rows).toHaveLength(0);
    expect(p.body.deletes).toEqual([{ tbl: 'exercises', id: 'x', deletedAt: 10 }]);

    await t.sync(tok, { rows: [row('x', 8)] });
    p = await t.sync(tok, {});
    expect(p.body.deletes).toHaveLength(1);
    expect(p.body.rows).toHaveLength(0);

    await t.sync(tok, { rows: [row('x', 30)] });
    p = await t.sync(tok, {});
    expect(p.body.deletes).toHaveLength(0);
    expect(p.body.rows[0].updatedAt).toBe(30);
  });

  it('duplicate keys in one request keep the newest', async () => {
    const tok = await t.signUp();
    const r = await t.sync(tok, { rows: [row('d', 5, { v: 5 }), row('d', 9, { v: 9 }), row('d', 7, { v: 7 })] });
    expect(r.status).toBe(200);
    const p = await t.sync(tok, {});
    expect(p.body.rows).toHaveLength(1);
    expect(p.body.rows[0].data).toEqual({ v: 9 });
  });

  it('isolates users', async () => {
    const ta = await t.signUp();
    const tb = await t.signUp();
    await t.sync(ta, { rows: [row('same', 1, { who: 'a' }), row('onlyA', 1)] });
    expect((await t.sync(tb, {})).body.rows).toEqual([]);
    await t.sync(tb, { rows: [row('same', 1, { who: 'b' })] });
    const pa = await t.sync(ta, {});
    const pb = await t.sync(tb, {});
    expect(pa.body.rows.find((r: any) => r.id === 'same').data).toEqual({ who: 'a' });
    expect(pb.body.rows).toHaveLength(1);
    expect(pb.body.rows[0].data).toEqual({ who: 'b' });
  });

  it('pages pulls at 1000', async () => {
    const tok = await t.signUp();
    for (let k = 0; k < 3; k++) {
      const rows = Array.from({ length: 500 }, (_, i) => row(`r${k}-${i}`, 1));
      expect((await t.sync(tok, { rows })).status).toBe(200);
    }
    const p1 = await t.sync(tok, { since: 0 });
    expect(p1.body.rows).toHaveLength(1000);
    expect(p1.body.more).toBe(true);
    const p2 = await t.sync(tok, { since: p1.body.rev });
    expect(p2.body.rows).toHaveLength(500);
    expect(p2.body.more).toBe(false);
  });

  it('rejects invalid requests with 400', async () => {
    const tok = await t.signUp();
    const bad: unknown[] = [
      { rows: [{ ...row('a', 1), tbl: 'nope' }] },
      { rows: [row('x'.repeat(65), 1)] },
      { rows: [row('a', -1)] },
      { rows: [row('a', 1.5)] },
      { rows: Array.from({ length: 501 }, (_, i) => row(`r${i}`, 1)) },
      { rows: [{ ...row('a', 1), data: 'str' }] },
      { rows: [{ ...row('a', 1), data: [1] }] },
    ];
    for (const b of bad) expect((await t.sync(tok, b as any)).status).toBe(400);
    expect((await t.post(tok, '/api/v1/sync', 'not json', true)).status).toBe(400);
  });
});

describe('account deletion', () => {
  it('removes sync rows and invalidates the token', async () => {
    const tok = await t.signUp();
    await t.sync(tok, { rows: [row('a', 1)] });
    const me = await (await t.app.request('/api/v1/me', { headers: { Authorization: `Bearer ${tok}` } })).json();
    const res = await t.app.request('/api/v1/account', { method: 'DELETE', headers: { Authorization: `Bearer ${tok}` } });
    expect(res.status).toBe(200);
    const [cnt] = await t.db.select({ n: count() }).from(syncRows).where(eq(syncRows.userId, (me as any).id));
    expect(cnt?.n).toBe(0);
    expect((await t.app.request('/api/v1/me', { headers: { Authorization: `Bearer ${tok}` } })).status).toBe(401);
  });
});
