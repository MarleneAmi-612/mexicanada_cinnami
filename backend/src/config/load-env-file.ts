import { existsSync } from 'node:fs';

/** Carga variables desde un archivo .env si existe (no pisa las que ya vengan del entorno). Requiere Node >= 20.12. */
export function loadEnvFile(path = '.env'): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
