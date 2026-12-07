/**
 * ============================================================================
 * COMPONENTE: WidgetProposalScreen (Pantalla 3 — Propuesta Modular de la IA)
 * ============================================================================
 * Presenta los módulos recomendados en modo lectura y permite previsualizarlos
 * antes de abrir el espacio.
 */

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Package,
  QrCode,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import { buildMockAIRecommendation } from '../services/apiContract';
import BrandLogo from './BrandLogo';

const ICON_COMPONENTS = {
  Package,
  ShoppingBag,
  QrCode,
  TrendingUp,
};

const addRecommendationFlags = (proposal) => ({
  ...proposal,
  widgets: proposal.widgets.map((widget) => ({
    ...widget,
    aiRecommended: widget.enabled,
  })),
});

function WidgetPreviewCard({ widget, animated = false }) {
  const WidgetIcon = ICON_COMPONENTS[widget.iconName] || ShoppingBag;
  const cardClassName = `relative flex h-full min-h-[420px] flex-col justify-between overflow-hidden rounded-3xl bg-[#FFFDF9] transition-shadow duration-200 lg:min-h-0 ${
    widget.enabled
      ? 'shadow-[0_12px_32px_rgba(168,36,28,0.14)]'
      : 'shadow-[0_12px_32px_rgba(73,68,65,0.12)]'
  }`;

  const content = (
    <>
      <div
        className={`absolute inset-0 overflow-hidden ${widget.enabled ? '' : 'grayscale opacity-70'}`}
        style={{
          background: `radial-gradient(circle at 50% 42%, ${widget.accentColor}24, transparent 48%), linear-gradient(145deg, #FFFDF9, #FAF2E6)`,
        }}
      >
        <div className="absolute left-1/2 top-1/2 h-[min(60vw,340px)] w-[min(60vw,340px)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#2C221E]/10" />
        <div className="absolute left-1/2 top-1/2 h-[min(44vw,250px)] w-[min(44vw,250px)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#2C221E]/10" />
        <div
          className="absolute left-1/2 top-[43%] flex h-36 w-36 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#FFFDF9]/85 shadow-lg shadow-[#2C221E]/10 sm:h-44 sm:w-44"
          style={{ color: widget.accentColor }}
        >
          <WidgetIcon className="h-20 w-20 sm:h-24 sm:w-24" strokeWidth={1.2} aria-hidden="true" />
        </div>
        <span className="absolute left-[18%] top-[28%] h-3 w-3 rounded-full bg-[#A8241C]/70" />
        <span className="absolute right-[20%] top-[56%] h-2.5 w-2.5 rounded-full bg-[#1E6B38]/70" />
        <span className="absolute bottom-[26%] left-[28%] h-2 w-2 rounded-full bg-[#1B3687]/70" />
      </div>

      <div className="relative z-10 flex justify-end p-4 sm:p-5">
        <span
          className={`max-w-[90%] rounded-full px-3 py-2 text-right font-ui text-[10px] font-semibold shadow-sm sm:text-xs ${
            widget.enabled ? 'bg-[#1E6B38] text-white' : 'bg-[#FFFDF9]/95 text-[#6A5B53]'
          }`}
        >
          {widget.enabled
            ? 'Sugerido por IA · Incluido en tu espacio'
            : 'No activado por ahora — Podrás activarlo después desde tu espacio'}
        </span>
      </div>

      <div className="relative z-10 mt-auto bg-gradient-to-t from-[#2C221E] via-[#2C221E]/85 to-transparent px-5 pb-5 pt-20 text-white sm:px-8 sm:pb-7 sm:pt-28">
        <p className="mb-2 font-ui text-[10px] font-bold uppercase tracking-[0.2em] text-white/75">
          {widget.badgeText}
        </p>
        <h2 className="font-editorial text-2xl font-semibold leading-tight sm:text-3xl lg:text-4xl">
          {widget.title}
        </h2>
        <p className="mt-2 max-w-2xl font-ui text-sm leading-relaxed text-white/90 sm:text-base">
          {widget.aiReason || widget.subtitle}
        </p>
      </div>
    </>
  );

  if (animated) {
    return (
      <motion.article
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.24, ease: 'easeOut' }}
        className={cardClassName}
      >
        {content}
      </motion.article>
    );
  }

  return <article className={cardClassName}>{content}</article>;
}

