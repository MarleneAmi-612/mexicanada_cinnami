import type { AppContext } from '../../http/context.js';
import type { Queryable } from '../../db/index.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { audit } from '../audit/audit.js';

export interface ProposalItem {
  widgetId: string;
  name: string;
  reason: string;
  source: 'ai' | 'dependency';
  alreadyInstalled: boolean;
  requires: string[];
  decision?: 'approved' | 'rejected';
}

export interface ProposalRow {
  id: string;
  workspace_id: string;
  summary: string;
  items: ProposalItem[];
  status: 'proposed' | 'approved' | 'rejected';
  created_at: string;
  decided_at: string | null;
}

async function installedWidgets(q: Queryable, workspaceId: string): Promise<{ id: string; status: string }[]> {
  const { rows } = await q.query<{ widget_id: string; status: string }>(
    'SELECT widget_id, status FROM workspace_widgets WHERE workspace_id = $1',
    [workspaceId],
  );
  return rows.map((r) => ({ id: r.widget_id, status: r.status }));
}

export interface ProposalView {
  id: string;
  summary: string;
  items: ProposalItem[];
  status: ProposalRow['status'];
  createdAt: string;
  decidedAt: string | null;
}

/** Forma pública (camelCase) de una propuesta. */
export const proposalView = (p: ProposalRow): ProposalView => ({
  id: p.id, summary: p.summary, items: p.items, status: p.status, createdAt: p.created_at, decidedAt: p.decided_at,
});

export interface AssistantReply {
  reply: string;
  clarifyingQuestion?: string;
  proposal?: ProposalView;
}

/** Interpreta lo que dijo el usuario y, si hay material, deja una PROPUESTA. No instala nada. */
export async function handleAssistantMessage(
  ctx: AppContext,
  p: { workspaceId: string; userId: string; workspaceKind: 'personal' | 'comercial'; text: string },
): Promise<AssistantReply> {
  const history = (
    await ctx.db.query<{ content: string }>(
      `SELECT content FROM conversation_messages WHERE workspace_id = $1 AND role = 'user' ORDER BY id DESC LIMIT 6`,
      [p.workspaceId],
    )
  ).rows
    .map((r) => r.content)
    .reverse();
  const installed = await installedWidgets(ctx.db, p.workspaceId);
  const installedIds = installed.map((i) => i.id);

  const out = await ctx.recommender.recommend({
    text: p.text,
    catalog: ctx.registry.list().map((m) => ({
      id: m.id, name: m.name, category: m.category, pitch: m.pitch, description: m.description, keywords: m.keywords,
    })),
    context: { workspaceKind: p.workspaceKind, installedIds, history },
  });

  // RF-019: solo módulos que existen en el catálogo; lo demás se descarta.
  const seen = new Set<string>();
  const valid = out.recommendations.filter((r) => {
    if (!ctx.registry.get(r.widgetId) || seen.has(r.widgetId)) return false;
    seen.add(r.widgetId);
    return true;
  });
  const fresh = valid.filter((r) => !installedIds.includes(r.widgetId));

  const saveMessages = async (q: Queryable, reply: string) => {
    await q.query(`INSERT INTO conversation_messages (workspace_id, user_id, role, content) VALUES ($1, $2, 'user', $3)`, [p.workspaceId, p.userId, p.text]);
    await q.query(`INSERT INTO conversation_messages (workspace_id, role, content) VALUES ($1, 'assistant', $2)`, [p.workspaceId, reply]);
  };

  if (fresh.length === 0) {
    const reply =
      valid.length > 0
        ? 'Eso que mencionas ya lo tienes en tu espacio. Si quieres otra cosa, cuéntame.'
        : (out.clarifyingQuestion ?? '¿Me cuentas un poco más de lo que necesitas?');
    await saveMessages(ctx.db, reply);
    return { reply, clarifyingQuestion: valid.length > 0 ? undefined : (out.clarifyingQuestion ?? reply) };
  }

  const reasons = new Map(fresh.map((r) => [r.widgetId, r.reason]));
  const installedSet = new Set(installedIds);
  const order = ctx.registry.closure(fresh.map((r) => r.widgetId)).filter((id) => !installedSet.has(id));
  const items: ProposalItem[] = order.map((id) => {
    const m = ctx.registry.require(id);
    const fromAi = reasons.has(id);
    return {
      widgetId: id,
      name: m.name,
      reason: fromAi ? reasons.get(id)! : `Lo necesitan los demás módulos para funcionar (${m.pitch.toLowerCase()})`,
      source: fromAi ? 'ai' : 'dependency',
      alreadyInstalled: false,
      requires: m.requires,
    };
  });

  const proposal = await ctx.db.tx(async (q) => {
    const { rows } = await q.query<ProposalRow>(
      `INSERT INTO proposals (workspace_id, created_by, source_text, summary, items, status)
       VALUES ($1, $2, $3, $4, $5, 'proposed')
       RETURNING id, workspace_id, summary, items, status, created_at, decided_at`,
      [p.workspaceId, p.userId, p.text, out.summary, JSON.stringify(items)],
    );
    const prop = rows[0]!;
    await saveMessages(q, out.summary);
    await audit(q, {
      workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'ai',
      action: 'proposal.created', entity: 'proposal', entityId: prop.id,
      details: { widgets: items.map((i) => i.widgetId) },
    });
    return prop;
  });
  return { reply: out.summary, proposal: proposalView(proposal) };
}

