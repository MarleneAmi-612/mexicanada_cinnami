import { randomBytes } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Webhook } from 'standardwebhooks';
import { z } from 'zod';
import { auditRoutes } from './modules/audit/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { cashCutRoutes } from './modules/cashcut/routes.js';
import { clientRoutes } from './modules/clients/routes.js';
import { compositionRoutes } from './modules/composition/routes.js';
import { expenseRoutes } from './modules/expenses/routes.js';
import { inventoryRoutes } from './modules/inventory/routes.js';
import { paymentRoutes } from './modules/payments/routes.js';
import { SimulatedPeyClient } from './modules/payments/pey-client.js';
import { receiveWebhook } from './modules/payments/service.js';
import { seedDemo } from './modules/demo/seed.js';
import { salesRoutes } from './modules/sales/routes.js';
import { summaryRoutes } from './modules/summary/routes.js';
import { workspaceRoutes } from './modules/workspaces/routes.js';
import type { AppContext } from './http/context.js';
import { AppError, badRequest, notFound } from './lib/errors.js';
import { assertRole, errorHandler, h, parse, requireUser, requireWidget, requireWorkspace } from './http/middleware.js';

export function createApp(ctx: AppContext): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());

  const origins = ctx.env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && origins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    }
    if (req.method === 'OPTIONS') return void res.status(204).end();
    // Defensa contra CSRF: una petición que cambia datos desde un origen no permitido se rechaza.
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (mutating && origin && !origins.includes(origin) && !req.path.startsWith('/webhooks/')) {
      return void res.status(403).json({ error: { code: 'bad_origin', message: 'Origen no permitido' } });
    }
    next();
  });

  app.get('/health', h(async (_req, res) => {
    await ctx.db.query('SELECT 1');
    res.json({ ok: true, peyMode: ctx.env.PEY_MODE });
  }));

  // Webhook de pey: DEBE ir antes de express.json, porque la firma se verifica sobre el cuerpo crudo.
  app.post('/webhooks/pey', express.raw({ type: '*/*', limit: '256kb' }), h(async (req, res) => {
    const result = await receiveWebhook(ctx, Buffer.isBuffer(req.body) ? req.body : Buffer.from(''), req.headers);
    res.status(200).json({ received: true, ...result });
  }));

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/auth', rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }), authRoutes(ctx));

  app.get('/catalog/widgets', requireUser(ctx), (_req, res) => {
    res.json({ widgets: ctx.registry.list() });
  });

  app.use('/workspaces', workspaceRoutes(ctx));

  const scoped = [requireUser(ctx), requireWorkspace(ctx)];
  const w = (id: string) => requireWidget(ctx, id);
  const base = '/workspaces/:workspaceId';
  /** Exige el módulo solo si la ruta le pertenece; así uno no instalado no bloquea rutas ajenas. */
  const gate = (widgetId: string, owns: RegExp) => {
    const check = requireWidget(ctx, widgetId);
    return (req: Request, res: Response, next: NextFunction) => (owns.test(req.path) ? check(req, res, next) : next());
  };
  // Sesión y pertenencia al espacio se comprueban UNA vez para todo lo que cuelga de /workspaces/:id.
  app.use(base, ...scoped);
  app.use(base, compositionRoutes(ctx), auditRoutes(ctx));
  app.use(base, gate('inventario', /^\/products(\/|$)/), inventoryRoutes(ctx));
  app.use(base, gate('cobros', /^(\/sales\/[^/]+\/charge(\/|$)|\/charges(\/|$))/), paymentRoutes(ctx));
  app.use(base, gate('clientes', /^(\/clients(\/|$)|\/sales\/[^/]+\/(fiado|abonos)(\/|$))/), clientRoutes(ctx));
  app.use(base, gate('ventas', /^\/sales(\/|$)/), salesRoutes(ctx));
  app.use(base, gate('gastos', /^\/expenses(\/|$)/), expenseRoutes(ctx));
  app.use(base, gate('corte', /^\/cash-cuts(\/|$)/), cashCutRoutes(ctx));
  app.use(base, gate('resumen', /^\/summary(\/|$)/), summaryRoutes(ctx));

  // Datos de demostración: se cargan en un espacio vacío. En producción solo si DEMO_SEED=true.
  if (ctx.env.NODE_ENV !== 'production' || ctx.env.DEMO_SEED === 'true') {
    app.post(`${base}/dev/seed-demo`, h(async (req, res) => {
      assertRole(req, 'owner');
      res.status(201).json({ seeded: await seedDemo(ctx, { workspaceId: req.workspace!.id, userId: req.user!.id }) });
    }));
  }

  if (ctx.env.PEY_MODE === 'simulated' && ctx.env.NODE_ENV !== 'production' && ctx.pey instanceof SimulatedPeyClient) {
    const sim = ctx.pey;
    const schema = z.object({
      saleId: z.string().uuid(),
      amountPesos: z.number().positive().optional(),
      transactionId: z.string().optional(),
      /** Reusar un webhook-id para simular una reentrega del mismo evento. */
      webhookId: z.string().optional(),
    });
    /** SOLO DESARROLLO: emite un webhook firmado como lo haría pey y lo pasa por el handler real. */
    app.post('/workspaces/:workspaceId/dev/simulate-payment', h(async (req, res) => {
      const b = parse(schema, req.body);
      const { rows } = await ctx.db.query<{ pey_qr_id: string | null }>(
        `SELECT pey_qr_id FROM payment_attempts WHERE sale_id = $1 AND workspace_id = $2 AND pey_qr_id IS NOT NULL ORDER BY created_at DESC LIMIT 1`,
        [b.saleId, req.workspace!.id],
      );
      const qrId = rows[0]?.pey_qr_id;
      if (!qrId) throw badRequest('Esa venta no tiene un cobro con QR todavía');
      if (!sim.qrs.has(qrId)) {
        throw badRequest('Ese QR simulado se perdió (el servidor se reinició). Crea una venta nueva y genera su cobro otra vez.');
      }
      const payload = JSON.stringify(sim.registerPayment(qrId, { amountPesos: b.amountPesos, transactionId: b.transactionId }));
      const id = b.webhookId ?? `msg_${randomBytes(8).toString('hex')}`;
      const ts = new Date();
      const wh = new Webhook(ctx.env.PEY_WEBHOOK_SECRET, ctx.env.PEY_WEBHOOK_SECRET_FORMAT === 'raw' ? { format: 'raw' } : undefined);
      const result = await receiveWebhook(ctx, Buffer.from(payload), {
        'webhook-id': id,
        'webhook-timestamp': String(Math.floor(ts.getTime() / 1000)),
        'webhook-signature': wh.sign(id, ts, payload),
      });
      res.json({ webhookId: id, result });
    }));
  }

  app.use((_req, _res, next) => next(notFound('Ruta no encontrada')));
  app.use(errorHandler());
  void AppError;
  return app;
}
