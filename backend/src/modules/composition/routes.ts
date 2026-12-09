import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse } from '../../http/middleware.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';
import { approveProposal, getProposal, handleAssistantMessage, proposalView, rejectProposal, setWidgetActive } from './service.js';

const messageSchema = z.object({ text: z.string().trim().min(1).max(1000) });
const approveSchema = z.object({ widgetIds: z.array(z.string()).optional() });
const activeSchema = z.object({ active: z.boolean() });
const configSchema = z.object({ config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])) });

/** Rutas bajo /workspaces/:workspaceId (ya autenticadas y con membresía verificada). */
export function compositionRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;

  r.post(
    '/assistant/messages',
    h(async (req, res) => {
      const { text } = parse(messageSchema, req.body);
      const ws = await ctx.db.query<{ kind: 'personal' | 'comercial' }>('SELECT kind FROM workspaces WHERE id = $1', [wid(req)]);
      const out = await handleAssistantMessage(ctx, { workspaceId: wid(req), userId: req.user!.id, workspaceKind: ws.rows[0]!.kind, text });
      res.json(out);
    }),
  );

  r.get(
    '/assistant/messages',
    h(async (req, res) => {
      const { rows } = await ctx.db.query(
        `SELECT id, role, content, created_at AS "createdAt" FROM conversation_messages WHERE workspace_id = $1 ORDER BY id`,
        [wid(req)],
      );
      res.json({ messages: rows });
    }),
  );

  r.get(
    '/proposals',
    h(async (req, res) => {
      const { rows } = await ctx.db.query(
        `SELECT id, summary, items, status, created_at AS "createdAt", decided_at AS "decidedAt" FROM proposals WHERE workspace_id = $1 ORDER BY created_at DESC`,
        [wid(req)],
      );
      res.json({ proposals: rows });
    }),
  );

  r.get('/proposals/:proposalId', h(async (req, res) => {
    res.json({ proposal: proposalView(await getProposal(ctx.db, wid(req), String(req.params.proposalId))) });
  }));

  r.post(
    '/proposals/:proposalId/approve',
    h(async (req, res) => {
      if (req.workspace!.role === 'member') throw forbidden('Solo el propietario o un administrador puede aprobar módulos');
      const body = parse(approveSchema, req.body ?? {});
      const out = await approveProposal(ctx, { workspaceId: wid(req), proposalId: String(req.params.proposalId), userId: req.user!.id, widgetIds: body.widgetIds });
      res.json(out);
    }),
  );

  r.post(
    '/proposals/:proposalId/reject',
    h(async (req, res) => {
      if (req.workspace!.role === 'member') throw forbidden('Solo el propietario o un administrador puede rechazar propuestas');
      const proposal = await rejectProposal(ctx, { workspaceId: wid(req), proposalId: String(req.params.proposalId), userId: req.user!.id });
      res.json({ proposal });
    }),
  );

  r.get(
    '/widgets',
    h(async (req, res) => {
      const { rows } = await ctx.db.query<{ widget_id: string; version: string; status: string; config: unknown; installed_at: string }>(
        `SELECT widget_id, version, status, config, installed_at FROM workspace_widgets WHERE workspace_id = $1 ORDER BY installed_at`,
        [wid(req)],
      );
      res.json({
        widgets: rows.map((w) => ({ id: w.widget_id, version: w.version, status: w.status, config: w.config, installedAt: w.installed_at, manifest: ctx.registry.get(w.widget_id) })),
      });
    }),
  );

  /** Lo que el frontend usa para dibujar el espacio: solo módulos activos, con su descriptor de UI. */
  r.get(
    '/layout',
    h(async (req, res) => {
      const { rows } = await ctx.db.query<{ widget_id: string; config: unknown }>(
        `SELECT widget_id, config FROM workspace_widgets WHERE workspace_id = $1 AND status = 'active'`,
        [wid(req)],
      );
      const config = new Map(rows.map((x) => [x.widget_id, x.config]));
      const widgets = ctx.registry
        .closure([...config.keys()])
        .filter((id) => config.has(id))
        .map((id) => {
          const m = ctx.registry.require(id);
          return { id, name: m.name, ui: m.ui, config: config.get(id) };
        });
      res.json({ widgets });
    }),
  );

  r.put(
    '/widgets/:widgetId/active',
    h(async (req, res) => {
      if (req.workspace!.role === 'member') throw forbidden('Solo el propietario o un administrador puede cambiar módulos');
      const { active } = parse(activeSchema, req.body);
      await setWidgetActive(ctx, { workspaceId: wid(req), widgetId: String(req.params.widgetId), userId: req.user!.id, active });
      res.json({ ok: true });
    }),
  );

  r.put(
    '/widgets/:widgetId/config',
    h(async (req, res) => {
      if (req.workspace!.role === 'member') throw forbidden('Solo el propietario o un administrador puede configurar módulos');
      const widgetId = String(req.params.widgetId);
      const { config } = parse(configSchema, req.body);
      const full = ctx.registry.buildConfig(widgetId, config);
      await ctx.db.tx(async (q) => {
        const u = await q.query(`UPDATE workspace_widgets SET config = $3, updated_at = now() WHERE workspace_id = $1 AND widget_id = $2`, [wid(req), widgetId, JSON.stringify(full)]);
        if (u.rowCount === 0) throw notFound('Ese módulo no está instalado en tu espacio');
        await audit(q, { workspaceId: wid(req), actorUserId: req.user!.id, actorKind: 'user', action: 'widget.configured', entity: 'widget', entityId: widgetId, details: full });
      });
      res.json({ config: full });
    }),
  );

  return r;
}
