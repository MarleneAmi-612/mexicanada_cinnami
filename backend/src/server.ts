import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { loadEnvFile } from './config/load-env-file.js';
import { createPgDb } from './db/index.js';
import { migrate } from './db/migrate.js';
import type { AppContext } from './http/context.js';
import { buildRecommender } from './modules/assistant/factory.js';
import { ensureDemoAccount } from './modules/demo/account.js';
import { HttpPeyClient, SimulatedPeyClient } from './modules/payments/pey-client.js';
import { WidgetRegistry } from './modules/registry/registry.js';

loadEnvFile();
const env = loadEnv();
const db = createPgDb(env.DATABASE_URL);
await migrate(db);

const assistant = buildRecommender(env, (e) => console.warn('El modelo falló, uso reglas:', (e as Error).message));
for (const w of assistant.warnings) console.warn(w);
const recommender = assistant.recommender;

const ctx: AppContext = {
  env,
  db,
  pey: env.PEY_MODE === 'real' ? new HttpPeyClient(env.PEY_API_BASE_URL, env.PEY_API_KEY, fetch, 10000, env.PEY_BANK_ACCOUNT_ID || undefined) : new SimulatedPeyClient(),
  recommender,
  registry: new WidgetRegistry(),
  now: () => new Date(),
};

if (env.DEMO_USER_EMAIL) {
  const d = await ensureDemoAccount(ctx, { email: env.DEMO_USER_EMAIL, password: env.DEMO_USER_PASSWORD });
  console.log(`Cuenta de demostración lista (${d.created ? 'creada' : 'ya existía'}${d.seeded ? ', datos cargados' : ''})`);
}

const server = createApp(ctx).listen(env.PORT, () => {
  console.log(`Mexicanada backend en :${env.PORT} (pey: ${env.PEY_MODE}, asistente: ${assistant.label})`);
});

const stop = () => server.close(() => void db.close().then(() => process.exit(0)));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
