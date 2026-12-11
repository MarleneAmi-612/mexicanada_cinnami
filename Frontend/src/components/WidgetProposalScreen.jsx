import { Check, Eye, EyeOff, Pencil } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildMockAIRecommendation } from '../services/apiContract';

function ReviewField({ label, children, className = '', onEdit }) {
  return (
    <div className={`border-b border-[#2C221E]/10 py-3 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-ui text-xs font-bold uppercase tracking-[0.18em] text-[#8A786D]">
          {label}
        </p>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${label.toLowerCase()}`}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#1B3687]/70 transition-colors hover:bg-[#1B3687]/10 hover:text-[#1B3687] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687]"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1 font-editorial text-lg font-semibold leading-snug text-[#2C221E] sm:text-xl">
        {children}
      </div>
    </div>
  );
}

export default function WidgetProposalScreen({
  businessProfile,
  onEditField,
  onApprove,
  onRequestRecommendation,
}) {
  const [isPinVisible, setIsPinVisible] = useState(false);
  const pinRevealTimeoutRef = useRef(null);
  const dialogScrollRef = useRef(null);
  // null mientras la IA piensa; si el servidor falla se usa la recomendación local de respaldo.
  const [aiProposal, setAiProposal] = useState(null);
  const [recommendationNotice, setRecommendationNotice] = useState('');
  const [isApproving, setIsApproving] = useState(false);
  const [approveError, setApproveError] = useState('');
  const isLoadingProposal = aiProposal === null;
  const proposalWidgets = useMemo(() => aiProposal?.widgets ?? [], [aiProposal]);
  const enabledWidgets = proposalWidgets.filter((widget) => widget.enabled);
  const inactiveWidgets = proposalWidgets.filter((widget) => !widget.enabled);
  const displayedWidgets = [...enabledWidgets, ...inactiveWidgets];
  // La IA no entendió el mensaje: no hay módulos que aprobar hasta que la persona lo cuente mejor.
  const needsMoreInfo = Boolean(aiProposal?.needsMoreInfo);
  const pin = String(businessProfile.pin || '');

  useEffect(() => {
    let isCancelled = false;
    setAiProposal(null);
    setRecommendationNotice('');

    const loadRecommendation = async () => {
      try {
        const result = onRequestRecommendation
          ? await onRequestRecommendation(businessProfile)
          : buildMockAIRecommendation(businessProfile);
        if (!isCancelled) setAiProposal(result);
      } catch (error) {
        console.error('No se pudo obtener la recomendación de la IA.', error);
        if (isCancelled) return;
        setRecommendationNotice(
          error?.message
            ? `${error.message} Te mostramos una propuesta base.`
            : 'No pudimos consultar a la IA. Te mostramos una propuesta base.'
        );
        setAiProposal(buildMockAIRecommendation(businessProfile));
      }
    };

    void loadRecommendation();
    return () => {
      isCancelled = true;
    };
  }, [businessProfile, onRequestRecommendation]);

  useEffect(() => {
    window.scrollTo(0, 0);
    dialogScrollRef.current?.scrollTo(0, 0);

    return () => {
      if (pinRevealTimeoutRef.current) {
        clearTimeout(pinRevealTimeoutRef.current);
      }
    };
  }, []);

  const togglePinVisibility = () => {
    if (isPinVisible) {
      setIsPinVisible(false);
      if (pinRevealTimeoutRef.current) {
        clearTimeout(pinRevealTimeoutRef.current);
      }
      return;
    }

    setIsPinVisible(true);
    pinRevealTimeoutRef.current = window.setTimeout(() => {
      setIsPinVisible(false);
      pinRevealTimeoutRef.current = null;
    }, 1000);
  };

  const handleConfirm = async () => {
    if (isApproving || isLoadingProposal || needsMoreInfo) return;
    setIsApproving(true);
    setApproveError('');
    try {
      await onApprove(
        enabledWidgets.map((widget) => widget.uiId),
        aiProposal
      );
    } catch (error) {
      console.error('No se pudo confirmar el espacio.', error);
      setApproveError(error?.message || 'No pudimos confirmar tu espacio. Intenta de nuevo.');
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <div
      ref={dialogScrollRef}
      className="flex min-h-screen items-center justify-center overflow-y-auto px-4 py-6 text-[#2C221E] sm:px-6"
    >
      <main
        role="dialog"
        aria-modal="true"
        aria-labelledby="proposal-title"
        className="my-auto w-full max-w-2xl"
      >
        <section className="relative mx-auto flex w-full flex-col overflow-hidden rounded-3xl border border-[#2C221E]/10 bg-canvas px-5 py-8 shadow-[0_24px_80px_rgba(20,15,12,0.3)] sm:px-7 sm:py-9 lg:max-w-[560px]">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-3 bg-[repeating-linear-gradient(90deg,#A8241C_0_18px,#1B3687_18px_47px,#E5D0B4_47px_76px)]"
            />
            <div className="relative mb-5 text-center sm:mb-7">
              <h1 id="proposal-title" className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] sm:text-4xl">
                Confirma tu <em className="text-[#A8241C]">espacio</em>
              </h1>
              <p className="mx-auto mt-2 max-w-xl font-ui text-sm leading-relaxed text-[#6A5B53]">
                Revisa tus datos antes de continuar. Si algo necesita corregirse, puedes volver a
                tus respuestas.
              </p>
            </div>

            <div aria-hidden="true" className="mb-3 flex items-center gap-5">
              <span className="h-px flex-1 bg-[#1B3687]/30" />
              <svg className="h-4 w-10 shrink-0" viewBox="0 0 40 16" fill="none">
                <path d="M2 8C6 2 11 2 16 8C11 14 6 14 2 8Z" fill="#1E6B38" />
                <path d="M38 8C34 2 29 2 24 8C29 14 34 14 38 8Z" fill="#1E6B38" />
                <circle cx="20" cy="8" r="5" fill="#1B3687" />
                <circle cx="20" cy="8" r="2.5" fill="#A8241C" />
              </svg>
              <span className="h-px flex-1 bg-[#1B3687]/30" />
            </div>

            <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 ">
              <ReviewField label="Nombre del negocio" onEdit={() => onEditField(1)}>
                {businessProfile.businessName || 'Mi negocio'}
              </ReviewField>
              <ReviewField label="Tu nombre" onEdit={() => onEditField(2)}>
                {businessProfile.ownerName || 'Mi nombre'}
              </ReviewField>
              <ReviewField label="Tu PIN" className="sm:col-span-2" onEdit={() => onEditField(3)}>
                <div className="flex items-center justify-start gap-2">
                  <span className="font-ui text-xl tracking-[0.3em]" aria-live="polite">
                    {isPinVisible ? pin : '•'.repeat(Math.max(pin.length, 4))}
                  </span>
                  <button
                    type="button"
                    onClick={togglePinVisibility}
                    aria-label={isPinVisible ? 'Ocultar PIN' : 'Ver PIN por un segundo'}
                    className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full text-[#1B3687] transition-colors hover:bg-[#1B3687]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687]"
                  >
                    {isPinVisible ? (
                      <EyeOff className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </ReviewField>
              <ReviewField
                label="De qué trata tu negocio"
                className="sm:col-span-2"
                onEdit={() => onEditField(4)}
              >
                <p className="font-ui text-sm font-normal leading-relaxed text-[#51443D]">
                  {businessProfile.prompt || 'Aún no agregaste una descripción.'}
                </p>
              </ReviewField>
            </div>

            <section className="mt-5" aria-label="Módulos preparados">
              <div className="mb-2 flex flex-col items-start gap-1">
                <h2 className="font-ui text-xs font-bold uppercase tracking-[0.18em] text-[#8A786D]">
                  Módulos preparados para ti
                </h2>
                <span className="self-end font-ui text-xs text-[#8A786D]">
                  {isLoadingProposal
                    ? 'Pensando…'
                    : needsMoreInfo
                      ? 'Falta un poco más de información'
                      : `${enabledWidgets.length} de ${proposalWidgets.length} activos`}
                </span>
              </div>
              {isLoadingProposal && (
                <p role="status" className="py-4 font-editorial text-base text-[#6A5B53]">
                  Estamos preparando los módulos para tu negocio…
                </p>
              )}
              {recommendationNotice && (
                <p role="status" className="pb-2 font-ui text-xs text-[#8A786D]">
                  {recommendationNotice}
                </p>
              )}
              {needsMoreInfo && (
                <div role="status" className="rounded-2xl border border-[#E5D0B4] bg-[#FFF8EE] p-4">
                  <p className="font-editorial text-base leading-relaxed text-[#2C221E]">
                    {aiProposal.clarifyingQuestion}
                  </p>
                  <button
                    type="button"
                    onClick={() => onEditField(4)}
                    className="mt-3 min-h-11 rounded-xl bg-[#1B3687] px-4 font-ui text-sm font-bold text-white"
                  >
                    Contarlo de nuevo
                  </button>
                </div>
              )}
              <ol className={`divide-y divide-[#2C221E]/10 ${needsMoreInfo ? 'hidden' : ''}`}>
                {displayedWidgets.map((widget) => {
                  const isEnabled = widget.enabled;

                  return (
                    <li
                      key={widget.uiId}
                      className={`flex items-center gap-3 py-2.5 ${
                        isEnabled ? 'text-[#2C221E]' : 'text-[#8A786D]'
                      }`}
                    >
                      <span className="w-8 shrink-0 font-ui text-sm font-semibold tabular-nums text-[#8A786D]">
                        {String(displayedWidgets.indexOf(widget) + 1).padStart(2, '0')}.
                      </span>
                      <span className="min-w-0 flex-1 font-editorial text-base font-semibold leading-snug sm:text-lg">
                        {widget.title}
                      </span>
                      {isEnabled ? (
                        <span className="inline-flex shrink-0 items-center gap-1 font-ui text-sm font-semibold text-[#1E6B38]">
                          <Check className="h-4 w-4" aria-hidden="true" />
                          Listo
                        </span>
                      ) : (
                        <span className="shrink-0 font-ui text-xs text-[#8A786D]">Después</span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {!needsMoreInfo && inactiveWidgets.length > 0 && (
                <p className="mt-2 font-editorial text-sm leading-relaxed text-[#8A786D]">
                  Disponible para activar después:{' '}
                  {inactiveWidgets.map((widget) => widget.title).join(', ')}.
                </p>
              )}
            </section>

            <button
              type="button"
              onClick={handleConfirm}
              disabled={isLoadingProposal || isApproving || needsMoreInfo}
              className="mt-6 flex disabled:cursor-wait disabled:opacity-60 min-h-14 w-full max-w-[220px] self-center items-center justify-center rounded-2xl bg-[#1B3687] px-5 py-3 font-editorial text-lg font-bold text-white shadow-md shadow-[#1B3687]/15 transition-colors hover:bg-[#152b6b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3687] active:scale-[0.99] sm:text-xl"
            >
              <span>{isApproving ? 'Preparando…' : 'Confirmar'}</span>
            </button>
            {approveError && (
              <p role="alert" className="mt-3 text-center font-ui text-sm font-semibold text-[#A8241C]">
                {approveError}
              </p>
            )}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-3 bg-[repeating-linear-gradient(90deg,#A8241C_0_18px,#1B3687_18px_47px,#E5D0B4_47px_76px)]"
            />
        </section>
      </main>
    </div>
  );
}
