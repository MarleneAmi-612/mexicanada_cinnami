import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { loadEnvFile } from './config/load-env-file.js';
import { createPgDb } from './db/index.js';
import { migrate } from './db/migrate.js';
import type { AppContext } from './http/context.js';
import { FallbackRecommender, LlmRecommender } from './modules/assistant/llm-recommender.js';
import type { Recommender } from './modules/assistant/recommender.js';
import { RulesRecommender } from './modules/assistant/rules-recommender.js';
import { HttpPeyClient, SimulatedPeyClient } from './modules/payments/pey-client.js';
import { WidgetRegistry } from './modules/registry/registry.js';

loadEnvFile();
const env = loadEnv();
const db = createPgDb(env.DATABASE_URL);
await migrate(db);

const rules = new RulesRecommender();
const recommender: Recommender =
  env.ASSISTANT_MODE === 'llm' && env.ANTHROPIC_API_KEY
    ? new FallbackRecommender(new LlmRecommender({ apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL }), rules, (e) => console.warn('LLM falló, uso reglas:', (e as Error).message))
    : rules;

const ctx: AppContext = {
  env,
  db,
  pey: env.PEY_MODE === 'real' ? new HttpPeyClient(env.PEY_API_BASE_URL, env.PEY_API_KEY) : new SimulatedPeyClient(),
  recommender,
  registry: new WidgetRegistry(),
  now: () => new Date(),
};

const server = createApp(ctx).listen(env.PORT, () => {
  console.log(`Mexicanada backend en :${env.PORT} (pey: ${env.PEY_MODE}, asistente: ${recommender === rules ? 'reglas' : 'llm'})`);
});

const stop = () => server.close(() => void db.close().then(() => process.exit(0)));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
