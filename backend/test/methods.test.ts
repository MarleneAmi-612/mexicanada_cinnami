import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { chargedSale, makeApp, newUser, readyWorkspace } from './helpers.js';

type Agent = ReturnType<typeof request.agent>;
type App = Awaited<ReturnType<typeof makeApp>>['app'];

/** Espacio con los 4 módulos base + clientes, gastos y corte, mediante propuestas reales. */
async function fullWorkspace(app: App) {
  const { agent, ws } = await readyWorkspace(app);
  const msg = await agent.post(`/workspaces/${ws}/assistant/messages`).send({ text: 'Fío a mis clientes, anoto mis gastos y quiero cuadrar la caja' });
  const ok = await agent.post(`/workspaces/${ws}/proposals/${msg.body.proposal.id}/approve`).send({});
  if (ok.status !== 200) throw new Error(JSON.stringify(ok.body));
  return { agent, ws };
}
const product = async (a: Agent, ws: string, name = 'Tamal verde', priceCents = 2500, stock = 10) =>
  (await a.post(`/workspaces/${ws}/products`).send({ name, priceCents, stock })).body.product as { id: string };
const sale = async (a: Agent, ws: string, productId: string, qty = 2) =>
  (await a.post(`/workspaces/${ws}/sales`).send({ items: [{ productId, qty }] })).body.sale as { id: string; totalCents: number };
const stockOf = async (a: Agent, ws: string, id: string) =>
  ((await a.get(`/workspaces/${ws}/products`)).body.products as { id: string; stock: number }[]).find((p) => p.id === id)!.stock;
const client = async (a: Agent, ws: string, body: Record<string, unknown> = { name: 'Doña Lupita' }) =>
  (await a.post(`/workspaces/${ws}/clients`).send(body)).body.client as { id: string };
const simulate = (a: Agent, ws: string, body: Record<string, unknown>) => a.post(`/workspaces/${ws}/dev/simulate-payment`).send(body);

describe('Efectivo', () => {
  it('calcula el cambio en el servidor, descuenta inventario una vez y marca la venta pagada', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const p = await product(agent, ws);
    const s = await sale(agent, ws, p.id, 2); // $50
    const r = await agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: 10000 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ receivedCents: 10000, changeCents: 5000, sale: { status: 'paid', totalCents: 5000 } });
    expect(await stockOf(agent, ws, p.id)).toBe(8);
    const detail = (await agent.get(`/workspaces/${ws}/sales/${s.id}`)).body.sale;
    expect(detail).toMatchObject({ paymentMethod: 'cash', cashReceivedCents: 10000, changeCents: 5000 });
    // Cobrar otra vez no repite nada.
    const again = await agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: 10000 });
    expect(again.status).toBe(409);
    expect(await stockOf(agent, ws, p.id)).toBe(8);
  });

  it('rechaza efectivo insuficiente y cantidades absurdas, sin tocar la venta', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const p = await product(agent, ws);
    const s = await sale(agent, ws, p.id, 2);
    const short = await agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: 4999 });
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('cash_not_enough');
    expect((await agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: -5 })).status).toBe(400);
    expect((await agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: 5000.5 })).status).toBe(400);
    expect((await agent.get(`/workspaces/${ws}/sales/${s.id}`)).body.sale.status).toBe('draft');
    expect(await stockOf(agent, ws, p.id)).toBe(10);
  });

  it('no deja vender lo que no hay: ni al armar la venta ni al cobrarla si otra se lo llevó antes', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const p = await product(agent, ws, 'Último tamal', 2500, 1);
    const tooMany = await agent.post(`/workspaces/${ws}/sales`).send({ items: [{ productId: p.id, qty: 2 }] });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.code).toBe('insufficient_stock');

    const a = await sale(agent, ws, p.id, 1);
    const b = await sale(agent, ws, p.id, 1); // las dos se arman con stock 1
    expect((await agent.post(`/workspaces/${ws}/sales/${a.id}/pay-cash`).send({ receivedCents: 2500 })).status).toBe(200);
    const second = await agent.post(`/workspaces/${ws}/sales/${b.id}/pay-cash`).send({ receivedCents: 2500 });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('insufficient_stock');
    expect(await stockOf(agent, ws, p.id)).toBe(0);
    expect((await agent.get(`/workspaces/${ws}/sales/${b.id}`)).body.sale.status).toBe('draft'); // nada quedó a medias
  });

  it('dos cobros en efectivo simultáneos de la misma venta: solo uno se aplica', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const p = await product(agent, ws);
    const s = await sale(agent, ws, p.id, 2);
    const [x, y] = await Promise.all([
      agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: 5000 }),
      agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: 5000 }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect(await stockOf(agent, ws, p.id)).toBe(8);
  });

  it('si había un QR de CoDi vivo y se cobra en efectivo, un pago tardío del QR NO se pierde: queda por revisar', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const { sale: s } = await chargedSale(agent, ws, { price: 2500, stock: 10, qty: 2 });
    const cash = await agent.post(`/workspaces/${ws}/sales/${s.id}/pay-cash`).send({ receivedCents: 5000 });
    expect(cash.status).toBe(200);
    const late = await simulate(agent, ws, { saleId: s.id });
    expect(late.body.result).toMatchObject({ outcome: 'needs_review', detail: 'duplicate_payment' });
    const prods = (await agent.get(`/workspaces/${ws}/products`)).body.products as { stock: number }[];
    expect(prods[0]!.stock).toBe(8); // el inventario se descontó una sola vez
    expect((await agent.get(`/workspaces/${ws}/sales/${s.id}`)).body.sale.status).toBe('paid');
  });
});

