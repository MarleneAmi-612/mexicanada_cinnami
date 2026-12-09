import { describe, expect, it } from 'vitest';
import { redactPayload } from '../src/modules/payments/service.js';

describe('redactPayload', () => {
  it('guarda solo los últimos 4 dígitos de la CLABE del pagador y respeta el resto', () => {
    const original = {
      amount: 0.01, codiQrId: 'abc', transactionId: 'T1', type: 'codi.qr.payment_received',
      metadata: { clabe: '012180015826225713', trackingKey: 'SPIN-1', externalMetadata: { saleId: 's' } },
    };
    const out = redactPayload(original) as typeof original;
    expect(out.metadata.clabe).toBe('****5713');
    expect(out.metadata.trackingKey).toBe('SPIN-1');
    expect(out.metadata.externalMetadata).toEqual({ saleId: 's' });
    expect(out.transactionId).toBe('T1');
    expect(original.metadata.clabe).toBe('012180015826225713'); // no muta el original
  });
  it('tolera payloads sin metadata o con formas raras', () => {
    expect(redactPayload({ a: 1 })).toEqual({ a: 1 });
    expect(redactPayload(null)).toBeNull();
    expect(redactPayload('x')).toBe('x');
  });
});