export async function getProposal(q: Queryable, workspaceId: string, proposalId: string): Promise<ProposalRow> {
  if (!/^[0-9a-f-]{36}$/i.test(proposalId)) throw notFound('Propuesta no encontrada');
  const { rows } = await q.query<ProposalRow>(
    `SELECT id, workspace_id, summary, items, status, created_at, decided_at FROM proposals WHERE id = $1 AND workspace_id = $2`,
    [proposalId, workspaceId],
  );
  if (!rows[0]) throw notFound('Propuesta no encontrada');
  return rows[0];
}

/** El usuario aprueba (total o parcialmente) y SOLO entonces se instalan los módulos, en una transacción. */
export async function approveProposal(
  ctx: AppContext,
  p: { workspaceId: string; proposalId: string; userId: string; widgetIds?: string[] },
): Promise<{ installed: string[]; proposal: ProposalView }> {
  return ctx.db.tx(async (q) => {
    if (!/^[0-9a-f-]{36}$/i.test(p.proposalId)) throw notFound('Propuesta no encontrada');
    const locked = await q.query<ProposalRow>(
      `SELECT id, workspace_id, summary, items, status, created_at, decided_at FROM proposals
       WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
      [p.proposalId, p.workspaceId],
    );
    const proposal = locked.rows[0];
    if (!proposal) throw notFound('Propuesta no encontrada');
    if (proposal.status !== 'proposed') throw conflict(`Esta propuesta ya fue ${proposal.status === 'approved' ? 'aprobada' : 'rechazada'}`);

    const offered = new Set(proposal.items.map((i) => i.widgetId));
    const selected = [...new Set(p.widgetIds ?? proposal.items.map((i) => i.widgetId))];
    if (selected.length === 0) throw badRequest('Elige al menos un módulo, o rechaza la propuesta');
    const foreign = selected.filter((id) => !offered.has(id));
    if (foreign.length) throw badRequest(`Estos módulos no son parte de la propuesta: ${foreign.join(', ')}`);

    const installed = await installedWidgets(q, p.workspaceId);
    const installedSet = new Set(installed.map((i) => i.id));
    // RN-007: no se instala nada que incumpla dependencias obligatorias.
    const missing = ctx.registry.missingDependencies(selected, new Set(installed.filter((i) => i.status === 'active').map((i) => i.id)));
    if (Object.keys(missing).length) {
      throw conflict('Faltan módulos de los que dependen los que elegiste', { faltantes: missing });
    }

    const toInstall = ctx.registry.closure(selected).filter((id) => selected.includes(id) && !installedSet.has(id));
    for (const id of toInstall) {
      const m = ctx.registry.require(id);
      await q.query(
        `INSERT INTO workspace_widgets (workspace_id, widget_id, version, status, config) VALUES ($1, $2, $3, 'active', $4)`,
        [p.workspaceId, id, m.version, JSON.stringify(ctx.registry.buildConfig(id))],
      );
      await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: 'widget.installed', entity: 'widget', entityId: id, details: { version: m.version, proposalId: p.proposalId } });
    }
    const items = proposal.items.map((i) => ({ ...i, decision: selected.includes(i.widgetId) ? 'approved' : 'rejected' }));
    const upd = await q.query<ProposalRow>(
      `UPDATE proposals SET status = 'approved', items = $3, decided_by = $4, decided_at = now()
       WHERE id = $1 AND workspace_id = $2
       RETURNING id, workspace_id, summary, items, status, created_at, decided_at`,
      [p.proposalId, p.workspaceId, JSON.stringify(items), p.userId],
    );
    await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: 'proposal.approved', entity: 'proposal', entityId: p.proposalId, details: { aprobados: selected } });
    return { installed: toInstall, proposal: proposalView(upd.rows[0]!) };
  });
}

export async function rejectProposal(ctx: AppContext, p: { workspaceId: string; proposalId: string; userId: string }): Promise<ProposalView> {
  return ctx.db.tx(async (q) => {
    const proposal = await getProposal(q, p.workspaceId, p.proposalId);
    if (proposal.status !== 'proposed') throw conflict('Esta propuesta ya fue resuelta');
    const items = proposal.items.map((i) => ({ ...i, decision: 'rejected' }));
    const { rows } = await q.query<ProposalRow>(
      `UPDATE proposals SET status = 'rejected', items = $3, decided_by = $4, decided_at = now()
       WHERE id = $1 AND workspace_id = $2 RETURNING id, workspace_id, summary, items, status, created_at, decided_at`,
      [p.proposalId, p.workspaceId, JSON.stringify(items), p.userId],
    );
    await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: 'proposal.rejected', entity: 'proposal', entityId: p.proposalId });
    return proposalView(rows[0]!);
  });
}

/** Activar / desactivar conservando datos (RN-011) y respetando dependencias (RN-012). */
export async function setWidgetActive(
  ctx: AppContext,
  p: { workspaceId: string; widgetId: string; userId: string; active: boolean },
): Promise<void> {
  await ctx.db.tx(async (q) => {
    const m = ctx.registry.get(p.widgetId);
    if (!m) throw notFound('Ese módulo no existe');
    const { rows } = await q.query<{ widget_id: string; status: string }>(
      'SELECT widget_id, status FROM workspace_widgets WHERE workspace_id = $1 FOR UPDATE',
      [p.workspaceId],
    );
    const mine = rows.find((r) => r.widget_id === p.widgetId);
    if (!mine) throw notFound('Ese módulo no está instalado en tu espacio');
    const active = new Set(rows.filter((r) => r.status === 'active').map((r) => r.widget_id));
    if (p.active) {
      const off = m.requires.filter((d) => !active.has(d));
      if (off.length) throw conflict('Primero activa los módulos que este necesita', { necesarios: off });
    } else {
      const dependents = ctx.registry.dependentsOf(p.widgetId, active);
      if (dependents.length) throw conflict('Otros módulos activos dependen de este; desactívalos primero', { dependientes: dependents });
    }
    await q.query(
      `UPDATE workspace_widgets SET status = $3, updated_at = now() WHERE workspace_id = $1 AND widget_id = $2`,
      [p.workspaceId, p.widgetId, p.active ? 'active' : 'disabled'],
    );
    await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: p.active ? 'widget.activated' : 'widget.deactivated', entity: 'widget', entityId: p.widgetId });
  });
}
