import { Hono } from 'hono';
import { createAnthropicClient } from './ai/client.js';
import { createAuth } from './auth.js';
import { createOpenRouterClient } from './ai/openrouter.js';
import { pickAiProvider, readConfig } from './config.js';
import { createNeonDb } from './db/client.js';
import { createApp } from './routes.js';

const config = readConfig();
const provider = pickAiProvider(config);
const ai =
  provider === 'anthropic'
    ? createAnthropicClient(config.anthropicKey!)
    : provider === 'openrouter'
      ? createOpenRouterClient({ apiKey: config.openRouterKey!, model: config.openRouterModel })
      : undefined;
const db = createNeonDb(config.databaseUrl);
const auth = createAuth(db, { secret: config.secret, baseURL: config.baseURL, trustedOrigins: config.trustedOrigins, google: config.google });

// Vercel's Hono preset requires the entrypoint itself to import hono.
const app = new Hono().route(
  '/',
  createApp({
    db,
    auth,
    trustedOrigins: config.trustedOrigins,
    ai,
    aiDailyTurns: config.aiDailyTurns,
  }),
);

export default app;
