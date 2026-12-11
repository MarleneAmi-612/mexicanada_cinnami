import {
  Camera,
  Eye,
  EyeOff,
  LayoutDashboard,
  ReceiptText,
  SlidersHorizontal,
  Store,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ORDERED_BACKEND_KEYS, WIDGET_KEYS_MAP } from '../services/apiContract';
import BrandLogo from './BrandLogo';
import { useGlobalModal } from './GlobalModalProvider';

const NAV_ITEMS = [
  { id: 'counter', label: 'Mi Mostrador', icon: LayoutDashboard, tourId: 'tour-menu-counter' },
  { id: 'modules', label: 'Mis Módulos', icon: SlidersHorizontal, tourId: 'tour-menu-modules' },
  { id: 'sales', label: 'Ventas y cobros', icon: ReceiptText, tourId: 'tour-menu-sales' },
  { id: 'business', label: 'Mi Negocio y PIN', icon: Store, tourId: 'tour-menu-business' },
];

const PERIODS = [
  { id: 'today', label: 'Hoy' },
  { id: 'week', label: 'Esta semana' },
  { id: 'month', label: 'Este mes' },
];

const moneyFormatter = new Intl.NumberFormat('es-MX', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMxn(amount) {
  return moneyFormatter.format(Number(amount || 0));
}

function getTransactionDate(transaction) {
  const date = transaction.createdAt ? new Date(transaction.createdAt) : new Date();
  return Number.isNaN(date.getTime()) ? null : date;
}

function isInPeriod(transaction, period, now = new Date()) {
  const date = getTransactionDate(transaction);
  if (!date) return false;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'today') return date >= startOfToday;
  if (period === 'month') {
    return date >= new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const startOfWeek = new Date(startOfToday);
  const daysSinceMonday = (startOfToday.getDay() + 6) % 7;
  startOfWeek.setDate(startOfToday.getDate() - daysSinceMonday);
  return date >= startOfWeek;
}

function SidebarLink({ item, active, onClick }) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      data-tour={item.tourId}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-ui text-sm font-semibold transition-colors ${
        active
          ? 'bg-[#1B3687] text-white shadow-sm'
          : 'text-[#2C221E]/75 hover:bg-[#1B3687]/10 hover:text-[#1B3687]'
      }`}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span>{item.label}</span>
    </button>
  );
}

export function DashboardSidebar({
  isOpen,
  isTourMenuStep = false,
  activeView,
  onNavigate,
  onClose,
}) {
  return (
    <>
      {isOpen && (
        <button
          type="button"
          aria-label="Cerrar menú de navegación"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
        />
      )}
      <aside
        data-tour="tour-menu-panel"
        aria-label="Navegación principal"
        className={`fixed inset-y-0 left-0 z-50 w-64 overflow-hidden border-r border-[#2C221E]/10 bg-[#FAF2E6] ${
          isTourMenuStep ? 'transition-none' : 'transition-all duration-300'
        } lg:sticky lg:top-0 lg:h-screen lg:z-auto lg:shrink-0 ${
          isOpen ? 'translate-x-0 lg:w-64' : '-translate-x-full lg:w-0 lg:translate-x-0'
        }`}
      >
        <div className="flex h-full w-64 flex-col p-4">
          <div className="mb-6 flex flex-col items-center">
            <BrandLogo variant="vertical" className="!h-28 !w-44" />
            <p className="mt-1 font-ui text-[11px] font-bold uppercase tracking-[0.2em] text-[#8A786D]">
              Tu espacio
            </p>
          </div>
          <nav className="space-y-1.5" aria-label="Secciones del mostrador">
            {NAV_ITEMS.map((item) => (
              <SidebarLink
                key={item.id}
                item={item}
                active={activeView === item.id}
                onClick={() => onNavigate(item.id)}
              />
            ))}
          </nav>
        </div>
      </aside>
    </>
  );
}

export function ModuleSettingsView({ activeWidgetIds, onToggleWidget }) {
  const [error, setError] = useState('');
  const { confirm } = useGlobalModal();
  const widgets = ORDERED_BACKEND_KEYS.map((key) => WIDGET_KEYS_MAP[key]);

  const handleToggle = async (widget) => {
    setError('');
    const enabled = activeWidgetIds.includes(widget.uiId);

    try {
      const confirmed = await confirm({
        title: enabled ? `¿Desactivar ${widget.title}?` : `¿Activar ${widget.title}?`,
        message: enabled
          ? `El módulo se ocultará de Mi Mostrador, pero la información y el historial que ya tienes no se eliminarán. Al volver a activarlo, podrás consultarlos de nuevo.`
          : `Al activarlo, encontrarás ${widget.title} en Mi Mostrador, listo para usar. Puedes desactivarlo cuando quieras.`,
        confirmLabel: enabled ? 'Desactivar módulo' : 'Activar módulo',
        cancelLabel: 'Cancelar',
        tone: enabled ? 'danger' : 'primary',
        icon: enabled ? 'warning' : 'success',
      });
      if (!confirmed) return;

      if (onToggleWidget(widget.uiId) === false) {
        setError('No se pudo guardar el cambio. Intenta de nuevo.');
      }
    } catch (toggleError) {
      console.error('No se pudo cambiar el estado del módulo.', toggleError);
      setError('No se pudo guardar el cambio. Intenta de nuevo.');
    }
  };

  return (
    <section className="mx-auto max-w-4xl" aria-labelledby="modules-title">
      <div className="mb-6">
        <p className="font-ui text-xs font-bold uppercase tracking-[0.2em] text-[#1E6B38]">
          Personaliza tu mostrador
        </p>
        <h1 id="modules-title" className="mt-1 font-editorial text-3xl font-semibold text-[#2C221E]">
          Mis Módulos
        </h1>
      </div>
      {error && <p role="alert" className="mb-4 font-ui text-sm text-[#A8241C]">{error}</p>}
      <div className="divide-y divide-[#2C221E]/10 rounded-3xl border border-[#2C221E]/10 bg-[#FFFDF9] px-5 shadow-sm sm:px-7">
        {widgets.map((widget) => {
          const enabled = activeWidgetIds.includes(widget.uiId);
          return (
            <div key={widget.uiId} className="flex items-center gap-4 py-5">
              <div className="min-w-0 flex-1">
                <h2 className="font-editorial text-lg font-semibold text-[#2C221E]">
                  {widget.title}
                </h2>
                <p className="mt-1 font-ui text-sm leading-relaxed text-[#6A5B53]">
                  {widget.subtitle}
                </p>
              </div>
              <label className="relative block h-8 w-14 shrink-0 cursor-pointer rounded-full">
                <input
                  type="checkbox"
                  role="switch"
                  checked={enabled}
                  aria-label={widget.title}
                  onChange={() => void handleToggle(widget)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[#8A786D]/45 transition-colors peer-checked:bg-[#1B3687] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#1B3687]"
                />
                <span
                  aria-hidden="true"
                  className="absolute left-1 top-1 h-6 w-6 rounded-full bg-[#A8241C] shadow-sm transition-all duration-300 peer-checked:translate-x-6 peer-active:w-7"
                />
              </label>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function SalesHistoryView({ transactions }) {
  const [period, setPeriod] = useState('today');
  const visibleTransactions = transactions.filter((transaction) =>
    isInPeriod(transaction, period)
  );
  const paidTransactions = visibleTransactions.filter((transaction) => transaction.status !== 'credit');
  const total = paidTransactions.reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  const codiTotal = paidTransactions
    .filter((transaction) => !transaction.method || transaction.method === 'codi')
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  const creditTotal = visibleTransactions
    .filter((transaction) => transaction.status === 'credit')
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  const average = paidTransactions.length ? total / paidTransactions.length : 0;
  const commissionSavings = codiTotal * 0.04;

  return (
    <section className="mx-auto max-w-6xl" aria-labelledby="sales-title">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-ui text-xs font-bold uppercase tracking-[0.2em] text-[#1E6B38]">
            Actividad del negocio
          </p>
          <h1 id="sales-title" className="mt-1 font-editorial text-3xl font-semibold text-[#2C221E]">
            Ventas y Cobros CoDi
          </h1>
        </div>
        <div className="inline-flex w-fit rounded-xl border border-[#2C221E]/10 bg-[#FFFDF9] p-1">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriod(item.id)}
              aria-pressed={period === item.id}
              className={`min-h-10 rounded-lg px-3 font-ui text-xs font-bold transition-colors sm:px-4 sm:text-sm ${
                period === item.id
                  ? 'bg-[#1B3687] text-white'
                  : 'text-[#6A5B53] hover:bg-[#1B3687]/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total cobrado', value: `$${formatMxn(total)}`, accent: 'text-[#1B3687]' },
          {
            label: 'Comisiones ahorradas · CoDi 0%',
            value: `$${formatMxn(commissionSavings)}`,
            accent: 'text-[#1E6B38]',
          },
          { label: 'Ticket promedio', value: `$${formatMxn(average)}`, accent: 'text-[#A8241C]' },
          ...(creditTotal > 0
            ? [{ label: 'Fiado sin cobrar', value: `$${formatMxn(creditTotal)}`, accent: 'text-[#A8241C]' }]
            : []),
        ].map((metric) => (
          <article
            key={metric.label}
            className="rounded-2xl border border-[#2C221E]/10 bg-[#FFFDF9] p-5 shadow-sm"
          >
            <p className="font-ui text-sm text-[#6A5B53]">{metric.label}</p>
            <p className={`mt-2 font-editorial text-2xl font-bold tabular-nums ${metric.accent}`}>
              {metric.value}
            </p>
          </article>
        ))}
      </div>

      <section className="overflow-hidden rounded-3xl border border-[#2C221E]/10 bg-[#FFFDF9]">
        <div className="border-b border-[#2C221E]/10 px-5 py-4 sm:px-6">
          <h2 className="font-editorial text-xl font-semibold text-[#2C221E]">
            Transacciones
          </h2>
          <p className="mt-1 font-ui text-sm text-[#6A5B53]">
            {visibleTransactions.length} {visibleTransactions.length === 1 ? 'cobro' : 'cobros'} en el periodo
          </p>
        </div>
        {visibleTransactions.length ? (
          <ul className="divide-y divide-[#2C221E]/10">
            {visibleTransactions.map((transaction) => {
              const date = getTransactionDate(transaction);
              return (
                <li
                  key={transaction.id}
                  className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="truncate font-ui text-sm font-bold text-[#2C221E]">
                      {transaction.concept}
                    </p>
                    <p className="mt-1 font-ui text-xs text-[#6A5B53]">
                      {{ cash: 'Efectivo', fiado: 'Fiado', codi: 'CoDi' }[transaction.method] || 'CoDi'}
                      {transaction.status === 'credit' ? ' · por cobrar' : ''} · {String(transaction.id).slice(0, 8)}
                      {date ? ` · ${date.toLocaleDateString('es-MX')} ${transaction.time || ''}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-ui text-sm font-bold tabular-nums ${
                      transaction.status === 'credit' ? 'text-[#A8241C]' : 'text-[#1E6B38]'
                    }`}
                  >
                    {transaction.status === 'credit' ? '' : '+'}${formatMxn(transaction.amount)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 py-10 text-center font-ui text-sm text-[#6A5B53]">
            No hay cobros en este periodo.
          </p>
        )}
      </section>
    </section>
  );
}

export function BusinessProfileView({ businessProfile, onSaveProfile }) {
  const { showSuccess } = useGlobalModal();
  const [draft, setDraft] = useState(businessProfile);
  const [newPin, setNewPin] = useState('');
  const [pinConfirmation, setPinConfirmation] = useState('');
  const [isCurrentPinVisible, setIsCurrentPinVisible] = useState(false);
  const [isNewPinVisible, setIsNewPinVisible] = useState(false);
  const [isPinConfirmationVisible, setIsPinConfirmationVisible] = useState(false);
  const [error, setError] = useState('');
  const [logoError, setLogoError] = useState('');
  const logoInputRef = useRef(null);
  const pinRevealTimeoutRef = useRef(null);
  const hasChanges =
    (draft.businessName || '') !== (businessProfile.businessName || '') ||
    (draft.ownerName || '') !== (businessProfile.ownerName || '') ||
    (draft.logoDataUrl || '') !== (businessProfile.logoDataUrl || '') ||
    newPin.length > 0 ||
    pinConfirmation.length > 0;

  useEffect(() => {
    setDraft(businessProfile);
  }, [businessProfile]);

  useEffect(() => () => clearTimeout(pinRevealTimeoutRef.current), []);

  const handleLogoFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setLogoError('Selecciona un archivo de imagen válido.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setLogoError('No se pudo leer la imagen seleccionada.');
        return;
      }

      setDraft((current) => ({ ...current, logoDataUrl: reader.result }));
      setLogoError('');
    };
    reader.onerror = () => {
      console.error('No se pudo leer el archivo de imagen del negocio.', reader.error);
      setLogoError('No se pudo leer la imagen. Intenta con otro archivo.');
    };
    reader.readAsDataURL(file);
  };

  const handleCurrentPinVisibility = () => {
    if (isCurrentPinVisible) {
      setIsCurrentPinVisible(false);
      clearTimeout(pinRevealTimeoutRef.current);
      pinRevealTimeoutRef.current = null;
      return;
    }

    setIsCurrentPinVisible(true);
    clearTimeout(pinRevealTimeoutRef.current);
    pinRevealTimeoutRef.current = window.setTimeout(() => {
      setIsCurrentPinVisible(false);
      pinRevealTimeoutRef.current = null;
    }, 1000);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setError('');
    if (!draft.businessName.trim() || !draft.ownerName.trim()) {
      setError('Completa el nombre del negocio y tu nombre.');
      return;
    }

    const isChangingPin = newPin.length > 0 || pinConfirmation.length > 0;
    if (
      isChangingPin &&
      (!/^\d{4}$/.test(newPin) ||
        !/^\d{4}$/.test(pinConfirmation) ||
        newPin !== pinConfirmation)
    ) {
      setError(
        newPin !== pinConfirmation
          ? 'El PIN nuevo y su confirmación no coinciden.'
          : 'El PIN nuevo y su confirmación deben tener 4 dígitos.'
      );
      return;
    }

    try {
      const didSave = onSaveProfile({
        ...draft,
        businessName: draft.businessName.trim(),
        ownerName: draft.ownerName.trim(),
        pin: isChangingPin ? newPin : businessProfile.pin,
      });
      if (didSave === false) {
        setError('No se pudieron guardar los cambios en este dispositivo.');
        return;
      }
      setNewPin('');
      setPinConfirmation('');
      setIsCurrentPinVisible(false);
      setIsNewPinVisible(false);
      setIsPinConfirmationVisible(false);
      showSuccess('Los datos del negocio se actualizaron.');
    } catch (saveError) {
      console.error('No se pudo guardar el perfil del negocio.', saveError);
      setError('No se pudieron guardar los cambios. Revisa el almacenamiento disponible e intenta de nuevo.');
    }
  };

  return (
    <section className="mx-auto max-w-3xl" aria-labelledby="business-title">
      <div className="mb-6">
        <p className="font-ui text-xs font-bold uppercase tracking-[0.2em] text-[#1E6B38]">
          Datos y acceso
        </p>
        <h1 id="business-title" className="mt-1 font-editorial text-3xl font-semibold text-[#2C221E]">
          Mi Negocio y PIN
        </h1>
      </div>
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-3xl border border-[#2C221E]/10 bg-[#FFFDF9] p-5 shadow-sm sm:p-7"
      >
        <input
          ref={logoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleLogoFileChange}
        />
        <div className="flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0 overflow-visible sm:h-24 sm:w-24">
            <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-[#1B3687]/40 bg-[#FAF2E6] font-editorial text-2xl font-bold text-[#1B3687]">
              {draft.logoDataUrl ? (
                <img
                  src={draft.logoDataUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                (draft.businessName || 'M').trim().charAt(0).toUpperCase()
              )}
            </div>
            <button
              type="button"
              title="Subir o cambiar el logo"
              aria-label="Subir o cambiar el logo del negocio"
              onClick={() => logoInputRef.current?.click()}
              className="absolute -bottom-1 -right-1 z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#FFFDF9] bg-[#1B3687] text-white shadow-md transition-transform hover:scale-105"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>
          <div>
            <p className="font-ui text-sm font-bold text-[#2C221E]">Logo del negocio</p>
            <p className="mt-1 font-ui text-xs text-[#6A5B53]">
              La imagen se aplicará cuando guardes los cambios.
            </p>
          </div>
        </div>
        {logoError && <p role="alert" className="font-ui text-sm text-[#A8241C]">{logoError}</p>}

        <label className="block space-y-1.5">
          <span className="font-ui text-sm font-semibold text-[#2C221E]">Nombre del negocio</span>
          <input
            required
            value={draft.businessName || ''}
            onChange={(event) => setDraft((current) => ({ ...current, businessName: event.target.value }))}
            className="min-h-12 w-full rounded-xl border border-[#2C221E]/15 bg-[#FAF2E6] px-4 font-ui text-sm text-[#2C221E] outline-none focus:border-[#1B3687]"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="font-ui text-sm font-semibold text-[#2C221E]">Nombre del dueño</span>
          <input
            required
            value={draft.ownerName || ''}
            onChange={(event) => setDraft((current) => ({ ...current, ownerName: event.target.value }))}
            className="min-h-12 w-full rounded-xl border border-[#2C221E]/15 bg-[#FAF2E6] px-4 font-ui text-sm text-[#2C221E] outline-none focus:border-[#1B3687]"
          />
        </label>

        <div className="space-y-4 rounded-2xl border border-[#2C221E]/10 bg-[#FAF2E6]/70 p-4">
          <div className="space-y-1.5">
            <span className="font-ui text-sm font-semibold text-[#2C221E]">PIN actual</span>
            <div className="flex min-h-12 items-center gap-2">
              <span
                aria-live="polite"
                className="font-ui text-lg font-bold tracking-[0.3em] text-[#2C221E]"
              >
                {isCurrentPinVisible
                  ? businessProfile.pin
                  : '•'.repeat(String(businessProfile.pin || '').length || 4)}
              </span>
              <button
                type="button"
                onClick={handleCurrentPinVisibility}
                aria-label={isCurrentPinVisible ? 'Ocultar PIN actual' : 'Ver PIN actual por un segundo'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#1B3687] transition-colors hover:bg-[#1B3687]/10"
              >
                {isCurrentPinVisible ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
              <span className="font-ui text-xs text-[#6A5B53]">Visible por 1 segundo</span>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="font-ui text-sm font-semibold text-[#2C221E]">Nuevo PIN · 4 dígitos</span>
            <span className="relative block">
              <input
                type={isNewPinVisible ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={4}
                autoComplete="new-password"
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Deja vacío para conservarlo"
                className="min-h-12 w-full rounded-xl border border-[#2C221E]/15 bg-[#FFFDF9] px-4 pr-12 font-ui text-sm tracking-[0.3em] text-[#2C221E] outline-none focus:border-[#1B3687]"
              />
              <button
                type="button"
                onClick={() => setIsNewPinVisible((visible) => !visible)}
                aria-label={isNewPinVisible ? 'Ocultar PIN nuevo' : 'Mostrar PIN nuevo'}
                aria-pressed={isNewPinVisible}
                className="absolute inset-y-0 right-1 inline-flex w-10 items-center justify-center rounded-full text-[#1B3687] hover:bg-[#1B3687]/10"
              >
                {isNewPinVisible ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </span>
          </label>

          <label className="block space-y-1.5">
            <span className="font-ui text-sm font-semibold text-[#2C221E]">Confirmar nuevo PIN</span>
            <span className="relative block">
              <input
                type={isPinConfirmationVisible ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={4}
                autoComplete="new-password"
                value={pinConfirmation}
                onChange={(event) =>
                  setPinConfirmation(event.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="Repite el nuevo PIN"
                className="min-h-12 w-full rounded-xl border border-[#2C221E]/15 bg-[#FFFDF9] px-4 pr-12 font-ui text-sm tracking-[0.3em] text-[#2C221E] outline-none focus:border-[#1B3687]"
              />
              <button
                type="button"
                onClick={() => setIsPinConfirmationVisible((visible) => !visible)}
                aria-label={
                  isPinConfirmationVisible
                    ? 'Ocultar confirmación del PIN'
                    : 'Mostrar confirmación del PIN'
                }
                aria-pressed={isPinConfirmationVisible}
                className="absolute inset-y-0 right-1 inline-flex w-10 items-center justify-center rounded-full text-[#1B3687] hover:bg-[#1B3687]/10"
              >
                {isPinConfirmationVisible ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </span>
          </label>
        </div>

        {error && <p role="alert" className="font-ui text-sm text-[#A8241C]">{error}</p>}
        <button
          type="submit"
          disabled={!hasChanges}
          className="mx-auto block min-h-12 w-full max-w-xs rounded-xl bg-[#1B3687] px-6 font-ui text-sm font-bold text-white transition-colors hover:bg-[#152b6b] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-[#1B3687]"
        >
          Guardar cambios
        </button>
      </form>
    </section>
  );
}