function ProposalApprovalActions({ enabledCount, totalCount, onConfirm }) {
  return (
    <div className="mt-4 flex flex-col items-center gap-2 border-t border-[#2C221E]/10 pt-3 sm:flex-row sm:justify-between">
      <p className="font-ui text-xs font-semibold text-[#6A5B53]" aria-live="polite">
        {enabledCount} de {totalCount} módulos incluidos
      </p>
      <button
        type="button"
        onClick={onConfirm}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3687] px-4 py-2.5 font-ui text-sm font-bold text-white transition-colors hover:bg-[#152b6b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] active:scale-[0.98] sm:w-auto"
      >
        <span>Aprobar y abrir mi espacio</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export default function WidgetProposalScreen({ businessProfile, onBack, onApprove }) {
  const [isAnalyzing, setIsAnalyzing] = useState(true);
  const [aiProposal, setAiProposal] = useState(() =>
    addRecommendationFlags(buildMockAIRecommendation(businessProfile))
  );
  const [selectedWidgetId, setSelectedWidgetId] = useState('');
  const { copy } = THEME_CONFIG;

  useEffect(() => {
    setIsAnalyzing(true);
    // TODO: CONECTAR BACKEND NODE.JS - POST /api/ai/recommend-widgets
    const adapted = addRecommendationFlags(buildMockAIRecommendation(businessProfile));
    setAiProposal(adapted);
    setSelectedWidgetId(
      adapted.widgets.find((widget) => widget.enabled)?.uiId || adapted.widgets[0]?.uiId || ''
    );

    const timer = setTimeout(() => setIsAnalyzing(false), 1350);
    return () => clearTimeout(timer);
  }, [businessProfile]);

  const enabledWidgets = aiProposal.widgets.filter((widget) => widget.enabled);
  const inactiveWidgets = aiProposal.widgets.filter((widget) => !widget.enabled);
  const displayedWidgets = [...enabledWidgets, ...inactiveWidgets];
  const selectedWidget =
    displayedWidgets.find((widget) => widget.uiId === selectedWidgetId) ||
    enabledWidgets[0] ||
    aiProposal.widgets[0];

  const handleConfirm = () => {
    onApprove(enabledWidgets.map((widget) => widget.uiId));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas text-[#2C221E]">
      <header className="flex w-full items-center px-5 pt-2 sm:px-8 lg:px-12">
        <BrandLogo variant="horizontal" className="!h-12 !w-40 sm:!h-14 sm:!w-48" />
      </header>

      <main className="flex min-h-0 w-full flex-1 flex-col px-4 pb-8 pt-2 sm:px-7 lg:px-10">
        {isAnalyzing ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <div className="mb-5 h-12 w-12 animate-spin rounded-full border-4 border-[#E5D0B4] border-t-[#1B3687]" />
            <h1 className="font-editorial text-2xl font-semibold text-[#2C221E] sm:text-3xl">
              {copy.proposal.loadingTitle}
            </h1>
            <p className="mt-3 max-w-md font-ui text-sm leading-relaxed text-[#6A5B53]">
              {copy.proposal.loadingSubtitle}
            </p>
          </div>
        ) : (
          <>
            <div className="relative mb-4 flex flex-col items-center gap-3 lg:mb-5">
              <div className="w-full text-center lg:px-40">
                <h1 className="mx-auto w-full text-center font-editorial text-2xl font-semibold leading-tight text-[#2C221E] text-balance sm:text-3xl lg:text-4xl">
                  Preparamos esto para{' '}
                  <em className="italic text-[#A8241C]">
                    {businessProfile.businessName || 'tu negocio'}
                  </em>
                </h1>
                <p className="mx-auto mt-2 max-w-2xl font-ui text-xs leading-relaxed text-[#6A5B53] sm:text-sm">
                  Estos son los Widgets que podrás utilizar en tu espacio.
                </p>
              </div>
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 self-end rounded-lg px-2 font-ui text-sm font-bold text-[#1B3687] transition-colors hover:text-[#A8241C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] lg:absolute lg:right-0 lg:top-1/2 lg:-translate-y-1/2"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Ajustar respuesta</span>
              </button>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6">
              <section className="hidden min-h-0 flex-col lg:col-span-5 lg:flex">
                <div className="flex flex-col gap-2 lg:min-h-0 lg:flex-1" role="tablist" aria-label="Módulos del espacio">
                  {displayedWidgets.map((widget, index) => {
                    const isSelected = widget.uiId === selectedWidget?.uiId;
                    const WidgetIcon = ICON_COMPONENTS[widget.iconName] || ShoppingBag;

                    return (
                      <button
                        key={widget.uiId}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onMouseEnter={() => setSelectedWidgetId(widget.uiId)}
                        onFocus={() => setSelectedWidgetId(widget.uiId)}
                        onClick={() => setSelectedWidgetId(widget.uiId)}
                        className={`group relative flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] ${
                          widget.enabled ? '' : 'grayscale opacity-70'
                        } ${
                          isSelected
                            ? widget.enabled
                              ? 'proposal-tab-connector min-h-[88px] bg-[#A8241C]/10'
                              : 'proposal-tab-connector min-h-[88px] bg-[#494441] text-white'
                            : widget.enabled
                              ? 'min-h-[60px] hover:bg-[#A8241C]/10'
                              : 'min-h-[60px] hover:bg-[#494441]'
                        }`}
                      >
                        <span className="w-8 shrink-0 font-ui text-xs font-bold tracking-wider text-[#6A5B53]">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <WidgetIcon
                          className={`h-5 w-5 shrink-0 ${
                            widget.enabled ? 'text-[#1B3687]' : 'text-[#494441]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block font-editorial text-base font-semibold leading-tight sm:text-lg ${
                              widget.enabled ? 'text-[#1B3687]' : 'text-[#494441]'
                            } ${isSelected && !widget.enabled ? '!text-white' : ''}`}
                          >
                            {widget.title}
                          </span>
                          {isSelected && (
                            <span
                              className={`mt-1 block line-clamp-1 font-ui text-xs ${
                                isSelected && !widget.enabled ? 'text-white/75' : 'text-[#6A5B53]'
                              }`}
                            >
                              {widget.subtitle}
                            </span>
                          )}
                        </span>
                        {widget.enabled ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E6B38]/10 px-2 py-1 font-ui text-[10px] font-semibold text-[#1B3687]">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Incluido
                          </span>
                        ) : (
                          <span
                            className={`hidden shrink-0 font-ui text-[10px] sm:inline ${
                              isSelected ? 'text-white/75' : 'text-[#494441]'
                            }`}
                          >
                            No activado
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <ProposalApprovalActions
                  enabledCount={enabledWidgets.length}
                  totalCount={aiProposal.widgets.length}
                  onConfirm={handleConfirm}
                />
              </section>

              <section
                className="hidden min-h-[360px] lg:col-span-7 lg:block lg:h-full lg:min-h-0"
                aria-label="Vista previa del módulo seleccionado"
              >
                {selectedWidget && (
                  <AnimatePresence mode="wait" initial={false}>
                    <WidgetPreviewCard
                      key={selectedWidget.uiId}
                      widget={selectedWidget}
                      animated
                    >
                    </WidgetPreviewCard>
                  </AnimatePresence>
                )}
              </section>

              <section className="flex flex-col gap-4 lg:hidden" aria-label="Visores de módulos">
                {displayedWidgets.map((widget) => (
                  <WidgetPreviewCard key={widget.uiId} widget={widget} />
                ))}
                <ProposalApprovalActions
                  enabledCount={enabledWidgets.length}
                  totalCount={aiProposal.widgets.length}
                  onConfirm={handleConfirm}
                />
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
