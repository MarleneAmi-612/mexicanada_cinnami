import { Webhook } from 'standardwebhooks';
import { z } from 'zod';
import type { Queryable } from '../../db/index.js';
import type { AppContext } from '../../http/context.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { centsToPesos, sameAmount } from '../../lib/money.js';
import { audit } from '../audit/audit.js';
import { deductInventory } from '../sales/settle.js';
import { PeyError } from './pey-client.js';

/*
 * Reglas que este módulo hace cumplir (RN-016 a RN-022):
 *  - Un QR NO es un pago. Solo un pago confirmado por el servidor marca la venta como pagada.
 *  - Una misma confirmación se aplica una sola vez (webhook-id + transactionId + restricciones únicas en BD).
 *  - El inventario se descuenta una sola vez por venta (índice único en BD).
 *  - Lo ambiguo no se resuelve a ciegas: queda "uncertain" o "needs_review" para revisión.
 */

export interface SaleRow {
  id: string;
  workspace_id: string;
  status: 'draft' | 'pending_payment' | 'paid' | 'expired' | 'cancelled' | 'needs_review' | 'on_credit';
  total_cents: number;
}
export interface AttemptRow {
  id: string;
  workspace_id: string;
  sale_id: string;
  status: 'creating' | 'pending' | 'paid' | 'expired' | 'uncertain' | 'failed';
  amount_cents: number;
  num_ref: number;
  pey_qr_id: string | null;
  qr_string: string | null;
  expires_at: string | null;
  error: string | null;
}

const ATTEMPT_COLS = 'id, workspace_id, sale_id, status, amount_cents, num_ref, pey_qr_id, qr_string, expires_at, error';

export interface ChargeView {
  attemptId: string;
  status: AttemptRow['status'];
  amountCents: number;
  qrString: string | null;
  expiresAt: string | null;
  message?: string;
}

const toView = (a: AttemptRow, message?: string): ChargeView => ({
  attemptId: a.id, status: a.status, amountCents: a.amount_cents, qrString: a.qr_string, expiresAt: a.expires_at, message,
});

