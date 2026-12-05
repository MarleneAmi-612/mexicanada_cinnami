/**
 * ============================================================================
 * COMPONENTE: WelcomeScreen (Pantalla 1 — Bienvenida y Acceso Rápido)
 * ============================================================================
 * Presenta la identidad de MEXICANADA a pantalla completa y ofrece los accesos
 * al registro guiado y al desbloqueo rápido con PIN.
 */

import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { THEME_CONFIG } from '../config/themeConfig';
import { CenefaTrim, StorefrontGreeting } from './ArtisanalDecorations';
import BrandLogo from './BrandLogo';

export default function WelcomeScreen({ onCreateSpace, onEnterBusiness }) {
  const { copy, colors } = THEME_CONFIG;

 

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-canvas text-[#2C221E]">
      <CenefaTrim position="top" />

      <header className="relative z-10 flex w-full items-center justify-between gap-2 px-4 pt-5 sm:px-10 lg:px-14">
        <BrandLogo
          variant="horizontal"
          className="!h-12 !w-32 sm:!h-[4.5rem] sm:!w-[14.5rem] lg:!h-20 lg:!w-60"
        />
        <a
          href="https://github.com/MarleneAmi-612/mexicanada_cinnami"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[36px] shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-2.5 py-2 font-ui text-[10px] font-semibold tracking-wide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163a96] sm:px-4 sm:text-xs"
          style={{ borderColor: colors.primary, color: colors.primary }}
        >
          Ver código en Github
          <ArrowUpRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </header>

      <main className="relative z-10 flex w-full flex-1 items-stretch">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 content-center lg:grid-cols-2 lg:content-stretch">
          <section className="contents lg:flex lg:flex-col lg:items-center lg:justify-center lg:border-r lg:border-[#2C221E]/15 lg:px-12 lg:py-10">
            <StorefrontGreeting className="mx-auto w-[min(55vw,180px)] sm:w-[min(34vw,200px)] lg:mb-5 lg:w-[min(28vw,260px)]" />
            <div className="hidden flex-col items-center text-center lg:flex">
              <div className="mb-3 flex w-full max-w-lg items-center justify-center gap-3 text-[10px] font-bold uppercase tracking-[0.2em] text-[#6A5B53] sm:text-xs">
                <span className="h-px w-8 bg-[#163a96]/25" />
                <span>{copy.welcome.eyebrow}</span>
                <span className="h-px w-8 bg-[#163a96]/25" />
              </div>

              <h1 className="max-w-xl font-editorial text-3xl font-medium leading-tight text-[#2C221E] text-balance sm:text-4xl lg:text-5xl">
                {copy.welcome.headlineLead}{' '}
                <em className="font-semibold italic" style={{ color: colors.secondary }}>
                  {copy.welcome.headlineAccent}
                </em>
              </h1>

              <p className="mt-4 max-w-md font-ui text-sm leading-relaxed text-[#6A5B53] sm:text-base">
                {copy.welcome.subtitle}
              </p>
            </div>
          </section>

          <section className="-mt-1 flex flex-col items-center justify-center px-6 pb-5 pt-1 text-center sm:px-10 sm:pb-8 lg:mt-0 lg:justify-center lg:px-14 lg:py-12">
            <p className="mb-3 font-ui text-[15px] font-bold tracking-[0.24em] text-[#094909]">
              QUÉ BUENO VERTE
            </p>
            <h2 className="mb-8 font-editorial text-3xl font-medium leading-tight text-[#2C221E] sm:text-4xl lg:mb-10 lg:text-5xl">
              Crea tu <em className="font-semibold italic" style={{ color: colors.secondary }}>espacio.</em>
            </h2>

            <div className="flex w-full max-w-md flex-col gap-3">
              <button
                type="button"
                onClick={onCreateSpace}
                className="flex min-h-[56px] w-full items-center justify-center gap-3 rounded-xl px-6 py-4 font-ui text-base font-bold text-white shadow-sm transition-transform hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163a96] sm:text-lg"
                style={{ backgroundColor: colors.primary }}
              >
                <span>{copy.welcome.createCta}</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>

              <span className="py-1 font-ui text-sm font-semibold tracking-[0.16em] text-[#6A5B53]">
                O
              </span>

              <button
                type="button"
                onClick={onEnterBusiness}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl px-6 py-2 font-ui text-base font-bold underline underline-offset-4 transition-colors hover:bg-[#a6160b]/5 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a6160b] sm:text-lg"
                style={{ color: colors.secondary }}
              >
                <span>{copy.welcome.loginCta}</span>
              </button>

              <p className="mt-4 max-w-md font-ui text-sm leading-relaxed text-[#6A5B53] sm:text-base">
              {copy.welcome.description}
            </p>
            </div>
          </section>
        </div>
      </main>

      <footer className="relative z-10 flex w-full flex-col items-center px-4 pb-4 pt-1 text-center">
        <p className="font-ui text-[9px] font-semibold tracking-[0.2em] text-[#6A5B53] sm:text-[10px]">
          • TECNOLOGÍA A LA MEDIDA • HACKATÓN MÉXICO 2026 •
        </p>
        <nav aria-label="Enlaces legales" className="mt-2 flex items-center gap-5 font-ui text-[10px] text-[#6A5B53]/80">
          <a className="underline-offset-4 hover:underline" href="#terminos">Términos de uso</a>
          <a className="underline-offset-4 hover:underline" href="#privacidad">Privacidad</a>
        </nav>
      </footer>

      <CenefaTrim position="bottom" />
    </div>
  );
}
