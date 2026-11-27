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
         WHERE s.workspace_id = $1 AND s.status = 'paid' ${range.replaceAll('paid_at', 's.paid_at')}
         GROUP BY si.name_snapshot ORDER BY units DESC LIMIT 5`,
        [wid(req), from ?? null, to ?? null],
      );
      const review = await ctx.db.query<{ n: string }>(`SELECT count(*) AS n FROM payments WHERE workspace_id = $1 AND status = 'review'`, [wid(req)]);
      const by = Object.fromEntries(byStatus.rows.map((x) => [x.status, { count: Number(x.n), totalCents: Number(x.total ?? 0) }]));
      res.json({
        confirmed: { count: Number(confirmed.rows[0]!.n), totalCents: Number(confirmed.rows[0]!.total ?? 0) },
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
