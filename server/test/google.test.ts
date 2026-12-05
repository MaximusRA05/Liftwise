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

test('GET /mobile-auth refuses an untrusted target', async () => {
  const { app } = await setup();
  const res = await app.request('/mobile-auth?target=' + encodeURIComponent('https://evil.example/'));
  expect(res.status).toBe(400);
});

test('GET /mobile-auth without a session redirects with error=1', async () => {
  const { app } = await setup();
  const res = await app.request('/mobile-auth?target=' + encodeURIComponent('liftwise://auth-callback'));
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('liftwise://auth-callback?error=1');
});

test('GET /mobile-auth with a session redirects with the token', async () => {
  const { app, signUp } = await setup();
  const token = await signUp();
  const res = await app.request('/mobile-auth?target=' + encodeURIComponent('liftwise://auth-callback'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toMatch(/^liftwise:\/\/auth-callback\?token=./);
});
