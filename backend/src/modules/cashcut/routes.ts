import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { assertRole, h, parse } from '../../http/middleware.js';
import { badRequest } from '../../lib/errors.js';
import { ISO_DATE } from '../../lib/time.js';
import { audit } from '../audit/audit.js';
import { cashBreakdown, expectedCash, resolveDay } from './service.js';

const MAX = 100_000_00;
const previewSchema = z.object({
  date: z.string().regex(ISO_DATE).optional(),
  openingCents: z.coerce.number().int().min(0).max(MAX).default(0),
});
const createSchema = z.object({
  date: z.string().regex(ISO_DATE).optional(),
  openingCents: z.number().int().min(0).max(MAX).default(0),
  countedCents: z.number().int().min(0).max(MAX * 10),
  note: z.string().trim().max(300).optional(),
});

const resultOf = (diff: number) => (diff === 0 ? 'cuadra' : diff > 0 ? 'sobra' : 'falta');

/** Módulo "corte de caja": cuánto efectivo debería haber vs. cuánto contaste. */
export function cashCutRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;

  /** Vista previa, sin guardar nada. */
  r.get(
    '/cash-cuts/preview',
    h(async (req, res) => {
      const b = parse(previewSchema, req.query);
      const { day, isFuture } = await resolveDay(ctx.db, b.date);
      if (isFuture) throw badRequest('No se puede hacer el corte de un día futuro');
      const breakdown = await cashBreakdown(ctx.db, wid(req), day);
      res.json({ day, openingCents: b.openingCents, expectedCents: expectedCash(b.openingCents, breakdown), breakdown });
    }),
  );

  /** Guarda el corte. Lo esperado lo calcula el servidor: el cliente solo aporta lo contado y el fondo. */
  r.post(
    '/cash-cuts',
    h(async (req, res) => {
      assertRole(req, 'admin');
      const b = parse(createSchema, req.body);
      const cut = await ctx.db.tx(async (q) => {
        const { day, isFuture } = await resolveDay(q, b.date);
        if (isFuture) throw badRequest('No se puede hacer el corte de un día futuro');
        const breakdown = await cashBreakdown(q, wid(req), day);
        const expected = expectedCash(b.openingCents, breakdown);
        const diff = b.countedCents - expected;
        const ins = await q.query<{ id: string; created_at: string }>(
          `INSERT INTO cash_cuts (workspace_id, business_date, opening_cents, expected_cents, counted_cents, difference_cents, breakdown, note, created_by)
           VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9) RETURNING id, created_at`,
          [wid(req), day, b.openingCents, expected, b.countedCents, diff, JSON.stringify(breakdown), b.note ?? null, req.user!.id],
        );
        await audit(q, {
          workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'cash_cut.created', entity: 'cash_cut', entityId: ins.rows[0]!.id,
          details: { day, openingCents: b.openingCents, expectedCents: expected, countedCents: b.countedCents, differenceCents: diff },
        });
        return {
          id: ins.rows[0]!.id, day, openingCents: b.openingCents, expectedCents: expected, countedCents: b.countedCents,
          differenceCents: diff, result: resultOf(diff), breakdown, note: b.note ?? null, createdAt: ins.rows[0]!.created_at,
        };
      });
      res.status(201).json({ cut });
    }),
  );

  r.get(
    '/cash-cuts',
    h(async (req, res) => {
      const { rows } = await ctx.db.query<{ difference: number } & Record<string, unknown>>(
        `SELECT id, business_date::text AS day, opening_cents AS "openingCents", expected_cents AS "expectedCents", counted_cents AS "countedCents",
                difference_cents AS "differenceCents", note, created_at AS "createdAt"
         FROM cash_cuts WHERE workspace_id = $1 ORDER BY business_date DESC, created_at DESC LIMIT 60`,
        [wid(req)],
      );
      res.json({ cuts: rows.map((c) => ({ ...c, result: resultOf(Number(c.differenceCents)) })) });
    }),
  );

  return r;
}
