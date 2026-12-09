import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../http/context.js';
import { SESSION_COOKIE, h, parse, requireUser } from '../../http/middleware.js';
import { conflict, unauthorized } from '../../lib/errors.js';
import { hashPassword, hashToken, newSessionToken, verifyPassword } from '../../lib/security.js';

const SESSION_DAYS = 7;

const registerSchema = z.object({
  email: z.string().email().max(200),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(200),
});
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

export function authRoutes(ctx: AppContext): Router {
  const r = Router();

  async function startSession(userId: string, res: import('express').Response) {
    const { token, hash } = newSessionToken();
    await ctx.db.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)`, [
      hash,
      userId,
      String(SESSION_DAYS),
    ]);
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: ctx.env.COOKIE_SAMESITE,
      secure: ctx.env.NODE_ENV === 'production',
      maxAge: SESSION_DAYS * 24 * 3600 * 1000,
    });
  }

  r.post(
    '/register',
    h(async (req, res) => {
      const body = parse(registerSchema, req.body);
      const exists = await ctx.db.query('SELECT 1 FROM users WHERE lower(email) = lower($1)', [body.email]);
      if (exists.rows.length) throw conflict('Ya existe una cuenta con ese correo');
      const { rows } = await ctx.db.query<{ id: string }>(
        `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id`,
        [body.email, body.name, await hashPassword(body.password)],
      );
      const id = rows[0]!.id;
      await startSession(id, res);
      res.status(201).json({ user: { id, email: body.email, name: body.name } });
    }),
  );

  r.post(
    '/login',
    h(async (req, res) => {
      const body = parse(loginSchema, req.body);
      const { rows } = await ctx.db.query<{ id: string; email: string; name: string; password_hash: string }>(
        `SELECT id, email, name, password_hash FROM users WHERE lower(email) = lower($1)`,
        [body.email],
      );
      const u = rows[0];
      // Mismo mensaje exista o no el correo, para no revelar cuentas.
      if (!u || !(await verifyPassword(body.password, u.password_hash))) throw unauthorized('Correo o contraseña incorrectos');
      await startSession(u.id, res);
      res.json({ user: { id: u.id, email: u.email, name: u.name } });
    }),
  );

  r.post(
    '/logout',
    h(async (req, res) => {
      const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
      if (token) await ctx.db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
      res.clearCookie(SESSION_COOKIE);
      res.status(204).end();
    }),
  );

  r.get('/me', requireUser(ctx), (req, res) => {
    res.json({ user: req.user });
  });

  return r;
}
