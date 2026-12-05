import { createApp } from './app';
import { createAuth } from './auth';
import { readConfig } from './config';
import { createNeonDb } from './db/client';

const config = readConfig();
const db = createNeonDb(config.databaseUrl);
const auth = createAuth(db, { secret: config.secret, baseURL: config.baseURL, trustedOrigins: config.trustedOrigins, google: config.google });
const app = createApp({ db, auth, trustedOrigins: config.trustedOrigins });

export default app;
