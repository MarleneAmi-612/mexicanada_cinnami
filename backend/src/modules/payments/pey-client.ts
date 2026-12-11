import { randomBytes } from 'node:crypto';

/**
 * Cómo clasificamos un fallo al crear un cobro. Importa porque la API de pey NO tiene llave de
 * idempotencia al crear: reintentar a ciegas puede generar dos QR para la misma venta.
 *  - not_created : pey dijo claramente que no lo creó (400/401/403/429/503) -> seguro reintentar o corregir
 *  - uncertain   : no sabemos si se creó (timeout, 5xx, respuesta ilegible) -> NO reintentar sin verificar
 */
export class PeyError extends Error {
  constructor(
    public readonly kind: 'not_created' | 'uncertain',
    message: string,
    public readonly status?: number,
    public readonly retryable = false,
  ) {
    super(message);
  }
}

export interface CreateQrInput {
  amountPesos: number;
  concept: string;
  numRef: string;
  expirationSeconds: number;
  metadata: Record<string, string>;
}
export interface PeyTransaction {
  id: string;
  status: 'PENDING' | 'PAID';
  amount: number;
  datePaid?: number;
}

export interface PeyClient {
  /** POST /codi/qr */
  createQr(input: CreateQrInput): Promise<{ id: string; qrString: string }>;
  /** GET /transaction/codi/qr/{id} (recorre todas las páginas) */
  getQrTransactions(qrId: string): Promise<PeyTransaction[]>;
}

export class HttpPeyClient implements PeyClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 10000,
    private readonly bankAccountId?: string,
  ) {}

  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        signal: ctrl.signal,
        headers: { Authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      // Red caída o timeout: la petición pudo haber llegado a pey.
      throw new PeyError('uncertain', 'No pudimos confirmar la respuesta de pey');
    } finally {
      clearTimeout(timer);
    }
  }

  async createQr(input: CreateQrInput): Promise<{ id: string; qrString: string }> {
    const res = await this.call('POST', '/codi/qr', {
      amount: input.amountPesos,
      concept: input.concept.slice(0, 40),
      numRef: input.numRef,
      expiration: input.expirationSeconds,
      metadata: input.metadata,
      ...(this.bankAccountId ? { bankAccountId: this.bankAccountId } : {}),
    });
    if (res.status === 201) {
      const data = (await res.json().catch(() => null)) as { id?: string; qrString?: string } | null;
      if (!data?.id || !data.qrString) throw new PeyError('uncertain', 'Pey respondió 201 sin QR legible', 201);
      return { id: data.id, qrString: data.qrString };
    }
    if (res.status === 429 || res.status === 503) throw new PeyError('not_created', 'Pey no está disponible por ahora', res.status, true);
    if (res.status >= 400 && res.status < 500) throw new PeyError('not_created', `Pey rechazó el cobro (${res.status})`, res.status);
    throw new PeyError('uncertain', `Pey respondió ${res.status}`, res.status);
  }

  async getQrTransactions(qrId: string): Promise<PeyTransaction[]> {
    const all: PeyTransaction[] = [];
    let next: string | null = null;
    do {
      const q: string = next ? `?nextToken=${encodeURIComponent(next)}` : '';
      const res = await this.call('GET', `/transaction/codi/qr/${encodeURIComponent(qrId)}${q}`);
      if (res.status === 404) return all;
      if (!res.ok) throw new PeyError('uncertain', `Pey respondió ${res.status} al consultar pagos`, res.status);
      const data = (await res.json()) as { items: PeyTransaction[]; nextToken: string | null };
      all.push(...data.items);
      next = data.nextToken;
    } while (next);
    return all;
  }
}

/**
 * Adaptador SOLO para desarrollo. Un cobro simulado NO cumple el requisito de integración real
 * del hackatón: en la entrega se usa HttpPeyClient con producción.
 */
export class SimulatedPeyClient implements PeyClient {
  readonly qrs = new Map<string, { amountPesos: number; numRef: string; concept: string; metadata: Record<string, string>; paid: PeyTransaction[] }>();
  /** Para pruebas: forzar el próximo createQr a fallar. */
  failNext: PeyError | null = null;

  async createQr(input: CreateQrInput): Promise<{ id: string; qrString: string }> {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    const id = randomBytes(5).toString('hex');
    this.qrs.set(id, { amountPesos: input.amountPesos, numRef: input.numRef, concept: input.concept, metadata: input.metadata, paid: [] });
    return { id, qrString: `SIMULADO|${id}|${input.amountPesos.toFixed(2)}` };
  }

  async getQrTransactions(qrId: string): Promise<PeyTransaction[]> {
    return this.qrs.get(qrId)?.paid ?? [];
  }

  /** Registra un pago simulado y devuelve el payload tal como lo enviaría pey en el webhook. */
  registerPayment(qrId: string, opts: { amountPesos?: number; transactionId?: string } = {}) {
    const qr = this.qrs.get(qrId);
    if (!qr) throw new Error(`QR simulado desconocido: ${qrId}`);
    const transactionId = opts.transactionId ?? `01SIM${randomBytes(10).toString('hex').toUpperCase()}`;
    const amount = opts.amountPesos ?? qr.amountPesos;
    const datePaid = Math.floor(Date.now() / 1000);
    qr.paid.push({ id: transactionId, status: 'PAID', amount, datePaid });
    return {
      amount,
      apiKeyId: 'SIMULADO',
      codiQrId: qrId,
      concept: `Mexicanada ${qr.numRef}`,
      datePaid,
      metadata: { externalMetadata: qr.metadata },
      numRef: qr.numRef,
      transactionId,
      type: 'codi.qr.payment_received',
    };
  }
}
