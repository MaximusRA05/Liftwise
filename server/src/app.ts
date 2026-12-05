import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Auth } from './auth';
import type { AppDb } from './db/client';
import { user } from './db/schema';
import { handoffTarget } from './handoff';
import { BadRequest, parseSyncRequest, runSync } from './sync/sync';

type Env = { Variables: { userId: string } };

export function createApp({ db, auth, trustedOrigins }: { db: AppDb; auth: Auth; trustedOrigins: string[] }) {
  const app = new Hono<Env>();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => (trustedOrigins.includes(origin) ? origin : null),
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      exposeHeaders: ['set-auth-token'],
    }),
  );

  app.get('/', (c) => c.json({ ok: true, service: 'liftwise-server' }));

  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

  app.get('/mobile-auth', async (c) => {
    const target = handoffTarget(c.req.query('target') ?? null, trustedOrigins);
    if (!target) return c.json({ error: 'untrusted target' }, 400);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    const u = new URL(target);
    if (session) u.searchParams.set('token', session.session.token);
    else u.searchParams.set('error', '1');
    return c.redirect(u.toString(), 302);
  });

  app.use('/api/v1/*', async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: 'unauthorized' }, 401);
    c.set('userId', session.user.id);
    await next();
  });

  app.get('/api/v1/me', async (c) => {
    const [u] = await db.select().from(user).where(eq(user.id, c.get('userId'))).limit(1);
    if (!u) return c.json({ error: 'unauthorized' }, 401);
    return c.json({ id: u.id, email: u.email, name: u.name });
  });

  app.post('/api/v1/sync', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid JSON' }, 400);
    }
    try {
      const req = parseSyncRequest(body);
      return c.json(await runSync(db, c.get('userId'), req));
    } catch (e) {
      if (e instanceof BadRequest) return c.json({ error: e.message }, 400);
      throw e;
    }
  });

  app.delete('/api/v1/account', async (c) => {
    await db.delete(user).where(eq(user.id, c.get('userId')));
    return c.json({ ok: true });
  });

  return app;
}
