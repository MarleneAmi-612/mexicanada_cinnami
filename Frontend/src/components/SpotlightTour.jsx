/**
 * ============================================================================
 * COMPONENTE: SpotlightTour (Mini-Tutorial Interactivo tipo Videojuego)
 * ============================================================================
 * Qué hace:
 * Al entrar por primera vez al Tablero Modular, oscurece y desenfoca el fondo
 * (backdrop-blur) resaltando paso a paso los 3 puntos clave del mostrador:
 *   1) Dónde agregar productos a la cuenta.
 *   2) Dónde generar el cobro CoDi.
 *   3) Dónde ver los ingresos confirmados.
 * Incluye una tarjeta flotante editorial con botón "Entendido" para avanzar.
 *
 * Qué es personalizable:
 * Los textos y pasos están definidos en THEME_CONFIG.copy.spotlightTour.
 */

import { useEffect, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';

export default function SpotlightTour({ isOpen, onFinish }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const { copy, colors } = THEME_CONFIG;
  const steps = copy.spotlightTour;
  const currentStep = steps[stepIndex];

  useEffect(() => {
    if (!isOpen) {
      setStepIndex(0);
      return;
    }

    const updateTargetRect = () => {
      if (!currentStep) return;
      const el = document.querySelector(`[data-tour="${currentStep.targetAttr}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const rect = el.getBoundingClientRect();
        setTargetRect({
          top: rect.top - 6,
          left: rect.left - 6,
          width: rect.width + 12,
          height: rect.height + 12,
        });
      } else {
        setTargetRect(null);
      }
    };

    const timer = setTimeout(updateTargetRect, 140);
    window.addEventListener('resize', updateTargetRect);
    window.addEventListener('scroll', updateTargetRect, true);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateTargetRect);
      window.removeEventListener('scroll', updateTargetRect, true);
    };
  }, [isOpen, stepIndex, currentStep]);

  if (!isOpen || !currentStep) return null;

  const handleNext = () => {
    if (stepIndex < steps.length - 1) {
      setStepIndex((prev) => prev + 1);
    } else {
      onFinish();
    }
  };

  // Calculamos si la tarjeta flotante debe ubicarse arriba o abajo del foco
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 760;
  const placeCardAbove = targetRect && targetRect.top > viewportHeight * 0.52;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guía rápida del mostrador"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Fondo oscurecido y desenfocado */}
      <div
        className="fixed inset-0 bg-[#2C221E]/65 backdrop-blur-xs transition-opacity"
        onClick={handleNext}
      />

      {/* Marco iluminado sobre el elemento objetivo */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="fixed z-50 rounded-2xl pointer-events-none transition-all duration-300"
          style={{
            top: `${Math.max(8, targetRect.top)}px`,
            left: `${Math.max(8, targetRect.left)}px`,
            width: `${Math.min(targetRect.width, window.innerWidth - 16)}px`,
            height: `${targetRect.height}px`,
            boxShadow: '0 0 0 9999px rgba(44, 34, 30, 0.42), 0 0 0 3px #ffeed7',
          }}
        />
      )}

      {/* Tarjeta flotante de instrucción */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm bg-[#fffdf9] border-2 border-[#163a96] rounded-3xl p-5 sm:p-6 shadow-2xl animate-gentle-pop ${
          placeCardAbove ? 'top-6 sm:top-10' : 'bottom-6 sm:bottom-10'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="font-ui text-xs font-bold uppercase tracking-wider text-[#163a96]">
            {currentStep.stepLabel}
          </span>
          <button
            type="button"
            onClick={onFinish}
            className="font-ui text-xs text-[#6A5B53] hover:text-[#2C221E] underline underline-offset-2 cursor-pointer py-1 px-2"
          >
            Omitir guía
          </button>
        </div>

        <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#2C221E] mb-2">
          {currentStep.title}
        </h2>

        <p className="font-ui text-sm text-[#6A5B53] leading-relaxed mb-5">
          {currentStep.description}
        </p>

        <div className="flex items-center justify-between gap-3">
          {/* Indicadores discretos de progreso */}
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((s, idx) => (
              <span
                key={s.id}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIndex ? 'w-6 bg-[#163a96]' : 'w-2 bg-[#E5D0B4]'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleNext}
            className="min-h-[46px] px-6 py-2.5 rounded-xl text-white font-ui text-base font-bold transition-transform active:scale-[0.97] cursor-pointer"
            style={{ backgroundColor: colors.primary }}
          >
            {currentStep.cta}
          </button>
        </div>
      </div>
    </div>
  );
}
