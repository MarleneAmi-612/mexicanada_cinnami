import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse } from '../../http/middleware.js';
import { conflict, notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';
import { createSale, payCash } from './service.js';

const cashSchema = z.object({ receivedCents: z.number().int().min(1).max(100_000_00) });
const createSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), qty: z.number().int().min(1).max(10_000) })).min(1).max(100),
  /** Línea libre opcional (sin producto) que se cobra junto con los productos: efectivo, fiado o CoDi. */
  extra: z.object({ amountCents: z.number().int().min(1).max(100_000_00), concept: z.string().trim().max(40).optional() }).optional(),
});

/** Módulo "ventas": arma la venta y calcula el total EN EL SERVIDOR con los precios guardados. */
export function salesRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;
  const sid = (req: import('express').Request) => {
    const id = String(req.params.saleId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Venta no encontrada');
    return id;
  };

  r.post(
    '/sales',
    h(async (req, res) => {
      const body = parse(createSchema, req.body);
      const sale = await createSale(ctx, {
        workspaceId: wid(req), userId: req.user!.id, items: body.items,
        extra: body.extra ? { amountCents: body.extra.amountCents, concept: body.extra.concept ?? '' } : undefined,
      });
      res.status(201).json({ sale });
    }),
  );

  /** Cobro en efectivo. El servidor calcula el cambio; el cliente solo dice cuánto recibió. */
  r.post(
    '/sales/:saleId/pay-cash',
    h(async (req, res) => {
      const { receivedCents } = parse(cashSchema, req.body);
      res.json(await payCash(ctx, { workspaceId: wid(req), saleId: sid(req), userId: req.user!.id, receivedCents }));
    }),
  );

  r.get(
    '/sales',
    h(async (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : null;
      const { rows } = await ctx.db.query(
        `SELECT id, status, total_cents AS "totalCents", payment_method AS "paymentMethod", client_id AS "clientId",
                created_at AS "createdAt", paid_at AS "paidAt"
         FROM sales WHERE workspace_id = $1 AND ($2::text IS NULL OR status = $2) ORDER BY created_at DESC LIMIT 200`,
        [wid(req), status],
      );
      res.json({ sales: rows });
    }),
  );

  r.get(
    '/sales/:saleId',
    h(async (req, res) => {
      const sale = await ctx.db.query(
        `SELECT id, status, total_cents AS "totalCents", payment_method AS "paymentMethod", client_id AS "clientId",
                cash_received_cents AS "cashReceivedCents", change_cents AS "changeCents",
                created_at AS "createdAt", paid_at AS "paidAt"
         FROM sales WHERE id = $1 AND workspace_id = $2`,
        [sid(req), wid(req)],
      );
      if (!sale.rows[0]) throw notFound('Venta no encontrada');
      const items = await ctx.db.query(
        `SELECT product_id AS "productId", name_snapshot AS name, unit_price_cents AS "unitPriceCents", qty FROM sale_items WHERE sale_id = $1 ORDER BY id`,
        [sid(req)],
      );
      res.json({ sale: sale.rows[0], items: items.rows });
    }),
  );

  r.post(
    '/sales/:saleId/cancel',
    h(async (req, res) => {
      await ctx.db.tx(async (q) => {
        const { rows } = await q.query<{ status: string }>('SELECT status FROM sales WHERE id = $1 AND workspace_id = $2 FOR UPDATE', [sid(req), wid(req)]);
        if (!rows[0]) throw notFound('Venta no encontrada');
        if (rows[0].status !== 'draft' && rows[0].status !== 'expired') throw conflict('Solo se pueden cancelar ventas sin cobro en curso ni pagadas');
        await q.query(`UPDATE sales SET status = 'cancelled', updated_at = now() WHERE id = $1`, [sid(req)]);
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'sale.cancelled', entity: 'sale', entityId: sid(req) });
      });
      res.json({ ok: true });
    }),
  );

  return r;
}
