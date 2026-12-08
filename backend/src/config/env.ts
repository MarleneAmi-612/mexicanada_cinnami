import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1),
  CORS_ORIGINS: z.string().default(''),
  /** 'none' cuando el frontend vive en otro dominio (exige HTTPS, o sea NODE_ENV=production). */
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  PEY_MODE: z.enum(['simulated', 'real']).default('simulated'),
  PEY_API_BASE_URL: z.string().url().default('https://api.pey.mx'),
  PEY_API_KEY: z.string().default(''),
  PEY_WEBHOOK_SECRET: z.string().min(1),
  // Standard Webhooks espera el secreto en base64 (con prefijo whsec_ opcional). Si pey entrega otro formato, usar raw.
  PEY_WEBHOOK_SECRET_FORMAT: z.enum(['base64', 'raw']).default('base64'),
  // Opcional: ULID de una cuenta de pey con CoDi activo. Si se omite, pey usa la cuenta ligada a la API key.
  PEY_BANK_ACCOUNT_ID: z.string().default(''),
  PEY_QR_EXPIRATION_SECONDS: z.coerce.number().int().min(360).default(600),
  // Permite cargar datos de demostración (POST /workspaces/:id/dev/seed-demo). Fuera de producción siempre está permitido.
  DEMO_SEED: z.enum(['true', 'false']).default('false'),
  /** Cuenta de demostración fija para el Jurado (opcional). Se crea sola al arrancar. */
  DEMO_USER_EMAIL: z.string().default(''),
  DEMO_USER_PASSWORD: z.string().default(''),
  ASSISTANT_MODE: z.enum(['rules', 'llm']).default('rules'),
  /** Qué servicio usa el asistente cuando ASSISTANT_MODE=llm. */
  LLM_PROVIDER: z.enum(['anthropic', 'gemini']).default('anthropic'),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  ANTHROPIC_API_KEY: z.string().default(''),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-5'),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración inválida: ${msg}`);
  }
  const env = parsed.data;
  if (env.PEY_MODE === 'real' && !env.PEY_API_KEY) {
    throw new Error('PEY_MODE=real requiere PEY_API_KEY');
  }
  if (env.NODE_ENV === 'production' && env.PEY_MODE === 'simulated') {
    // El simulador es solo para desarrollo: un cobro simulado no cuenta como integración real.
    throw new Error('PEY_MODE=simulated no se permite en producción');
  }
  if (env.COOKIE_SAMESITE === 'none' && env.NODE_ENV !== 'production') {
    throw new Error('COOKIE_SAMESITE=none requiere NODE_ENV=production (la cookie debe ser Secure)');
  }
  if ((env.DEMO_USER_EMAIL === '') !== (env.DEMO_USER_PASSWORD === '')) {
    throw new Error('DEMO_USER_EMAIL y DEMO_USER_PASSWORD deben definirse juntos');
  }
  if (env.DEMO_USER_PASSWORD && env.DEMO_USER_PASSWORD.length < 8) {
    throw new Error('DEMO_USER_PASSWORD requiere al menos 8 caracteres');
  }
  return env;
}
