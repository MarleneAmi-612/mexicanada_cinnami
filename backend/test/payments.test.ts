import request from 'supertest';
import { Webhook } from 'standardwebhooks';
import { describe, expect, it } from 'vitest';
import { PeyError } from '../src/modules/payments/pey-client.js';
import { WEBHOOK_SECRET, chargedSale, makeApp, readyWorkspace } from './helpers.js';

const simulate = (agent: ReturnType<typeof request.agent>, ws: string, body: Record<string, unknown>) =>
  agent.post(`/workspaces/${ws}/dev/simulate-payment`).send(body);
const stockOf = async (agent: ReturnType<typeof request.agent>, ws: string) =>
  (await agent.get(`/workspaces/${ws}/products`)).body.products[0].stock as number;
const saleOf = async (agent: ReturnType<typeof request.agent>, ws: string, id: string) =>
  (await agent.get(`/workspaces/${ws}/sales/${id}`)).body.sale;

describe('Cobro CoDi: del QR a la venta pagada', () => {
  it('sin el módulo resumen instalado, el cobro y la simulación funcionan; solo /summary se bloquea', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    await agent.put(`/workspaces/${ws}/widgets/resumen/active`).send({ active: false });
    expect((await agent.get(`/workspaces/${ws}/summary`)).body.error.code).toBe('widget_not_active');
    const { sale } = await chargedSale(agent, ws);
    const r = await simulate(agent, ws, { saleId: sale.id });
    expect(r.status).toBe(200);
    expect(r.body.result.outcome).toBe('applied');
    expect((await agent.get(`/workspaces/${ws}/no-existe`)).body.error.code).toBe('not_found');
  });

  it('camino feliz: el QR no paga; el webhook validado sí, y todo se actualiza una sola vez', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale, charge } = await chargedSale(agent, ws, { price: 2500, stock: 10, qty: 2 });
    expect(charge.status).toBe(201);
    expect(charge.body.charge.status).toBe('pending');
    expect(charge.body.charge.amountCents).toBe(5000);
    expect(charge.body.charge.qrString).toMatch(/^SIMULADO/);

    // RN-016: generar el QR no confirma nada.
    expect((await saleOf(agent, ws, sale.id)).status).toBe('pending_payment');
    expect(await stockOf(agent, ws)).toBe(10);
    expect((await agent.get(`/workspaces/${ws}/summary`)).body.confirmed.totalCents).toBe(0);

    const r = await simulate(agent, ws, { saleId: sale.id });
    expect(r.body.result.outcome).toBe('applied');
    expect((await saleOf(agent, ws, sale.id)).status).toBe('paid');
    expect(await stockOf(agent, ws)).toBe(8);
    const sum = (await agent.get(`/workspaces/${ws}/summary`)).body;
    expect(sum.confirmed).toEqual({ count: 1, totalCents: 5000 });
    expect(sum.topProducts[0]).toMatchObject({ name: 'Tamal verde', units: 2 });
  });

  it('un cobro vivo es idempotente: pedir el QR dos veces no genera dos', async () => {
    const { app, sim } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale, charge } = await chargedSale(agent, ws);
    const again = await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge`).send();
    expect(again.body.charge.attemptId).toBe(charge.body.charge.attemptId);
    expect(sim.qrs.size).toBe(1);
  });

  it('la misma notificación entregada dos veces (mismo webhook-id) no repite nada', async () => {
    const { app, db } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale } = await chargedSale(agent, ws);
    const first = await simulate(agent, ws, { saleId: sale.id, webhookId: 'msg_fijo', transactionId: 'T1' });
    expect(first.body.result.outcome).toBe('applied');
    // Reentrega idéntica: pey reenvía el MISMO evento (mismo webhook-id y mismo cuerpo).
    const second = await simulate(agent, ws, { saleId: sale.id, webhookId: 'msg_fijo', transactionId: 'T1' });
    expect(second.body.result.outcome).toBe('duplicate_delivery');
    expect(await stockOf(agent, ws)).toBe(8);
    expect((await db.query('SELECT 1 FROM payments')).rows).toHaveLength(1);
    expect((await db.query('SELECT 1 FROM inventory_movements WHERE reason = $1', ['sale'])).rows).toHaveLength(1);
  });

  it('el mismo pago por otro webhook-id (mismo transactionId) tampoco se aplica dos veces', async () => {
    const { app, db } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale } = await chargedSale(agent, ws);
    await simulate(agent, ws, { saleId: sale.id, transactionId: 'T9' });
    const dup = await simulate(agent, ws, { saleId: sale.id, transactionId: 'T9' });
    expect(dup.body.result.outcome).toBe('duplicate_transaction');
    expect(await stockOf(agent, ws)).toBe(8);
    expect((await db.query('SELECT 1 FROM payments')).rows).toHaveLength(1);
  });

  it('un segundo pago distinto sobre una venta ya pagada va a revisión y no toca inventario ni ingresos', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale } = await chargedSale(agent, ws);
    await simulate(agent, ws, { saleId: sale.id, transactionId: 'A' });
    const extra = await simulate(agent, ws, { saleId: sale.id, transactionId: 'B' });
    expect(extra.body.result).toMatchObject({ outcome: 'needs_review', detail: 'duplicate_payment' });
    expect(await stockOf(agent, ws)).toBe(8);
    const sum = (await agent.get(`/workspaces/${ws}/summary`)).body;
    expect(sum.confirmed.totalCents).toBe(5000);
    expect(sum.needsReview.payments).toBe(1);
  });

  it('un importe que no corresponde NO marca la venta como pagada (RN-018)', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale } = await chargedSale(agent, ws);
    const r = await simulate(agent, ws, { saleId: sale.id, amountPesos: 0.01 });
    expect(r.body.result).toMatchObject({ outcome: 'needs_review', detail: 'amount_mismatch' });
    expect((await saleOf(agent, ws, sale.id)).status).toBe('needs_review');
    expect(await stockOf(agent, ws)).toBe(10);
    expect((await agent.get(`/workspaces/${ws}/summary`)).body.confirmed.totalCents).toBe(0);
  });

  it('rechaza webhooks con firma inválida o sin firma y no guarda nada', async () => {
    const { app, db } = await makeApp();
    const body = JSON.stringify({ type: 'codi.qr.payment_received', transactionId: 'X', codiQrId: 'Y', amount: 1, datePaid: 1790000000 });
    const none = await request(app).post('/webhooks/pey').set('content-type', 'application/json').send(body);
    expect(none.status).toBe(401);

    const wrong = new Webhook('whsec_' + Buffer.from('otro-secreto-distinto-123456').toString('base64'));
    const ts = new Date();
    const forged = await request(app).post('/webhooks/pey').set('content-type', 'application/json')
      .set({ 'webhook-id': 'msg_f', 'webhook-timestamp': String(Math.floor(ts.getTime() / 1000)), 'webhook-signature': wrong.sign('msg_f', ts, body) })
      .send(body);
    expect(forged.status).toBe(401);

    // firma válida pero cuerpo alterado después de firmar
    const good = new Webhook(WEBHOOK_SECRET);
    const sig = good.sign('msg_g', ts, body);
    const tampered = await request(app).post('/webhooks/pey').set('content-type', 'application/json')
      .set({ 'webhook-id': 'msg_g', 'webhook-timestamp': String(Math.floor(ts.getTime() / 1000)), 'webhook-signature': sig })
      .send(body.replace('"amount":1', '"amount":9999'));
    expect(tampered.status).toBe(401);
    expect((await db.query('SELECT 1 FROM webhook_events')).rows).toHaveLength(0);
  });

  it('un pago de un QR desconocido se registra, no rompe nada y avisa en la bitácora', async () => {
    const { app, db } = await makeApp();
    const body = JSON.stringify({ type: 'codi.qr.payment_received', transactionId: 'X1', codiQrId: 'no-existe', amount: 5, datePaid: 1790000000 });
    const ts = new Date();
    const res = await request(app).post('/webhooks/pey').set('content-type', 'application/json')
      .set({ 'webhook-id': 'msg_u', 'webhook-timestamp': String(Math.floor(ts.getTime() / 1000)), 'webhook-signature': new Webhook(WEBHOOK_SECRET).sign('msg_u', ts, body) })
      .send(body);
    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('unknown_qr');
    expect((await db.query(`SELECT 1 FROM audit_log WHERE action = 'payment.unmatched'`)).rows).toHaveLength(1);
  });

  it('si pey dice claramente que no creó el cobro, se puede reintentar sin duplicar', async () => {
    const { app, sim } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    sim.failNext = new PeyError('not_created', 'Pey no está disponible por ahora', 503, true);
    const { sale, charge } = await chargedSale(agent, ws);
    expect(charge.status).toBe(502);
    expect(charge.body.error.code).toBe('pey_unavailable');
    expect((await saleOf(agent, ws, sale.id)).status).toBe('draft');
    const retry = await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge`).send();
    expect(retry.status).toBe(201);
    expect(sim.qrs.size).toBe(1);
  });

  it('si no se sabe si pey creó el cobro, NO se reintenta a ciegas: queda "uncertain" hasta decidir', async () => {
    const { app, sim } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    sim.failNext = new PeyError('uncertain', 'timeout');
    const { sale, charge } = await chargedSale(agent, ws);
    expect(charge.status).toBe(502);
    expect(charge.body.error.code).toBe('charge_uncertain');
    const blocked = await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge`).send();
    expect(blocked.status).toBe(409);
    expect(sim.qrs.size).toBe(0);

    const attemptId = charge.body.error.details.attemptId;
    expect((await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge/${attemptId}/discard`).send()).status).toBe(200);
    expect((await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge`).send()).status).toBe(201);
  });

  it('respaldo: si el webhook no llega, consultar a pey aplica el pago con la misma lógica', async () => {
    const { app, sim } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale, charge } = await chargedSale(agent, ws);
    // el cliente pagó, pero el webhook se perdió
    const qrId = [...sim.qrs.keys()][0]!;
    sim.registerPayment(qrId);
    expect((await saleOf(agent, ws, sale.id)).status).toBe('pending_payment');
    const r = await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge/refresh`).send();
    expect(r.body.charge.status).toBe('paid');
    expect((await saleOf(agent, ws, sale.id)).status).toBe('paid');
    expect(await stockOf(agent, ws)).toBe(8);
    // consultar otra vez no duplica
    await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge/refresh`).send();
    expect(await stockOf(agent, ws)).toBe(8);
    expect(charge.body.charge.attemptId).toBeTruthy();
  });

  it('un cobro vencido sin pago deja la venta como vencida y se puede cobrar de nuevo', async () => {
    const { app, db, sim } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const { sale } = await chargedSale(agent, ws);
    await db.query(`UPDATE payment_attempts SET expires_at = now() - interval '1 minute'`);
    const r = await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge/refresh`).send();
    expect(r.body.charge.status).toBe('expired');
    expect((await saleOf(agent, ws, sale.id)).status).toBe('expired');
    expect((await agent.get(`/workspaces/${ws}/summary`)).body.confirmed.totalCents).toBe(0);
    const again = await agent.post(`/workspaces/${ws}/sales/${sale.id}/charge`).send();
    expect(again.status).toBe(201);
    expect(sim.qrs.size).toBe(2);
  });

  it('el total lo calcula el servidor con los precios guardados, no el cliente', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const product = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Atole', priceCents: 1800, stock: 5 })).body.product;
    const sale = await agent.post(`/workspaces/${ws}/sales`).send({ items: [{ productId: product.id, qty: 3 }], totalCents: 1 });
    expect(sale.body.sale.totalCents).toBe(5400);
    // aunque cambie el precio después, la venta conserva el precio de ese momento
    await agent.patch(`/workspaces/${ws}/products/${product.id}`).send({ priceCents: 9900 });
    const detail = await agent.get(`/workspaces/${ws}/sales/${sale.body.sale.id}`);
    expect(detail.body.items[0].unitPriceCents).toBe(1800);
  });
});

