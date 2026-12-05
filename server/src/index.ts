import { createApp } from './routes.js';
import { createAuth } from './auth.js';
import { readConfig } from './config.js';
import { createNeonDb } from './db/client.js';

const config = readConfig();
const db = createNeonDb(config.databaseUrl);
const auth = createAuth(db, { secret: config.secret, baseURL: config.baseURL, trustedOrigins: config.trustedOrigins, google: config.google });
const app = createApp({ db, auth, trustedOrigins: config.trustedOrigins });

export default app;
