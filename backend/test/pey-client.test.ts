import { describe, expect, it } from 'vitest';
import { HttpPeyClient } from '../src/modules/payments/pey-client.js';

const input = { amountPesos: 0.01, concept: 'x'.repeat(60), numRef: '1234', expirationSeconds: 600, metadata: { saleId: 'a' } };
function fake(status: number, body: unknown) {
  const seen: { url: string; headers: Record<string, string>; body: any }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    seen.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { impl, seen };
}

describe('HttpPeyClient.createQr', () => {
  it('manda el cuerpo que documenta pey (concepto ≤40, expiración en segundos) con Bearer', async () => {
    const { impl, seen } = fake(201, { id: 'abc', qrString: 'QR' });
    const out = await new HttpPeyClient('https://api.pey.mx', 'sk_live_x', impl).createQr(input);
    expect(out).toEqual({ id: 'abc', qrString: 'QR' });
    expect(seen[0]!.url).toBe('https://api.pey.mx/codi/qr');
    expect(seen[0]!.headers.Authorization).toBe('Bearer sk_live_x');
    expect(seen[0]!.body).toMatchObject({ amount: 0.01, expiration: 600, numRef: '1234', metadata: { saleId: 'a' } });
    expect(seen[0]!.body.concept).toHaveLength(40);
    expect(seen[0]!.body.bankAccountId).toBeUndefined();
  });

  it('incluye bankAccountId solo si se configuró', async () => {
    const { impl, seen } = fake(201, { id: 'abc', qrString: 'QR' });
    await new HttpPeyClient('https://api.pey.mx', 'k', impl, 1000, '01JTEST').createQr(input);
    expect(seen[0]!.body.bankAccountId).toBe('01JTEST');
  });

  it('un 400 es "no se creó"; un 500 es "incierto" (no reintentar a ciegas)', async () => {
    await expect(new HttpPeyClient('https://x', 'k', fake(400, {}).impl).createQr(input)).rejects.toMatchObject({ kind: 'not_created' });
    await expect(new HttpPeyClient('https://x', 'k', fake(500, {}).impl).createQr(input)).rejects.toMatchObject({ kind: 'uncertain' });
  });
});
