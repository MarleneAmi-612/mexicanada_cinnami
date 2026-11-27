import type { AppContext } from '../../http/context.js';
import { conflict } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';
import { createSale, payCash, payFiado, registerAbono } from '../sales/service.js';

/**
 * Datos de demostración para un espacio vacío: un negocio de tamales creíble, con historia de la semana,
 * clientes con fiado, gastos y un par de ventas de hoy hechas con la lógica REAL (efectivo, fiado, abono).
 * Lo de hoy no se inserta "a mano": pasa por los mismos servicios que usa la app, así que también los ejercita.
 */
export async function seedDemo(ctx: AppContext, p: { workspaceId: string; userId: string }) {
  const w = p.workspaceId;
  const existing = await ctx.db.query<{ n: number }>('SELECT count(*)::int AS n FROM products WHERE workspace_id = $1', [w]);
  if (existing.rows[0]!.n > 0) throw conflict('Este espacio ya tiene productos; la demo solo se carga en un espacio vacío');

  // 1) Todos los módulos instalados (en orden de dependencias).
  const have = new Set((await ctx.db.query<{ widget_id: string }>('SELECT widget_id FROM workspace_widgets WHERE workspace_id = $1', [w])).rows.map((r) => r.widget_id));
  const ids: string[] = [];
  await ctx.db.tx(async (q) => {
    for (const id of ctx.registry.closure(ctx.registry.list().map((m) => m.id))) {
      if (have.has(id)) continue;
      const m = ctx.registry.require(id);
      await q.query(`INSERT INTO workspace_widgets (workspace_id, widget_id, version, status, config) VALUES ($1, $2, $3, 'active', $4)`, [w, id, m.version, JSON.stringify(ctx.registry.buildConfig(id))]);
      ids.push(id);
    }
    await audit(q, { workspaceId: w, actorUserId: p.userId, actorKind: 'system', action: 'demo.seeded', entity: 'workspace', entityId: w, details: { widgetsInstalled: ids } });
  });

  // 2) Productos y clientes.
  const catalog = [
    ['Tamal verde', 2500, 40], ['Tamal de rajas', 2500, 35], ['Tamal dulce', 2200, 30],
    ['Atole de champurrado', 2000, 25], ['Café de olla', 1800, 20], ['Torta de tamal', 3500, 4],
  ] as const;
  const prod: Record<string, string> = {};
  await ctx.db.tx(async (q) => {
    for (const [name, price, stock] of catalog) {
      const r = await q.query<{ id: string }>(
        `INSERT INTO products (workspace_id, name, price_cents, stock, low_stock_threshold) VALUES ($1, $2, $3, $4, 5) RETURNING id`, [w, name, price, stock]);
      prod[name] = r.rows[0]!.id;
      await q.query(`INSERT INTO inventory_movements (workspace_id, product_id, delta, reason, created_by) VALUES ($1, $2, $3, 'initial', $4)`, [w, r.rows[0]!.id, stock, p.userId]);
    }
  });
  const clients: Record<string, string> = {};
  for (const [name, phone, limit] of [['Doña Lupita', '555 123 4567', 60000], ['Don Chuy', '555 765 4321', 30000], ['Karla (la de la papelería)', null, null]] as const) {
    const r = await ctx.db.query<{ id: string }>(
      `INSERT INTO clients (workspace_id, name, phone, credit_limit_cents) VALUES ($1, $2, $3, $4) RETURNING id`, [w, name, phone, limit]);
    clients[name] = r.rows[0]!.id;
  }

  // 3) Historia de los 5 días anteriores (ventas ya cobradas en efectivo y gastos), para que el resumen y las gráficas tengan forma.
  const history: [number, [string, number][]][] = [
    [5, [['Tamal verde', 6], ['Atole de champurrado', 4]]], [4, [['Tamal de rajas', 8], ['Café de olla', 3]]],
    [3, [['Tamal verde', 10], ['Tamal dulce', 5], ['Atole de champurrado', 6]]], [2, [['Tamal de rajas', 7], ['Tamal verde', 7]]],
    [1, [['Tamal verde', 12], ['Tamal dulce', 6], ['Café de olla', 5]]],
  ];
  const price = Object.fromEntries(catalog.map(([n, pr]) => [n, pr]));
  await ctx.db.tx(async (q) => {
    for (const [daysAgo, lines] of history) {
      const total = lines.reduce((t, [n, qty]) => t + price[n]! * qty, 0);
      const s = await q.query<{ id: string }>(
        `INSERT INTO sales (workspace_id, status, total_cents, payment_method, cash_received_cents, change_cents, created_by, created_at, paid_at, updated_at)
         VALUES ($1, 'paid', $2, 'cash', $2, 0, $3, now() - ($4 || ' days')::interval, now() - ($4 || ' days')::interval, now()) RETURNING id`,
        [w, total, p.userId, String(daysAgo)]);
      for (const [n, qty] of lines) {
        await q.query(`INSERT INTO sale_items (sale_id, product_id, name_snapshot, unit_price_cents, qty) VALUES ($1, $2, $3, $4, $5)`, [s.rows[0]!.id, prod[n], n, price[n], qty]);
      }
      await q.query(`INSERT INTO expenses (workspace_id, concept, category, amount_cents, method, spent_on, created_by)
                     VALUES ($1, $2, 'insumos', $3, 'cash', ((now() AT TIME ZONE 'America/Mexico_City')::date - $4::int), $5)`,
        [w, daysAgo % 2 ? 'Masa y hojas' : 'Gas', 8000 + daysAgo * 500, daysAgo, p.userId]);
    }
  });

  // 4) Hoy, con la lógica real: una venta en efectivo, una fiada con abono y un gasto.
  const cash = await createSale(ctx, { workspaceId: w, userId: p.userId, items: [{ productId: prod['Tamal verde']!, qty: 3 }, { productId: prod['Atole de champurrado']!, qty: 2 }] });
  await payCash(ctx, { workspaceId: w, saleId: cash.id, userId: p.userId, receivedCents: 12000 });
  const credit = await createSale(ctx, { workspaceId: w, userId: p.userId, items: [{ productId: prod['Tamal de rajas']!, qty: 6 }] });
  await payFiado(ctx, { workspaceId: w, saleId: credit.id, userId: p.userId, clientId: clients['Doña Lupita']! });
  await registerAbono(ctx, { workspaceId: w, saleId: credit.id, userId: p.userId, amountCents: 5000 });
  const credit2 = await createSale(ctx, { workspaceId: w, userId: p.userId, items: [{ productId: prod['Tamal dulce']!, qty: 4 }] });
  await payFiado(ctx, { workspaceId: w, saleId: credit2.id, userId: p.userId, clientId: clients['Don Chuy']! });
  await ctx.db.query(
    `INSERT INTO expenses (workspace_id, concept, category, amount_cents, method, spent_on, created_by)
     VALUES ($1, 'Hielo y servilletas', 'insumos', 8500, 'cash', (now() AT TIME ZONE 'America/Mexico_City')::date, $2)`, [w, p.userId]);

  return { widgetsInstalled: ids, products: catalog.length, clients: Object.keys(clients).length };
}
