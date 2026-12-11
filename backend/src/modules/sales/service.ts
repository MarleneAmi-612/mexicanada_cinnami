import type { Queryable } from '../../db/index.js';
import type { AppContext } from '../../http/context.js';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';
import { deductInventory } from './settle.js';

/*
 * Cobros que NO pasan por pey: efectivo y fiado. Misma disciplina que CoDi:
 *  - la venta se bloquea (FOR UPDATE) y su estado decide qué se puede hacer, una sola vez;
 *  - el total sale del servidor, nunca del cliente;
 *  - inventario, estado y bitácora cambian juntos en UNA transacción;
 *  - lo que no se puede hacer con seguridad se rechaza con un motivo claro.
 */

const UUID = /^[0-9a-f-]{36}$/i;

export async function createSale(
  ctx: AppContext,
  p: {
    workspaceId: string; userId: string; items: { productId: string; qty: number }[];
    /** Línea libre opcional (sin producto) que se cobra junto con los productos: p. ej. un combo aún no registrado. */
    extra?: { amountCents: number; concept: string };
  },
): Promise<{ id: string; status: 'draft'; totalCents: number }> {
  if (p.extra && (!Number.isInteger(p.extra.amountCents) || p.extra.amountCents < 1)) throw badRequest('El monto libre debe ser mayor a $0');
  // Una misma línea repetida se junta.
  const qty = new Map<string, number>();
  for (const i of p.items) qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.qty);

  return ctx.db.tx(async (q) => {
    const { rows: products } = await q.query<{ id: string; name: string; price_cents: number; active: boolean; stock: number }>(
      `SELECT id, name, price_cents, active, stock FROM products WHERE workspace_id = $1 AND id = ANY($2::uuid[])`,
      [p.workspaceId, [...qty.keys()]],
    );
    if (products.length !== qty.size) throw badRequest('Algún producto no existe en tu inventario');
    const inactive = products.filter((x) => !x.active);
    if (inactive.length) throw badRequest(`Producto inactivo: ${inactive.map((x) => x.name).join(', ')}`);
    // No se arma una venta de algo que no hay. (Se vuelve a comprobar al cobrar: otra venta pudo llevárselo antes.)
    for (const x of products) {
      if (x.stock < qty.get(x.id)!) {
        throw new AppError(409, 'insufficient_stock', `No alcanza el inventario de "${x.name}": quedan ${x.stock}`, {
          productId: x.id, stock: x.stock, requested: qty.get(x.id),
        });
      }
    }

    let total = 0;
    for (const x of products) total += x.price_cents * qty.get(x.id)!;
    if (p.extra) total += p.extra.amountCents;
    const ins = await q.query<{ id: string }>(
      `INSERT INTO sales (workspace_id, status, total_cents, created_by) VALUES ($1, 'draft', $2, $3) RETURNING id`,
      [p.workspaceId, total, p.userId],
    );
    const saleId = ins.rows[0]!.id;
    for (const x of products) {
      await q.query(
        `INSERT INTO sale_items (sale_id, product_id, name_snapshot, unit_price_cents, qty) VALUES ($1, $2, $3, $4, $5)`,
        [saleId, x.id, x.name, x.price_cents, qty.get(x.id)],
      );
    }
    if (p.extra) {
      await q.query(
        `INSERT INTO sale_items (sale_id, product_id, name_snapshot, unit_price_cents, qty) VALUES ($1, NULL, $2, $3, 1)`,
        [saleId, p.extra.concept.trim() || 'Cobro libre', p.extra.amountCents],
      );
    }
    await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: 'sale.created', entity: 'sale', entityId: saleId, details: p.extra ? { totalCents: total, extraCents: p.extra.amountCents } : { totalCents: total } });
    return { id: saleId, status: 'draft' as const, totalCents: total };
  });
}

/**
 * Cobro libre: una venta de UNA línea sin producto (monto y concepto que pone quien cobra).
 * Después sigue el flujo normal de cobro CoDi: el QR no paga, solo el webhook validado.
 */
export async function createFreeSale(
  ctx: AppContext,
  p: { workspaceId: string; userId: string; amountCents: number; concept: string },
): Promise<{ id: string; status: 'draft'; totalCents: number }> {
  if (!Number.isInteger(p.amountCents) || p.amountCents < 1) throw badRequest('El monto debe ser mayor a $0');
  const concept = p.concept.trim() || 'Cobro libre';
  return ctx.db.tx(async (q) => {
    const ins = await q.query<{ id: string }>(
      `INSERT INTO sales (workspace_id, status, total_cents, created_by) VALUES ($1, 'draft', $2, $3) RETURNING id`,
      [p.workspaceId, p.amountCents, p.userId],
    );
    const saleId = ins.rows[0]!.id;
    await q.query(
      `INSERT INTO sale_items (sale_id, product_id, name_snapshot, unit_price_cents, qty) VALUES ($1, NULL, $2, $3, 1)`,
      [saleId, concept, p.amountCents],
    );
    await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: 'sale.created', entity: 'sale', entityId: saleId, details: { totalCents: p.amountCents, free: true } });
    return { id: saleId, status: 'draft' as const, totalCents: p.amountCents };
  });
}

