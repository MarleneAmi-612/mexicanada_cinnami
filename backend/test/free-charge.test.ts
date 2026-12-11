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

  it('junta productos del inventario y un monto libre en UNA cuenta, con un solo QR', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const p = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Refresco', priceCents: 2500, stock: 10 })).body.product as { id: string; priceCents: number; stock: number };

    const r = await agent.post(`/workspaces/${ws}/charges`).send({
      items: [{ productId: p.id, qty: 2 }], amountCents: 12000, concept: 'Combo nuevo',
    });
    expect(r.status).toBe(201);
    expect(r.body.charge.amountCents).toBe(p.priceCents * 2 + 12000);
    const saleId = r.body.sale.id as string;

    const sim = await agent.post(`/workspaces/${ws}/dev/simulate-payment`).send({ saleId });
    expect(sim.body.result.outcome).toBe('applied');
    const detail = (await agent.get(`/workspaces/${ws}/sales/${saleId}`)).body;
    expect(detail.sale.status).toBe('paid');
    expect(detail.items).toHaveLength(2);
    expect(detail.items).toContainEqual({ productId: null, name: 'Combo nuevo', unitPriceCents: 12000, qty: 1 });

    // Solo baja el inventario del producto real, no de la línea libre.
    const after = (await agent.get(`/workspaces/${ws}/products`)).body.products as { id: string; stock: number }[];
    expect(after.find((x) => x.id === p.id)!.stock).toBe(p.stock - 2);

    const recent = (await agent.get(`/workspaces/${ws}/charges/recent`)).body.payments;
    expect(recent[0].description).toContain('Combo nuevo');
  });

  it('solo productos (sin monto) también funciona, y rechaza productos ajenos o inválidos', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const p = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Refresco', priceCents: 2500, stock: 10 })).body.product as { id: string; priceCents: number };
    const ok = await agent.post(`/workspaces/${ws}/charges`).send({ items: [{ productId: p.id, qty: 1 }] });
    expect(ok.status).toBe(201);
    expect(ok.body.charge.amountCents).toBe(p.priceCents);
    for (const body of [
      { items: [{ productId: '00000000-0000-0000-0000-000000000000', qty: 1 }] },
      { items: [{ productId: 'no-es-uuid', qty: 1 }] },
      { items: [{ productId: p.id, qty: 0 }] },
      { items: [] },
    ]) {
      const bad = await agent.post(`/workspaces/${ws}/charges`).send(body);
      expect(bad.status, JSON.stringify(body)).toBe(400);
    }
  });

  it('la línea libre también se cobra en efectivo o a fiado junto con productos', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const p = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Refresco', priceCents: 2500, stock: 10 })).body.product as { id: string };
    await agent.post(`/workspaces/${ws}/proposals/none/approve`).send({}).catch(() => undefined);

    const sale = (await agent.post(`/workspaces/${ws}/sales`).send({ items: [{ productId: p.id, qty: 2 }], extra: { amountCents: 12000, concept: 'Combo nuevo' } })).body.sale;
    expect(sale.totalCents).toBe(17000);
    const cash = await agent.post(`/workspaces/${ws}/sales/${sale.id}/pay-cash`).send({ receivedCents: 20000 });
    expect(cash.status).toBe(200);
    expect(cash.body.changeCents).toBe(3000);
    const stock = (await agent.get(`/workspaces/${ws}/products`)).body.products.find((x: { id: string }) => x.id === p.id).stock;
    expect(stock).toBe(8);

    const bad = await agent.post(`/workspaces/${ws}/sales`).send({ items: [{ productId: p.id, qty: 1 }], extra: { amountCents: 0 } });
    expect(bad.status).toBe(400);
  });

  it('el concepto que ve el cliente en su banco describe la venta (≤40 caracteres)', async () => {
    const { app, sim } = await makeApp();
    const { agent, ws } = await readyWorkspace(app);
    const p = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Refresco', priceCents: 2500, stock: 10 })).body.product as { id: string };
    await agent.post(`/workspaces/${ws}/charges`).send({ items: [{ productId: p.id, qty: 2 }], amountCents: 12000, concept: 'Combo nuevo' });
    const concepts = [...sim.qrs.values()].map((q) => q.concept);
    expect(concepts[0]).toBe('2 Refresco, Combo nuevo');

    const a = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Orden de Tacos al Pastor con piña', priceCents: 7500, stock: 10 })).body.product as { id: string };
    const b = (await agent.post(`/workspaces/${ws}/products`).send({ name: 'Agua Fresca de Horchata grande', priceCents: 3000, stock: 10 })).body.product as { id: string };
    const r2 = await agent.post(`/workspaces/${ws}/charges`).send({ items: [{ productId: a.id, qty: 1 }, { productId: b.id, qty: 1 }] });
    expect(r2.status).toBe(201);
    const long = [...sim.qrs.values()][1]!.concept;
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.startsWith('Orden de Tacos al Pastor')).toBe(true);
  });
});
