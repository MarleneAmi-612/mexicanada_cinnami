import type { Queryable } from '../../db/index.js';

export interface AuditEntry {
  workspaceId: string | null;
  actorUserId?: string | null;
  actorKind: 'user' | 'system' | 'ai' | 'pey';
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

/** Bitácora append-only. Se escribe dentro de la misma transacción que el cambio auditado. */
export async function audit(q: Queryable, e: AuditEntry): Promise<void> {
  await q.query(
    `INSERT INTO audit_log (workspace_id, actor_user_id, actor_kind, action, entity, entity_id, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [e.workspaceId, e.actorUserId ?? null, e.actorKind, e.action, e.entity, e.entityId ?? null, JSON.stringify(e.details ?? {})],
  );
}
