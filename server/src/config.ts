export interface Config {
  databaseUrl: string;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  google?: { clientId: string; clientSecret: string };
  anthropicKey?: string;
  openRouterKey?: string;
  openRouterModel: string;
  aiProvider?: 'anthropic' | 'openrouter';
  aiDailyTurns: number;
}

/** OpenRouter's auto router picks a model per request, as Bitewise's free default does. */
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/auto-beta';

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
    openRouterModel: env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL,
    ...(env.AI_PROVIDER === 'anthropic' || env.AI_PROVIDER === 'openrouter' ? { aiProvider: env.AI_PROVIDER } : {}),
    ...(env.OPENROUTER_API_KEY ? { openRouterKey: env.OPENROUTER_API_KEY } : {}),
    ...(env.ANTHROPIC_API_KEY ? { anthropicKey: env.ANTHROPIC_API_KEY } : {}),
    ...(clientId && clientSecret ? { google: { clientId, clientSecret } } : {}),
  };
}

/** Which AI provider to use: explicit AI_PROVIDER wins (undefined if its key is missing), else Anthropic, else OpenRouter. */
export function pickAiProvider(
  c: Pick<Config, 'anthropicKey' | 'openRouterKey' | 'aiProvider'>,
): 'anthropic' | 'openrouter' | undefined {
  if (c.aiProvider === 'anthropic') return c.anthropicKey ? 'anthropic' : undefined;
  if (c.aiProvider === 'openrouter') return c.openRouterKey ? 'openrouter' : undefined;
  if (c.anthropicKey) return 'anthropic';
  if (c.openRouterKey) return 'openrouter';
  return undefined;
}
