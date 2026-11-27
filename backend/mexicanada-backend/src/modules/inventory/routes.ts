import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse } from '../../http/middleware.js';
import { notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  priceCents: z.number().int().min(0).max(100_000_00),
  stock: z.number().int().min(0).max(1_000_000).default(0),
  lowStockThreshold: z.number().int().min(0).optional(),
});
const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  priceCents: z.number().int().min(0).max(100_000_00).optional(),
  active: z.boolean().optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
});
const stockSchema = z.object({ delta: z.number().int().refine((n) => n !== 0, 'El cambio no puede ser 0') });

const COLS = `id, name, price_cents AS "priceCents", stock, low_stock_threshold AS "lowStockThreshold", active`;

/** Módulo "inventario": productos y existencias. */
export function inventoryRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;
  const pid = (req: import('express').Request) => {
    const id = String(req.params.productId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Producto no encontrado');
    return id;
  };

  r.get(
    '/products',
    h(async (req, res) => {
      const low = req.query.lowStock === 'true';
      const { rows } = await ctx.db.query(
        `SELECT ${COLS} FROM products WHERE workspace_id = $1 ${low ? 'AND active AND stock <= low_stock_threshold' : ''} ORDER BY lower(name)`,
        [wid(req)],
      );
      res.json({ products: rows });
    }),
  );

  r.post(
    '/products',
    h(async (req, res) => {
      const b = parse(createSchema, req.body);
      const cfg = await ctx.db.query<{ config: { lowStockThreshold?: number } }>(
        `SELECT config FROM workspace_widgets WHERE workspace_id = $1 AND widget_id = 'inventario'`,
        [wid(req)],
      );
      const threshold = b.lowStockThreshold ?? cfg.rows[0]?.config.lowStockThreshold ?? 5;
      const product = await ctx.db.tx(async (q) => {
        const { rows } = await q.query<{ id: string }>(
          `INSERT INTO products (workspace_id, name, price_cents, stock, low_stock_threshold) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLS}`,
          [wid(req), b.name, b.priceCents, b.stock, threshold],
        );
        const p = rows[0]!;
        if (b.stock > 0) {
          await q.query(`INSERT INTO inventory_movements (workspace_id, product_id, delta, reason, created_by) VALUES ($1, $2, $3, 'initial', $4)`, [wid(req), p.id, b.stock, req.user!.id]);
        }
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'product.created', entity: 'product', entityId: p.id, details: { name: b.name, priceCents: b.priceCents, stock: b.stock } });
        return p;
      });
      res.status(201).json({ product });
    }),
  );

  r.patch(
    '/products/:productId',
    h(async (req, res) => {
      const b = parse(updateSchema, req.body);
      const { rows } = await ctx.db.tx(async (q) => {
        const out = await q.query(
          `UPDATE products SET name = COALESCE($3, name), price_cents = COALESCE($4, price_cents), active = COALESCE($5, active),
             low_stock_threshold = COALESCE($6, low_stock_threshold), updated_at = now()
           WHERE id = $1 AND workspace_id = $2 RETURNING ${COLS}`,
          [pid(req), wid(req), b.name ?? null, b.priceCents ?? null, b.active ?? null, b.lowStockThreshold ?? null],
        );
        if (!out.rows[0]) throw notFound('Producto no encontrado');
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'product.updated', entity: 'product', entityId: pid(req), details: b });
        return out;
      });
      res.json({ product: rows[0] });
    }),
  );

  /** Ajuste manual de existencias (suma o resta). Cada cambio queda como movimiento. */
  r.post(
    '/products/:productId/stock',
    h(async (req, res) => {
      const { delta } = parse(stockSchema, req.body);
      const { rows } = await ctx.db.tx(async (q) => {
        const out = await q.query(`UPDATE products SET stock = stock + $3, updated_at = now() WHERE id = $1 AND workspace_id = $2 RETURNING ${COLS}`, [pid(req), wid(req), delta]);
        if (!out.rows[0]) throw notFound('Producto no encontrado');
        await q.query(`INSERT INTO inventory_movements (workspace_id, product_id, delta, reason, created_by) VALUES ($1, $2, $3, 'adjustment', $4)`, [wid(req), pid(req), delta, req.user!.id]);
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'stock.adjusted', entity: 'product', entityId: pid(req), details: { delta } });
        return out;
      });
      res.json({ product: rows[0] });
    }),
  );

  return r;
}