describe('Aislamiento entre espacios (RN-002, RN-003)', () => {
  it('otro usuario no ve ni toca los datos de un espacio ajeno', async () => {
    const { app } = await makeApp();
    const a = await readyWorkspace(app, 'Ana');
    const b = await readyWorkspace(app, 'Beto');
    const { sale } = await chargedSale(a.agent, a.ws);

    expect((await b.agent.get(`/workspaces/${a.ws}`)).status).toBe(404);
    expect((await b.agent.get(`/workspaces/${a.ws}/products`)).status).toBe(404);
    expect((await b.agent.post(`/workspaces/${a.ws}/sales/${sale.id}/charge`).send()).status).toBe(404);
    // ni usando su propio espacio con el id de una venta ajena
    expect((await b.agent.get(`/workspaces/${b.ws}/sales/${sale.id}`)).status).toBe(404);
    expect((await b.agent.post(`/workspaces/${b.ws}/sales/${sale.id}/charge`).send()).status).toBe(404);
    expect((await b.agent.get(`/workspaces/${b.ws}/summary`)).body.confirmed.totalCents).toBe(0);
  });

  it('sin sesión no se accede a nada', async () => {
    const { app } = await makeApp();
    expect((await request(app).get('/workspaces')).status).toBe(401);
  });
});
