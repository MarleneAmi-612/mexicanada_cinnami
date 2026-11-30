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

import { ArrowLeft, Check, Package, QrCode, ShoppingBag, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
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

export default function WidgetProposalScreen({ businessProfile, onBack, onApprove }) {
  const [isAnalyzing, setIsAnalyzing] = useState(true);
  const [aiProposal, setAiProposal] = useState(() => buildMockAIRecommendation(businessProfile));
  const { copy, colors } = THEME_CONFIG;

  useEffect(() => {
    setIsAnalyzing(true);
    // // [EDITABLE - CONTRATO BACKEND]: Aquí se conectará la petición real a Node.js
    // // pasando por adaptAIWidgetsResponse(response.data).
    // TODO: CONECTAR BACKEND NODE.JS - POST /api/ai/recommend-widgets
    const adapted = buildMockAIRecommendation(businessProfile);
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

      <main className="flex-1 flex flex-col items-center justify-center px-5 py-8">
        {isAnalyzing ? (
          <div className="w-full max-w-md bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl px-7 py-14 text-center shadow-sm animate-gentle-pop">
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
          <div className="w-full max-w-xl bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl px-6 py-7 sm:px-8 sm:py-9 shadow-sm animate-gentle-pop">
            <div className="flex items-center justify-between mb-4">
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

            <div className="text-center sm:text-left">
              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight text-[#2C221E] text-balance">
                {copy.proposal.titleLead}{' '}
                <em className="italic" style={{ color: colors.secondary }}>
                  {businessProfile.businessName || 'tu negocio'}
                </em>
              </h1>
              <p className="font-ui text-sm text-[#6A5B53] mt-2">{aiProposal.summary}</p>
            </div>

            <BotanicalDivider />

            <p className="font-ui text-xs text-[#6A5B53] mb-4">{copy.proposal.subtitle}</p>

            {/* Iteración estrictamente desacoplada sobre el contrato adaptado */}
            <div className="grid grid-cols-1 gap-3 mb-7">
              {aiProposal.widgets.map((widget) => {
                const IconComponent = ICON_COMPONENTS[widget.iconName] || ShoppingBag;
                return (
                  <button
                    key={widget.uiId}
                    type="button"
                    role="switch"
                    aria-checked={widget.enabled}
                    onClick={() => handleToggleWidget(widget.uiId)}
                    className={`w-full min-h-[76px] text-left p-4 rounded-2xl border-2 transition-all flex items-start justify-between gap-4 cursor-pointer ${
                      widget.enabled
                        ? 'bg-[#fffdf9] border-[#163a96] shadow-xs'
                        : 'bg-[#ffeed7]/45 border-[#E5D0B4] opacity-75'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                        style={{
                          backgroundColor: widget.enabled ? `${widget.accentColor}15` : '#E5D0B440',
                          color: widget.enabled ? widget.accentColor : colors.inkMuted,
                        }}
                      >
                        <IconComponent className="w-5 h-5" aria-hidden="true" />
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-ui text-base font-bold text-[#2C221E]">
                            {widget.title}
                          </span>
                          <span className="font-ui text-xs text-[#6A5B53]">
                            · {widget.badgeText}
                          </span>
                        </div>
                        <p className="font-ui text-sm text-[#6A5B53] mt-0.5 leading-snug">
                          {widget.aiReason}
                        </p>
                      </div>
                    </div>

                    {/* Switch táctil accesible */}
                    <div
                      aria-hidden="true"
                      className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 mt-1 flex items-center ${
                        widget.enabled ? 'bg-[#094909] justify-end' : 'bg-[#D6C3AA] justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-xs flex items-center justify-center">
                        {widget.enabled && (
                          <Check className="w-3 h-3 text-[#094909]" strokeWidth={3} />
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={enabledWidgets.length === 0}
              onClick={handleConfirm}
              className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl text-white font-ui text-lg font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
              style={{ backgroundColor: colors.primary }}
            >
              <span>{copy.proposal.approveCta}</span>
            </button>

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
