import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse } from '../../http/middleware.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';

const createSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), qty: z.number().int().min(1).max(10_000) })).min(1).max(100),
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
      // Una misma línea repetida se junta.
      const qty = new Map<string, number>();
      for (const i of body.items) qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.qty);

      const sale = await ctx.db.tx(async (q) => {
        const { rows: products } = await q.query<{ id: string; name: string; price_cents: number; active: boolean }>(
          `SELECT id, name, price_cents, active FROM products WHERE workspace_id = $1 AND id = ANY($2::uuid[])`,
          [wid(req), [...qty.keys()]],
        );
        if (products.length !== qty.size) throw badRequest('Algún producto no existe en tu inventario');
        const inactive = products.filter((p) => !p.active);
        if (inactive.length) throw badRequest(`Producto inactivo: ${inactive.map((p) => p.name).join(', ')}`);

        let total = 0;
        for (const p of products) total += p.price_cents * qty.get(p.id)!;
        const ins = await q.query<{ id: string }>(
          `INSERT INTO sales (workspace_id, status, total_cents, created_by) VALUES ($1, 'draft', $2, $3) RETURNING id`,
          [wid(req), total, req.user!.id],
        );
        const saleId = ins.rows[0]!.id;
        for (const p of products) {
          await q.query(`INSERT INTO sale_items (sale_id, product_id, name_snapshot, unit_price_cents, qty) VALUES ($1, $2, $3, $4, $5)`, [saleId, p.id, p.name, p.price_cents, qty.get(p.id)]);
        }
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'sale.created', entity: 'sale', entityId: saleId, details: { totalCents: total } });
        return { id: saleId, status: 'draft', totalCents: total };
      });
      res.status(201).json({ sale });
    }),
  );

  r.get(
    '/sales',
    h(async (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : null;
      const { rows } = await ctx.db.query(
        `SELECT id, status, total_cents AS "totalCents", created_at AS "createdAt", paid_at AS "paidAt"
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
        `SELECT id, status, total_cents AS "totalCents", created_at AS "createdAt", paid_at AS "paidAt" FROM sales WHERE id = $1 AND workspace_id = $2`,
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
