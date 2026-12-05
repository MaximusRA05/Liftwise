import { expect, test } from 'vitest';
import { readConfig } from '../src/config';
import { handoffTarget } from '../src/handoff';
import { setup } from './helpers';

const base = { DATABASE_URL: 'x', BETTER_AUTH_SECRET: 's'.repeat(32), BETTER_AUTH_URL: 'http://localhost:3000' };

test('google is off without both env vars', () => {
  expect(readConfig({ ...base }).google).toBeUndefined();
  expect(readConfig({ ...base, GOOGLE_CLIENT_ID: 'id' }).google).toBeUndefined();
  expect(readConfig({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec' }).google).toEqual({
    clientId: 'id',
    clientSecret: 'sec',
  });
});

test('handoff allows the app scheme and trusted web origins only', () => {
  const trusted = ['http://localhost:8081'];
  expect(handoffTarget('liftwise://auth-callback', trusted)).toBe('liftwise://auth-callback');
  expect(handoffTarget('http://localhost:8081/auth-callback', trusted)).toBe('http://localhost:8081/auth-callback');
  expect(handoffTarget('https://evil.example/steal', trusted)).toBeNull();
  expect(handoffTarget('javascript:alert(1)', trusted)).toBeNull();
  expect(handoffTarget(null, trusted)).toBeNull();
});

test('handoff allows exp:// targets outside production only', () => {
  const url = 'exp://192.168.1.5:8081/--/auth-callback';
  expect(handoffTarget(url, [])).toBe(url);
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    expect(handoffTarget(url, [])).toBeNull();
    expect(handoffTarget('liftwise://auth-callback', [])).toBe('liftwise://auth-callback');
  } finally {
    process.env.NODE_ENV = prev;
  }
});

const T = encodeURIComponent('liftwise://auth-callback');
const G = { clientId: 'fake-id.apps.googleusercontent.com', clientSecret: 'fake-secret' };
const setCookies = (res: Response) => res.headers.getSetCookie();

async function browserSession(app: any, n = 1) {
  const res: Response = await app.request('/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `b${n}@example.com`, password: 'password123', name: 'B' }),
  });
  return setCookies(res).map((c) => c.split(';')[0]).join('; ');
}

test('GET /mobile-auth/start refuses an untrusted target and bad nonces', async () => {
  const { app } = await setup({ google: G });
  const bad = encodeURIComponent('https://evil.example/');
  expect((await app.request(`/mobile-auth/start?target=${bad}&n=abc`)).status).toBe(400);
  expect((await app.request(`/mobile-auth/start?target=${T}`)).status).toBe(400);
  expect((await app.request(`/mobile-auth/start?target=${T}&n=`)).status).toBe(400);
  expect((await app.request(`/mobile-auth/start?target=${T}&n=${'a'.repeat(129)}`)).status).toBe(400);
  expect((await app.request(`/mobile-auth/start?target=${T}&n=a%20b%3Cx`)).status).toBe(400);
});

test('GET /mobile-auth/start sets the handoff cookie, forwards the state cookie, goes to Google', async () => {
  const { app } = await setup({ google: G });
  const res = await app.request(`/mobile-auth/start?target=${T}&n=nonce_123-ABC`);
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toMatch(/^https:\/\/accounts\.google\.com\//);
  const cookies = setCookies(res);
  const h = cookies.find((c) => c.startsWith('lw_handoff=nonce_123-ABC'));
  expect(h).toBeTruthy();
  expect(h).toMatch(/HttpOnly/i);
  expect(h).toMatch(/SameSite=Lax/i);
  expect(h).toMatch(/Max-Age=600/i);
  expect(cookies.some((c) => /state/i.test(c.split('=')[0] ?? ''))).toBe(true);
});

test('GET /mobile-auth/start without google redirects with error=not_configured', async () => {
  const { app } = await setup();
  const res = await app.request(`/mobile-auth/start?target=${T}&n=abc`);
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('liftwise://auth-callback?error=not_configured');
});

test('GET /mobile-auth refuses an untrusted target', async () => {
  const { app } = await setup();
  const res = await app.request('/mobile-auth?target=' + encodeURIComponent('https://evil.example/'));
  expect(res.status).toBe(400);
});

test('GET /mobile-auth without lw_handoff is 400 and leaks no token, even with a session', async () => {
  const { app } = await setup();
  const cookie = await browserSession(app);
  const res = await app.request('/mobile-auth?target=' + T, { headers: { Cookie: cookie } });
  expect(res.status).toBe(400);
  expect(res.headers.get('location')).toBeNull();
  expect(await res.text()).not.toMatch(/token/i);
});

test('GET /mobile-auth with handoff and no session redirects with error=1 and n', async () => {
  const { app } = await setup();
  const res = await app.request('/mobile-auth?target=' + T, { headers: { Cookie: 'lw_handoff=n1' } });
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('liftwise://auth-callback?error=1&n=n1');
});

test('GET /mobile-auth with handoff and session returns token and n, clears handoff, expires session cookies', async () => {
  const { app } = await setup();
  const cookie = await browserSession(app);
  const res = await app.request('/mobile-auth?target=' + T, { headers: { Cookie: `${cookie}; lw_handoff=n2` } });
  expect(res.status).toBe(302);
  const loc = new URL(res.headers.get('location')!);
  expect(loc.searchParams.get('token')).toBeTruthy();
  expect(loc.searchParams.get('n')).toBe('n2');
  const cookies = setCookies(res);
  expect(cookies.some((c) => /^lw_handoff=;/.test(c) && /Max-Age=0/i.test(c))).toBe(true);
  expect(cookies.some((c) => /session_token=;/.test(c) && /Max-Age=0/i.test(c))).toBe(true);
  expect(cookies.some((c) => /^__Secure-better-auth\.session_token=;/.test(c))).toBe(true);
});

test('GET /mobile-auth forwards an error param with n', async () => {
  const { app } = await setup();
  const res = await app.request('/mobile-auth?error=account_not_linked&target=' + T, { headers: { Cookie: 'lw_handoff=n3' } });
  expect(res.headers.get('location')).toBe('liftwise://auth-callback?error=account_not_linked&n=n3');
});
