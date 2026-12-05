/**
 * ============================================================================
 * COMPONENTE: WidgetProposalScreen (Pantalla 3 — Propuesta Modular de la IA)
 * ============================================================================
 * Qué hace:
 * 1) Muestra una breve transición de análisis ("Armando tu mostrador a la medida...").
 * 2) Consume la respuesta normalizada desde apiContract.js (adaptAIWidgetsResponse)
 *    sin usar ninguna llave cruda del backend en duro dentro de esta vista.
 * 3) Permite encender o apagar cada uno de los 4 widgets antes de confirmar
 *    con "Aprobar y abrir mi espacio".
 *
 * Qué es personalizable:
 * Textos en THEME_CONFIG.copy.proposal y mapeo de widgets en src/services/apiContract.js.
 */

import { ArrowLeft, Package, QrCode, ShoppingBag, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { THEME_CONFIG } from '../config/themeConfig';
import { buildMockAIRecommendation } from '../services/apiContract';
import { BotanicalDivider, CenefaTrim } from './ArtisanalDecorations';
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

export default function WidgetProposalScreen({ businessProfile, onBack, onApprove }) {
  const [isAnalyzing, setIsAnalyzing] = useState(true);
  const [aiProposal, setAiProposal] = useState(() =>
    addRecommendationFlags(buildMockAIRecommendation(businessProfile))
  );
  const { copy, colors } = THEME_CONFIG;

  useEffect(() => {
    setIsAnalyzing(true);
    // // [EDITABLE - CONTRATO BACKEND]: Aquí se conectará la petición real a Node.js
    // // pasando por adaptAIWidgetsResponse(response.data).
    // TODO: CONECTAR BACKEND NODE.JS - POST /api/ai/recommend-widgets
    const adapted = addRecommendationFlags(buildMockAIRecommendation(businessProfile));
    setAiProposal(adapted);

    const timer = setTimeout(() => {
      setIsAnalyzing(false);
    }, 1350);

    return () => clearTimeout(timer);
  }, [businessProfile]);

  const handleToggleWidget = (targetUiId) => {
    setAiProposal((prev) => ({
      ...prev,
      widgets: prev.widgets.map((widget) =>
        widget.uiId === targetUiId ? { ...widget, enabled: !widget.enabled } : widget
      ),
    }));
  };

  const enabledWidgets = aiProposal.widgets.filter((w) => w.enabled);

  const handleConfirm = () => {
    const selectedIds = enabledWidgets.map((w) => w.uiId);
    onApprove(selectedIds);
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-canvas text-[#2C221E]">
      <CenefaTrim position="top" />

      <main className="flex w-full flex-1 items-center px-0 py-8 lg:py-12">
        {isAnalyzing ? (
          <div className="mx-auto flex min-h-[65vh] w-full max-w-md flex-col items-center justify-center px-7 py-14 text-center animate-gentle-pop">
            <BrandLogo variant="vertical" className="mx-auto mb-5" />
            <div className="w-12 h-12 mx-auto mb-5 rounded-full border-4 border-[#E5D0B4] border-t-[#163a96] animate-spin" />
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2C221E] text-balance">
              {copy.proposal.loadingTitle}
            </h1>
            <p className="font-ui text-sm text-[#6A5B53] mt-3 leading-relaxed">
              {copy.proposal.loadingSubtitle}
            </p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-6xl px-6 py-4 animate-gentle-pop">
            <div className="mb-7 flex items-center justify-between sm:mb-10">
              <button
                type="button"
                onClick={onBack}
                className="min-h-[44px] px-3 -ml-2 inline-flex items-center gap-1.5 font-ui text-sm font-bold text-[#6A5B53] hover:text-[#2C221E] rounded-xl cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Ajustar respuesta</span>
              </button>
              <BrandLogo variant="horizontal" className="!w-32 !h-8" />
            </div>

            <div className="mx-auto max-w-3xl text-center">
              <h1 className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] text-balance sm:text-4xl lg:text-5xl">
                {copy.proposal.titleLead}{' '}
                <em className="italic" style={{ color: colors.secondary }}>
                  {businessProfile.businessName || 'tu negocio'}
                </em>
              </h1>
              <p className="mt-3 font-ui text-sm text-[#6A5B53] sm:text-base">
                Quita o Agrega las piezas que necesites. Siempre podrás ajustarlas después.
              </p>
            </div>

            <div className="my-5 sm:my-7">
              <BotanicalDivider />
            </div>

            <p className="mb-5 text-center font-ui text-sm text-[#6A5B53] sm:mb-7">
              Toca las piezas para desactivar o activar.
            </p>

            {/* Iteración estrictamente desacoplada sobre el contrato adaptado */}
            <div className="mb-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {aiProposal.widgets.map((widget, index) => {
                const IconComponent = ICON_COMPONENTS[widget.iconName] || ShoppingBag;
                return (
                  <motion.article
                    key={widget.uiId}
                    onClick={() => handleToggleWidget(widget.uiId)}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.99 }}
                    transition={{ duration: 0.22, delay: index * 0.045 }}
                    className={`flex min-h-[390px] cursor-pointer flex-col rounded-2xl p-4 transition-all duration-200 ${
                      widget.enabled
                        ? 'bg-[#FFFDF9] shadow-md'
                        : 'bg-[#FFFDF9] shadow-sm opacity-80 grayscale brightness-85 hover:shadow-md'
                    }`}
                  >
                    <div
                      className="relative flex h-36 shrink-0 items-center justify-center overflow-hidden rounded-xl"
                      style={{ backgroundColor: `${widget.accentColor}12` }}
                    >
                      {widget.aiRecommended && (
                        <span className="absolute right-2 top-2 rounded-full bg-[#FFFDF9]/90 px-2.5 py-1 font-ui text-[10px] font-semibold text-[#2C221E] shadow-sm">
                          Sugerido por IA
                        </span>
                      )}
                      <div
                        className="flex h-20 w-20 items-center justify-center rounded-full bg-[#FFFDF9]/70"
                        style={{ color: widget.accentColor }}
                      >
                        <IconComponent className="h-11 w-11" strokeWidth={1.6} aria-hidden="true" />
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col pt-4">
                      <p className="font-ui text-[10px] font-bold uppercase tracking-[0.16em] text-[#6A5B53]">
                        {widget.badgeText}
                      </p>
                      <h2 className="mt-1 font-editorial text-lg font-bold leading-snug text-[#2C221E]">
                        {widget.title}
                      </h2>
                      <p className="mt-2 line-clamp-3 font-ui text-sm leading-relaxed text-[#2C221E]/75">
                        {widget.aiReason}
                      </p>

                      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                        <span
                          className={`font-ui text-sm font-semibold ${
                            widget.enabled ? 'text-[#1E6B38]' : 'text-[#6A5B53]'
                          }`}
                        >
                          {widget.enabled ? 'Activo' : 'Opcional'}
                        </span>
                        <button
                          type="button"
                          aria-pressed={widget.enabled}
                          onClick={(event) => {
                            event.stopPropagation();
                            handleToggleWidget(widget.uiId);
                          }}
                          className={`rounded-full px-4 py-1.5 font-ui text-sm font-medium transition-all ${
                            widget.enabled
                              ? 'bg-[#1E6B38] text-white hover:bg-[#18582e]'
                              : 'border border-[#1B3687] text-[#1B3687] hover:bg-[#1B3687]/5'
                          }`}
                        >
                          {widget.enabled ? '✓ Agregado' : '+ Agregar'}
                        </button>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>

            <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 text-center sm:flex-row sm:justify-between sm:text-left">
              <p className="font-ui text-sm font-semibold text-[#6A5B53]" aria-live="polite">
                {enabledWidgets.length} de {aiProposal.widgets.length}{' '}
                {enabledWidgets.length === 1 ? 'módulo seleccionado' : 'módulos seleccionados'}
              </p>
              <button
                type="button"
                disabled={enabledWidgets.length === 0}
                onClick={handleConfirm}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl px-6 py-3.5 font-ui text-lg font-bold text-white transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] sm:w-auto"
                style={{ backgroundColor: colors.primary }}
              >
                <span>{copy.proposal.approveCta}</span>
              </button>
            </div>

            {enabledWidgets.length === 0 && (
              <p className="text-center font-ui text-xs text-[#a6160b] mt-2">
                Enciende al menos una herramienta para abrir tu mostrador.
              </p>
            )}
          </div>
        )}
      </main>

      <CenefaTrim position="bottom" />
    </div>
  );
}