interface LockedSale { id: string; workspace_id: string; status: string; total_cents: number }

/**
 * Bloquea la venta y comprueba que se pueda cobrar por un medio distinto a CoDi.
 * Si había un QR de CoDi vivo, se da por reemplazado: si el cliente lo paga después de todos modos,
 * el pago cae en "needs_review" (duplicate_payment) en vez de perderse o duplicarse en silencio.
 */
async function lockForSettlement(q: Queryable, workspaceId: string, saleId: string): Promise<{ sale: LockedSale; supersededQr: number }> {
  if (!UUID.test(saleId)) throw notFound('Venta no encontrada');
  const { rows } = await q.query<LockedSale>(
    `SELECT id, workspace_id, status, total_cents FROM sales WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
    [saleId, workspaceId],
  );
  const sale = rows[0];
  if (!sale) throw notFound('Venta no encontrada');
  switch (sale.status) {
    case 'paid': throw conflict('Esta venta ya está pagada');
    case 'on_credit': throw conflict('Esta venta ya está fiada');
    case 'cancelled': throw conflict('Esta venta fue cancelada');
    case 'needs_review': throw conflict('Esta venta tiene un pago por revisar; resuélvelo antes de cobrar de otra forma');
  }
  if (sale.total_cents <= 0) throw conflict('No se puede cobrar una venta de $0');

  const live = await q.query<{ id: string; status: string }>(
    `SELECT id, status FROM payment_attempts WHERE sale_id = $1 AND status IN ('creating', 'pending', 'uncertain') FOR UPDATE`,
    [sale.id],
  );
  if (live.rows.some((a) => a.status === 'creating')) throw conflict('Se está generando un cobro CoDi de esta venta; espera un momento');
  if (live.rows.some((a) => a.status === 'uncertain')) {
    throw conflict('El cobro CoDi de esta venta quedó sin confirmar. Verifícalo o descártalo antes de cobrar de otra forma');
  }
  for (const a of live.rows) {
    await q.query(`UPDATE payment_attempts SET status = 'failed', error = 'Se cobró por otro medio', updated_at = now() WHERE id = $1`, [a.id]);
  }
  return { sale, supersededQr: live.rows.length };
}

/** Cobro en efectivo: el servidor calcula el cambio. */
export async function payCash(
  ctx: AppContext,
  p: { workspaceId: string; saleId: string; userId: string; receivedCents: number },
) {
  return ctx.db.tx(async (q) => {
    const { sale, supersededQr } = await lockForSettlement(q, p.workspaceId, p.saleId);
    if (p.receivedCents < sale.total_cents) {
      throw new AppError(400, 'cash_not_enough', 'El efectivo recibido no cubre el total de la venta', {
        totalCents: sale.total_cents, receivedCents: p.receivedCents,
      });
    }
    const changeCents = p.receivedCents - sale.total_cents;
    await deductInventory(q, { workspaceId: sale.workspace_id, saleId: sale.id, enforce: true });
    const upd = await q.query<{ paid_at: string }>(
      `UPDATE sales SET status = 'paid', paid_at = now(), payment_method = 'cash', cash_received_cents = $2, change_cents = $3, updated_at = now()
       WHERE id = $1 RETURNING paid_at`,
      [sale.id, p.receivedCents, changeCents],
    );
    await audit(q, {
      workspaceId: sale.workspace_id, actorUserId: p.userId, actorKind: 'user', action: 'payment.cash_received', entity: 'sale', entityId: sale.id,
      details: { totalCents: sale.total_cents, receivedCents: p.receivedCents, changeCents, supersededQr },
    });
    return {
      sale: { id: sale.id, status: 'paid' as const, totalCents: sale.total_cents, paidAt: upd.rows[0]!.paid_at },
      receivedCents: p.receivedCents,
      changeCents,
    };
  });
}

/** Lo que un cliente debe hoy: ventas fiadas menos sus abonos. */
export async function outstandingForClient(q: Queryable, clientId: string): Promise<number> {
  const { rows } = await q.query<{ owes: string | null }>(
    `SELECT sum(s.total_cents - COALESCE(cp.paid, 0)) AS owes
     FROM sales s
     LEFT JOIN (SELECT sale_id, sum(amount_cents) AS paid FROM credit_payments GROUP BY sale_id) cp ON cp.sale_id = s.id
     WHERE s.client_id = $1 AND s.status = 'on_credit'`,
    [clientId],
  );
  return Number(rows[0]?.owes ?? 0);
}

/** Fiado: la mercancía sale ahora, el dinero se cobra después. Respeta el límite de crédito del cliente. */
export async function payFiado(
  ctx: AppContext,
  p: { workspaceId: string; saleId: string; userId: string; clientId: string },
) {
  return ctx.db.tx(async (q) => {
    const { sale, supersededQr } = await lockForSettlement(q, p.workspaceId, p.saleId);
    if (!UUID.test(p.clientId)) throw notFound('Cliente no encontrado');
    // Orden de bloqueo fijo: venta, luego cliente (serializa fiados simultáneos del mismo cliente).
    const c = await q.query<{ id: string; name: string; active: boolean; credit_limit_cents: number | null }>(
      `SELECT id, name, active, credit_limit_cents FROM clients WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
      [p.clientId, p.workspaceId],
    );
    const client = c.rows[0];
    if (!client) throw notFound('Cliente no encontrado');
    if (!client.active) throw conflict('Este cliente está inactivo');

    const owes = await outstandingForClient(q, client.id);
    if (client.credit_limit_cents !== null && owes + sale.total_cents > client.credit_limit_cents) {
      throw new AppError(409, 'credit_limit_exceeded', `${client.name} rebasaría su límite de fiado`, {
        limitCents: client.credit_limit_cents, owesCents: owes, saleTotalCents: sale.total_cents,
      });
    }
    await deductInventory(q, { workspaceId: sale.workspace_id, saleId: sale.id, enforce: true });
    await q.query(
      `UPDATE sales SET status = 'on_credit', payment_method = 'fiado', client_id = $2, credited_at = now(), updated_at = now() WHERE id = $1`,
      [sale.id, client.id],
    );
    await audit(q, {
      workspaceId: sale.workspace_id, actorUserId: p.userId, actorKind: 'user', action: 'sale.on_credit', entity: 'sale', entityId: sale.id,
      details: { clientId: client.id, totalCents: sale.total_cents, owesBeforeCents: owes, supersededQr },
    });
    return {
      sale: { id: sale.id, status: 'on_credit' as const, totalCents: sale.total_cents, paidCents: 0, balanceCents: sale.total_cents },
      client: { id: client.id, name: client.name, owesCents: owes + sale.total_cents },
    };
  });
}

