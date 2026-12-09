import type { AppContext } from '../../http/context.js';
import { hashPassword } from '../../lib/security.js';
import { audit } from '../audit/audit.js';
import { seedDemo } from './seed.js';

/**
 * Cuenta de demostración FIJA para el Jurado: un usuario con su negocio de tamales ya cargado.
 * Es idempotente (se puede llamar en cada arranque): si ya existe, no toca nada.
 * Las credenciales vienen de variables de entorno, nunca del código.
 */
export async function ensureDemoAccount(ctx: AppContext, d: { email: string; password: string; name?: string }) {
  const found = await ctx.db.query<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower($1)', [d.email]);
  let userId = found.rows[0]?.id;
  let created = false;
  if (!userId) {
    const r = await ctx.db.query<{ id: string }>(
      `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id`,
      [d.email, d.name ?? 'Cuenta de demostración', await hashPassword(d.password)],
    );
    userId = r.rows[0]!.id;
    created = true;
  }

  const ws = await ctx.db.query<{ id: string }>(
    `SELECT w.id FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = $1 AND m.role = 'owner' ORDER BY w.created_at LIMIT 1`,
    [userId],
  );
  let workspaceId = ws.rows[0]?.id;
  let seeded = false;
  if (!workspaceId) {
    workspaceId = await ctx.db.tx(async (q) => {
      const w = await q.query<{ id: string }>(`INSERT INTO workspaces (name, kind) VALUES ('Tamales Doña Ana (demo)', 'comercial') RETURNING id`);
      const id = w.rows[0]!.id;
      await q.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`, [id, userId]);
      await audit(q, { workspaceId: id, actorUserId: userId!, actorKind: 'system', action: 'workspace.created', entity: 'workspace', entityId: id, details: { demo: true } });
      return id;
    });
  }
  const products = await ctx.db.query<{ n: number }>('SELECT count(*)::int AS n FROM products WHERE workspace_id = $1', [workspaceId]);
  if (products.rows[0]!.n === 0) {
    await seedDemo(ctx, { workspaceId, userId });
    seeded = true;
  }
  return { userId, workspaceId, created, seeded };
}
