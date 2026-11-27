/**
 * Pruebas contra un PostgreSQL REAL con conexiones simultáneas (PGlite es de una sola conexión y
 * no puede probar carreras). Se activan con TEST_DATABASE_URL, por ejemplo:
 *   TEST_DATABASE_URL=postgres://mexicanada:mexicanada@localhost:5432/postgres npm test
 * ¡Borra y recrea el esquema "public" de esa base! Usa una base de pruebas.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPgDb, type Db } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';
import { chargedSale, makeApp, readyWorkspace } from './helpers.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('PostgreSQL real: concurrencia', () => {
  let db: Db;
  beforeAll(async () => {
    db = createPgDb(url!);
    await db.query('DROP SCHEMA public CASCADE');
    await db.query('CREATE SCHEMA public');
    await migrate(db);
  });
  afterAll(async () => {
    await db.close();
  });

  const sim = (agent: ReturnType<typeof request.agent>, ws: string, body: Record<string, unknown>) =>
    agent.post(`/workspaces/${ws}/dev/simulate-payment`).send(body);
  const stock = async (agent: ReturnType<typeof request.agent>, ws: string) =>
    (await agent.get(`/workspaces/${ws}/products`)).body.products[0].stock as number;

  it('10 entregas simultáneas del MISMO webhook-id: se aplica una sola vez', async () => {
    const { app } = await makeApp({ db });
    const { agent, ws } = await readyWorkspace(app);
    const { sale } = await chargedSale(agent, ws);
    const rs = await Promise.all(Array.from({ length: 10 }, () => sim(agent, ws, { saleId: sale.id, webhookId: 'msg_race', transactionId: 'TX_RACE' })));
    const outcomes = rs.map((r) => r.body.result.outcome as string);
    expect(outcomes.filter((o) => o === 'applied')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'duplicate_delivery')).toHaveLength(9);
    expect(await stock(agent, ws)).toBe(8);
    expect((await db.query('SELECT 1 FROM payments WHERE sale_id = $1', [sale.id])).rows).toHaveLength(1);
  });

  it('8 pagos DISTINTOS simultáneos sobre la misma venta: uno se aplica, el resto va a revisión', async () => {
    const { app } = await makeApp({ db });
    const { agent, ws } = await readyWorkspace(app);
    const { sale } = await chargedSale(agent, ws);
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => sim(agent, ws, { saleId: sale.id, transactionId: `TX_${sale.id}_${i}` })));
    const outcomes = rs.map((r) => r.body.result.outcome as string);
    expect(outcomes.filter((o) => o === 'applied')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'needs_review')).toHaveLength(7);
    expect(await stock(agent, ws)).toBe(8);
    const sum = (await agent.get(`/workspaces/${ws}/summary`)).body;
    expect(sum.confirmed).toEqual({ count: 1, totalCents: 5000 });
  });

  it('6 peticiones simultáneas de cobro para la misma venta: solo se crea un QR', async () => {
    const { app, sim: peySim } = await makeApp({ db });
    const { agent, ws } = await readyWorkspace(app);
    const product = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Atole', priceCents: 1800, stock: 5 })).body.product;
    const sale = (await agent.post(`/workspaces/${ws}/sales`).send({ items: [{ productId: product.id, qty: 1 }] })).body.sale;
    const rs = await Promise.all(Array.from({ length: 6 }, () => agent.post(`/workspaces/${ws}/sales/${sale.id}/charge`).send()));
    expect(rs.every((r) => [201, 409].includes(r.status))).toBe(true);
    expect(rs.some((r) => r.status === 201)).toBe(true);
    expect(peySim.qrs.size).toBe(1);
    expect((await db.query(`SELECT 1 FROM payment_attempts WHERE sale_id = $1 AND status IN ('creating','pending')`, [sale.id])).rows).toHaveLength(1);
  });
});