/** Abono (en efectivo) a una venta fiada. Idempotente con requestId; al llegar a $0 la venta queda pagada. */
export async function registerAbono(
  ctx: AppContext,
  p: { workspaceId: string; saleId: string; userId: string; amountCents: number; requestId?: string },
) {
  return ctx.db.tx(async (q) => {
    if (!UUID.test(p.saleId)) throw notFound('Venta no encontrada');
    const { rows } = await q.query<{ id: string; status: string; total_cents: number; client_id: string | null }>(
      `SELECT id, status, total_cents, client_id FROM sales WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
      [p.saleId, p.workspaceId],
    );
    const sale = rows[0];
    if (!sale) throw notFound('Venta no encontrada');

    const paidNow = async () =>
      Number((await q.query<{ n: string | null }>('SELECT sum(amount_cents) AS n FROM credit_payments WHERE sale_id = $1', [sale.id])).rows[0]?.n ?? 0);
    const view = (paid: number, status: string) => ({ id: sale.id, status, totalCents: sale.total_cents, paidCents: paid, balanceCents: sale.total_cents - paid });

    if (p.requestId) {
      const prev = await q.query<{ id: string; sale_id: string; amount_cents: number }>(
        'SELECT id, sale_id, amount_cents FROM credit_payments WHERE workspace_id = $1 AND request_id = $2',
        [p.workspaceId, p.requestId],
      );
      if (prev.rows[0]) {
        if (prev.rows[0].sale_id !== sale.id) throw conflict('Ese requestId ya se usó en otra venta');
        return { abono: { id: prev.rows[0].id, amountCents: prev.rows[0].amount_cents }, sale: view(await paidNow(), sale.status), replay: true };
      }
    }

    if (sale.status !== 'on_credit') {
      throw conflict(sale.status === 'paid' ? 'Esta venta ya está liquidada' : 'Solo se pueden abonar ventas fiadas');
    }
    const paid = await paidNow();
    const balance = sale.total_cents - paid;
    if (p.amountCents > balance) {
      throw new AppError(400, 'abono_exceeds_balance', 'El abono es mayor a lo que debe esta venta', { balanceCents: balance });
    }
    const ins = await q.query<{ id: string }>(
      `INSERT INTO credit_payments (workspace_id, sale_id, client_id, amount_cents, request_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [p.workspaceId, sale.id, sale.client_id, p.amountCents, p.requestId ?? null, p.userId],
    );
    const left = balance - p.amountCents;
    if (left === 0) {
      await q.query(`UPDATE sales SET status = 'paid', paid_at = now(), updated_at = now() WHERE id = $1`, [sale.id]);
    }
    await audit(q, {
      workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: left === 0 ? 'credit.settled' : 'credit.abono', entity: 'sale', entityId: sale.id,
      details: { clientId: sale.client_id, amountCents: p.amountCents, balanceCents: left },
    });
    return { abono: { id: ins.rows[0]!.id, amountCents: p.amountCents }, sale: view(paid + p.amountCents, left === 0 ? 'paid' : 'on_credit'), replay: false };
  });
}
