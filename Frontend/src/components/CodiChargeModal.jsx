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

import { Clock, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import {
  formatCodiChargeRequest,
  parseWebhookStatus,
} from '../services/apiContract';
import {
  pollCodiChargeStatus,
  refreshCodiCharge,
  USE_MOCK,
} from '../services/codiService';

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

function getChargeUiStatus(charge) {
  if (charge.saleStatus === 'paid') return 'paid';
  if (charge.saleStatus === 'expired' || charge.saleStatus === 'cancelled') {
    return charge.saleStatus;
  }
  if (charge.saleStatus === 'needs_review' || charge.attemptStatus === 'uncertain') {
    return 'uncertain';
  }
  if (charge.attemptStatus === 'failed' || charge.attemptStatus === 'creating') {
    return charge.attemptStatus;
  }
  return 'pending';
}

export default function CodiChargeModal({
  isOpen,
  orderData,
  onClose,
  onPaymentConfirmed,
}) {
  const [status, setStatus] = useState('pending');
  const [chargeSnapshot, setChargeSnapshot] = useState(null);
  const [pollError, setPollError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [successAnimation, setSuccessAnimation] = useState(null);
  const [animationLoadError, setAnimationLoadError] = useState(false);
  const confirmedTxIdsRef = useRef(new Set());
  const { copy, colors } = THEME_CONFIG;
  const isConfirmed = status === 'confirmed' || status === 'paid';
  const isUncertain = !USE_MOCK && status === 'uncertain';

  useEffect(() => {
    if (!isOpen || !orderData) return;
    setChargeSnapshot(null);
    setPollError('');
    if (USE_MOCK) {
      setStatus(
        confirmedTxIdsRef.current.has(orderData.transactionId) ? 'confirmed' : 'pending'
      );
    } else {
      setStatus(getChargeUiStatus(orderData));
    }
  }, [isOpen, orderData?.saleId, orderData?.transactionId]);

  const demoChargePayload = useMemo(() => {
    if (!USE_MOCK || !orderData) return null;
    return formatCodiChargeRequest(orderData);
  }, [orderData]);

  const currentCharge = chargeSnapshot || orderData;
  const referenceId = USE_MOCK
    ? demoChargePayload?.reference_id
    : currentCharge?.referenceId || currentCharge?.saleId;
  const amountMxn = USE_MOCK
    ? demoChargePayload?.amount_mxn || 0
    : currentCharge?.amountMxn || 0;
  const concept = USE_MOCK
    ? demoChargePayload?.concept || ''
    : currentCharge?.concept || orderData?.customConcept || '';
  const itemCount = (orderData?.items || []).reduce(
    (total, item) => total + (Number(item.quantity) || 0),
    0
  );
  const chargeSummary = `Cobro ${orderData?.businessName || 'tu negocio'}${
    itemCount > 0
      ? ` (${itemCount} ${itemCount === 1 ? 'artículo' : 'artículos'})`
      : ''
  }`;

  const qrMatrix = useMemo(() => {
    const seed = `${referenceId || 'CODI'}-${amountMxn}`;
    return buildDeterministicQrMatrix(seed);
  }, [referenceId, amountMxn]);

  const applyBackendChargeUpdate = useCallback((updatedCharge) => {
    setChargeSnapshot(updatedCharge);
    setPollError('');

    if (updatedCharge.saleStatus === 'paid') {
      setStatus('paid');
      const paymentId = updatedCharge.saleId || updatedCharge.attemptId;
      if (!paymentId || confirmedTxIdsRef.current.has(paymentId)) return;
      confirmedTxIdsRef.current.add(paymentId);
      onPaymentConfirmed({
        saleId: updatedCharge.saleId,
        chargeId: updatedCharge.attemptId,
        transactionId: updatedCharge.referenceId || updatedCharge.saleId,
        amount: updatedCharge.amountMxn ?? orderData?.amountMxn ?? 0,
        concept: orderData?.concept || orderData?.customConcept || '',
        items: orderData?.items || [],
        confirmedAt: updatedCharge.confirmedAt,
      });
      return;
    }

    setStatus(getChargeUiStatus(updatedCharge));
  }, [onPaymentConfirmed, orderData?.amountMxn, orderData?.concept, orderData?.customConcept, orderData?.items]);

  useEffect(() => {
    if (
      !isOpen ||
      USE_MOCK ||
      !orderData?.workspaceId ||
      !orderData?.saleId
    ) {
      return undefined;
    }

    applyBackendChargeUpdate(orderData);
    return pollCodiChargeStatus({
      workspaceId: orderData.workspaceId,
      saleId: orderData.saleId,
      onUpdate: applyBackendChargeUpdate,
      onError: (error) => {
        console.error('No se pudo consultar el estado del cobro CoDi.', error);
        setPollError(error.message || 'No se pudo consultar el estado del cobro.');
      },
    });
  }, [
    applyBackendChargeUpdate,
    isOpen,
    orderData?.saleId,
    orderData?.workspaceId,
  ]);

  useEffect(() => {
    if (!isOpen || !isConfirmed) {
      setSuccessAnimation(null);
      setAnimationLoadError(false);
      return undefined;
    }

    let isCurrent = true;
    setSuccessAnimation(null);
    setAnimationLoadError(false);

    Promise.all([
      import('lottie-react'),
      import('../assets/codi-payment-success.json'),
    ])
      .then(([lottieModule, animationModule]) => {
        if (isCurrent) {
          setSuccessAnimation({
            Component: lottieModule.LottieSvg,
            data: animationModule.default,
          });
        }
      })
      .catch((error) => {
        console.error('No se pudo cargar la animación de pago recibido.', error);
        if (isCurrent) setAnimationLoadError(true);
      });

    return () => {
      isCurrent = false;
    };
  }, [isConfirmed, isOpen]);

  const handleRefreshCharge = async () => {
    if (!orderData?.workspaceId || !orderData?.saleId || isRefreshing) return;
    setIsRefreshing(true);
    setPollError('');
    try {
      const refreshedCharge = await refreshCodiCharge(
        orderData.workspaceId,
        orderData.saleId
      );
      applyBackendChargeUpdate(refreshedCharge);
    } catch (error) {
      console.error('No se pudo actualizar el estado incierto del cobro.', error);
      setPollError(error.message || 'No se pudo actualizar el cobro.');
    } finally {
      setIsRefreshing(false);
    }
  };

  if (!isOpen || !orderData || (!USE_MOCK && !currentCharge)) return null;

  const formattedAmount = amountMxn.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const PaymentAnimation = successAnimation?.Component;

  const handleSimulateWebhook = () => {
    const txId = referenceId;

    // Protección idempotente estricta: evita descuentos o sumas dobles para la misma transacción
    if (!USE_MOCK || confirmedTxIdsRef.current.has(txId) || isConfirmed) {
      return;
    }

    // TODO: CONECTAR BACKEND NODE.JS - POST /api/webhooks/pey-codi
    // Simulación del webhook recibido desde Pey / Banxico CoDi
    const simulatedRawWebhook = {
      event: 'codi.payment.confirmed',
      reference_id: txId,
      paid_amount: amountMxn,
      confirmed_at: new Date().toISOString(),
    };

    const parsedStatus = parseWebhookStatus(simulatedRawWebhook);

    if (parsedStatus.status === 'confirmed') {
      confirmedTxIdsRef.current.add(txId);
      setStatus('confirmed');
      onPaymentConfirmed({
        transactionId: parsedStatus.transactionId,
        amount: parsedStatus.paidAmount,
        concept,
        items: orderData.items || [],
        confirmedAt: parsedStatus.confirmedAt,
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codi-charge-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#2C221E]/55 p-3 text-[#2C221E] backdrop-blur-sm sm:p-5"
    >
      <div
        aria-hidden="true"
        className="fixed inset-0"
        onClick={isConfirmed ? onClose : undefined}
      />
      <main className="relative z-10 my-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[500px] flex-col overflow-y-auto rounded-3xl border border-[#E5D0B4] bg-[#FAF2E6] px-5 pb-4 pt-4 shadow-[0_24px_80px_rgba(20,15,12,0.35)] sm:max-h-[min(760px,calc(100dvh-2.5rem))] sm:px-7 sm:pb-5 sm:pt-5">
        <header className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de cobro"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#2C221E]/15 bg-[#FFFDF9]/70 text-[#2C221E] transition-colors hover:bg-[#FFFDF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <section className="text-center">
          <h1
            id="codi-charge-title"
            className="font-editorial text-3xl font-bold leading-[1.02] tracking-tight text-[#2C221E] sm:text-4xl"
          >
            {isConfirmed ? (
              <>Pago <em className="text-[#1E6B38]">recibido</em></>
            ) : (
              <>Escanea para <em className="text-[#A8241C]">pagar</em></>
            )}
          </h1>
          <p className="mt-1 font-ui text-sm font-semibold text-[#6A5B53]">
            {chargeSummary}
          </p>
          <p className="mt-1 font-ui text-xs font-medium text-[#8A786D]">
            Folio {referenceId}
          </p>
        </section>

        <section className="mt-3 text-center">
          <p className="font-ui text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6A5B53]">
            {isConfirmed ? 'Total pagado' : 'Total a pagar'}
          </p>
          <p className="mt-0.5 font-editorial text-3xl font-bold leading-none tabular-nums text-[#2C221E] sm:text-4xl">
            ${formattedAmount}{' '}
            <span className="font-ui text-sm font-medium text-[#6A5B53] sm:text-base">MXN</span>
          </p>
        </section>

        <section className="mt-3 flex flex-col items-center" aria-label="Código de pago">
          {isConfirmed ? (
            <div className="flex flex-col items-center text-center">
              {PaymentAnimation ? (
                <div role="img" aria-label="Animación de pago recibido">
                  <PaymentAnimation
                    src={successAnimation.data}
                    autoplay
                    loop={false}
                    className="h-36 w-36 sm:h-40 sm:w-40"
                  />
                </div>
              ) : animationLoadError ? (
                <p role="alert" className="py-8 font-ui text-xs text-[#A8241C]">
                  No se pudo cargar la animación de pago.
                </p>
              ) : (
                <p role="status" aria-live="polite" className="py-8 font-ui text-xs text-[#6A5B53]">
                  Cargando animación de pago...
                </p>
              )}
             
              <p className="mt-1 font-ui text-xs leading-relaxed text-[#6A5B53]" role="status" aria-live="polite">
                El cobro se agregó a tus ventas del día.
              </p>
            </div>
          ) : !USE_MOCK && currentCharge?.qrString ? (
            <div className="rounded-3xl border border-[#E5D0B4] bg-[#FFFDF9] p-3 shadow-[0_6px_0_rgba(168,36,28,0.12)]">
              <QRCodeSVG
                value={currentCharge.qrString}
                size={176}
                level="M"
                marginSize={2}
                aria-label={`Código QR CoDi por ${formattedAmount} pesos`}
              />
            </div>
          ) : (
            <div className="rounded-3xl border border-[#E5D0B4] bg-[#FFFDF9] p-3 shadow-[0_6px_0_rgba(168,36,28,0.12)]">
              <svg
                viewBox="0 0 21 21"
                className="h-44 w-44 sm:h-48 sm:w-48"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`Código QR CoDi por ${formattedAmount} pesos`}
              >
                <rect width="21" height="21" fill="#FFFDF9" />
                {qrMatrix.map((row, rIdx) =>
                  row.map((isDark, cIdx) =>
                    isDark ? (
                      <rect
                        key={`${rIdx}-${cIdx}`}
                        x={cIdx}
                        y={rIdx}
                        width="1"
                        height="1"
                        fill="#1B3687"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>
          )}

          {!isConfirmed && (
            <div className="mt-2 flex min-h-8 items-center justify-center">
              <div
                className="inline-flex items-center gap-2 rounded-full bg-[#1B3687]/10 px-3 py-1.5 font-ui text-xs font-bold text-[#1B3687]"
                role="status"
                aria-live="polite"
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                {isUncertain
                  ? 'Confirmación incierta · revisa el estado'
                  : status === 'creating'
                    ? 'Preparando el cobro'
                    : status === 'expired'
                      ? 'Cobro expirado'
                      : status === 'cancelled'
                        ? 'Cobro cancelado'
                        : status === 'failed'
                          ? 'No se pudo completar el cobro'
                          : copy.codiModal.pendingStatus}
              </div>
            </div>
          )}
          {pollError && (
            <p role="alert" className="mt-2 max-w-sm text-center font-ui text-xs text-[#A8241C]">
              {pollError}
            </p>
          )}
        </section>

        <footer className="mt-3 flex flex-col items-center gap-2 pb-0.5 text-center">
          {!isConfirmed ? (
            USE_MOCK ? (
              <button
                type="button"
                onClick={handleSimulateWebhook}
                className="min-h-11 w-full max-w-sm rounded-full bg-[#1B3687] px-5 py-2.5 font-ui text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#152b6b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] active:scale-[0.98] sm:text-sm"
                style={{ backgroundColor: colors.primary }}
              >
                {copy.codiModal.simulateWebhookCta}
              </button>
            ) : isUncertain ? (
              <button
                type="button"
                onClick={handleRefreshCharge}
                disabled={isRefreshing}
                className="min-h-11 w-full max-w-sm rounded-full px-5 py-2.5 font-ui text-xs font-bold text-white shadow-sm transition-colors hover:brightness-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] active:scale-[0.98] sm:text-sm"
                style={{ backgroundColor: colors.primary }}
              >
                {isRefreshing ? 'Revisando...' : 'Revisar estado del cobro'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 w-full max-w-sm rounded-full px-5 py-2.5 font-ui text-xs font-bold text-white shadow-sm transition-colors hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] active:scale-[0.98] sm:text-sm"
                style={{ backgroundColor: colors.primary }}
              >
                Cerrar
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 w-full max-w-sm rounded-full px-5 py-2.5 font-ui text-xs font-bold text-white shadow-sm transition-colors hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] active:scale-[0.98] sm:text-sm"
              style={{ backgroundColor: colors.primary }}
            >
              {copy.codiModal.doneCta}
            </button>
          )}
          <p className="font-ui text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A786D]">
            CoDi · Pagos directos{' '}
            <span className="font-extrabold text-[#2C221E]">SIN COMISIÓN</span>
          </p>
        </footer>
      </main>
    </div>
  );
}
