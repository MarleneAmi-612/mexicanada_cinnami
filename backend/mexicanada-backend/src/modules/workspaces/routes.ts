import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse, requireUser, requireWorkspace } from '../../http/middleware.js';
import { conflict, notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  kind: z.enum(['personal', 'comercial']),
});
const updateSchema = z.object({ name: z.string().trim().min(1).max(100) });
const memberSchema = z.object({ email: z.string().email(), role: z.enum(['admin', 'member']) });

export function workspaceRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireUser(ctx));

  r.post(
    '/',
    h(async (req, res) => {
      const body = parse(createSchema, req.body);
      const ws = await ctx.db.tx(async (q) => {
        const { rows } = await q.query<{ id: string; name: string; kind: string }>(
          `INSERT INTO workspaces (name, kind) VALUES ($1, $2) RETURNING id, name, kind`,
          [body.name, body.kind],
        );
        const w = rows[0]!;
        await q.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`, [w.id, req.user!.id]);
        await audit(q, { workspaceId: w.id, actorUserId: req.user!.id, actorKind: 'user', action: 'workspace.created', entity: 'workspace', entityId: w.id, details: body });
        return w;
      });
      res.status(201).json({ workspace: { ...ws, role: 'owner' } });
    }),
  );

  r.get(
    '/',
    h(async (req, res) => {
      const { rows } = await ctx.db.query(
        `SELECT w.id, w.name, w.kind, m.role, w.created_at AS "createdAt"
         FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id
         WHERE m.user_id = $1 ORDER BY w.created_at`,
        [req.user!.id],
      );
      res.json({ workspaces: rows });
    }),
  );

  r.get(
    '/:workspaceId',
    requireWorkspace(ctx),
    h(async (req, res) => {
      const { rows } = await ctx.db.query(`SELECT id, name, kind, created_at AS "createdAt" FROM workspaces WHERE id = $1`, [req.workspace!.id]);
      if (!rows[0]) throw notFound();
      res.json({ workspace: { ...rows[0], role: req.workspace!.role } });
    }),
  );

  r.patch(
    '/:workspaceId',
    requireWorkspace(ctx, 'admin'),
    h(async (req, res) => {
      const body = parse(updateSchema, req.body);
      await ctx.db.tx(async (q) => {
        await q.query(`UPDATE workspaces SET name = $2 WHERE id = $1`, [req.workspace!.id, body.name]);
        await audit(q, { workspaceId: req.workspace!.id, actorUserId: req.user!.id, actorKind: 'user', action: 'workspace.renamed', entity: 'workspace', entityId: req.workspace!.id, details: body });
      });
      res.json({ ok: true });
    }),
  );

  r.post(
    '/:workspaceId/members',
    requireWorkspace(ctx, 'owner'),
    h(async (req, res) => {
      const body = parse(memberSchema, req.body);
      const u = await ctx.db.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [body.email]);
      if (!u.rows[0]) throw notFound('Esa persona aún no tiene cuenta');
      const already = await ctx.db.query('SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [req.workspace!.id, u.rows[0].id]);
      if (already.rows.length) throw conflict('Ya es miembro de este espacio');
      await ctx.db.tx(async (q) => {
        await q.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)`, [req.workspace!.id, u.rows[0]!.id, body.role]);
        await audit(q, { workspaceId: req.workspace!.id, actorUserId: req.user!.id, actorKind: 'user', action: 'member.added', entity: 'user', entityId: u.rows[0]!.id, details: { role: body.role } });
      });
      res.status(201).json({ ok: true });
    }),
  );

  return r;
}
