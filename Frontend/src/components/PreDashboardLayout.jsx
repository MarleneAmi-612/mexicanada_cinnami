import { CenefaTrim } from './ArtisanalDecorations';

export default function PreDashboardLayout({
  children,
  lockDesktopHeight = false,
  immersive = false,
  hideFooterOnDesktop = false,
}) {
  return (
    <div
      className={
        immersive
          ? 'min-h-screen bg-[#2C221E]/45'
          : `flex min-h-screen flex-col bg-canvas text-[#2C221E] ${
              lockDesktopHeight ? 'lg:h-screen lg:min-h-0 lg:overflow-hidden' : ''
            }`
      }
    >
      {!immersive && <CenefaTrim position="top" />}

      <div
        className={
          immersive
            ? ''
            : `flex flex-1 flex-col ${lockDesktopHeight ? 'lg:min-h-0' : ''}`
        }
      >
        {children}
      </div>

      {!immersive && (
        <footer
          className={`flex w-full flex-col items-center px-4 pb-3 pt-2 text-center ${
            hideFooterOnDesktop ? 'lg:hidden' : ''
          }`}
        >
          <p className="font-ui text-[9px] font-semibold tracking-[0.2em] text-[#6A5B53] sm:text-[10px]">
            • TECNOLOGÍA A LA MEDIDA • HACKATÓN MÉXICO 2026 •
          </p>
          <p className="mt-1 font-ui text-[10px] text-[#6A5B53]/80">
            Demo · Tus datos solo viven en esta sesión.
          </p>
          <nav
            aria-label="Enlaces legales"
            className="mt-1 flex items-center gap-5 font-ui text-[10px] text-[#6A5B53]/80"
          >
            <a className="underline-offset-4 hover:underline" href="#terminos">
              Términos de uso
            </a>
            <a className="underline-offset-4 hover:underline" href="#privacidad">
              Privacidad
            </a>
          </nav>
        </footer>
      )}

      {!immersive && <CenefaTrim position="bottom" />}
    </div>
  );
}