describe('Fiado y abonos', () => {
  it('respeta el límite de crédito, fía, y los abonos (idempotentes) liquidan la venta', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const p = await product(agent, ws);
    const c = await client(agent, ws, { name: 'Doña Lupita', creditLimitCents: 6000 });
    const s1 = await sale(agent, ws, p.id, 2); // $50
    const s2 = await sale(agent, ws, p.id, 1); // $25

    const f1 = await agent.post(`/workspaces/${ws}/sales/${s1.id}/fiado`).send({ clientId: c.id });
    expect(f1.status).toBe(201);
    expect(f1.body).toMatchObject({ sale: { status: 'on_credit', balanceCents: 5000 }, client: { owesCents: 5000 } });
    expect(await stockOf(agent, ws, p.id)).toBe(8); // la mercancía ya salió

    // $50 + $25 = $75 > límite de $60.
    const over = await agent.post(`/workspaces/${ws}/sales/${s2.id}/fiado`).send({ clientId: c.id });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('credit_limit_exceeded');
    expect((await agent.get(`/workspaces/${ws}/sales/${s2.id}`)).body.sale.status).toBe('draft');

    const requestId = '11111111-1111-4111-8111-111111111111';
    const a1 = await agent.post(`/workspaces/${ws}/sales/${s1.id}/abonos`).send({ amountCents: 2000, requestId });
    expect(a1.status).toBe(201);
    expect(a1.body.sale).toMatchObject({ status: 'on_credit', paidCents: 2000, balanceCents: 3000 });
    // El mismo requestId (doble clic / reintento) no se cobra dos veces.
    const replay = await agent.post(`/workspaces/${ws}/sales/${s1.id}/abonos`).send({ amountCents: 2000, requestId });
    expect(replay.status).toBe(200);
    expect(replay.body.replay).toBe(true);
    expect(replay.body.sale.balanceCents).toBe(3000);

    expect((await agent.post(`/workspaces/${ws}/sales/${s1.id}/abonos`).send({ amountCents: 3001 })).body.error.code).toBe('abono_exceeds_balance');
    expect((await agent.post(`/workspaces/${ws}/sales/${s1.id}/abonos`).send({ amountCents: 0 })).status).toBe(400);

    const owing = (await agent.get(`/workspaces/${ws}/clients?owing=true`)).body.clients as { owesCents: number }[];
    expect(owing).toHaveLength(1);
    expect(owing[0]!.owesCents).toBe(3000);

    const last = await agent.post(`/workspaces/${ws}/sales/${s1.id}/abonos`).send({ amountCents: 3000 });
    expect(last.body.sale).toMatchObject({ status: 'paid', balanceCents: 0 });
    expect((await agent.get(`/workspaces/${ws}/clients/${c.id}`)).body.client.owesCents).toBe(0);
    expect((await agent.post(`/workspaces/${ws}/sales/${s1.id}/abonos`).send({ amountCents: 100 })).status).toBe(409);
  });

  it('un cliente de otro espacio o inactivo no puede recibir fiado', async () => {
    const { app } = await makeApp();
    const a = await fullWorkspace(app);
    const b = await fullWorkspace(app);
    const foreign = await client(b.agent, b.ws, { name: 'Cliente ajeno' });
    const p = await product(a.agent, a.ws);
    const s = await sale(a.agent, a.ws, p.id, 1);
    expect((await a.agent.post(`/workspaces/${a.ws}/sales/${s.id}/fiado`).send({ clientId: foreign.id })).status).toBe(404);
    expect((await a.agent.get(`/workspaces/${a.ws}/clients/${foreign.id}`)).status).toBe(404);

    const mine = await client(a.agent, a.ws, { name: 'Inactivo' });
    await a.agent.patch(`/workspaces/${a.ws}/clients/${mine.id}`).send({ active: false });
    expect((await a.agent.post(`/workspaces/${a.ws}/sales/${s.id}/fiado`).send({ clientId: mine.id })).status).toBe(409);
    expect(await stockOf(a.agent, a.ws, p.id)).toBe(10);
  });

  it('un pago CoDi que llega sobre una venta ya fiada no se aplica en silencio: queda por revisar', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const { sale: s } = await chargedSale(agent, ws, { price: 2500, stock: 10, qty: 2 });
    const c = await client(agent, ws);
    expect((await agent.post(`/workspaces/${ws}/sales/${s.id}/fiado`).send({ clientId: c.id })).status).toBe(201);
    const late = await simulate(agent, ws, { saleId: s.id });
    expect(late.body.result).toMatchObject({ outcome: 'needs_review', detail: 'sale_on_credit' });
    expect((await agent.get(`/workspaces/${ws}/sales/${s.id}`)).body.sale.status).toBe('on_credit');
  });

  it('el límite de crédito solo lo cambia un administrador', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const helper = request.agent(app);
    await helper.post('/auth/register').send({ email: 'beto@ejemplo.mx', name: 'Beto', password: 'contraseña-segura' });
    expect((await agent.post(`/workspaces/${ws}/members`).send({ email: 'beto@ejemplo.mx', role: 'member' })).status).toBe(201);
    const c = await client(helper, ws, { name: 'Don Chuy' }); // un miembro sí puede crear clientes
    expect((await helper.patch(`/workspaces/${ws}/clients/${c.id}`).send({ creditLimitCents: 999999 })).status).toBe(403);
    expect((await agent.patch(`/workspaces/${ws}/clients/${c.id}`).send({ creditLimitCents: 50000 })).status).toBe(200);
  });
});

