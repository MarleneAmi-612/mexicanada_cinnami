import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse } from '../../http/middleware.js';

const rangeSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
const TZ = 'America/Mexico_City';

/** Módulo "resumen": SOLO cuenta como ingreso lo pagado y confirmado (RN-022). */
export function summaryRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;

  r.get(
    '/summary',
    h(async (req, res) => {
      const { from, to } = parse(rangeSchema, req.query);
      const range = `AND ($2::date IS NULL OR (paid_at AT TIME ZONE '${TZ}')::date >= $2::date)
                     AND ($3::date IS NULL OR (paid_at AT TIME ZONE '${TZ}')::date <= $3::date)`;
      const confirmed = await ctx.db.query<{ n: string; total: string | null }>(
        `SELECT count(*) AS n, sum(total_cents) AS total FROM sales WHERE workspace_id = $1 AND status = 'paid' ${range}`,
        [wid(req), from ?? null, to ?? null],
      );
      const byStatus = await ctx.db.query<{ status: string; n: string; total: string | null }>(
        `SELECT status, count(*) AS n, sum(total_cents) AS total FROM sales WHERE workspace_id = $1 GROUP BY status`,
        [wid(req)],
      );
      const daily = await ctx.db.query(
        `SELECT (paid_at AT TIME ZONE '${TZ}')::date::text AS day, count(*)::int AS sales, sum(total_cents)::int AS "totalCents"
         FROM sales WHERE workspace_id = $1 AND status = 'paid' ${range} GROUP BY 1 ORDER BY 1`,
        [wid(req), from ?? null, to ?? null],
      );
      const top = await ctx.db.query(
        `SELECT si.name_snapshot AS name, sum(si.qty)::int AS units, sum(si.qty * si.unit_price_cents)::int AS "totalCents"
         FROM sale_items si JOIN sales s ON s.id = si.sale_id
         WHERE s.workspace_id = $1 AND s.status = 'paid' AND si.product_id IS NOT NULL ${range.replaceAll('paid_at', 's.paid_at')}
         GROUP BY si.name_snapshot ORDER BY units DESC LIMIT 5`,
        [wid(req), from ?? null, to ?? null],
      );
      const review = await ctx.db.query<{ n: string }>(`SELECT count(*) AS n FROM payments WHERE workspace_id = $1 AND status = 'review'`, [wid(req)]);
      // Ingresos confirmados por forma de pago (las ventas CoDi viejas sin etiqueta cuentan como CoDi).
      const methods = await ctx.db.query<{ m: string; n: number; t: number }>(
        `SELECT COALESCE(payment_method, 'codi') AS m, count(*)::int AS n, COALESCE(sum(total_cents), 0)::int AS t
         FROM sales WHERE workspace_id = $1 AND status = 'paid' ${range} GROUP BY 1`,
        [wid(req), from ?? null, to ?? null],
      );
      const byMethod = { cash: { count: 0, totalCents: 0 }, codi: { count: 0, totalCents: 0 }, fiado: { count: 0, totalCents: 0 } } as Record<string, { count: number; totalCents: number }>;
      for (const m of methods.rows) byMethod[m.m] = { count: m.n, totalCents: m.t };
      // Lo que te deben hoy (fiado sin liquidar): no es ingreso hasta que se cobra.
      const owed = await ctx.db.query<{ clients: number; n: number; t: number }>(
        `SELECT count(DISTINCT s.client_id)::int AS clients, count(*)::int AS n,
                COALESCE(sum(s.total_cents - COALESCE(cp.paid, 0)), 0)::int AS t
         FROM sales s LEFT JOIN (SELECT sale_id, sum(amount_cents) AS paid FROM credit_payments GROUP BY sale_id) cp ON cp.sale_id = s.id
         WHERE s.workspace_id = $1 AND s.status = 'on_credit'`,
        [wid(req)],
      );
      const exp = await ctx.db.query<{ n: number; t: number }>(
        `SELECT count(*)::int AS n, COALESCE(sum(amount_cents), 0)::int AS t FROM expenses
         WHERE workspace_id = $1 AND voided_at IS NULL
           AND ($2::date IS NULL OR spent_on >= $2::date) AND ($3::date IS NULL OR spent_on <= $3::date)`,
        [wid(req), from ?? null, to ?? null],
      );
      const confirmedTotal = Number(confirmed.rows[0]!.total ?? 0);
      const by = Object.fromEntries(byStatus.rows.map((x) => [x.status, { count: Number(x.n), totalCents: Number(x.total ?? 0) }]));
      res.json({
        confirmed: { count: Number(confirmed.rows[0]!.n), totalCents: confirmedTotal },
        byMethod,
        receivable: { clients: owed.rows[0]!.clients, sales: owed.rows[0]!.n, totalCents: owed.rows[0]!.t },
        expenses: { count: exp.rows[0]!.n, totalCents: exp.rows[0]!.t },
        /** Ingresos confirmados menos gastos. No descuenta el costo de la mercancía. */
        netAfterExpensesCents: confirmedTotal - exp.rows[0]!.t,
        pending: by.pending_payment ?? { count: 0, totalCents: 0 },
        expired: by.expired ?? { count: 0, totalCents: 0 },
        needsReview: { sales: by.needs_review?.count ?? 0, payments: Number(review.rows[0]!.n) },
        byStatus: by,
        daily: daily.rows,
        topProducts: top.rows,
        timezone: TZ,
      });
    }),
  );

  return r;
}
