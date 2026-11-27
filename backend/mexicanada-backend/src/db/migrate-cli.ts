import { loadEnv } from '../config/env.js';
import { loadEnvFile } from '../config/load-env-file.js';
import { createPgDb } from './index.js';
import { migrate } from './migrate.js';

loadEnvFile();
const env = loadEnv();
const db = createPgDb(env.DATABASE_URL);
const applied = await migrate(db);
console.log(applied.length ? `Migraciones aplicadas: ${applied.join(', ')}` : 'Base de datos al día');
await db.close();
