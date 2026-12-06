export interface Config {
  databaseUrl: string;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  google?: { clientId: string; clientSecret: string };
  anthropicKey?: string;
  aiDailyTurns: number;
}

const DEV_ORIGINS = ['http://localhost:8081', 'http://127.0.0.1:8081', 'http://localhost:19006'];

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const need = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`Missing env var ${k}`);
    return v;
  };
  const listed = (env.TRUSTED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  return {
    databaseUrl: need('DATABASE_URL'),
    secret: need('BETTER_AUTH_SECRET'),
    baseURL: need('BETTER_AUTH_URL'),
    trustedOrigins: env.NODE_ENV === 'production' ? listed : [...listed, ...DEV_ORIGINS],
    aiDailyTurns: Number(env.AI_DAILY_TURNS) > 0 ? Math.floor(Number(env.AI_DAILY_TURNS)) : 150,
    ...(env.ANTHROPIC_API_KEY ? { anthropicKey: env.ANTHROPIC_API_KEY } : {}),
    ...(clientId && clientSecret ? { google: { clientId, clientSecret } } : {}),
  };
}
