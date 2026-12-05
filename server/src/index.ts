import { Hono } from 'hono';
import { createAuth } from './auth.js';
import { readConfig } from './config.js';
import { createNeonDb } from './db/client.js';
import { createApp } from './routes.js';

const config = readConfig();
const db = createNeonDb(config.databaseUrl);
const auth = createAuth(db, { secret: config.secret, baseURL: config.baseURL, trustedOrigins: config.trustedOrigins, google: config.google });

// Vercel's Hono preset requires the entrypoint itself to import hono.
const app = new Hono().route('/', createApp({ db, auth, trustedOrigins: config.trustedOrigins }));

export default app;
