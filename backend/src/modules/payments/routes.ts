import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse } from '../../http/middleware.js';
import { notFound } from '../../lib/errors.js';
import { createFreeSale, createSale } from '../sales/service.js';
import { createCharge, discardUncertain, getChargeStatus, refreshCharge } from './service.js';

const freeSchema = z.object({
  amountCents: z.number().int().min(1).max(100_000_00).optional(),
  concept: z.string().trim().max(40).optional(),
  // Productos del inventario que se cobran en la misma cuenta que el monto libre.
  items: z.array(z.object({ productId: z.string().uuid(), qty: z.number().int().min(1).max(999) })).min(1).max(100).optional(),
}).refine((b) => b.amountCents !== undefined || b.items !== undefined, { message: 'Indica un monto o al menos un producto' });

/** Módulo "cobros": generar el cobro CoDi de una venta y consultar su estado. */
export function paymentRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;
  const sid = (req: import('express').Request) => {
    const id = String(req.params.saleId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Venta no encontrada');
    return id;
  };

  /** Cobro libre: monto (en centavos) y concepto opcional, solo o junto con productos del inventario (`items`). Crea la venta y el QR de una vez. */
  r.post('/charges', h(async (req, res) => {
    const body = parse(freeSchema, req.body);
    const sale = body.items
      ? await createSale(ctx, {
          workspaceId: wid(req), userId: req.user!.id, items: body.items,
          extra: body.amountCents !== undefined ? { amountCents: body.amountCents, concept: body.concept ?? '' } : undefined,
        })
      : await createFreeSale(ctx, { workspaceId: wid(req), userId: req.user!.id, amountCents: body.amountCents!, concept: body.concept ?? '' });
    const charge = await createCharge(ctx, { workspaceId: wid(req), saleId: sale.id, userId: req.user!.id });
    res.status(201).json({ sale, charge });
  }));

  /** Últimos pagos CoDi confirmados (ventas con productos y cobros libres). */
  r.get('/charges/recent', h(async (req, res) => {
    const { rows } = await ctx.db.query(
      `SELECT s.id AS "saleId", s.total_cents AS "totalCents", s.paid_at AS "paidAt",
              (SELECT string_agg(CASE WHEN product_id IS NULL THEN name_snapshot ELSE qty || '× ' || name_snapshot END, ', ' ORDER BY id)
                 FROM sale_items WHERE sale_id = s.id) AS description,
              (SELECT num_ref FROM payment_attempts a WHERE a.sale_id = s.id AND a.status = 'paid' ORDER BY a.updated_at DESC LIMIT 1) AS "numRef"
       FROM sales s
       WHERE s.workspace_id = $1 AND s.status = 'paid' AND COALESCE(s.payment_method, 'codi') = 'codi'
       ORDER BY s.paid_at DESC LIMIT 20`,
      [wid(req)],
    );
    res.json({ payments: rows });
  }));

  r.post('/sales/:saleId/charge', h(async (req, res) => {
    const charge = await createCharge(ctx, { workspaceId: wid(req), saleId: sid(req), userId: req.user!.id });
    res.status(201).json({ charge });
  }));

  /** El frontend consulta esto cada pocos segundos mientras el cliente paga. */
  r.get('/sales/:saleId/charge', h(async (req, res) => {
    res.json(await getChargeStatus(ctx, wid(req), sid(req)));
  }));

  /** Respaldo: pregunta a pey si ya se pagó (por si el webhook tarda o no llega). */
  r.post('/sales/:saleId/charge/refresh', h(async (req, res) => {
    const charge = await refreshCharge(ctx, { workspaceId: wid(req), saleId: sid(req) });
    res.json({ charge });
  }));

  r.post('/sales/:saleId/charge/:attemptId/discard', h(async (req, res) => {
    await discardUncertain(ctx, { workspaceId: wid(req), saleId: sid(req), attemptId: String(req.params.attemptId), userId: req.user!.id });
    res.json({ ok: true });
  }));

  return r;
}
