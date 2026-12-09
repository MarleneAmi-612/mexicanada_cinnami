import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const base = { DATABASE_URL: 'postgres://x', PEY_WEBHOOK_SECRET: 'whsec_dGVzdA==' };

describe('configuración de despliegue', () => {
  it('SameSite=None solo se acepta en producción (cookie Secure)', () => {
    expect(() => loadEnv({ ...base, COOKIE_SAMESITE: 'none' })).toThrow('NODE_ENV=production');
    const env = loadEnv({ ...base, NODE_ENV: 'production', PEY_MODE: 'real', PEY_API_KEY: 'k', COOKIE_SAMESITE: 'none' });
    expect(env.COOKIE_SAMESITE).toBe('none');
  });
  it('por defecto la cookie es Lax y el simulador sigue prohibido en producción', () => {
    expect(loadEnv(base).COOKIE_SAMESITE).toBe('lax');
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow('simulated');
  });
});