async function lockSale(q: Queryable, workspaceId: string, saleId: string): Promise<SaleRow> {
  if (!/^[0-9a-f-]{36}$/i.test(saleId)) throw notFound('Venta no encontrada');
  const { rows } = await q.query<SaleRow>(
    `SELECT id, workspace_id, status, total_cents FROM sales WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
    [saleId, workspaceId],
  );
  if (!rows[0]) throw notFound('Venta no encontrada');
  return rows[0];
}

/** Concepto que ve el cliente en su app de banco: lo que se vendió (máx. 40 caracteres, límite de pey). */
async function buildQrConcept(ctx: AppContext, saleId: string, numRef: number | string): Promise<string> {
  const fallback = `Mexicanada ${numRef}`;
  try {
    const { rows } = await ctx.db.query<{ name: string; qty: number }>(
      `SELECT name_snapshot AS name, qty FROM sale_items WHERE sale_id = $1 ORDER BY id`,
      [saleId],
    );
    if (!rows.length) return fallback;
    const text = rows.map((r) => (r.qty > 1 ? `${r.qty} ${r.name}` : r.name)).join(', ').replace(/\s+/g, ' ').trim();
    if (!text) return fallback;
    return text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text;
  } catch {
    return fallback;
  }
}

/** Genera el cobro CoDi de una venta. Idempotente: si ya hay un cobro vivo, lo devuelve. */
export async function createCharge(ctx: AppContext, p: { workspaceId: string; saleId: string; userId: string }): Promise<ChargeView> {
  // Si el cobro anterior ya venció, primero lo reconciliamos (puede que sí se haya pagado).
  const prior = await ctx.db.query<AttemptRow>(
    `SELECT ${ATTEMPT_COLS} FROM payment_attempts WHERE sale_id = $1 AND workspace_id = $2 AND status = 'pending' AND expires_at < now()`,
    [p.saleId, p.workspaceId],
  );
  if (prior.rows[0]) await refreshCharge(ctx, { workspaceId: p.workspaceId, saleId: p.saleId });

  // Paso 1 (transacción): decidir y GUARDAR la intención antes de llamar a pey.
  const step1 = await ctx.db.tx(async (q) => {
    const sale = await lockSale(q, p.workspaceId, p.saleId);
    if (sale.status === 'paid') throw conflict('Esta venta ya está pagada');
    if (sale.status === 'cancelled') throw conflict('Esta venta fue cancelada');
    if (sale.status === 'needs_review') throw conflict('Esta venta tiene un pago por revisar; resuélvelo antes de cobrar de nuevo');
    if (sale.total_cents <= 0) throw conflict('No se puede cobrar una venta de $0');

    const live = await q.query<AttemptRow>(
      `SELECT ${ATTEMPT_COLS} FROM payment_attempts WHERE sale_id = $1 AND status IN ('creating','pending','uncertain')`,
      [sale.id],
    );
    const a = live.rows[0];
    if (a) {
      if (a.status === 'pending') return { existing: a };
      if (a.status === 'creating') throw conflict('Ya se está generando el cobro de esta venta; espera un momento');
      throw conflict('El último cobro quedó sin confirmar con pey. No generes otro a ciegas: verifícalo o descártalo primero', { attemptId: a.id });
    }
    const seq = await q.query<{ n: string }>(`SELECT nextval('numref_seq') AS n`);
    const numRef = Number(seq.rows[0]!.n);
    const ins = await q.query<AttemptRow>(
      `INSERT INTO payment_attempts (workspace_id, sale_id, status, amount_cents, num_ref, expires_at)
       VALUES ($1, $2, 'creating', $3, $4, now() + ($5 || ' seconds')::interval) RETURNING ${ATTEMPT_COLS}`,
      [p.workspaceId, sale.id, sale.total_cents, numRef, String(ctx.env.PEY_QR_EXPIRATION_SECONDS)],
    );
    await q.query(`UPDATE sales SET status = 'pending_payment', updated_at = now() WHERE id = $1`, [sale.id]);
    return { created: ins.rows[0]! };
  });
  if ('existing' in step1) return toView(step1.existing!);
  const attempt = step1.created!;

  // Paso 2: llamar a pey (fuera de la transacción).
  try {
    const concept = await buildQrConcept(ctx, attempt.sale_id, attempt.num_ref);
    const qr = await ctx.pey.createQr({
      amountPesos: centsToPesos(attempt.amount_cents),
      concept,
      numRef: String(attempt.num_ref),
      expirationSeconds: ctx.env.PEY_QR_EXPIRATION_SECONDS,
      metadata: { saleId: attempt.sale_id, workspaceId: attempt.workspace_id },
    });
    const done = await ctx.db.tx(async (q) => {
      const { rows } = await q.query<AttemptRow>(
        `UPDATE payment_attempts SET status = 'pending', pey_qr_id = $2, qr_string = $3, updated_at = now()
         WHERE id = $1 RETURNING ${ATTEMPT_COLS}`,
        [attempt.id, qr.id, qr.qrString],
      );
      await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: 'payment.requested', entity: 'sale', entityId: p.saleId, details: { attemptId: attempt.id, amountCents: attempt.amount_cents, peyQrId: qr.id } });
      return rows[0]!;
    });
    return toView(done);
  } catch (e) {
    const err = e instanceof PeyError ? e : new PeyError('uncertain', 'Error inesperado al crear el cobro');
    await ctx.db.tx(async (q) => {
      if (err.kind === 'not_created') {
        await q.query(`UPDATE payment_attempts SET status = 'failed', error = $2, updated_at = now() WHERE id = $1`, [attempt.id, err.message]);
        await q.query(`UPDATE sales SET status = 'draft', updated_at = now() WHERE id = $1 AND status = 'pending_payment'`, [attempt.sale_id]);
      } else {
        // No sabemos si pey lo creó: NO reintentamos solos.
        await q.query(`UPDATE payment_attempts SET status = 'uncertain', error = $2, updated_at = now() WHERE id = $1`, [attempt.id, err.message]);
      }
      await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'system', action: err.kind === 'uncertain' ? 'payment.uncertain' : 'payment.request_failed', entity: 'sale', entityId: p.saleId, details: { attemptId: attempt.id, error: err.message, status: err.status ?? null } });
    });
    if (err.kind === 'not_created') {
      throw new AppError(502, 'pey_unavailable', 'No pudimos generar el cobro con pey. Intenta de nuevo en un momento.');
    }
    throw new AppError(502, 'charge_uncertain', 'No pudimos confirmar si el cobro se generó. Por seguridad no lo repetimos solos: verifica el estado antes de intentar otra vez.', { attemptId: attempt.id });
  }
}

export interface PaymentEvent {
  transactionId: string;
  codiQrId: string;
  amountPesos: number;
  datePaid: number;
  source: 'webhook' | 'poll';
  raw: unknown;
}
export type PaymentOutcome = 'applied' | 'duplicate_transaction' | 'needs_review' | 'unknown_qr';

/** Aplica un pago confirmado. Debe llamarse DENTRO de una transacción. */
export async function processPayment(q: Queryable, ev: PaymentEvent): Promise<{ outcome: PaymentOutcome; detail?: string }> {
  const found = await q.query<{ sale_id: string; workspace_id: string }>(
    'SELECT sale_id, workspace_id FROM payment_attempts WHERE pey_qr_id = $1',
    [ev.codiQrId],
  );
  if (!found.rows[0]) {
    await audit(q, { workspaceId: null, actorKind: 'pey', action: 'payment.unmatched', entity: 'codi_qr', entityId: ev.codiQrId, details: { transactionId: ev.transactionId, amount: ev.amountPesos } });
    return { outcome: 'unknown_qr', detail: 'Pago de un QR que no reconocemos' };
  }
  // Orden de bloqueo fijo: primero la venta, luego el intento (evita interbloqueos).
  const sale = await lockSale(q, found.rows[0].workspace_id, found.rows[0].sale_id);
  const { rows: ar } = await q.query<AttemptRow>(`SELECT ${ATTEMPT_COLS} FROM payment_attempts WHERE pey_qr_id = $1 FOR UPDATE`, [ev.codiQrId]);
  const attempt = ar[0]!;

  const dup = await q.query('SELECT 1 FROM payments WHERE transaction_id = $1', [ev.transactionId]);
  if (dup.rows.length) return { outcome: 'duplicate_transaction' };

  const base = { workspaceId: sale.workspace_id, actorKind: 'pey' as const, entity: 'sale', entityId: sale.id };
  const record = async (status: 'applied' | 'review', reason?: string) =>
    q.query(
      `INSERT INTO payments (workspace_id, sale_id, attempt_id, transaction_id, amount_cents, paid_at, source, status, review_reason, raw)
       VALUES ($1, $2, $3, $4, $5, to_timestamp($6), $7, $8, $9, $10)`,
      [sale.workspace_id, sale.id, attempt.id, ev.transactionId, Math.round(ev.amountPesos * 100), ev.datePaid, ev.source, status, reason ?? null, JSON.stringify(ev.raw)],
    );

  const review = async (reason: string) => {
    await record('review', reason);
    if (sale.status === 'pending_payment' || sale.status === 'expired') {
      await q.query(`UPDATE sales SET status = 'needs_review', updated_at = now() WHERE id = $1`, [sale.id]);
    }
    await audit(q, { ...base, action: 'payment.needs_review', details: { reason, transactionId: ev.transactionId, amount: ev.amountPesos, saleTotalCents: sale.total_cents } });
    return { outcome: 'needs_review' as const, detail: reason };
  };

  // RN-018: pago, solicitud e importe deben corresponder.
  if (!sameAmount(ev.amountPesos, attempt.amount_cents)) return review('amount_mismatch');
  // Segundo pago distinto sobre una venta ya pagada: hay dinero de más que revisar, sin tocar inventario.
  if (sale.status === 'paid') return review('duplicate_payment');
  // Solo una venta esperando pago (o vencida) puede cerrarse con este pago; cualquier otro estado se revisa.
  if (sale.status !== 'pending_payment' && sale.status !== 'expired') return review(`sale_${sale.status}`);

  // pending_payment o expired (pago tardío, el dinero sí llegó): se aplica.
  await record('applied');
  await q.query(`UPDATE payment_attempts SET status = 'paid', updated_at = now() WHERE id = $1`, [attempt.id]);
  await q.query(`UPDATE sales SET status = 'paid', paid_at = to_timestamp($2), payment_method = 'codi', updated_at = now() WHERE id = $1`, [sale.id, ev.datePaid]);

  // Inventario: UNA vez por producto y venta (índice único inventory_sale_once_idx como segunda barrera).
  // El dinero ya llegó, así que un faltante no rechaza el pago: se registra para revisarlo.
  const shortfall = await deductInventory(q, { workspaceId: sale.workspace_id, saleId: sale.id, enforce: false });
  await audit(q, { ...base, action: 'payment.confirmed', details: { transactionId: ev.transactionId, amountCents: attempt.amount_cents, source: ev.source, lateAfterExpiry: sale.status === 'expired', stockShortfall: shortfall } });
  return { outcome: 'applied' };
}

const webhookPayload = z.object({
  type: z.string(),
  transactionId: z.string().min(1),
  codiQrId: z.string().min(1),
  amount: z.number().nonnegative(),
  datePaid: z.number().int().positive(),
});

export interface WebhookResult {
  outcome: PaymentOutcome | 'duplicate_delivery' | 'ignored' | 'invalid_payload';
  detail?: string;
}

/**
 * Recibe un webhook de pey. `rawBody` debe ser el cuerpo CRUDO (sin parsear): la firma se calcula sobre él.
 * Evento + efecto se guardan en UNA transacción: si algo falla, nada queda a medias y la reentrega lo reprocesa.
 */
/**
 * Minimización de datos: el webhook trae la CLABE del pagador (metadata.clabe). No la necesitamos para nada
 * (conciliamos por transactionId, codiQrId y la clave de rastreo), así que solo guardamos sus últimos 4 dígitos.
 */
export function redactPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload;
  const p = payload as { metadata?: unknown };
  if (!p.metadata || typeof p.metadata !== 'object') return payload;
  const md = { ...(p.metadata as Record<string, unknown>) };
  if (typeof md.clabe === 'string') md.clabe = `****${md.clabe.slice(-4)}`;
  return { ...p, metadata: md };
}

export async function receiveWebhook(ctx: AppContext, rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookResult> {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (typeof v === 'string') flat[k.toLowerCase()] = v;

  let payload: unknown;
  try {
    const wh = new Webhook(ctx.env.PEY_WEBHOOK_SECRET, ctx.env.PEY_WEBHOOK_SECRET_FORMAT === 'raw' ? { format: 'raw' } : undefined);
    payload = wh.verify(rawBody, flat);
  } catch {
    throw new AppError(401, 'invalid_signature', 'Firma de webhook inválida');
  }
  const webhookId = flat['webhook-id']!;
  const type = typeof (payload as { type?: unknown })?.type === 'string' ? (payload as { type: string }).type : 'unknown';

  return ctx.db.tx(async (q) => {
    const ins = await q.query(
      `INSERT INTO webhook_events (webhook_id, type, payload) VALUES ($1, $2, $3) ON CONFLICT (webhook_id) DO NOTHING`,
      [webhookId, type, JSON.stringify(redactPayload(payload))],
    );
    if (ins.rowCount === 0) return { outcome: 'duplicate_delivery' as const };

    const finish = async (r: WebhookResult) => {
      await q.query(`UPDATE webhook_events SET processed_at = now(), outcome = $2, detail = $3 WHERE webhook_id = $1`, [webhookId, r.outcome, r.detail ?? null]);
      return r;
    };
    if (type !== 'codi.qr.payment_received') return finish({ outcome: 'ignored', detail: `Evento no manejado: ${type}` });
    const parsed = webhookPayload.safeParse(payload);
    if (!parsed.success) return finish({ outcome: 'invalid_payload', detail: parsed.error.issues.map((i) => i.path.join('.')).join(',') });

    const r = await processPayment(q, {
      transactionId: parsed.data.transactionId,
      codiQrId: parsed.data.codiQrId,
      amountPesos: parsed.data.amount,
      datePaid: parsed.data.datePaid,
      source: 'webhook',
      raw: redactPayload(payload),
    });
    return finish(r);
  });
}

/**
 * Respaldo por si el webhook no llega: consulta a pey los pagos del QR y los aplica con la misma lógica.
 * Si venció sin pagos, marca el cobro y la venta como vencidos.
 */
export async function refreshCharge(ctx: AppContext, p: { workspaceId: string; saleId: string }): Promise<ChargeView | null> {
  const { rows } = await ctx.db.query<AttemptRow>(
    `SELECT ${ATTEMPT_COLS} FROM payment_attempts WHERE sale_id = $1 AND workspace_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [p.saleId, p.workspaceId],
  );
  const attempt = rows[0];
  if (!attempt) return null;
  if ((attempt.status === 'pending' || attempt.status === 'uncertain') && attempt.pey_qr_id) {
    const txs = await ctx.pey.getQrTransactions(attempt.pey_qr_id);
    for (const t of txs.filter((x) => x.status === 'PAID')) {
      await ctx.db.tx((q) =>
        processPayment(q, { transactionId: t.id, codiQrId: attempt.pey_qr_id!, amountPesos: t.amount, datePaid: t.datePaid ?? Math.floor(ctx.now().getTime() / 1000), source: 'poll', raw: t }),
      );
    }
  }
  const fresh = (await ctx.db.query<AttemptRow>(`SELECT ${ATTEMPT_COLS} FROM payment_attempts WHERE id = $1`, [attempt.id])).rows[0]!;
  if (fresh.status === 'pending' && fresh.expires_at && new Date(fresh.expires_at) < ctx.now()) {
    await ctx.db.tx(async (q) => {
      const sale = await lockSale(q, p.workspaceId, p.saleId);
      await q.query(`UPDATE payment_attempts SET status = 'expired', updated_at = now() WHERE id = $1 AND status = 'pending'`, [fresh.id]);
      if (sale.status === 'pending_payment') await q.query(`UPDATE sales SET status = 'expired', updated_at = now() WHERE id = $1`, [sale.id]);
      await audit(q, { workspaceId: p.workspaceId, actorKind: 'system', action: 'payment.expired', entity: 'sale', entityId: p.saleId, details: { attemptId: fresh.id } });
    });
    return toView({ ...fresh, status: 'expired' });
  }
  return toView(fresh);
}

