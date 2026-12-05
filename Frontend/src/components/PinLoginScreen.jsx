/**
 * ============================================================================
 * COMPONENTE: PinLoginScreen (Pantalla 1B — Desbloqueo Rápido por PIN)
 * ============================================================================
 * Qué hace:
 * Permite entrar rápidamente a un negocio existente mediante un teclado numérico
 * táctil grande de 4 dígitos. Incluye el botón discreto "Usar PIN demo: 1234"
 * para agilizar demostraciones en vivo.
 *
 * Qué es personalizable:
 * Textos en THEME_CONFIG.copy.pinLogin y PIN demo en THEME_CONFIG.brand.demoPin.
 */

import { ArrowLeft, Delete } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { THEME_CONFIG } from '../config/themeConfig';
import { CenefaTrim } from './ArtisanalDecorations';
import BrandLogo from './BrandLogo';

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];

export default function PinLoginScreen({ expectedPin, onSuccess, onBack }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [revealedDigitIndex, setRevealedDigitIndex] = useState(null);
  const revealTimeoutRef = useRef(null);
  const { copy, colors, brand } = THEME_CONFIG;

  useEffect(() => () => clearTimeout(revealTimeoutRef.current), []);

  const verifyPinValue = (candidatePin) => {
    // TODO: CONECTAR BACKEND NODE.JS - POST /api/auth/verify-pin
    // Body esperado: { pin: string, businessId?: string }
    // Response esperada: { valid: boolean, token?: string, businessProfile?: object }
    if (candidatePin === brand.demoPin || (expectedPin && candidatePin === expectedPin)) {
      setError('');
      onSuccess();
      return;
    }
    setError(copy.pinLogin.errorMessage);
    setPin('');
    setRevealedDigitIndex(null);
  };

  const handleDigitPress = (digit) => {
    if (pin.length >= 4) return;
    const digitIndex = pin.length;
    const nextPin = `${pin}${digit}`;
    setPin(nextPin);
    setError('');
    setRevealedDigitIndex(digitIndex);
    clearTimeout(revealTimeoutRef.current);
    revealTimeoutRef.current = setTimeout(() => setRevealedDigitIndex(null), 600);

    if (nextPin.length === 4) {
      setTimeout(() => verifyPinValue(nextPin), 160);
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setRevealedDigitIndex(null);
    clearTimeout(revealTimeoutRef.current);
    setError('');
  };

  const handleClear = () => {
    setPin('');
    setRevealedDigitIndex(null);
    clearTimeout(revealTimeoutRef.current);
    setError('');
  };

  const handleDemoFill = () => {
    setError('');
    setPin(brand.demoPin);
    setRevealedDigitIndex(null);
    clearTimeout(revealTimeoutRef.current);
    setTimeout(() => verifyPinValue(brand.demoPin), 200);
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-canvas text-[#2C221E]">
      <CenefaTrim position="top" />

      <header className="relative z-10 flex w-full items-center justify-between px-6 pt-5 sm:px-10 lg:px-14">
        <BrandLogo variant="horizontal" />
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 font-ui text-sm font-bold text-[#6A5B53] hover:text-[#2C221E] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{copy.pinLogin.backButton}</span>
        </button>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-5 py-6">
        <div className="w-full max-w-md animate-gentle-pop">
          <div className="mb-6 text-center">
            <p className="mb-3 font-ui text-[11px] font-bold tracking-[0.24em] text-[#094909]">
              QUÉ BUENO VERTE
            </p>
            <h1 className="font-editorial text-3xl font-semibold text-[#2C221E] text-balance sm:text-4xl">
              {copy.pinLogin.titleLead}{' '}
              <em className="italic" style={{ color: colors.secondary }}>
                {copy.pinLogin.titleAccent}
              </em>
            </h1>
            <p className="font-ui text-sm text-[#6A5B53] mt-1.5">{copy.pinLogin.subtitle}</p>
          </div>

          {/* 4 casillas de PIN */}
          <div
            className="mx-auto mb-5 grid max-w-[260px] grid-cols-4 gap-3"
            role="group"
            aria-label={`PIN de 4 dígitos, ${pin.length} ingresados`}
          >
            {[0, 1, 2, 3].map((index) => {
              const digit = pin[index] || '';
              const isRevealed = index === revealedDigitIndex;
              const isActive = pin.length === index;
              return (
                <div
                  key={index}
                  aria-hidden="true"
                  className={`h-14 rounded-2xl border-2 flex items-center justify-center font-ui text-2xl font-bold tabular-nums transition-colors ${
                    digit
                      ? 'bg-[#fffdf9] border-[#163a96] text-[#163a96]'
                      : isActive
                        ? 'bg-[#fffdf9] border-[#a6160b] text-[#2C221E]'
                        : 'bg-[#ffeed7]/50 border-[#E5D0B4] text-[#6A5B53]'
                  }`}
                >
                  {digit ? (isRevealed ? digit : '•') : ''}
                </div>
              );
            })}
          </div>

          {error && (
            <p
              role="alert"
              className="text-center font-ui text-sm font-bold mb-4 px-3 py-2 rounded-xl bg-[#a6160b]/10"
              style={{ color: colors.secondary }}
            >
              {error}
            </p>
          )}

          {/* Teclado numérico táctil grande */}
          <div className="mx-auto grid max-w-[300px] grid-cols-3 gap-2.5">
            {KEYPAD_KEYS.map((keyItem) => {
              if (keyItem === 'clear') {
                return (
                  <button
                    key="clear"
                    type="button"
                    onClick={handleClear}
                    className="min-h-[56px] rounded-2xl bg-[#ffeed7]/70 border border-[#E5D0B4] font-ui text-sm font-bold text-[#6A5B53] hover:bg-[#ffeed7] active:scale-[0.96] transition-transform cursor-pointer"
                  >
                    Borrar
                  </button>
                );
              }
              if (keyItem === 'back') {
                return (
                  <button
                    key="back"
                    type="button"
                    onClick={handleBackspace}
                    aria-label="Borrar último dígito"
                    className="min-h-[56px] rounded-2xl bg-[#ffeed7]/70 border border-[#E5D0B4] flex items-center justify-center text-[#2C221E] hover:bg-[#ffeed7] active:scale-[0.96] transition-transform cursor-pointer"
                  >
                    <Delete className="w-5 h-5" aria-hidden="true" />
                  </button>
                );
              }
              return (
                <button
                  key={keyItem}
                  type="button"
                  onClick={() => handleDigitPress(keyItem)}
                  className="min-h-[56px] rounded-2xl bg-[#fffdf9] border border-[#E5D0B4] font-ui text-2xl font-bold tabular-nums text-[#2C221E] shadow-xs hover:border-[#163a96] active:scale-[0.96] transition-transform cursor-pointer"
                >
                  {keyItem}
                </button>
              );
            })}
          </div>

          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={handleDemoFill}
              className="min-h-[44px] px-4 py-2 font-ui text-sm underline underline-offset-4 text-[#6A5B53] hover:text-[#163a96] transition-colors cursor-pointer"
            >
              {copy.pinLogin.demoButton}
            </button>
          </div>
        </div>
      </main>

      <footer className="relative z-10 flex w-full flex-col items-center px-4 pb-4 pt-1 text-center">
        <p className="font-ui text-[9px] font-semibold tracking-[0.2em] text-[#6A5B53] sm:text-[10px]">
          • TECNOLOGÍA A LA MEDIDA • HACKATÓN MÉXICO 2026 •
        </p>
      </footer>

      <CenefaTrim position="bottom" />
    </div>
  );
}
