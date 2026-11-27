import type { Env } from '../config/env.js';
import type { Db } from '../db/index.js';
import type { PeyClient } from '../modules/payments/pey-client.js';
import type { Recommender } from '../modules/assistant/recommender.js';
import type { WidgetRegistry } from '../modules/registry/registry.js';

export interface AppContext {
  env: Env;
  db: Db;
  pey: PeyClient;
  recommender: Recommender;
  registry: WidgetRegistry;
  now: () => Date;
}
