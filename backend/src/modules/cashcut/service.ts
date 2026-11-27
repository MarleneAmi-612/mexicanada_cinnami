import type { Queryable } from '../../db/index.js';
import { TZ } from '../../lib/time.js';

export interface CashBreakdown {
  day: string;
  cashSales: { count: number; totalCents: number };
  abonos: { count: number; totalCents: number };
  cashExpenses: { count: number; totalCents: number };
  /** Informativos: no pasan por el cajón. */
  codiSales: { count: number; totalCents: number };
  fiadoGiven: { count: number; totalCents: number };
}

type Agg = { n: number; t: number };
const pick = (r: { rows: Agg[] }) => ({ count: r.rows[0]!.n, totalCents: r.rows[0]!.t });

/** "Hoy" en la zona del negocio (o el día pedido), y nunca un día futuro. */
export async function resolveDay(q: Queryable, requested?: string): Promise<{ day: string; isFuture: boolean }> {
  const { rows } = await q.query<{ day: string; future: boolean }>(
    `WITH t AS (SELECT (now() AT TIME ZONE '${TZ}')::date AS today)
     SELECT COALESCE($1::date, t.today)::text AS day, (COALESCE($1::date, t.today) > t.today) AS future FROM t`,
    [requested ?? null],
  );
  return { day: rows[0]!.day, isFuture: rows[0]!.future };
}

/** Todo lo que movió el efectivo ese día, calculado en el servidor. */
export async function cashBreakdown(q: Queryable, workspaceId: string, day: string): Promise<CashBreakdown> {
  const sales = (method: string) =>
    q.query<Agg>(
      `SELECT count(*)::int AS n, COALESCE(sum(total_cents), 0)::int AS t FROM sales
       WHERE workspace_id = $1 AND status = 'paid' AND payment_method = '${method}' AND (paid_at AT TIME ZONE '${TZ}')::date = $2::date`,
      [workspaceId, day],
    );
  const [cash, codi, abonos, expenses, fiado] = await Promise.all([
    sales('cash'),
    sales('codi'),
    q.query<Agg>(
      `SELECT count(*)::int AS n, COALESCE(sum(amount_cents), 0)::int AS t FROM credit_payments
       WHERE workspace_id = $1 AND (created_at AT TIME ZONE '${TZ}')::date = $2::date`,
      [workspaceId, day],
    ),
    q.query<Agg>(
      `SELECT count(*)::int AS n, COALESCE(sum(amount_cents), 0)::int AS t FROM expenses
       WHERE workspace_id = $1 AND method = 'cash' AND voided_at IS NULL AND spent_on = $2::date`,
      [workspaceId, day],
    ),
    q.query<Agg>(
      `SELECT count(*)::int AS n, COALESCE(sum(total_cents), 0)::int AS t FROM sales
       WHERE workspace_id = $1 AND payment_method = 'fiado' AND (credited_at AT TIME ZONE '${TZ}')::date = $2::date`,
      [workspaceId, day],
    ),
  ]);
  return { day, cashSales: pick(cash), codiSales: pick(codi), abonos: pick(abonos), cashExpenses: pick(expenses), fiadoGiven: pick(fiado) };
}

/** Efectivo que debería haber en caja: fondo + ventas en efectivo + abonos − gastos en efectivo. */
export const expectedCash = (openingCents: number, b: CashBreakdown): number =>
  openingCents + b.cashSales.totalCents + b.abonos.totalCents - b.cashExpenses.totalCents;
