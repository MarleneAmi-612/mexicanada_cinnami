/**
 * ============================================================================
 * COMPONENTE: OnboardingWizard (Pantalla 2 — Registro Guiado en 4 Pasos)
 * ============================================================================
 * Qué hace:
 * Implementa el flujo de divulgación progresiva en 4 pantallas completamente
 * aisladas (1 dato por vista), con barra de progreso superior ("Paso X de 4")
 * y botón "Atrás":
 *  - Paso 1: Nombre del negocio.
 *  - Paso 2: Nombre de pila del comerciante.
 *  - Paso 3: Creación de PIN de 4 dígitos con casillas visibles y teclado táctil.
 *  - Paso 4: Charla con la IA (botón grande de micrófono, texto libre y 3 prompts).
 *
 * Qué es personalizable:
 * Todos los textos, placeholders y quick prompts viven en THEME_CONFIG.copy.onboarding.
 */

import { ArrowLeft, ArrowRight, Delete, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import { BotanicalCorner, CenefaTrim } from './ArtisanalDecorations';

const TOTAL_STEPS = 4;

export default function OnboardingWizard({ initialData, onBackToWelcome, onComplete }) {
  const [step, setStep] = useState(1);
  const [businessName, setBusinessName] = useState(initialData?.businessName || '');
  const [ownerName, setOwnerName] = useState(initialData?.ownerName || '');
  const [pinDigits, setPinDigits] = useState(['', '', '', '']);
  const [promptText, setPromptText] = useState(initialData?.prompt || '');
  const [isListening, setIsListening] = useState(false);

  const pinInputRefs = useRef([]);
  const recognitionRef = useRef(null);
  const { copy, colors } = THEME_CONFIG;

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignorar errores al limpiar reconocimiento de voz
        }
      }
    };
  }, []);

  const handleBack = () => {
    if (step === 1) {
      onBackToWelcome();
    } else {
      setStep((prev) => prev - 1);
    }
  };

  const fullPin = pinDigits.join('');
  const isPinComplete = pinDigits.every((d) => d !== '');

  const canContinue = () => {
    if (step === 1) return businessName.trim().length >= 2;
    if (step === 2) return ownerName.trim().length >= 2;
    if (step === 3) return isPinComplete;
    if (step === 4) return promptText.trim().length >= 3;
    return false;
  };

  const handleNext = (e) => {
    if (e) e.preventDefault();
    if (!canContinue()) return;

    if (step < TOTAL_STEPS) {
      setStep((prev) => prev + 1);
    } else {
      // TODO: CONECTAR BACKEND NODE.JS - POST /api/onboarding/register
      // Body esperado: { businessName, ownerName, pin, prompt }
      onComplete({
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        pin: fullPin,
        prompt: promptText.trim(),
      });
    }
  };

  // Manejo de casillas individuales OTP/PIN con auto-avance
  const handlePinBoxChange = (index, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      const updated = [...pinDigits];
      updated[index] = '';
      setPinDigits(updated);
      return;
    }

    const updated = [...pinDigits];
    const chars = cleaned.slice(0, 4 - index).split('');
    chars.forEach((char, offset) => {
      if (index + offset < 4) {
        updated[index + offset] = char;
      }
    });
    setPinDigits(updated);

    const nextIndex = Math.min(3, index + chars.length);
    if (pinInputRefs.current[nextIndex]) {
      pinInputRefs.current[nextIndex].focus();
    }
  };

  const handlePinKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !pinDigits[index] && index > 0) {
      const updated = [...pinDigits];
      updated[index - 1] = '';
      setPinDigits(updated);
      pinInputRefs.current[index - 1]?.focus();
    }
  };

  // Teclado táctil complementario para el Paso 3
  const handleKeypadDigit = (digit) => {
    const firstEmpty = pinDigits.findIndex((d) => d === '');
    if (firstEmpty === -1) return;
    const updated = [...pinDigits];
    updated[firstEmpty] = digit;
    setPinDigits(updated);
  };

  const handleKeypadBackspace = () => {
    const lastFilled = [...pinDigits].reverse().findIndex((d) => d !== '');
    if (lastFilled === -1) return;
    const targetIndex = 3 - lastFilled;
    const updated = [...pinDigits];
    updated[targetIndex] = '';
    setPinDigits(updated);
  };

  // Dictado por voz (Web Speech API en español de México con respaldo demo fluido)
  const handleVoiceToggle = () => {
    if (isListening) {
      setIsListening(false);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignorar
        }
      }
      return;
    }

    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        recognition.lang = 'es-MX';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript || '';
          if (transcript) {
            setPromptText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
          setIsListening(false);
        };

        recognition.onerror = () => {
          setIsListening(false);
          // Respaldo amigable si el entorno bloquea el micrófono
          setPromptText(copy.onboarding.quickPrompts[0]);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
        setIsListening(true);
        recognition.start();
        return;
      } catch {
        // Si falla la inicialización nativa, usamos dictado simulado
      }
    }

    // Simulación limpia de dictado en navegadores sin Web Speech API
    setIsListening(true);
    setTimeout(() => {
      setPromptText('Vendo tacos, quiero cobrar rápido con CoDi y cuidar mis existencias');
      setIsListening(false);
    }, 1400);
  };

  const progressPercent = (step / TOTAL_STEPS) * 100;

  return (
    <div className="min-h-screen flex flex-col justify-between bg-canvas text-[#2C221E]">
      <CenefaTrim position="top" />

      <main className="flex-1 flex flex-col items-center justify-center px-5 py-6 sm:py-10">
        <div className="w-full max-w-md relative bg-[#fff8ee] border border-[#E5D0B4] rounded-3xl px-6 py-7 sm:px-8 sm:py-9 shadow-sm overflow-hidden">
          <BotanicalCorner corner="bottom-right" />

          {/* Barra superior: Atrás + Indicador Paso X de 4 */}
          <div className="relative z-10 mb-6">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={handleBack}
                className="min-h-[44px] px-3 -ml-2 inline-flex items-center gap-1.5 font-ui text-sm font-bold text-[#6A5B53] hover:text-[#2C221E] rounded-xl cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>{copy.onboarding.backButton}</span>
              </button>

              <span className="font-ui text-sm font-bold tabular-nums text-[#163a96]">
                Paso {step} de {TOTAL_STEPS}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-[#E5D0B4]/60 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progressPercent}%`,
                  backgroundColor: colors.primary,
                }}
              />
            </div>
          </div>

          <form onSubmit={handleNext} className="relative z-10 flex flex-col gap-6 animate-gentle-pop" key={step}>
            {/* PASO 1: Nombre del negocio */}
            {step === 1 && (
              <>
                <div>
                  <h1 className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] text-balance">
                    {copy.onboarding.steps.businessName.titleLead}{' '}
                    <em className="italic" style={{ color: colors.secondary }}>
                      {copy.onboarding.steps.businessName.titleAccent}
                    </em>
                  </h1>
                  <p className="font-ui text-sm text-[#6A5B53] mt-2">
                    {copy.onboarding.steps.businessName.helper}
                  </p>
                </div>

                <input
                  type="text"
                  autoFocus
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={copy.onboarding.steps.businessName.placeholder}
                  className="w-full min-h-[60px] px-4 py-3.5 rounded-2xl bg-[#fffdf9] border-2 border-[#E5D0B4] focus:border-[#163a96] focus:outline-none font-ui text-xl text-[#2C221E] placeholder:text-[#6A5B53]/55"
                />
              </>
            )}

            {/* PASO 2: Nombre de pila del usuario */}
            {step === 2 && (
              <>
                <div>
                  <h1 className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] text-balance">
                    {copy.onboarding.steps.ownerName.titleLead}{' '}
                    <em className="italic" style={{ color: colors.secondary }}>
                      {copy.onboarding.steps.ownerName.titleAccent}
                    </em>
                  </h1>
                  <p className="font-ui text-sm text-[#6A5B53] mt-2">
                    {copy.onboarding.steps.ownerName.helper}
                  </p>
                </div>

                <input
                  type="text"
                  autoFocus
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder={copy.onboarding.steps.ownerName.placeholder}
                  className="w-full min-h-[60px] px-4 py-3.5 rounded-2xl bg-[#fffdf9] border-2 border-[#E5D0B4] focus:border-[#163a96] focus:outline-none font-ui text-xl text-[#2C221E] placeholder:text-[#6A5B53]/55"
                />
              </>
            )}

            {/* PASO 3: Pantalla exclusiva de PIN de 4 dígitos visibles */}
            {step === 3 && (
              <>
                <div className="text-center">
                  <h1 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight text-[#2C221E] text-balance">
                    {copy.onboarding.steps.pinSetup.titleLead}{' '}
                    <em className="italic" style={{ color: colors.secondary }}>
                      {copy.onboarding.steps.pinSetup.titleAccent}
                    </em>
                  </h1>
                  <p className="font-ui text-base font-bold text-[#2C221E] mt-2">
                    {copy.onboarding.steps.pinSetup.subtitle}
                  </p>
                  <p className="font-ui text-xs text-[#6A5B53] mt-1">
                    {copy.onboarding.steps.pinSetup.helper}
                  </p>
                </div>

                {/* 4 casillas grandes e independientes con dígitos visibles */}
                <div className="grid grid-cols-4 gap-3 max-w-[280px] mx-auto">
                  {pinDigits.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        pinInputRefs.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      aria-label={`Dígito ${index + 1} del PIN`}
                      value={digit}
                      onChange={(e) => handlePinBoxChange(index, e.target.value)}
                      onKeyDown={(e) => handlePinKeyDown(index, e)}
                      className={`h-16 w-full rounded-2xl border-2 text-center font-ui text-3xl font-bold tabular-nums focus:outline-none transition-colors ${
                        digit
                          ? 'bg-[#fffdf9] border-[#163a96] text-[#163a96]'
                          : 'bg-[#fffdf9] border-[#E5D0B4] text-[#2C221E] focus:border-[#a6160b]'
                      }`}
                    />
                  ))}
                </div>

                {/* Teclado numérico táctil cómodo */}
                <div className="grid grid-cols-3 gap-2 max-w-[280px] mx-auto w-full">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'].map((k) => {
                    if (k === 'clear') {
                      return (
                        <button
                          key="clear"
                          type="button"
                          onClick={() => setPinDigits(['', '', '', ''])}
                          className="min-h-[50px] rounded-xl bg-[#ffeed7]/80 border border-[#E5D0B4] font-ui text-sm font-bold text-[#6A5B53] active:scale-[0.96] cursor-pointer"
                        >
                          Limpiar
                        </button>
                      );
                    }
                    if (k === 'back') {
                      return (
                        <button
                          key="back"
                          type="button"
                          onClick={handleKeypadBackspace}
                          aria-label="Borrar dígito"
                          className="min-h-[50px] rounded-xl bg-[#ffeed7]/80 border border-[#E5D0B4] flex items-center justify-center text-[#2C221E] active:scale-[0.96] cursor-pointer"
                        >
                          <Delete className="w-5 h-5" aria-hidden="true" />
                        </button>
                      );
                    }
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadDigit(k)}
                        className="min-h-[50px] rounded-xl bg-[#fffdf9] border border-[#E5D0B4] font-ui text-xl font-bold tabular-nums text-[#2C221E] hover:border-[#163a96] active:scale-[0.96] cursor-pointer"
                      >
                        {k}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* PASO 4: La charla con la IA */}
            {step === 4 && (
              <>
                <div>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight text-[#2C221E] text-balance">
                    {copy.onboarding.steps.aiDiscovery.titleLead}{' '}
                    <em className="italic" style={{ color: colors.secondary }}>
                      {copy.onboarding.steps.aiDiscovery.titleAccent}
                    </em>
                  </h1>
                </div>

                {/* Botón grande de micrófono */}
                <button
                  type="button"
                  onClick={handleVoiceToggle}
                  className={`w-full min-h-[64px] px-5 py-3.5 rounded-2xl border-2 flex items-center justify-center gap-3 font-ui text-base font-bold transition-all cursor-pointer active:scale-[0.98] ${
                    isListening
                      ? 'bg-[#a6160b] border-[#a6160b] text-white'
                      : 'bg-[#fffdf9] border-[#163a96] text-[#163a96] hover:bg-[#163a96]/5'
                  }`}
                >
                  {isListening ? (
                    <Square className="w-5 h-5 fill-current" aria-hidden="true" />
                  ) : (
                    <Mic className="w-6 h-6" aria-hidden="true" />
                  )}
                  <span>
                    {isListening
                      ? copy.onboarding.steps.aiDiscovery.micListeningLabel
                      : copy.onboarding.steps.aiDiscovery.micIdleLabel}
                  </span>
                </button>

                <textarea
                  rows={3}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder={copy.onboarding.steps.aiDiscovery.placeholder}
                  className="w-full p-4 rounded-2xl bg-[#fffdf9] border-2 border-[#E5D0B4] focus:border-[#163a96] focus:outline-none font-ui text-base text-[#2C221E] placeholder:text-[#6A5B53]/60 resize-none"
                />

                {/* 3 etiquetas tocables (Quick Prompts) */}
                <div>
                  <p className="font-ui text-xs font-bold text-[#6A5B53] mb-2">
                    {copy.onboarding.steps.aiDiscovery.micHint}
                  </p>
                  <div className="flex flex-col gap-2">
                    {copy.onboarding.quickPrompts.map((quickPrompt) => {
                      const isSelected = promptText.trim() === quickPrompt;
                      return (
                        <button
                          key={quickPrompt}
                          type="button"
                          onClick={() => setPromptText(quickPrompt)}
                          className={`w-full min-h-[44px] text-left px-4 py-2.5 rounded-xl border font-ui text-sm transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#163a96] border-[#163a96] text-white font-bold'
                              : 'bg-[#fffdf9] border-[#E5D0B4] text-[#2C221E] hover:border-[#163a96]'
                          }`}
                        >
                          “{quickPrompt}”
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={!canContinue()}
              className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl text-white font-ui text-lg font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
              style={{ backgroundColor: colors.primary }}
            >
              <span>
                {step === TOTAL_STEPS
                  ? copy.onboarding.steps.aiDiscovery.analyzeCta
                  : copy.onboarding.continueButton}
              </span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </form>
        </div>
      </main>

      <CenefaTrim position="bottom" />
    </div>
  );
}
