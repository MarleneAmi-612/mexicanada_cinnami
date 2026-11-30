/**
 * ============================================================================
 * COMPONENTE: CodiChargeModal (Pantalla 5 — Modal de Cobro CoDi en Vivo)
 * ============================================================================
 * Qué hace:
 * 1) Prepara el payload del cobro usando formatCodiChargeRequest() de apiContract.js.
 * 2) Muestra el código QR CoDi, el monto exacto en MXN y el estado "Pendiente de pago".
 * 3) Incluye el botón de prueba "[Simular Webhook de Pago Confirmado]" que procesa
 *    la respuesta con parseWebhookStatus(), cambia el estado en vivo a "¡Pago Confirmado!"
 *    con animación verde (#094909), suma el monto al corte del día y descuenta el
 *    stock vendido de manera estrictamente idempotente (sin duplicar si se pulsa dos veces).
 *
 * Qué es personalizable:
 * Textos en THEME_CONFIG.copy.codiModal y formato del contrato en apiContract.js.
 */

import { CheckCircle2, Clock, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import { formatCodiChargeRequest, parseWebhookStatus } from '../services/apiContract';

/**
 * Genera una matriz visual determinística de QR 21x21 basada en la referencia
 * de la transacción (uso funcional en mostrador POS, no es un logotipo).
 */
function buildDeterministicQrMatrix(seedText) {
  const size = 21;
  const matrix = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (startRow, startCol) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[startRow + r][startCol + c] = isBorder || isCenter;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      hash ^= r * 31 + c * 17;
      hash = Math.imul(hash, 16777619);
      matrix[r][c] = (hash >>> 0) % 10 > 4;
    }
  }

  return matrix;
}

