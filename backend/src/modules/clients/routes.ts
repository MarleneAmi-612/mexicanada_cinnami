import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { assertRole, h, parse } from '../../http/middleware.js';
import { notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';
import { payFiado, registerAbono } from '../sales/service.js';

const MAX = 100_000_00;
const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional(),
  notes: z.string().trim().max(500).optional(),
  creditLimitCents: z.number().int().min(0).max(MAX).nullable().optional(),
});
const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  creditLimitCents: z.number().int().min(0).max(MAX).nullable().optional(),
  active: z.boolean().optional(),
});
const fiadoSchema = z.object({ clientId: z.string().uuid() });
const abonoSchema = z.object({ amountCents: z.number().int().min(1).max(MAX), requestId: z.string().uuid().optional() });

/** Un cliente con lo que debe, calculado en SQL a partir de ventas fiadas y abonos. */
const CLIENT_SELECT = `
  SELECT c.id, c.name, c.phone, c.notes, c.active, c.credit_limit_cents AS "creditLimitCents",
         COALESCE(sum(s.total_cents - COALESCE(cp.paid, 0)) FILTER (WHERE s.status = 'on_credit'), 0)::int AS "owesCents"
  FROM clients c
  LEFT JOIN sales s ON s.client_id = c.id
  LEFT JOIN (SELECT sale_id, sum(amount_cents) AS paid FROM credit_payments GROUP BY sale_id) cp ON cp.sale_id = s.id`;

/** Módulo "clientes": clientes, fiado y abonos. */
export function clientRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;
  const idOf = (req: import('express').Request, key: string, what: string) => {
    const id = String(req.params[key] ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound(`${what} no encontrad${what === 'Venta' ? 'a' : 'o'}`);
    return id;
  };

  r.get(
    '/clients',
    h(async (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const onlyDebtors = req.query.owing === 'true';
      const { rows } = await ctx.db.query(
        `${CLIENT_SELECT}
         WHERE c.workspace_id = $1 AND ($2 = '' OR c.name ILIKE '%' || $2 || '%')
         GROUP BY c.id ${onlyDebtors ? `HAVING COALESCE(sum(s.total_cents - COALESCE(cp.paid, 0)) FILTER (WHERE s.status = 'on_credit'), 0) > 0` : ''}
         ORDER BY lower(c.name) LIMIT 300`,
        [wid(req), search],
      );
      res.json({ clients: rows });
    }),
  );

  r.post(
    '/clients',
    h(async (req, res) => {
      const b = parse(createSchema, req.body);
      const client = await ctx.db.tx(async (q) => {
        const ins = await q.query<{ id: string }>(
          `INSERT INTO clients (workspace_id, name, phone, notes, credit_limit_cents) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [wid(req), b.name, b.phone ?? null, b.notes ?? null, b.creditLimitCents ?? null],
        );
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'client.created', entity: 'client', entityId: ins.rows[0]!.id, details: { name: b.name, creditLimitCents: b.creditLimitCents ?? null } });
        return { id: ins.rows[0]!.id, name: b.name, phone: b.phone ?? null, notes: b.notes ?? null, active: true, creditLimitCents: b.creditLimitCents ?? null, owesCents: 0 };
      });
      res.status(201).json({ client });
    }),
  );

  r.get(
    '/clients/:clientId',
    h(async (req, res) => {
      const id = idOf(req, 'clientId', 'Cliente');
      const c = await ctx.db.query(`${CLIENT_SELECT} WHERE c.id = $1 AND c.workspace_id = $2 GROUP BY c.id`, [id, wid(req)]);
      if (!c.rows[0]) throw notFound('Cliente no encontrado');
      const open = await ctx.db.query(
        `SELECT s.id AS "saleId", s.total_cents AS "totalCents", COALESCE(cp.paid, 0)::int AS "paidCents",
                (s.total_cents - COALESCE(cp.paid, 0))::int AS "balanceCents", s.credited_at AS "creditedAt"
         FROM sales s LEFT JOIN (SELECT sale_id, sum(amount_cents) AS paid FROM credit_payments GROUP BY sale_id) cp ON cp.sale_id = s.id
         WHERE s.client_id = $1 AND s.status = 'on_credit' ORDER BY s.credited_at`,
        [id],
      );
      const abonos = await ctx.db.query(
        `SELECT id, sale_id AS "saleId", amount_cents AS "amountCents", created_at AS "createdAt"
         FROM credit_payments WHERE client_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [id],
      );
      res.json({ client: c.rows[0], openSales: open.rows, recentAbonos: abonos.rows });
    }),
  );

  r.patch(
    '/clients/:clientId',
    h(async (req, res) => {
      const id = idOf(req, 'clientId', 'Cliente');
      const b = parse(updateSchema, req.body);
      // Cambiar el límite de fiado o desactivar a un cliente es decisión de quien administra.
      if (b.creditLimitCents !== undefined || b.active !== undefined) assertRole(req, 'admin');
      await ctx.db.tx(async (q) => {
        const sets: string[] = [];
        const vals: unknown[] = [id, wid(req)];
        const add = (col: string, v: unknown) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
        if (b.name !== undefined) add('name', b.name);
        if (b.phone !== undefined) add('phone', b.phone);
        if (b.notes !== undefined) add('notes', b.notes);
        if (b.creditLimitCents !== undefined) add('credit_limit_cents', b.creditLimitCents);
        if (b.active !== undefined) add('active', b.active);
        if (sets.length === 0) return;
        const out = await q.query(`UPDATE clients SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 AND workspace_id = $2 RETURNING id`, vals);
        if (!out.rows[0]) throw notFound('Cliente no encontrado');
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'client.updated', entity: 'client', entityId: id, details: b });
      });
      const c = await ctx.db.query(`${CLIENT_SELECT} WHERE c.id = $1 AND c.workspace_id = $2 GROUP BY c.id`, [id, wid(req)]);
      if (!c.rows[0]) throw notFound('Cliente no encontrado');
      res.json({ client: c.rows[0] });
    }),
  );

  /** Pasar una venta a fiado (la mercancía sale ahora, se cobra después). */
  r.post(
    '/sales/:saleId/fiado',
    h(async (req, res) => {
      const { clientId } = parse(fiadoSchema, req.body);
      const out = await payFiado(ctx, { workspaceId: wid(req), saleId: idOf(req, 'saleId', 'Venta'), userId: req.user!.id, clientId });
      res.status(201).json(out);
    }),
  );

  /** Abono a una venta fiada. Manda `requestId` (uuid) para que un reintento no se registre dos veces. */
  r.post(
    '/sales/:saleId/abonos',
    h(async (req, res) => {
      const b = parse(abonoSchema, req.body);
      const out = await registerAbono(ctx, { workspaceId: wid(req), saleId: idOf(req, 'saleId', 'Venta'), userId: req.user!.id, amountCents: b.amountCents, requestId: b.requestId });
      res.status(out.replay ? 200 : 201).json(out);
    }),
  );

  return r;
}
