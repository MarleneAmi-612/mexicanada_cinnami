/**
 * ============================================================================
 * COMPONENTE: SpotlightTour (Guía interactiva del mostrador)
 * ============================================================================
 * Resalta los puntos clave del mostrador y muestra una explicación contextual.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import { ORDERED_BACKEND_KEYS, UI_WIDGET_IDS, WIDGET_KEYS_MAP } from '../services/apiContract';

const VIEWPORT_GAP = 16;
const TARGET_PADDING = 8;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function getVerticalPosition(targetRect, cardHeight, viewportHeight, preferBelow) {
  const belowTop = targetRect.bottom + VIEWPORT_GAP;
  const aboveTop = targetRect.top - cardHeight - VIEWPORT_GAP;
  const belowFits = belowTop + cardHeight <= viewportHeight - VIEWPORT_GAP;
  const aboveFits = aboveTop >= VIEWPORT_GAP;

  if (preferBelow && belowFits) return belowTop;
  if (!preferBelow && aboveFits) return aboveTop;
  if (belowFits) return belowTop;
  if (aboveFits) return aboveTop;

  return clamp(
    preferBelow ? belowTop : aboveTop,
    VIEWPORT_GAP,
    viewportHeight - cardHeight - VIEWPORT_GAP
  );
}

export default function SpotlightTour({ isOpen, activeWidgetIds, onFinish, onStepChange }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [cardPosition, setCardPosition] = useState(null);
  const [availableSteps, setAvailableSteps] = useState([]);
  const cardRef = useRef(null);
  const { colors } = THEME_CONFIG;
  const tutorialSteps = useMemo(() => {
    const activeIds = new Set(activeWidgetIds);
    const nextSteps = [];
    const addStep = (id, targetAttr, title, description, cta = 'Siguiente') => {
      nextSteps.push({ id, targetAttr, title, description, cta });
    };

    addStep(
      'menu-overview',
      'tour-menu-panel',
      'Tu menú de navegación',
      'Desde este menú lateral puedes moverte por todo tu espacio de trabajo. Puedes abrirlo o cerrarlo cuando quieras con el botón superior izquierdo.',
      'Entendido'
    );
    addStep(
      'menu-counter',
      'tour-menu-counter',
      'Mi Mostrador (Área de venta)',
      'Es tu pantalla principal de operación diaria, donde tienes tus herramientas activas para cobrar y atender rápido.',
      'Entendido'
    );
    addStep(
      'menu-modules',
      'tour-menu-modules',
      'Mis Módulos (Personaliza tu tablero)',
      'Aquí puedes encender o apagar herramientas según lo que necesite tu negocio en cada momento.',
      'Entendido'
    );
    addStep(
      'menu-sales',
      'tour-menu-sales',
      'Ventas y cobros (Historial)',
      'Consulta el registro detallado de todas tus transacciones, cobros CoDi confirmados y movimientos.',
      'Entendido'
    );
    addStep(
      'menu-business',
      'tour-menu-business',
      'Mi Negocio y PIN',
      'Administra los datos de tu comercio y actualiza tu PIN personal de seguridad de 4 dígitos.',
      'Entendido'
    );

    if (activeIds.has(UI_WIDGET_IDS.POS_SALES)) {
      addStep(
        'products',
        'tour-products',
        'Agrega productos a la cuenta',
        "Toca el botón + en cualquier producto para sumarlo al pedido actual o registra uno nuevo al momento con '+ Nuevo'."
      );
      addStep(
        'checkout',
        'tour-checkout',
        'Cobra tu pedido completo con CoDi',
        'Cuando el pedido esté listo, toca aquí para generar el código QR de CoDi y cobrar el total sin pagar comisiones.'
      );
    }

    if (activeIds.has(UI_WIDGET_IDS.CODI_PAYMENTS)) {
      addStep(
        'codi-payments',
        `tour-module-${UI_WIDGET_IDS.CODI_PAYMENTS}`,
        'Cobros directos por monto libre',
        '¿Vendes algo fuera del catálogo? Escribe un monto libre y un concepto opcional para generar un QR instantáneo o revisa tus últimos pagos confirmados.'
      );
    }
    if (activeIds.has(UI_WIDGET_IDS.INVENTORY)) {
      addStep(
        'inventory',
        `tour-module-${UI_WIDGET_IDS.INVENTORY}`,
        'Ajusta tus existencias al instante',
        'Usa los botones -1 y +1 para actualizar tu stock rápidamente y detecta alertas cuando un producto esté por agotarse.'
      );
    }
    if (activeIds.has(UI_WIDGET_IDS.DAILY_METRICS)) {
      addStep(
        'daily-metrics',
        `tour-module-${UI_WIDGET_IDS.DAILY_METRICS}`,
        'Tu corte en vivo y ahorro real',
        'Consulta tus cobros confirmados, ticket promedio, ganancia del día y cuánto llevas ahorrado en comisiones frente a una terminal tradicional.'
      );
    }

    ORDERED_BACKEND_KEYS.forEach((backendKey) => {
      const module = WIDGET_KEYS_MAP[backendKey];
      if (
        !activeIds.has(module.uiId) ||
        [
          UI_WIDGET_IDS.POS_SALES,
          UI_WIDGET_IDS.CODI_PAYMENTS,
          UI_WIDGET_IDS.INVENTORY,
          UI_WIDGET_IDS.DAILY_METRICS,
        ].includes(module.uiId)
      ) {
        return;
      }
      addStep(
        `module-${module.uiId}`,
        `tour-module-${module.uiId}`,
        module.title,
        module.subtitle
      );
    });

    if (activeWidgetIds.length > 0) {
      addStep(
        'arrange-widgets',
        'tour-widgets',
        'Acomoda tu mostrador a tu gusto',
        'Mantén presionada y arrastra cualquier tarjeta para reordenar tu espacio como te quede más cómodo trabajar.'
      );
    }
    addStep(
      'business',
      'tour-revenue',
      'Tu negocio en tiempo real',
      'Cada pago confirmado se suma al instante a tu corte del día y descuenta el inventario automáticamente.',
      '¡Listo, a vender!'
    );

    return nextSteps;
  }, [activeWidgetIds]);
  const currentStep = availableSteps[stepIndex];

  useEffect(() => {
    onStepChange?.(isOpen ? currentStep?.id ?? null : null);
  }, [currentStep, isOpen, onStepChange]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setAvailableSteps([]);
      setStepIndex(0);
      setTargetRect(null);
      setCardPosition(null);
      return;
    }

    setAvailableSteps(
      tutorialSteps.filter((step) =>
        document.querySelector(`[data-tour="${step.targetAttr}"]`)
      )
    );
    setStepIndex(0);
    setTargetRect(null);
    setCardPosition(null);
  }, [isOpen, tutorialSteps]);

  useEffect(() => {
    if (!isOpen || !currentStep) {
      setStepIndex(0);
      setTargetRect(null);
      setCardPosition(null);
      return undefined;
    }

    let target = document.querySelector(`[data-tour="${currentStep.targetAttr}"]`);
    let updateFrame = null;

    const updateTargetRect = () => {
      if (updateFrame !== null) return;
      updateFrame = window.requestAnimationFrame(() => {
        updateFrame = null;
        if (!target?.isConnected) {
          target = document.querySelector(`[data-tour="${currentStep.targetAttr}"]`);
        }
        if (!target) {
          setTargetRect(null);
          return;
        }

        const rect = target.getBoundingClientRect();
        const nextRect = {
          top: Math.max(0, rect.top - TARGET_PADDING),
          left: Math.max(0, rect.left - TARGET_PADDING),
          right: Math.min(window.innerWidth, rect.right + TARGET_PADDING),
          bottom: Math.min(window.innerHeight, rect.bottom + TARGET_PADDING),
        };
        nextRect.width = nextRect.right - nextRect.left;
        nextRect.height = nextRect.bottom - nextRect.top;

        setTargetRect((previousRect) =>
          previousRect &&
          previousRect.top === nextRect.top &&
          previousRect.left === nextRect.left &&
          previousRect.width === nextRect.width &&
          previousRect.height === nextRect.height
            ? previousRect
            : nextRect
        );
      });
    };

    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    updateTargetRect();
    const initialMeasureTimer = window.setTimeout(updateTargetRect, 120);
    window.addEventListener('resize', updateTargetRect);
    window.addEventListener('scroll', updateTargetRect, true);

    return () => {
      clearTimeout(initialMeasureTimer);
      if (updateFrame !== null) window.cancelAnimationFrame(updateFrame);
      window.removeEventListener('resize', updateTargetRect);
      window.removeEventListener('scroll', updateTargetRect, true);
    };
  }, [currentStep, isOpen, stepIndex]);

  useLayoutEffect(() => {
    if (!isOpen || !targetRect || !cardRef.current) return;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const cardBounds = cardRef.current.getBoundingClientRect();
    const cardWidth = cardBounds.width;
    const cardHeight = cardBounds.height;
    const isMobileOrTablet = viewportWidth < 1024;
    let top;
    let left;

    if (isMobileOrTablet && currentStep.id.startsWith('menu-')) {
      top = clamp(
        viewportHeight - cardHeight - VIEWPORT_GAP,
        VIEWPORT_GAP,
        viewportHeight - cardHeight - VIEWPORT_GAP
      );
      left = VIEWPORT_GAP;
    } else if (isMobileOrTablet) {
      const targetIsInUpperHalf =
        targetRect.top + targetRect.height / 2 < viewportHeight / 2;
      top = getVerticalPosition(
        targetRect,
        cardHeight,
        viewportHeight,
        targetIsInUpperHalf
      );
      left = VIEWPORT_GAP;
    } else {
      const occupiesMostOfScreen = targetRect.width >= viewportWidth * 0.62;
      const targetIsOnLeft = targetRect.left + targetRect.width / 2 < viewportWidth / 2;
      const rightLeft = targetRect.right + VIEWPORT_GAP;
      const leftLeft = targetRect.left - cardWidth - VIEWPORT_GAP;
      const rightFits = rightLeft + cardWidth <= viewportWidth - VIEWPORT_GAP;
      const leftFits = leftLeft >= VIEWPORT_GAP;

      if (!occupiesMostOfScreen && targetIsOnLeft && rightFits) {
        left = rightLeft;
      } else if (!occupiesMostOfScreen && !targetIsOnLeft && leftFits) {
        left = leftLeft;
      } else if (!occupiesMostOfScreen && rightFits) {
        left = rightLeft;
      } else if (!occupiesMostOfScreen && leftFits) {
        left = leftLeft;
      } else {
        const targetIsInUpperHalf =
          targetRect.top + targetRect.height / 2 < viewportHeight / 2;
        top = getVerticalPosition(
          targetRect,
          cardHeight,
          viewportHeight,
          targetIsInUpperHalf
        );
        left = clamp(
          (viewportWidth - cardWidth) / 2,
          VIEWPORT_GAP,
          viewportWidth - cardWidth - VIEWPORT_GAP
        );
      }

      if (left !== undefined) {
        top = clamp(
          targetRect.top + targetRect.height / 2 - cardHeight / 2,
          VIEWPORT_GAP,
          viewportHeight - cardHeight - VIEWPORT_GAP
        );
      }
    }

    const nextPosition = { top, left };
    setCardPosition((previousPosition) =>
      previousPosition?.top === nextPosition.top &&
      previousPosition?.left === nextPosition.left
        ? previousPosition
        : nextPosition
    );
  }, [currentStep, isOpen, targetRect]);

  if (!isOpen || !currentStep) return null;

  const handleNext = () => {
    if (stepIndex < availableSteps.length - 1) {
      setCardPosition(null);
      setStepIndex((previousIndex) => previousIndex + 1);
    } else {
      onFinish();
    }
  };

  const frameStyle = targetRect
    ? {
        top: `${targetRect.top}px`,
        left: `${targetRect.left}px`,
        width: `${targetRect.width}px`,
        height: `${targetRect.height}px`,
      }
    : undefined;
  const cardStyle = cardPosition
    ? {
        top: `${cardPosition.top}px`,
        left: `${cardPosition.left}px`,
        transform: 'none',
      }
    : {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
      };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guía rápida del mostrador"
      className="fixed inset-0 z-[80] pointer-events-auto"
    >
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[80]"
        style={{ backgroundColor: targetRect ? 'transparent' : 'rgba(44, 34, 30, 0.68)' }}
      />
      {targetRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[81] rounded-2xl border-2 border-[#FAF2E6]"
          style={{
            ...frameStyle,
            boxShadow: '0 0 0 9999px rgba(44, 34, 30, 0.68)',
          }}
        />
      )}

      <section
        ref={cardRef}
        className="pointer-events-auto fixed z-[82] h-auto w-[min(92vw,460px)] rounded-3xl border-0 bg-[#fffdf9] p-5 shadow-2xl outline-none ring-0 sm:p-6"
        style={cardStyle}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-ui text-xs font-bold uppercase tracking-wider text-[#1B3687]">
            PASO {stepIndex + 1} DE {availableSteps.length}
          </span>
          <button
            type="button"
            onClick={onFinish}
            className="cursor-pointer px-2 py-1 font-ui text-xs text-[#6A5B53] underline underline-offset-2 hover:text-[#2C221E]"
          >
            Omitir guía
          </button>
        </div>

        <h2 className="mb-2 font-editorial text-xl font-semibold text-[#2C221E] sm:text-2xl">
          {currentStep.title}
        </h2>

        <p className="mb-5 font-ui text-sm leading-relaxed text-[#6A5B53]">
          {currentStep.description}
        </p>

        <div className="mb-4 flex justify-center">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {availableSteps.map((step, index) => (
              <span
                key={step.id}
                className={`h-2 rounded-full transition-all ${
                  index === stepIndex ? 'w-6 bg-[#1B3687]' : 'w-2 bg-[#E5D0B4]'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          {stepIndex > 0 ? (
            <button
              type="button"
              onClick={() => {
                setCardPosition(null);
                setStepIndex((previousIndex) => previousIndex - 1);
              }}
              className="min-h-[46px] cursor-pointer rounded-xl border border-[#1B3687]/30 px-4 py-2.5 font-ui text-sm font-bold text-[#1B3687] transition-colors hover:bg-[#1B3687]/5"
            >
              Anterior
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={handleNext}
            className="min-h-[46px] cursor-pointer rounded-xl px-6 py-2.5 font-ui text-base font-bold text-white transition-transform active:scale-[0.97]"
            style={{ backgroundColor: colors.primary }}
          >
            {currentStep.cta}
          </button>
        </div>
      </section>
    </div>
  );
}
