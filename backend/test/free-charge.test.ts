import { describe, expect, it } from 'vitest';
import { makeApp, readyWorkspace } from './helpers.js';

describe('Cobro libre (monto y concepto, sin productos)', () => {
  it('crea el QR con el monto fijo; solo el pago confirmado lo marca pagado y no toca el inventario', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const stockBefore = (await agent.get(`/workspaces/${ws}/products`)).body.products.map((p: { stock: number }) => p.stock);

    const r = await agent.post(`/workspaces/${ws}/charges`).send({ amountCents: 40000, concept: 'Pedido de 40 tamales' });
    expect(r.status).toBe(201);
    expect(r.body.charge.status).toBe('pending');
    expect(r.body.charge.amountCents).toBe(40000);
    expect(r.body.charge.qrString).toBeTruthy();
    const saleId = r.body.sale.id as string;
    expect((await agent.get(`/workspaces/${ws}/sales/${saleId}`)).body.sale.status).toBe('pending_payment');

    const sim = await agent.post(`/workspaces/${ws}/dev/simulate-payment`).send({ saleId });
    expect(sim.body.result.outcome).toBe('applied');
    const detail = (await agent.get(`/workspaces/${ws}/sales/${saleId}`)).body;
    expect(detail.sale.status).toBe('paid');
    expect(detail.items).toEqual([{ productId: null, name: 'Pedido de 40 tamales', unitPriceCents: 40000, qty: 1 }]);

    const stockAfter = (await agent.get(`/workspaces/${ws}/products`)).body.products.map((p: { stock: number }) => p.stock);
    expect(stockAfter).toEqual(stockBefore);

    const sum = (await agent.get(`/workspaces/${ws}/summary`)).body;
    expect(sum.confirmed).toEqual({ count: 1, totalCents: 40000 });
    expect(sum.topProducts).toEqual([]);

    const recent = (await agent.get(`/workspaces/${ws}/charges/recent`)).body.payments;
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ saleId, totalCents: 40000, description: 'Pedido de 40 tamales' });
  });

  it('sin concepto usa "Cobro libre"; rechaza montos inválidos', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const ok = await agent.post(`/workspaces/${ws}/charges`).send({ amountCents: 1 });
    expect(ok.status).toBe(201);
    const id = ok.body.sale.id as string;
    expect((await agent.get(`/workspaces/${ws}/sales/${id}`)).body.items[0].name).toBe('Cobro libre');
    for (const body of [{ amountCents: 0 }, { amountCents: -5 }, { amountCents: 12.5 }, { amountCents: 'mucho' }, { amountCents: 100, concept: 'x'.repeat(41) }, {}]) {
      const bad = await agent.post(`/workspaces/${ws}/charges`).send(body);
      expect(bad.status, JSON.stringify(body)).toBe(400);
    }
  });

  it('exige el módulo de cobros instalado', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    await agent.put(`/workspaces/${ws}/widgets/cobros/active`).send({ active: false });
    const r = await agent.post(`/workspaces/${ws}/charges`).send({ amountCents: 500 });
    expect(r.body.error.code).toBe('widget_not_active');
  });
});