describe('Gastos y corte de caja', () => {
  it('el corte espera: fondo + efectivo + abonos − gastos en efectivo, y compara con lo contado', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const p = await product(agent, ws);
    const c = await client(agent, ws);

    const cashSale = await sale(agent, ws, p.id, 2); // $50 efectivo
    await agent.post(`/workspaces/${ws}/sales/${cashSale.id}/pay-cash`).send({ receivedCents: 5000 });
    const credit = await sale(agent, ws, p.id, 2); // $50 fiado, abono $20
    await agent.post(`/workspaces/${ws}/sales/${credit.id}/fiado`).send({ clientId: c.id });
    await agent.post(`/workspaces/${ws}/sales/${credit.id}/abonos`).send({ amountCents: 2000 });
    const codi = await chargedSale(agent, ws, { price: 2500, stock: 10, qty: 1 }); // CoDi: no pasa por el cajón
    await simulate(agent, ws, { saleId: codi.sale.id });

    expect((await agent.post(`/workspaces/${ws}/expenses`).send({ concept: 'Gas', amountCents: 1500, method: 'cash' })).status).toBe(201);
    expect((await agent.post(`/workspaces/${ws}/expenses`).send({ concept: 'Luz', amountCents: 9900, method: 'other' })).status).toBe(201);
    const voided = (await agent.post(`/workspaces/${ws}/expenses`).send({ concept: 'Error de dedo', amountCents: 7000 })).body.expense;
    expect((await agent.post(`/workspaces/${ws}/expenses/${voided.id}/void`).send({ reason: 'Lo anoté dos veces' })).status).toBe(200);
    expect((await agent.post(`/workspaces/${ws}/expenses/${voided.id}/void`).send({ reason: 'otra vez' })).status).toBe(409);

    // fondo 100 + efectivo 50 + abonos 20 − gasto en efectivo 15 = 155 (CoDi, luz y el gasto anulado no cuentan)
    const prev = (await agent.get(`/workspaces/${ws}/cash-cuts/preview?openingCents=10000`)).body;
    expect(prev.expectedCents).toBe(15500);
    expect(prev.breakdown).toMatchObject({
      cashSales: { totalCents: 5000 }, abonos: { totalCents: 2000 }, cashExpenses: { totalCents: 1500 },
      codiSales: { totalCents: 2500 }, fiadoGiven: { totalCents: 5000 },
    });

    const cut = await agent.post(`/workspaces/${ws}/cash-cuts`).send({ openingCents: 10000, countedCents: 15000, note: 'Faltan $5' });
    expect(cut.status).toBe(201);
    expect(cut.body.cut).toMatchObject({ expectedCents: 15500, countedCents: 15000, differenceCents: -500, result: 'falta' });
    // El servidor ignora un "esperado" mandado por el cliente.
    const forged = await agent.post(`/workspaces/${ws}/cash-cuts`).send({ openingCents: 10000, countedCents: 15500, expectedCents: 1 });
    expect(forged.body.cut).toMatchObject({ expectedCents: 15500, differenceCents: 0, result: 'cuadra' });
    expect((await agent.get(`/workspaces/${ws}/cash-cuts`)).body.cuts).toHaveLength(2);
    expect((await agent.get(`/workspaces/${ws}/cash-cuts/preview?date=2999-01-01`)).status).toBe(400);
  });

  it('valida gastos y limita a quién puede anular o cerrar caja', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const bad = (body: Record<string, unknown>) => agent.post(`/workspaces/${ws}/expenses`).send(body);
    expect((await bad({ concept: 'x', amountCents: 0 })).status).toBe(400);
    expect((await bad({ concept: 'x', amountCents: -1 })).status).toBe(400);
    expect((await bad({ concept: '', amountCents: 100 })).status).toBe(400);
    expect((await bad({ concept: 'x', amountCents: 100, spentOn: '2999-01-01' })).status).toBe(400);

    const helper = request.agent(app);
    await helper.post('/auth/register').send({ email: 'beto@ejemplo.mx', name: 'Beto', password: 'contraseña-segura' });
    await agent.post(`/workspaces/${ws}/members`).send({ email: 'beto@ejemplo.mx', role: 'member' });
    const e = (await helper.post(`/workspaces/${ws}/expenses`).send({ concept: 'Hielo', amountCents: 3000 })).body.expense;
    expect((await helper.post(`/workspaces/${ws}/expenses/${e.id}/void`).send({ reason: 'x' })).status).toBe(403);
    expect((await helper.post(`/workspaces/${ws}/cash-cuts`).send({ countedCents: 0 })).status).toBe(403);
    expect((await helper.get(`/workspaces/${ws}/cash-cuts/preview`)).status).toBe(200); // ver sí
  });

  it('el resumen separa efectivo, CoDi y fiado, muestra lo que te deben y descuenta gastos', async () => {
    const { app } = await makeApp();
    const { agent, ws } = await fullWorkspace(app);
    const p = await product(agent, ws);
    const c = await client(agent, ws);
    const s1 = await sale(agent, ws, p.id, 2);
    await agent.post(`/workspaces/${ws}/sales/${s1.id}/pay-cash`).send({ receivedCents: 5000 });
    const s2 = await sale(agent, ws, p.id, 2);
    await agent.post(`/workspaces/${ws}/sales/${s2.id}/fiado`).send({ clientId: c.id });
    await agent.post(`/workspaces/${ws}/sales/${s2.id}/abonos`).send({ amountCents: 1000 });
    const codi = await chargedSale(agent, ws, { price: 2500, stock: 10, qty: 1 });
    await simulate(agent, ws, { saleId: codi.sale.id });
    await agent.post(`/workspaces/${ws}/expenses`).send({ concept: 'Masa', amountCents: 2000 });

    const sum = (await agent.get(`/workspaces/${ws}/summary`)).body;
    expect(sum.confirmed).toEqual({ count: 2, totalCents: 7500 }); // el fiado aún no es ingreso
    expect(sum.byMethod.cash).toEqual({ count: 1, totalCents: 5000 });
    expect(sum.byMethod.codi).toEqual({ count: 1, totalCents: 2500 });
    expect(sum.byMethod.fiado).toEqual({ count: 0, totalCents: 0 });
    expect(sum.receivable).toEqual({ clients: 1, sales: 1, totalCents: 4000 });
    expect(sum.expenses).toEqual({ count: 1, totalCents: 2000 });
    expect(sum.netAfterExpensesCents).toBe(5500);
  });
});

