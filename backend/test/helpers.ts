import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type { Db, Queryable, QueryResult } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';
import type { AppContext } from '../src/http/context.js';
import type { Recommender } from '../src/modules/assistant/recommender.js';
import { RulesRecommender } from '../src/modules/assistant/rules-recommender.js';
import { SimulatedPeyClient } from '../src/modules/payments/pey-client.js';
import { WidgetRegistry } from '../src/modules/registry/registry.js';

// Secreto de PRUEBA generado en cada corrida: nunca hay un valor fijo parecido a un secreto real en el repo.
export const WEBHOOK_SECRET = `whsec_${randomBytes(24).toString('base64')}`;

type Exec = Pick<PGlite, 'query' | 'exec'>;
function wrap(x: Exec): Queryable {
  return {
    async query<T>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
      if (params === undefined) {
        const rs = await x.exec(sql);
        const last = rs[rs.length - 1];
        return { rows: (last?.rows ?? []) as T[], rowCount: last?.affectedRows ?? 0 };
      }
      const r = await x.query(sql, params);
      return { rows: r.rows as T[], rowCount: r.affectedRows ?? r.rows.length };
    },
  };
}

/** Base real de Postgres en memoria (PGlite) con las mismas migraciones que producción. */
export async function testDb(): Promise<Db> {
  const pg = new PGlite();
  const base = wrap(pg);
  const db: Db = {
    query: base.query,
    tx: (fn) => pg.transaction((tx) => fn(wrap(tx as unknown as Exec))),
    close: () => pg.close(),
  };
  await migrate(db);
  return db;
}

export async function makeApp(opts: { recommender?: Recommender; db?: Db } = {}) {
  const db = opts.db ?? (await testDb());
  const sim = new SimulatedPeyClient();
  const ctx: AppContext = {
    env: loadEnv({ DATABASE_URL: 'x', PEY_WEBHOOK_SECRET: WEBHOOK_SECRET, NODE_ENV: 'test', PEY_MODE: 'simulated' }),
    db,
    pey: sim,
    recommender: opts.recommender ?? new RulesRecommender(),
    registry: new WidgetRegistry(),
    now: () => new Date(),
  };
  return { app: createApp(ctx), ctx, sim, db };
}

let n = 0;
export async function newUser(app: ReturnType<typeof createApp>, name = 'Ana') {
  const agent = request.agent(app);
  const r = await agent.post('/auth/register').send({ email: `${name.toLowerCase()}${++n}@ejemplo.mx`, name, password: 'contraseña-segura' });
  if (r.status !== 201) throw new Error(`register falló: ${JSON.stringify(r.body)}`);
  return agent;
}

/** Usuario + espacio comercial con los 4 módulos instalados mediante propuesta aprobada. */
export async function readyWorkspace(app: ReturnType<typeof createApp>, name = 'Ana') {
  const agent = await newUser(app, name);
  const ws = (await agent.post('/workspaces').send({ name: 'Tamales Doña Ana', kind: 'comercial' })).body.workspace.id as string;
  const msg = await agent.post(`/workspaces/${ws}/assistant/messages`).send({ text: 'Vendo tamales y atole, quiero cobrar con QR y ver mis ingresos' });
  const proposal = msg.body.proposal;
  const approved = await agent.post(`/workspaces/${ws}/proposals/${proposal.id}/approve`).send({});
  if (approved.status !== 200) throw new Error(`approve falló: ${JSON.stringify(approved.body)}`);
  return { agent, ws };
}

/** Producto + venta + cobro generado. Devuelve ids para seguir el flujo. */
export async function chargedSale(agent: ReturnType<typeof request.agent>, ws: string, opts: { price?: number; stock?: number; qty?: number } = {}) {
  const product = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Tamal verde', priceCents: opts.price ?? 2500, stock: opts.stock ?? 10 })).body.product;
  const sale = (await agent.post(`/workspaces/${ws}/sales`).send({ items: [{ productId: product.id, qty: opts.qty ?? 2 }] })).body.sale;
  const charge = await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge`).send();
  return { product, sale, charge };
}
