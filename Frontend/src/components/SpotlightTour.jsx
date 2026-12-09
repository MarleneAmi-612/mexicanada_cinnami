/**
 * ============================================================================
 * COMPONENTE: SpotlightTour (Guía interactiva del mostrador)
 * ============================================================================
 * Resalta los puntos clave del mostrador y muestra una explicación contextual.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';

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

export default function SpotlightTour({ isOpen, onFinish }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [cardPosition, setCardPosition] = useState(null);
  const cardRef = useRef(null);
  const { copy, colors } = THEME_CONFIG;
  const steps = copy.spotlightTour;
  const currentStep = steps[stepIndex];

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

    if (isMobileOrTablet) {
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
  }, [isOpen, targetRect]);

  if (!isOpen || !currentStep) return null;

  const handleNext = () => {
    if (stepIndex < steps.length - 1) {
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
      className="pointer-events-none fixed inset-0 z-[80]"
    >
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
        className="pointer-events-auto fixed z-[82] max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-sm overflow-y-auto rounded-3xl border-2 border-[#1B3687] bg-[#FFFDF9] p-5 shadow-2xl sm:p-6 lg:w-96"
        style={cardStyle}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-ui text-xs font-bold uppercase tracking-wider text-[#1B3687]">
            {currentStep.stepLabel}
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

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((step, index) => (
              <span
                key={step.id}
                className={`h-2 rounded-full transition-all ${
                  index === stepIndex ? 'w-6 bg-[#1B3687]' : 'w-2 bg-[#E5D0B4]'
                }`}
              />
            ))}
          </div>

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
