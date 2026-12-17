import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { getCookie, deleteCookie, setCookie } from 'hono/cookie';
import { cors } from 'hono/cors';
import type { Auth } from './auth.js';
import type { AppDb } from './db/client.js';
import { aiUsage, user } from './db/schema.js';
import { Anthropic, type AiClient, type AiMode } from './ai/client.js';
import { AiUpstreamError } from './ai/openrouter.js';
import { handoffTarget } from './handoff.js';
import { renderLandingPage } from './landing.js';
import { BadRequest, parseSyncRequest, runSync } from './sync/sync.js';

type Env = { Variables: { userId: string } };

const MAX_AI_BODY = 400 * 1024;

export function createApp({
  db,
  auth,
  trustedOrigins,
  ai,
  aiDailyTurns = 150,
}: {
  db: AppDb;
  auth: Auth;
  trustedOrigins: string[];
  ai?: AiClient;
  aiDailyTurns?: number;
}) {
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

  app.get('/', (c) => c.html(renderLandingPage(process.env.APK_DOWNLOAD_URL)));
  app.get('/health', (c) => c.json({ ok: true, service: 'liftwise-server' }));

  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

  const HANDOFF = 'lw_handoff';
  const secure = auth.options.baseURL?.toString().startsWith('https://') ?? false;
  const validNonce = (n: string | undefined): n is string => !!n && n.length <= 128 && /^[A-Za-z0-9_-]+$/.test(n);
  const withParams = (target: string, params: Record<string, string>) => {
    const u = new URL(target);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return u.toString();
  };

  // Step 1 of the browser flow: the better-auth state cookie must land in THIS browser, so the server starts OAuth.
  app.get('/mobile-auth/start', async (c) => {
    const raw = c.req.query('target') ?? null;
    const target = handoffTarget(raw, trustedOrigins);
    const n = c.req.query('n');
    if (!target || !validNonce(n)) return c.json({ error: 'bad request' }, 400);
    const back = `/mobile-auth?target=${encodeURIComponent(target)}`;
    let res: Response;
    try {
      res = (await auth.api.signInSocial({
        body: { provider: 'google', callbackURL: back, errorCallbackURL: back, disableRedirect: true },
        asResponse: true,
        headers: c.req.raw.headers,
      })) as Response;
    } catch {
      return c.redirect(withParams(target, { error: 'not_configured' }), 302);
    }
    const json = (await res.json().catch(() => ({}))) as { url?: string };
    if (!res.ok || !json.url) return c.redirect(withParams(target, { error: 'not_configured' }), 302);
    for (const sc of res.headers.getSetCookie()) c.header('Set-Cookie', sc, { append: true });
    setCookie(c, HANDOFF, n, { httpOnly: true, sameSite: 'Lax', maxAge: 600, path: '/', secure });
    return c.redirect(json.url, 302);
  });

  // Step 2: Google sent the browser back. Only hand the token over when this browser started the flow.
  app.get('/mobile-auth', async (c) => {
    const target = handoffTarget(c.req.query('target') ?? null, trustedOrigins);
    if (!target) return c.json({ error: 'untrusted target' }, 400);
    const n = getCookie(c, HANDOFF);
    if (!validNonce(n)) return c.json({ error: 'no sign-in in progress' }, 400);
    deleteCookie(c, HANDOFF, { path: '/', secure });
    const error = c.req.query('error');
    if (error) return c.redirect(withParams(target, { error, n }), 302);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.redirect(withParams(target, { error: '1', n }), 302);
    // The app keeps the bearer token; the browser must not keep a 30-day session.
    for (const name of ['better-auth.session_token', 'better-auth.session_data', 'better-auth.dont_remember']) {
      deleteCookie(c, name, { path: '/' });
      deleteCookie(c, `__Secure-${name}`, { path: '/', secure: true });
    }
    return c.redirect(withParams(target, { token: session.session.token, n }), 302);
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

  app.post('/api/v1/ai/turn', async (c) => {
    if (!ai) return c.json({ error: 'ai_not_configured' }, 503);
    const text = await c.req.text();
    if (text.length > MAX_AI_BODY) return c.json({ error: 'body too large' }, 400);
    let body: any;
    try {
      body = JSON.parse(text);
    } catch {
      return c.json({ error: 'invalid JSON' }, 400);
    }
    const mode: unknown = body?.mode;
    const messages: unknown = body?.messages;
    if (mode !== 'chat' && mode !== 'coach') return c.json({ error: 'bad mode' }, 400);
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 200) {
      return c.json({ error: 'messages must have 1 to 200 items' }, 400);
    }
    // Only role + content go upstream; the system prompt and tools are the server's.
    const clean = messages.map((m: any) => ({ role: m?.role, content: m?.content }));
    if (clean.some((m) => (m.role !== 'user' && m.role !== 'assistant') || m.content == null)) {
      return c.json({ error: 'bad message' }, 400);
    }
    const userId = c.get('userId');
    const day = new Date().toISOString().slice(0, 10);
    const [used] = await db.select().from(aiUsage).where(and(eq(aiUsage.userId, userId), eq(aiUsage.day, day))).limit(1);
    if ((used?.turns ?? 0) >= aiDailyTurns) return c.json({ error: 'daily_limit' }, 429);
    try {
      const message = await ai.turn({ mode: mode as AiMode, messages: clean as never });
      const out = message.usage?.output_tokens ?? 0;
      await db
        .insert(aiUsage)
        .values({ userId, day, turns: 1, outputTokens: out })
        .onConflictDoUpdate({
          target: [aiUsage.userId, aiUsage.day],
          set: { turns: sql`${aiUsage.turns} + 1`, outputTokens: sql`${aiUsage.outputTokens} + ${out}` },
        });
      if (message.stop_reason === 'refusal') return c.json({ refusal: true });
      return c.json({ content: message.content, stop_reason: message.stop_reason, usage: message.usage });
    } catch (e) {
      if (e instanceof AiUpstreamError) return c.json({ error: e.status === 429 ? 'rate_limited' : 'ai_unavailable' }, e.status === 429 ? 429 : 502);
      if (e instanceof Anthropic.RateLimitError) return c.json({ error: 'rate_limited' }, 429);
      if (e instanceof Anthropic.APIError) return c.json({ error: 'ai_unavailable' }, 502);
      throw e;
    }
  });

  app.delete('/api/v1/account', async (c) => {
    await db.delete(user).where(eq(user.id, c.get('userId')));
    return c.json({ ok: true });
  });

  return app;
}