describe('Módulos y asistente', () => {
  it('cada módulo solo responde si está instalado; Gastos funciona solo, sin depender de Ventas', async () => {
    const { app } = await makeApp();
    const agent = await newUser(app);
    const ws = (await agent.post('/workspaces').send({ name: 'Solo gastos', kind: 'comercial' })).body.workspace.id as string;
    expect((await agent.get(`/workspaces/${ws}/expenses`)).body.error.code).toBe('widget_not_active');
    const msg = await agent.post(`/workspaces/${ws}/assistant/messages`).send({ text: 'Solo quiero anotar mis gastos' });
    expect(msg.body.proposal.items.map((i: { widgetId: string }) => i.widgetId)).toEqual(['gastos']);
    await agent.post(`/workspaces/${ws}/proposals/${msg.body.proposal.id}/approve`).send({});
    expect((await agent.post(`/workspaces/${ws}/expenses`).send({ concept: 'Renta', amountCents: 500000 })).status).toBe(201);
    for (const path of ['clients', 'cash-cuts', 'sales', 'products', 'summary']) {
      expect((await agent.get(`/workspaces/${ws}/${path}`)).body.error.code).toBe('widget_not_active');
    }
  });

  it('entiende pedidos cotidianos: fiado → Clientes, caja → Corte, y no obliga a CoDi para ver el resumen', async () => {
    const { app } = await makeApp();
    const ask = async (text: string) => {
      const agent = await newUser(app);
      const ws = (await agent.post('/workspaces').send({ name: 'X', kind: 'comercial' })).body.workspace.id as string;
      const r = await agent.post(`/workspaces/${ws}/assistant/messages`).send({ text });
      return (r.body.proposal?.items ?? []).map((i: { widgetId: string }) => i.widgetId).sort() as string[];
    };
    expect(await ask('Mis clientes me deben y les fío')).toEqual(['clientes', 'inventario', 'ventas']);
    expect(await ask('Al cerrar quiero cuadrar la caja')).toEqual(['corte', 'inventario', 'ventas']);
    expect(await ask('Quiero ver mis ingresos')).toEqual(['inventario', 'resumen', 'ventas']);
    expect(await ask('Vendo tamales y cobro con QR')).toEqual(['cobros', 'inventario', 'ventas']);
  });
});

