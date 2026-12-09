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
 *  - Paso 4: Charla con la IA (texto o dictado en un solo campo y 3 ideas rápidas).
 *
 * Qué es personalizable:
 * Todos los textos, placeholders y quick prompts viven en THEME_CONFIG.copy.onboarding.
 */

import { ArrowLeft, ArrowRight, Delete, LoaderCircle, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { validateOnboardingStep } from '../config/onboardingValidation';
import { THEME_CONFIG } from '../config/themeConfig';
import BrandLogo from './BrandLogo';

const TOTAL_STEPS = 4;

export default function OnboardingWizard({
  initialData,
  editingStepRequest,
  onBackToWelcome,
  onCancelSingleEdit,
  onComplete,
}) {
  const isEditingExistingStep = Boolean(editingStepRequest);
  const [step, setStep] = useState(editingStepRequest || 1);
  const [editingSingleStep, setEditingSingleStep] = useState(editingStepRequest ?? null);
  const [businessName, setBusinessName] = useState(
    isEditingExistingStep ? initialData?.businessName || '' : ''
  );
  const [ownerName, setOwnerName] = useState(
    isEditingExistingStep ? initialData?.ownerName || '' : ''
  );
  const [pinDigits, setPinDigits] = useState(() => {
    if (!editingStepRequest) return ['', '', '', ''];
    const savedPin = String(initialData?.pin || '')
      .replace(/\D/g, '')
      .slice(0, 4);
    return Array.from({ length: 4 }, (_, index) => savedPin[index] || '');
  });
  const [revealedPinIndex, setRevealedPinIndex] = useState(null);
  const [promptText, setPromptText] = useState(
    isEditingExistingStep ? initialData?.prompt || '' : ''
  );
  const [isListening, setIsListening] = useState(false);
  const [hasUsedMic, setHasUsedMic] = useState(false);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isRightPanelScrolling, setIsRightPanelScrolling] = useState(false);
  const [welcomeAnimation, setWelcomeAnimation] = useState(null);

  const businessNameInputRef = useRef(null);
  const ownerNameInputRef = useRef(null);
  const rightPanelRef = useRef(null);
  const pinInputRefs = useRef([]);
  const pinRevealTimeoutRef = useRef(null);
  const recognitionRef = useRef(null);
  const isManualListeningRef = useRef(false);
  const recognitionRestartTimeoutRef = useRef(null);
  const voiceFallbackTimeoutRef = useRef(null);
  const completionTimeoutRef = useRef(null);
  const scrollResetTimeoutRef = useRef(null);
  const { copy, colors } = THEME_CONFIG;

  useEffect(() => {
    return () => {
      if (completionTimeoutRef.current) {
        clearTimeout(completionTimeoutRef.current);
      }
      if (scrollResetTimeoutRef.current) {
        clearTimeout(scrollResetTimeoutRef.current);
      }
      if (pinRevealTimeoutRef.current) {
        clearTimeout(pinRevealTimeoutRef.current);
      }
      isManualListeningRef.current = false;
      if (recognitionRestartTimeoutRef.current) {
        clearTimeout(recognitionRestartTimeoutRef.current);
      }
      if (voiceFallbackTimeoutRef.current) {
        clearTimeout(voiceFallbackTimeoutRef.current);
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignorar errores al limpiar reconocimiento de voz
        }
      }
    };
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !window.matchMedia('(min-width: 1024px)').matches
    ) {
      return undefined;
    }

    let isCurrent = true;
    Promise.all([
      import('lottie-react'),
      import('../assets/onboarding-welcome.json'),
    ])
      .then(([lottieModule, animationModule]) => {
        if (isCurrent) {
          setWelcomeAnimation({
            Component: lottieModule.LottieSvg,
            data: animationModule.default,
          });
        }
      })
      .catch((error) => {
        console.error('No se pudo cargar la animación del onboarding.', error);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia('(pointer: coarse)').matches) {
      return;
    }

    if (step === 1) businessNameInputRef.current?.focus({ preventScroll: true });
    if (step === 2) ownerNameInputRef.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    rightPanelRef.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    setIsRightPanelScrolling(false);
    if (scrollResetTimeoutRef.current) {
      clearTimeout(scrollResetTimeoutRef.current);
    }
  }, [step]);

  const handleBack = () => {
    if (isAdvancing) return;
    setValidationAttempted(false);
    setSuccessMessage('');
    if (editingSingleStep !== null) {
      setEditingSingleStep(null);
      onCancelSingleEdit();
      return;
    }
    if (step === 1) {
      onBackToWelcome();
    } else {
      setStep((prev) => prev - 1);
    }
  };

  const fullPin = pinDigits.join('');
  const isPinComplete = pinDigits.every(Boolean);
  const isPinDigitEntryDisabled = isAdvancing || isPinComplete;
  const revealPinDigit = (index) => {
    setRevealedPinIndex(index);
    if (pinRevealTimeoutRef.current) {
      clearTimeout(pinRevealTimeoutRef.current);
    }
    pinRevealTimeoutRef.current = window.setTimeout(() => setRevealedPinIndex(null), 600);
  };
  const validationError = validationAttempted
    ? validateOnboardingStep(step, {
        businessName,
        ownerName,
        pin: fullPin,
        prompt: promptText,
      })
    : '';
  const successFeedback = isAdvancing ? (
    <p
      role="status"
      aria-live="polite"
      className="mt-2 flex items-center gap-2 font-ui text-xs font-semibold text-[#094909]"
    >
      <span>{successMessage}</span>
      <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
    </p>
  ) : null;

  const handleNext = (e) => {
    if (e) e.preventDefault();
    if (isAdvancing) return;
    const error = validateOnboardingStep(step, {
      businessName,
      ownerName,
      pin: fullPin,
      prompt: promptText,
    });
    if (error) {
      setValidationAttempted(true);
      return;
    }
    setValidationAttempted(false);

    const collectedData = {
      businessName: businessName.trim(),
      ownerName: ownerName.trim(),
      pin: fullPin,
      prompt: promptText.trim(),
    };

    if (editingSingleStep !== null) {
      setEditingSingleStep(null);
      onComplete(collectedData);
      return;
    }

    setSuccessMessage(copy.onboarding.successMessages[step - 1]);
    setIsAdvancing(true);

    completionTimeoutRef.current = window.setTimeout(() => {
      setIsAdvancing(false);
      setSuccessMessage('');
      if (step < TOTAL_STEPS) {
        setStep((prev) => prev + 1);
        return;
      }

      // TODO: CONECTAR BACKEND NODE.JS - POST /api/onboarding/register
      // Body esperado: { businessName, ownerName, pin, prompt }
      onComplete(collectedData);
    }, 2000);
  };

  const handlePinPaste = (index, e) => {
    const pastedDigits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4 - index);
    if (!pastedDigits) return;

    e.preventDefault();
    const updated = [...pinDigits];
    pastedDigits.split('').forEach((digit, offset) => {
      updated[index + offset] = digit;
    });
    setPinDigits(updated);
    revealPinDigit(index + pastedDigits.length - 1);
    pinInputRefs.current[Math.min(3, index + pastedDigits.length)]?.focus();
  };

  // Manejo de casillas individuales OTP/PIN con auto-avance
  const handlePinBoxChange = (index, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      const updated = [...pinDigits];
      updated[index] = '';
      setPinDigits(updated);
      setRevealedPinIndex(null);
      if (pinRevealTimeoutRef.current) clearTimeout(pinRevealTimeoutRef.current);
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
    revealPinDigit(index + chars.length - 1);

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
      setRevealedPinIndex(null);
      if (pinRevealTimeoutRef.current) clearTimeout(pinRevealTimeoutRef.current);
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
    revealPinDigit(firstEmpty);
  };

  const handleKeypadBackspace = () => {
    const lastFilled = [...pinDigits].reverse().findIndex((d) => d !== '');
    if (lastFilled === -1) return;
    const targetIndex = 3 - lastFilled;
    const updated = [...pinDigits];
    updated[targetIndex] = '';
    setPinDigits(updated);
    setRevealedPinIndex(null);
    if (pinRevealTimeoutRef.current) clearTimeout(pinRevealTimeoutRef.current);
  };

  const handlePinClear = () => {
    setPinDigits(['', '', '', '']);
    setRevealedPinIndex(null);
    if (pinRevealTimeoutRef.current) clearTimeout(pinRevealTimeoutRef.current);
  };

  // Dictado por voz (Web Speech API en español de México con respaldo demo fluido)
  const handleVoiceToggle = () => {
    if (isManualListeningRef.current) {
      isManualListeningRef.current = false;
      setIsListening(false);
      if (recognitionRestartTimeoutRef.current) {
        clearTimeout(recognitionRestartTimeoutRef.current);
      }
      if (voiceFallbackTimeoutRef.current) {
        clearTimeout(voiceFallbackTimeoutRef.current);
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignorar
        }
      }
      return;
    }

    setHasUsedMic(true);
    isManualListeningRef.current = true;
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
        };

        recognition.onerror = (event) => {
          if (!isManualListeningRef.current) return;
          if (event.error === 'no-speech' || event.error === 'aborted') return;

          isManualListeningRef.current = false;
          setIsListening(false);
          // Respaldo por si el entorno bloquea el micrófono
          setPromptText(copy.onboarding.quickPrompts[0]);
        };

        recognition.onend = () => {
          if (!isManualListeningRef.current) {
            setIsListening(false);
            return;
          }

          recognitionRestartTimeoutRef.current = setTimeout(() => {
            if (!isManualListeningRef.current) return;
            try {
              recognition.start();
              setIsListening(true);
            } catch {
              isManualListeningRef.current = false;
              setIsListening(false);
            }
          }, 250);
        };

        recognitionRef.current = recognition;
        setIsListening(true);
        recognition.start();
        return;
      } catch {
        isManualListeningRef.current = false;
        recognitionRef.current = null;
        // Si falla la inicialización nativa, usamos dictado simulado
      }
    }

    // Simulación limpia de dictado en navegadores sin Web Speech API
    isManualListeningRef.current = true;
    setIsListening(true);
    voiceFallbackTimeoutRef.current = setTimeout(() => {
      if (!isManualListeningRef.current) return;
      setPromptText('Vendo tacos, quiero cobrar rápido con CoDi y cuidar mis existencias');
    }, 1400);
  };

  const handleRightPanelScroll = () => {
    setIsRightPanelScrolling(true);
    if (scrollResetTimeoutRef.current) {
      clearTimeout(scrollResetTimeoutRef.current);
    }
    scrollResetTimeoutRef.current = window.setTimeout(() => {
      setIsRightPanelScrolling(false);
    }, 650);
  };

  const stepLabels = ['Tu negocio', 'Tu nombre', 'Tu PIN', 'Tu asistente'];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas text-[#2C221E] lg:min-h-0">
      <header className="relative z-10 flex w-full items-center px-5 pt-3 sm:px-8 lg:px-12">
        <BrandLogo variant="horizontal" className="!h-16 !w-44 sm:!h-[4.5rem] sm:!w-52" />
      </header>

      <main className="flex min-h-0 w-full flex-1 items-stretch">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 lg:h-full lg:min-h-0 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="hidden flex-col items-center justify-center border-b border-[#E5D0B4]/70 px-6 py-5 text-center sm:px-10 lg:flex lg:border-b-0 lg:border-r lg:px-12 lg:py-8">
            <div aria-hidden="true" className="mb-1 flex h-40 w-40 items-center justify-center sm:h-44 sm:w-44">
              {welcomeAnimation && (
                <welcomeAnimation.Component
                  src={welcomeAnimation.data}
                  autoplay
                  loop
                  className="h-full w-full"
                />
              )}
            </div>
            <p className="mb-3 font-ui text-[10px] font-bold tracking-[0.24em] text-[#094909] sm:text-xs">
              POCO A POCO, A TU MANERA
            </p>
            <h2 className="max-w-md font-editorial text-2xl font-semibold leading-tight text-[#2C221E] text-balance sm:text-3xl lg:text-4xl">
              Las grandes historias empiezan en pequeño.
            </h2>
            <p className="mt-3 max-w-sm font-ui text-xs leading-relaxed text-[#6A5B53] sm:text-sm sm:leading-6">
              Demos juntos el primer paso. Una pregunta a la vez, sin prisas ni complicaciones.
            </p>
            <div className="mt-5 flex h-4 w-4 rotate-45 items-center justify-center bg-[#163a96]" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-[#a6160b]" />
            </div>
          </section>

          <section
            ref={rightPanelRef}
            onScroll={handleRightPanelScroll}
            className={`onboarding-scroll-panel flex min-w-0 flex-col justify-center px-5 py-6 sm:px-10 sm:py-8 lg:min-h-0 lg:justify-start lg:overflow-y-auto lg:overscroll-contain lg:px-16 lg:py-8 ${
              isRightPanelScrolling ? 'is-scrolling' : ''
            }`}
          >
            <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col lg:my-auto lg:flex-none">
              <div className="mb-5">
                <div className="mb-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleBack}
                    disabled={isAdvancing}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg pr-3 font-ui text-sm font-bold text-[#163a96] hover:text-[#a6160b] disabled:cursor-wait disabled:opacity-60 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {editingSingleStep !== null ? 'Cancelar edición' : copy.onboarding.backButton}
                    </span>
                  </button>
                  <span className="font-ui text-xs font-semibold tabular-nums text-[#6A5B53] sm:text-sm">
                    Paso {step} de {TOTAL_STEPS}
                  </span>
                </div>

                <div
                  className="grid grid-cols-4 gap-2"
                  role="progressbar"
                  aria-label={`Progreso del registro: paso ${step} de ${TOTAL_STEPS}`}
                  aria-valuemin={1}
                  aria-valuemax={TOTAL_STEPS}
                  aria-valuenow={step}
                  aria-valuetext={`Paso ${step} de ${TOTAL_STEPS}`}
                >
                  {Array.from({ length: TOTAL_STEPS }, (_, index) => (
                    <span
                      key={index}
                      className={`h-1.5 rounded-full transition-colors duration-300 ${
                        index < step ? 'bg-[#163a96]' : 'bg-[#E5D0B4]'
                      } ${index === step - 1 ? 'animate-onboarding-progress' : ''}`}
                    />
                  ))}
                </div>
              </div>

              <form onSubmit={handleNext} noValidate className="flex flex-1 flex-col animate-onboarding-step" key={step}>
                <div className={`mb-5 ${step === 3 ? 'text-center' : ''}`}>
                  <p className="mb-3 font-ui text-[10px] font-bold uppercase tracking-[0.18em] text-[#a6160b]">
                    0{step} <span className="mx-1.5 text-[#a6160b]/50">—</span> {stepLabels[step - 1]}
                  </p>

                  {step === 1 && (
                    <div className="space-y-5">
                      <div>
                        <h1 className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] text-balance sm:text-4xl">
                          {copy.onboarding.steps.businessName.titleLead}{' '}
                          <em className="italic" style={{ color: colors.secondary }}>
                            {copy.onboarding.steps.businessName.titleAccent}
                          </em>
                        </h1>
                        <p className="mt-2 font-ui text-sm leading-relaxed text-[#6A5B53]">
                          {copy.onboarding.steps.businessName.helper}
                        </p>
                      </div>
                      <div>
                        <label htmlFor="business-name" className="mb-2 block font-ui text-sm font-bold text-[#2C221E]">
                          Nombre del negocio
                        </label>
                        <input
                          ref={businessNameInputRef}
                          id="business-name"
                          type="text"
                          disabled={isAdvancing}
                          maxLength={60}
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder={copy.onboarding.steps.businessName.placeholder}
                          aria-invalid={Boolean(validationError)}
                          aria-describedby={validationError ? 'business-name-error' : undefined}
                          className={`min-h-[56px] w-full rounded-xl border bg-[#fffaf4] px-4 py-3 font-ui text-base text-[#2C221E] placeholder:text-[#6A5B53]/60 focus:outline-none focus:ring-2 focus:ring-[#163a96]/15 ${
                            validationError ? 'border-[#a6160b]' : 'border-[#D8C5AE] focus:border-[#163a96]'
                          }`}
                        />
                        {validationError ? (
                          <p id="business-name-error" role="alert" className="mt-2 font-ui text-xs text-[#a6160b]">
                            {validationError}
                          </p>
                        ) : (
                          <p className="mt-2 font-ui text-xs text-[#6A5B53]">Puedes cambiarlo después. Lo importante es comenzar.</p>
                        )}
                        {successFeedback}
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="space-y-5">
                      <div>
                        <h1 className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] text-balance sm:text-4xl">
                          {copy.onboarding.steps.ownerName.titleLead}{' '}
                          <em className="italic" style={{ color: colors.secondary }}>
                            {copy.onboarding.steps.ownerName.titleAccent}
                          </em>
                        </h1>
                        <p className="mt-2 font-ui text-sm leading-relaxed text-[#6A5B53]">
                          {copy.onboarding.steps.ownerName.helper}
                        </p>
                      </div>
                      <div>
                        <label htmlFor="owner-name" className="mb-2 block font-ui text-sm font-bold text-[#2C221E]">
                          Tu nombre de pila
                        </label>
                        <input
                          ref={ownerNameInputRef}
                          id="owner-name"
                          type="text"
                          disabled={isAdvancing}
                          maxLength={40}
                          value={ownerName}
                          onChange={(e) => setOwnerName(e.target.value)}
                          placeholder={copy.onboarding.steps.ownerName.placeholder}
                          aria-invalid={Boolean(validationError)}
                          aria-describedby={validationError ? 'owner-name-error' : undefined}
                          className={`min-h-[56px] w-full rounded-xl border bg-[#fffaf4] px-4 py-3 font-ui text-base text-[#2C221E] placeholder:text-[#6A5B53]/60 focus:outline-none focus:ring-2 focus:ring-[#163a96]/15 ${
                            validationError ? 'border-[#a6160b]' : 'border-[#D8C5AE] focus:border-[#163a96]'
                          }`}
                        />
                        {validationError ? (
                          <p id="owner-name-error" role="alert" className="mt-2 font-ui text-xs text-[#a6160b]">
                            {validationError}
                          </p>
                        ) : (
                          <p className="mt-2 font-ui text-xs text-[#6A5B53]">Solo tu nombre, así nos hablamos de tú.</p>
                        )}
                        {successFeedback}
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="mx-auto w-full max-w-[440px] space-y-4">
                      <div>
                        <h1 className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] text-balance sm:text-4xl">
                          {copy.onboarding.steps.pinSetup.titleLead}{' '}
                          <em className="italic" style={{ color: colors.secondary }}>
                            {copy.onboarding.steps.pinSetup.titleAccent}
                          </em>
                        </h1>
                        <p className="mt-2 font-ui text-sm text-[#6A5B53]">{copy.onboarding.steps.pinSetup.helper}</p>
                      </div>

                      <div>
                        <p className="mb-2 font-ui text-sm font-bold text-[#2C221E]">
                          {copy.onboarding.steps.pinSetup.subtitle}
                        </p>
                        <div className="mx-auto grid max-w-[360px] grid-cols-4 gap-2.5">
                          {pinDigits.map((digit, index) => (
                            <input
                              key={index}
                              disabled={isAdvancing}
                              ref={(el) => {
                                pinInputRefs.current[index] = el;
                              }}
                              type={revealedPinIndex === index ? 'text' : 'password'}
                              inputMode="numeric"
                              autoComplete={index === 0 ? 'one-time-code' : 'off'}
                              pattern="[0-9]*"
                              maxLength={1}
                              aria-label={`Dígito ${index + 1} del PIN`}
                              value={digit}
                              onChange={(e) => handlePinBoxChange(index, e.target.value)}
                              onKeyDown={(e) => handlePinKeyDown(index, e)}
                              onPaste={(e) => handlePinPaste(index, e)}
                              aria-invalid={Boolean(validationError)}
                              aria-describedby={validationError ? 'pin-error' : undefined}
                              className={`h-14 w-full rounded-xl border text-center font-ui text-2xl font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#163a96]/15 ${
                                validationError
                                  ? 'border-[#a6160b] bg-[#fffaf4] text-[#2C221E]'
                                  : digit
                                  ? 'border-[#163a96] bg-[#fffaf4] text-[#163a96]'
                                  : 'border-[#D8C5AE] bg-[#fffaf4] text-[#2C221E] focus:border-[#163a96]'
                              }`}
                            />
                          ))}
                        </div>
                        {validationError ? (
                          <p id="pin-error" role="alert" className="mt-2 font-ui text-xs text-[#a6160b]">
                            {validationError}
                          </p>
                        ) : (
                          <p className="mt-2 font-ui text-xs text-[#6A5B53]">Este PIN de prueba solo se guarda en esta sesión.</p>
                        )}
                        {successFeedback}
                      </div>

                      <div className="mx-auto grid w-full max-w-[440px] grid-cols-3 gap-2">
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'].map((k) => {
                          if (k === 'clear') {
                            return (
                              <button
                                key="clear"
                                type="button"
                                disabled={isAdvancing}
                                onClick={handlePinClear}
                                className="min-h-[44px] rounded-xl border border-[#E5D0B4] bg-[#fffaf4] font-ui text-xs font-bold text-[#6A5B53] hover:border-[#163a96] active:scale-[0.97] cursor-pointer"
                              >
                                Borrar todo
                              </button>
                            );
                          }
                          if (k === 'back') {
                            return (
                              <button
                                key="back"
                                type="button"
                                disabled={isAdvancing}
                                onClick={handleKeypadBackspace}
                                aria-label="Borrar dígito"
                                className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#E5D0B4] bg-[#fffaf4] text-[#163a96] hover:border-[#163a96] active:scale-[0.97] cursor-pointer"
                              >
                                <Delete className="h-4 w-4" aria-hidden="true" />
                              </button>
                            );
                          }
                          return (
                            <button
                              key={k}
                              type="button"
                              disabled={isPinDigitEntryDisabled}
                              onClick={() => handleKeypadDigit(k)}
                              className="min-h-[44px] rounded-xl border border-[#E5D0B4] bg-[#fffaf4] font-ui text-lg font-bold tabular-nums text-[#163a96] hover:border-[#163a96] active:scale-[0.97] cursor-pointer disabled:cursor-not-allowed disabled:border-[#E5D0B4] disabled:bg-[#E5D0B4]/60 disabled:text-[#8A786D] disabled:opacity-100 disabled:hover:border-[#E5D0B4]"
                            >
                              {k}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {step === 4 && (
                    <div className="space-y-4">
                      <div>
                        <h1 className="font-editorial text-3xl font-semibold leading-tight text-[#2C221E] text-balance sm:text-4xl">
                          {copy.onboarding.steps.aiDiscovery.titleLead}{' '}
                          <em className="italic" style={{ color: colors.secondary }}>
                            {copy.onboarding.steps.aiDiscovery.titleAccent}
                          </em>
                        </h1>
                        <p className="mt-2 font-ui text-sm text-[#6A5B53]">
                          Escribe tu respuesta o habla con el micrófono. Puedes cambiarlo después
                        </p>
                      </div>

                      <div>
                        <label htmlFor="business-prompt" className="mb-2 block font-ui text-sm font-bold text-[#2C221E]">
                          Tu respuesta
                        </label>
                        <div
                          className={`relative overflow-hidden rounded-xl border bg-[#fffaf4] focus-within:ring-2 focus-within:ring-[#163a96]/15 ${
                            validationError
                              ? 'border-[#a6160b]'
                              : 'border-[#D8C5AE] focus-within:border-[#163a96]'
                          }`}
                        >
                          <textarea
                            id="business-prompt"
                            rows={3}
                            disabled={isAdvancing}
                            maxLength={500}
                            value={promptText}
                            onChange={(e) => setPromptText(e.target.value)}
                            placeholder={copy.onboarding.steps.aiDiscovery.placeholder}
                            aria-invalid={Boolean(validationError)}
                            aria-describedby={validationError ? 'business-prompt-error' : undefined}
                            className="min-h-32 w-full resize-y border-0 bg-transparent px-3.5 pb-16 pt-3.5 font-ui text-sm text-[#2C221E] placeholder:text-[#6A5B53]/60 focus:outline-none focus:ring-0"
                          />
                          <span
                            aria-live="polite"
                            className="pointer-events-none absolute bottom-5 left-3.5 right-16 truncate font-ui text-xs text-[#6A5B53]"
                          >
                            {isListening
                              ? 'Escuchando...'
                              : '¡Puedes dictar tu respuesta también!'}
                          </span>
                          <span className="absolute bottom-3 right-3 h-10 w-10">
                            {(!hasUsedMic || isListening) && (
                              <span
                                aria-hidden="true"
                                className={`absolute inset-0 rounded-full animate-ping ${
                                  isListening ? 'bg-[#A8241C]/30' : 'bg-[#1B3687]/25'
                                }`}
                                style={{ animationDuration: isListening ? '1s' : '2.4s' }}
                              />
                            )}
                            <button
                              type="button"
                              disabled={isAdvancing}
                              onClick={handleVoiceToggle}
                              aria-label={
                                isListening
                                  ? 'Detener dictado'
                                  : copy.onboarding.steps.aiDiscovery.micIdleLabel
                              }
                              className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                                isListening ? 'bg-[#A8241C]' : 'bg-[#1B3687] hover:bg-[#163a96]'
                              }`}
                            >
                              {isListening ? (
                                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                              ) : (
                                <Mic className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </span>
                        </div>
                        {isListening && (
                          <p role="status" className="mt-1.5 font-ui text-xs font-semibold text-[#A8241C]">
                            Escuchando... toca el micrófono de nuevo para terminar
                          </p>
                        )}
                        {validationError ? (
                          <p id="business-prompt-error" role="alert" className="mt-1.5 font-ui text-xs text-[#a6160b]">
                            {validationError}
                          </p>
                        ) : !isListening ? (
                          <p className="mt-1.5 font-ui text-[11px] leading-relaxed text-[#6A5B53]">
                            El dictado usa el servicio de voz del navegador. Puedes editar el texto antes de continuar.
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <p className="mb-2 font-ui text-xs font-bold text-[#2C221E]">
                          {copy.onboarding.steps.aiDiscovery.micHint}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {copy.onboarding.quickPrompts.map((quickPrompt) => {
                            const isSelected = promptText.trim() === quickPrompt;
                            return (
                              <button
                                key={quickPrompt}
                                type="button"
                                disabled={isAdvancing}
                                onClick={() => setPromptText(quickPrompt)}
                                className={`min-h-[38px] rounded-lg border px-3 py-2 text-left font-ui text-xs transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'border-[#163a96] bg-[#163a96] text-white'
                                    : 'border-[#E5D0B4] bg-transparent text-[#163a96] hover:border-[#163a96]'
                                }`}
                              >
                                {quickPrompt}
                              </button>
                            );
                          })}
                        </div>
                        {successFeedback}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isAdvancing}
                  aria-busy={isAdvancing}
                  className={`mt-5 flex min-h-[50px] w-full max-w-[260px] self-center items-center justify-center rounded-xl px-5 py-3 font-ui text-sm font-bold text-white transition-all cursor-pointer active:scale-[0.99] ${
                    isAdvancing ? 'cursor-wait opacity-80' : ''
                  }`}
                  style={{ backgroundColor: colors.primary }}
                >
                  <span>
                    {editingSingleStep !== null
                      ? 'Guardar y volver'
                      : step === TOTAL_STEPS
                        ? copy.onboarding.steps.aiDiscovery.analyzeCta
                        : copy.onboarding.continueButton}
                  </span>
                  {editingSingleStep === null && (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <p className="mt-3 text-center font-ui text-xs text-[#6A5B53]">
                  No necesitas tenerlo todo resuelto para empezar.
                </p>
              </form>
            </div>
          </section>
        </div>
      </main>

    </div>
  );
}
