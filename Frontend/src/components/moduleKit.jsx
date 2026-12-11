/**
 * ============================================================================
 * moduleKit — piezas compartidas por las tarjetas de Clientes, Gastos y Corte
 * ============================================================================
 * Qué hace: mismas clases y proporciones que las tarjetas del mostrador (crema, borde #E5D0B4,
 * tipografía editorial/ui), para que los módulos nuevos se vean idénticos a los originales.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { installLiveModule } from '../services/codiService';

/** Evita que arrastrar la tarjeta (dnd-kit) se robe los toques de botones y campos. */
export const noDrag = {
  onPointerDown: (event) => event.stopPropagation(),
  onTouchStart: (event) => event.stopPropagation(),
};

export const inputClass =
  'min-h-[44px] w-full rounded-xl border border-[#E5D0B4] bg-[#fff8ee]/40 px-3.5 font-ui text-sm text-[#2C221E] focus:border-[#163a96] focus:outline-none';

export const formatMxn = (amount) =>
  Number(amount || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const todayIso = () => new Date().toLocaleDateString('en-CA');

export function WidgetCard({ icon: Icon, accent, title, subtitle, action, children, tour }) {
  return (
    <article
      data-tour={tour}
      className="flex flex-col rounded-3xl border border-[#E5D0B4] bg-[#FFFDF9] p-5 shadow-xs sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: `${accent}1A`, color: accent }}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">{title}</h2>
            <p className="font-ui text-xs text-[#6A5B53]">{subtitle}</p>
          </div>
        </div>
        {action}
      </div>
      {children}
    </article>
  );
}

export function SmallButton({ children, tone = 'primary', className = '', ...props }) {
  const tones = {
    primary: 'border-[#163a96] text-[#163a96] hover:bg-[#163a96]/5',
    danger: 'border-transparent text-[#a6160b] hover:bg-[#a6160b]/10',
    green: 'border-[#094909]/40 text-[#094909] hover:bg-[#094909]/5',
  };
  return (
    <button
      type="button"
      {...noDrag}
      {...props}
      className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border bg-[#fffdf9] px-3.5 py-2 font-ui text-xs font-bold disabled:opacity-40 sm:text-sm ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function ErrorLine({ message }) {
  if (!message) return null;
  return (
    <p role="alert" className="mb-3 rounded-xl border border-[#A8241C]/20 bg-[#FAF2E6] px-3 py-2 font-ui text-xs text-[#A8241C]">
      {message}
    </p>
  );
}

export function EmptyLine({ children }) {
  return <p className="py-3 font-ui text-sm text-[#8A786D]">{children}</p>;
}

/**
 * Resuelve el negocio activo y deja correr una llamada al servidor. Si el módulo todavía no está
 * instalado en el servidor (lo activaron desde "Mis módulos"), lo instala una vez y reintenta.
 */
export function useModuleApi({ getWorkspaceId, backendKey }) {
  const getRef = useRef(getWorkspaceId);
  getRef.current = getWorkspaceId;

  return useCallback(
    async (call) => {
      const workspaceId = (await getRef.current?.()) ?? null;
      try {
        return await call(workspaceId);
      } catch (error) {
        if (error?.status === 403 && error?.code === 'widget_not_active' && workspaceId) {
          await installLiveModule(workspaceId, backendKey);
          return call(workspaceId);
        }
        throw error;
      }
    },
    [backendKey]
  );
}

/** Carga datos al montar y cada vez que cambia `version` (por ejemplo, tras cobrar). */
export function useLoader(load, version) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async () => {
    try {
      const data = await loadRef.current();
      setState({ data, error: '', loading: false });
    } catch (error) {
      console.error('No se pudo cargar el módulo.', error);
      setState((previous) => ({ ...previous, error: error?.message || 'No se pudo cargar.', loading: false }));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, version]);

  return { ...state, reload };
}