describe('Datos de demostración', () => {
  it('carga un negocio creíble con la lógica real, solo en un espacio vacío y solo el dueño', async () => {
    const { app } = await makeApp();
    const agent = await newUser(app);
    const ws = (await agent.post('/workspaces').send({ name: 'Tamales Doña Ana', kind: 'comercial' })).body.workspace.id as string;
    const r = await agent.post(`/workspaces/${ws}/dev/seed-demo`).send();
    expect(r.status).toBe(201);
    expect(r.body.seeded).toMatchObject({ products: 6, clients: 3 });

    const layout = (await agent.get(`/workspaces/${ws}/layout`)).body.widgets as { id: string }[];
    expect(layout.map((x) => x.id).sort()).toEqual(['clientes', 'cobros', 'corte', 'gastos', 'inventario', 'resumen', 'ventas']);
    const low = (await agent.get(`/workspaces/${ws}/products?lowStock=true`)).body.products as { name: string }[];
    expect(low.map((x) => x.name)).toEqual(['Torta de tamal']);

    const sum = (await agent.get(`/workspaces/${ws}/summary`)).body;
    expect(sum.confirmed.count).toBe(6); // 5 días de historia + 1 venta de hoy en efectivo
    expect(sum.daily.length).toBe(6);
    expect(sum.receivable.clients).toBe(2); // Doña Lupita (saldo tras abono) y Don Chuy
    expect(sum.receivable.totalCents).toBe(6 * 2500 - 5000 + 4 * 2200);
    expect(sum.expenses.count).toBe(6);
    const cut = (await agent.get(`/workspaces/${ws}/cash-cuts/preview`)).body;
    expect(cut.expectedCents).toBe(3 * 2500 + 2 * 2000 + 5000 - 8500); // efectivo de hoy + abono − hielo

    expect((await agent.post(`/workspaces/${ws}/dev/seed-demo`).send()).status).toBe(409); // no duplica
    const other = await newUser(app, 'Otra');
    const ws2 = (await other.post('/workspaces').send({ name: 'Otro', kind: 'comercial' })).body.workspace.id as string;
    expect((await agent.post(`/workspaces/${ws2}/dev/seed-demo`).send()).status).toBe(404); // no es su espacio
  });
});
