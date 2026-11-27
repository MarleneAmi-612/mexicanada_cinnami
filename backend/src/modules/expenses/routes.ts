import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { assertRole, h, parse } from '../../http/middleware.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { ISO_DATE, TZ } from '../../lib/time.js';
import { audit } from '../audit/audit.js';

const createSchema = z.object({
  concept: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(40).optional(),
  amountCents: z.number().int().min(1).max(100_000_00),
  /** cash = salió de la caja; other = tarjeta, transferencia, etc. (no afecta el corte de caja). */
  method: z.enum(['cash', 'other']).default('cash'),
  spentOn: z.string().regex(ISO_DATE).optional(),
});
const voidSchema = z.object({ reason: z.string().trim().min(1).max(200) });
const rangeSchema = z.object({ from: z.string().regex(ISO_DATE).optional(), to: z.string().regex(ISO_DATE).optional() });

const COLS = `id, concept, category, amount_cents AS "amountCents", method, spent_on::text AS "spentOn",
              voided_at AS "voidedAt", void_reason AS "voidReason", created_at AS "createdAt"`;

/** Módulo "gastos": lo que sale del negocio. Un gasto no se borra: se anula con motivo y queda en la bitácora. */
export function expenseRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;

  r.get(
    '/expenses',
    h(async (req, res) => {
      const { from, to } = parse(rangeSchema, req.query);
      const range = `AND ($2::date IS NULL OR spent_on >= $2::date) AND ($3::date IS NULL OR spent_on <= $3::date)`;
      const { rows } = await ctx.db.query(
        `SELECT ${COLS} FROM expenses WHERE workspace_id = $1 ${range} ORDER BY spent_on DESC, created_at DESC LIMIT 300`,
        [wid(req), from ?? null, to ?? null],
      );
      const tot = await ctx.db.query<{ n: number; total: number; cash: number }>(
        `SELECT count(*)::int AS n, COALESCE(sum(amount_cents), 0)::int AS total,
                COALESCE(sum(amount_cents) FILTER (WHERE method = 'cash'), 0)::int AS cash
         FROM expenses WHERE workspace_id = $1 AND voided_at IS NULL ${range}`,
        [wid(req), from ?? null, to ?? null],
      );
      res.json({ expenses: rows, totals: { count: tot.rows[0]!.n, totalCents: tot.rows[0]!.total, cashCents: tot.rows[0]!.cash } });
    }),
  );

  r.post(
    '/expenses',
    h(async (req, res) => {
      const b = parse(createSchema, req.body);
      const expense = await ctx.db.tx(async (q) => {
        const today = (await q.query<{ d: string }>(`SELECT (now() AT TIME ZONE '${TZ}')::date::text AS d`)).rows[0]!.d;
        const day = b.spentOn ?? today;
        const valid = await q.query<{ ok: boolean }>(`SELECT ($1::date <= $2::date) AS ok`, [day, today]);
        if (!valid.rows[0]!.ok) throw badRequest('La fecha del gasto no puede ser futura');
        const ins = await q.query(
          `INSERT INTO expenses (workspace_id, concept, category, amount_cents, method, spent_on, created_by)
           VALUES ($1, $2, $3, $4, $5, $6::date, $7) RETURNING ${COLS}`,
          [wid(req), b.concept, b.category ?? null, b.amountCents, b.method, day, req.user!.id],
        );
        const row = ins.rows[0] as { id: string };
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'expense.created', entity: 'expense', entityId: row.id, details: { concept: b.concept, amountCents: b.amountCents, method: b.method } });
        return row;
      });
      res.status(201).json({ expense });
    }),
  );

  r.post(
    '/expenses/:expenseId/void',
    h(async (req, res) => {
      assertRole(req, 'admin');
      const { reason } = parse(voidSchema, req.body);
      const id = String(req.params.expenseId ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Gasto no encontrado');
      const expense = await ctx.db.tx(async (q) => {
        const cur = await q.query<{ voided_at: string | null }>('SELECT voided_at FROM expenses WHERE id = $1 AND workspace_id = $2 FOR UPDATE', [id, wid(req)]);
        if (!cur.rows[0]) throw notFound('Gasto no encontrado');
        if (cur.rows[0].voided_at) throw conflict('Este gasto ya estaba anulado');
        const upd = await q.query(
          `UPDATE expenses SET voided_at = now(), voided_by = $3, void_reason = $4 WHERE id = $1 AND workspace_id = $2 RETURNING ${COLS}`,
          [id, wid(req), req.user!.id, reason],
        );
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'expense.voided', entity: 'expense', entityId: id, details: { reason } });
        return upd.rows[0];
      });
      res.json({ expense });
    }),
  );

  return r;
}