export default function CodiChargeModal({
  isOpen,
  orderData,
  onClose,
  onPaymentConfirmed,
}) {
  const [status, setStatus] = useState('pending');
  const confirmedTxIdsRef = useRef(new Set());
  const { copy, colors } = THEME_CONFIG;

  useEffect(() => {
    if (isOpen && orderData?.transactionId) {
      setStatus(confirmedTxIdsRef.current.has(orderData.transactionId) ? 'confirmed' : 'pending');
    }
  }, [isOpen, orderData?.transactionId]);

  // TODO: CONECTAR BACKEND NODE.JS - POST /api/codi/create-charge
  // Se formatea el cuerpo de petición con el adaptador centralizado.
  const chargePayload = useMemo(() => {
    if (!orderData) return null;
    return formatCodiChargeRequest(orderData);
  }, [orderData]);

  const qrMatrix = useMemo(() => {
    const seed = `${chargePayload?.reference_id || 'CODI'}-${chargePayload?.amount_mxn || 0}`;
    return buildDeterministicQrMatrix(seed);
  }, [chargePayload]);

  if (!isOpen || !orderData || !chargePayload) return null;

  const isConfirmed = status === 'confirmed';

  const handleSimulateWebhook = () => {
    const txId = chargePayload.reference_id;

    // Protección idempotente estricta: evita descuentos o sumas dobles para la misma transacción
    if (confirmedTxIdsRef.current.has(txId) || isConfirmed) {
      return;
    }

    // TODO: CONECTAR BACKEND NODE.JS - POST /api/webhooks/pey-codi
    // Simulación del webhook recibido desde Pey / Banxico CoDi
    const simulatedRawWebhook = {
      event: 'codi.payment.confirmed',
      reference_id: txId,
      paid_amount: chargePayload.amount_mxn,
      confirmed_at: new Date().toISOString(),
    };

    const parsedStatus = parseWebhookStatus(simulatedRawWebhook);

    if (parsedStatus.status === 'confirmed') {
      confirmedTxIdsRef.current.add(txId);
      setStatus('confirmed');
      onPaymentConfirmed({
        transactionId: parsedStatus.transactionId,
        amount: parsedStatus.paidAmount,
        concept: chargePayload.concept,
        items: orderData.items || [],
        confirmedAt: parsedStatus.confirmedAt,
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cobro CoDi en vivo"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-[#2C221E]/60 backdrop-blur-xs"
        onClick={isConfirmed ? onClose : undefined}
      />

      <div className="relative z-10 w-full max-w-md bg-[#fff8ee] border-t-2 sm:border-2 border-[#E5D0B4] rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 shadow-2xl animate-gentle-pop max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-editorial text-2xl font-semibold text-[#2C221E]">
            {copy.codiModal.titleLead}{' '}
            <em className="italic" style={{ color: colors.secondary }}>
              {copy.codiModal.titleAccent}
            </em>
          </h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de cobro"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#6A5B53] hover:bg-[#ffeed7] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Monto exacto a cobrar */}
        <div className="bg-[#fffdf9] border border-[#E5D0B4] rounded-2xl p-4 text-center mb-5">
          <p className="font-ui text-xs text-[#6A5B53]">Total a pagar · Folio {chargePayload.reference_id}</p>
          <p className="font-ui text-4xl font-bold tabular-nums text-[#2C221E] mt-1">
            ${chargePayload.amount_mxn.toLocaleString('es-MX', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{' '}
            <span className="text-lg font-normal text-[#6A5B53]">MXN</span>
          </p>
          <p className="font-ui text-xs text-[#6A5B53] mt-1 truncate">{chargePayload.concept}</p>
        </div>

        {/* Indicador de estado en vivo */}
        <div className="flex items-center justify-center mb-5">
          {isConfirmed ? (
            <div
              className="animate-codi-confirm inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl text-white font-ui text-base font-bold shadow-sm"
              style={{ backgroundColor: colors.positive }}
            >
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              <span>{copy.codiModal.confirmedStatus}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#163a96]/10 text-[#163a96] font-ui text-sm font-bold">
              <Clock className="w-4 h-4" aria-hidden="true" />
              <span>{copy.codiModal.pendingStatus}</span>
            </div>
          )}
        </div>

        {/* Código QR o Confirmación visual */}
        <div className="flex flex-col items-center justify-center mb-6">
          {isConfirmed ? (
            <div className="w-52 h-52 rounded-3xl bg-[#094909]/10 border-2 border-[#094909] flex flex-col items-center justify-center p-5 text-center animate-codi-confirm">
              <CheckCircle2 className="w-16 h-16 text-[#094909] mb-3" strokeWidth={2.2} />
              <p className="font-editorial text-xl font-semibold text-[#094909]">
                ¡Dinero recibido!
              </p>
              <p className="font-ui text-xs text-[#2C221E] mt-1">
                Se sumó al corte del día y se actualizó tu inventario.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-3xl bg-white border-2 border-[#E5D0B4] shadow-xs">
              <svg
                viewBox="0 0 21 21"
                className="w-44 h-44 sm:w-48 sm:h-48"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`Código QR CoDi por ${chargePayload.amount_mxn} pesos`}
              >
                <rect width="21" height="21" fill="#ffffff" />
                {qrMatrix.map((row, rIdx) =>
                  row.map((isDark, cIdx) =>
                    isDark ? (
                      <rect
                        key={`${rIdx}-${cIdx}`}
                        x={cIdx}
                        y={rIdx}
                        width="1"
                        height="1"
                        fill="#2C221E"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>
          )}

          {!isConfirmed && (
            <p className="font-ui text-xs text-[#6A5B53] text-center mt-3 max-w-xs leading-relaxed">
              {copy.codiModal.instruction}
            </p>
          )}
        </div>

        {/* Botón de prueba de Webhook o botón para cerrar tras confirmar */}
        {!isConfirmed ? (
          <button
            type="button"
            onClick={handleSimulateWebhook}
            className="w-full min-h-[52px] px-5 py-3 rounded-2xl text-white font-ui text-base font-bold transition-transform active:scale-[0.98] cursor-pointer shadow-sm"
            style={{ backgroundColor: colors.positive }}
          >
            {copy.codiModal.simulateWebhookCta}
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[52px] px-5 py-3 rounded-2xl text-white font-ui text-lg font-bold transition-transform active:scale-[0.98] cursor-pointer shadow-sm"
            style={{ backgroundColor: colors.primary }}
          >
            {copy.codiModal.doneCta}
          </button>
        )}
      </div>
    </div>
  );
}
