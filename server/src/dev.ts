import { serve } from '@hono/node-server';

process.loadEnvFile('.env');
const { default: app } = await import('./index');
serve({ fetch: app.fetch, port: 3000, hostname: '0.0.0.0' });
console.log('liftwise-server on http://localhost:3000');