/** Descarta un cobro "incierto" por decisión explícita del usuario (queda en la bitácora). */
export async function discardUncertain(ctx: AppContext, p: { workspaceId: string; saleId: string; attemptId: string; userId: string }): Promise<void> {
  await ctx.db.tx(async (q) => {
    const sale = await lockSale(q, p.workspaceId, p.saleId);
    const { rows } = await q.query<AttemptRow>(`SELECT ${ATTEMPT_COLS} FROM payment_attempts WHERE id = $1 AND sale_id = $2 FOR UPDATE`, [p.attemptId, sale.id]);
    const a = rows[0];
    if (!a) throw notFound('Cobro no encontrado');
    if (a.status !== 'uncertain') throw conflict('Solo se pueden descartar cobros sin confirmar');
    await q.query(`UPDATE payment_attempts SET status = 'failed', error = 'Descartado por el usuario', updated_at = now() WHERE id = $1`, [a.id]);
    if (sale.status === 'pending_payment') await q.query(`UPDATE sales SET status = 'draft', updated_at = now() WHERE id = $1`, [sale.id]);
    await audit(q, { workspaceId: p.workspaceId, actorUserId: p.userId, actorKind: 'user', action: 'payment.uncertain_discarded', entity: 'sale', entityId: sale.id, details: { attemptId: a.id } });
  });
}

export async function getChargeStatus(ctx: AppContext, workspaceId: string, saleId: string) {
  const sale = await ctx.db.query<{ id: string; status: string; totalCents: number; paidAt: string | null }>(
    'SELECT id, status, total_cents AS "totalCents", paid_at AS "paidAt" FROM sales WHERE id = $1 AND workspace_id = $2',
    [saleId, workspaceId],
  );
  if (!sale.rows[0]) throw notFound('Venta no encontrada');
  const attempts = await ctx.db.query<AttemptRow>(
    `SELECT ${ATTEMPT_COLS} FROM payment_attempts WHERE sale_id = $1 ORDER BY created_at DESC`,
    [saleId],
  );
  const payments = await ctx.db.query(
    `SELECT transaction_id AS "transactionId", amount_cents AS "amountCents", paid_at AS "paidAt", status, review_reason AS "reviewReason" FROM payments WHERE sale_id = $1 ORDER BY created_at`,
    [saleId],
  );
  return { sale: sale.rows[0], latest: attempts.rows[0] ? toView(attempts.rows[0]) : null, attempts: attempts.rows.map((a) => toView(a)), payments: payments.rows };
}
