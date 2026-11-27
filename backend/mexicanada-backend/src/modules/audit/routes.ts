import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { h, parse } from '../../http/middleware.js';
import { forbidden } from '../../lib/errors.js';

const querySchema = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50), before: z.coerce.number().int().optional() });

export function auditRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  r.get(
    '/audit',
    h(async (req, res) => {
      if (req.workspace!.role === 'member') throw forbidden('Solo el propietario o un administrador puede ver la bitácora');
      const { limit, before } = parse(querySchema, req.query);
      const { rows } = await ctx.db.query(
        `SELECT id, actor_kind AS "actorKind", actor_user_id AS "actorUserId", action, entity, entity_id AS "entityId", details, created_at AS "createdAt"
         FROM audit_log WHERE workspace_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3`,
        [req.workspace!.id, before ?? null, limit],
      );
      res.json({ events: rows, nextBefore: rows.length === limit ? rows[rows.length - 1]!.id : null });
    }),
  );
  return r;
}
