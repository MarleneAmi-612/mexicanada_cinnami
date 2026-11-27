import { Router } from 'express';
import type { AppContext } from '../../http/context.js';
import { h } from '../../http/middleware.js';
import { notFound } from '../../lib/errors.js';
import { createCharge, discardUncertain, getChargeStatus, refreshCharge } from './service.js';

/** Módulo "cobros": generar el cobro CoDi de una venta y consultar su estado. */
export function paymentRoutes(ctx: AppContext): Router {
  const r = Router({ mergeParams: true });
  const wid = (req: import('express').Request) => req.workspace!.id;
  const sid = (req: import('express').Request) => {
    const id = String(req.params.saleId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Venta no encontrada');
    return id;
  };

  r.post('/sales/:saleId/charge', h(async (req, res) => {
    const charge = await createCharge(ctx, { workspaceId: wid(req), saleId: sid(req), userId: req.user!.id });
    res.status(201).json({ charge });
  }));

  /** El frontend consulta esto cada pocos segundos mientras el cliente paga. */
  r.get('/sales/:saleId/charge', h(async (req, res) => {
    res.json(await getChargeStatus(ctx, wid(req), sid(req)));
  }));

  /** Respaldo: pregunta a pey si ya se pagó (por si el webhook tarda o no llega). */
  r.post('/sales/:saleId/charge/refresh', h(async (req, res) => {
    const charge = await refreshCharge(ctx, { workspaceId: wid(req), saleId: sid(req) });
    res.json({ charge });
  }));

  r.post('/sales/:saleId/charge/:attemptId/discard', h(async (req, res) => {
    await discardUncertain(ctx, { workspaceId: wid(req), saleId: sid(req), attemptId: String(req.params.attemptId), userId: req.user!.id });
    res.json({ ok: true });
  }));

  return r;
}
