import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { AppError, badRequest, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { hashToken } from '../lib/security.js';
import type { AppContext } from './context.js';

export const SESSION_COOKIE = 'mx_session';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

/** Envuelve handlers async para que los errores lleguen al manejador central. */
export const h =
  (fn: AsyncHandler): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw badRequest(
      'Datos inválidos',
      r.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
    );
  }
  return r.data;
}

export function requireUser(ctx: AppContext): RequestHandler {
  return h(async (req, _res, next) => {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (!token) throw unauthorized();
    const { rows } = await ctx.db.query<{ id: string; email: string; name: string }>(
      `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(token)],
    );
    const user = rows[0];
    if (!user) throw unauthorized('Tu sesión expiró');
    req.user = user;
    next();
  });
}

const ROLE_RANK = { member: 1, admin: 2, owner: 3 } as const;

/** Para acciones sensibles dentro de un módulo (anular, fijar límites, cortes): exige al menos ese rol. */
export function assertRole(req: Request, min: keyof typeof ROLE_RANK): void {
  if (ROLE_RANK[req.workspace!.role] < ROLE_RANK[min]) throw forbidden('Esta acción requiere permisos de administrador');
}

/** Aísla datos por espacio: quien no es miembro recibe 404 (no se revela que existe). */
export function requireWorkspace(ctx: AppContext, minRole: keyof typeof ROLE_RANK = 'member'): RequestHandler {
  return h(async (req, _res, next) => {
    const workspaceId = String(req.params.workspaceId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) throw notFound('Espacio no encontrado');
    const { rows } = await ctx.db.query<{ role: 'owner' | 'admin' | 'member' }>(
      `SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
      [workspaceId, req.user!.id],
    );
    const m = rows[0];
    if (!m) throw notFound('Espacio no encontrado');
    if (ROLE_RANK[m.role] < ROLE_RANK[minRole]) throw forbidden();
    req.workspace = { id: workspaceId, role: m.role };
    next();
  });
}

/** Un módulo solo responde si está activo en ese espacio (un widget no accede fuera de sus permisos). */
export function requireWidget(ctx: AppContext, widgetId: string): RequestHandler {
  return h(async (req, _res, next) => {
    const { rows } = await ctx.db.query(
      `SELECT 1 FROM workspace_widgets WHERE workspace_id = $1 AND widget_id = $2 AND status = 'active'`,
      [req.workspace!.id, widgetId],
    );
    if (rows.length === 0) {
      throw new AppError(403, 'widget_not_active', `El módulo "${widgetId}" no está activo en este espacio`);
    }
    next();
  });
}

export function errorHandler(logger: Pick<Console, 'error'> = console) {
  return (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    logger.error(err);
    res.status(500).json({ error: { code: 'internal', message: 'Algo salió mal de nuestro lado' } });
  };
}
