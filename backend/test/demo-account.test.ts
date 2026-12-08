import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { ensureDemoAccount } from '../src/modules/demo/account.js';
import { makeApp } from './helpers.js';

describe('cuenta de demostración fija', () => {
  it('se crea una vez, es idempotente y el Jurado puede entrar y ver datos', async () => {
    const { app, ctx } = await makeApp();
    const d = { email: 'jurado@demo.mx', password: 'clave-de-demo-1' };
    const a = await ensureDemoAccount(ctx, d);
    expect(a).toMatchObject({ created: true, seeded: true });
    const b = await ensureDemoAccount(ctx, d);
    expect(b).toMatchObject({ created: false, seeded: false, workspaceId: a.workspaceId });

    const agent = request.agent(app);
    expect((await agent.post('/auth/login').send(d)).status).toBe(200);
    const list = await agent.get(`/workspaces/${a.workspaceId}/products`);
    expect(list.body.products.length).toBeGreaterThanOrEqual(6);
    const summary = await agent.get(`/workspaces/${a.workspaceId}/summary`);
    expect(summary.body.confirmed.count).toBeGreaterThan(0);
  });
  it('exige correo y clave juntos y una clave de 8+ caracteres', () => {
    const base = { DATABASE_URL: 'x', PEY_WEBHOOK_SECRET: 'whsec_dGVzdA==' };
    expect(() => loadEnv({ ...base, DEMO_USER_EMAIL: 'a@b.mx' })).toThrow('juntos');
    expect(() => loadEnv({ ...base, DEMO_USER_EMAIL: 'a@b.mx', DEMO_USER_PASSWORD: 'corta' })).toThrow('8');
  });
});
