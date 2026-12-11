/**
 * ============================================================================
 * COMPONENTE: CashCutWidget (módulo "Corte de caja")
 * ============================================================================
 * Qué hace: al cierre del día calcula cuánto efectivo debería haber en la caja
 * (fondo + ventas en efectivo + abonos − gastos en efectivo) y lo compara con lo que la persona
 * contó. CoDi y fiado se muestran solo como informativos: no pasan por el cajón.
 * El servidor calcula lo esperado; aquí solo se captura el fondo y el efectivo contado.
 */

import { Calculator } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createCashCut, fetchCashCuts, previewCashCut } from '../services/codiService';
import {
  EmptyLine,
  ErrorLine,
  WidgetCard,
  formatMxn,
  inputClass,
  noDrag,
  useLoader,
  useModuleApi,
} from './moduleKit';

const RESULT_STYLE = {
  cuadra: { label: 'La caja cuadra', color: '#094909', bg: 'bg-[#094909]/8', border: 'border-[#094909]/25' },
  sobra: { label: 'Sobra efectivo', color: '#8a5a00', bg: 'bg-[#e9a400]/10', border: 'border-[#e9a400]/40' },
  falta: { label: 'Falta efectivo', color: '#a6160b', bg: 'bg-[#a6160b]/8', border: 'border-[#a6160b]/25' },
};

const roundCents = (value) => Math.round(value * 100) / 100;

function Line({ label, value, sign, muted, bold }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className={`font-ui text-xs ${muted ? 'text-[#8A786D]' : 'text-[#6A5B53]'} ${bold ? 'font-bold text-[#2C221E]' : ''}`}>
        {label}
      </span>
      <span
        className={`font-ui text-sm tabular-nums ${bold ? 'font-bold text-[#2C221E]' : 'font-semibold'} ${
          muted ? 'text-[#8A786D]' : sign === '-' ? 'text-[#a6160b]' : 'text-[#2C221E]'
        }`}
      >
        {sign === '-' ? '-' : sign === '+' ? '+' : ''}${formatMxn(value)}
      </span>
    </div>
  );
}

export default function CashCutWidget({ getWorkspaceId, dataVersion, tour }) {
  const api = useModuleApi({ getWorkspaceId, backendKey: 'corte' });
  const [opening, setOpening] = useState('');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [lastCut, setLastCut] = useState(null);
  const [debouncedOpening, setDebouncedOpening] = useState('');

  // El fondo se aplica al preview un instante después de dejar de teclear.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedOpening(opening), 350);
    return () => window.clearTimeout(timer);
  }, [opening]);

  const preview = useLoader(
    () => api((workspaceId) => previewCashCut(workspaceId, Number(debouncedOpening) || 0)),
    `${dataVersion}|${debouncedOpening}`
  );
  const history = useLoader(() => api((workspaceId) => fetchCashCuts(workspaceId)), dataVersion);

  const data = preview.data;
  const countedNumber = counted === '' ? null : Number(counted);
  const difference =
    data && countedNumber !== null && Number.isFinite(countedNumber)
      ? roundCents(countedNumber - data.expected)
      : null;
  const liveResult = difference === null ? null : difference === 0 ? 'cuadra' : difference > 0 ? 'sobra' : 'falta';

  const handleSave = async (event) => {
    event.preventDefault();
    if (countedNumber === null || !(countedNumber >= 0) || isSaving) return;
    setIsSaving(true);
    setSaveError('');
    try {
      const cut = await api((workspaceId) =>
        createCashCut(workspaceId, { openingMxn: Number(opening) || 0, countedMxn: countedNumber, note })
      );
      setLastCut(cut);
      setCounted('');
      setNote('');
      await history.reload();
    } catch (error) {
      setSaveError(
        error?.status === 403
          ? 'Solo quien administra el negocio puede guardar el corte.'
          : error?.message || 'No se pudo guardar el corte.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const breakdown = data?.breakdown;
  return (
    <WidgetCard
      tour={tour}
      icon={Calculator}
      accent="#094909"
      title="Corte de caja"
      subtitle="Cierra el día y cuadra el efectivo"
    >
      <ErrorLine message={preview.error} />
      <div className="mb-3">
        <label className="mb-1 block font-ui text-xs font-bold text-[#6A5B53]" htmlFor="cash-cut-opening">
          Fondo con el que abriste la caja
        </label>
        <input
          id="cash-cut-opening"
          type="number"
          {...noDrag}
          min="0"
          step="any"
          value={opening}
          onChange={(event) => setOpening(event.target.value)}
          placeholder="$ 0.00"
          className={`${inputClass} tabular-nums`}
        />
      </div>

      {preview.loading && !data && <EmptyLine>Calculando el corte de hoy…</EmptyLine>}
      {breakdown && (
        <div className="rounded-2xl border border-[#E5D0B4] bg-[#fffdf9] px-4 py-2.5">
          <Line label="Fondo de caja" value={data.opening} />
          <Line label={`Ventas en efectivo${breakdown.cashSales.count ? ` (${breakdown.cashSales.count})` : ''}`} value={breakdown.cashSales.total} sign="+" />
          <Line label={`Abonos de clientes${breakdown.abonos.count ? ` (${breakdown.abonos.count})` : ''}`} value={breakdown.abonos.total} sign="+" />
          <Line label={`Gastos en efectivo${breakdown.cashExpenses.count ? ` (${breakdown.cashExpenses.count})` : ''}`} value={breakdown.cashExpenses.total} sign="-" />
          <div className="my-1 border-t border-[#E5D0B4]" />
          <Line label="Debe haber en caja" value={data.expected} bold />
          <div className="mt-1 border-t border-dashed border-[#E5D0B4] pt-1">
            <Line label="CoDi hoy (va directo al banco)" value={breakdown.codiSales.total} muted />
            <Line label="Fiado hoy (aún no se cobra)" value={breakdown.fiadoGiven.total} muted />
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="mt-4 space-y-3">
        <ErrorLine message={saveError} />
        <div>
          <label className="mb-1 block font-ui text-xs font-bold text-[#6A5B53]" htmlFor="cash-cut-counted">
            Efectivo que contaste en la caja
          </label>
          <input
            id="cash-cut-counted"
            type="number"
            {...noDrag}
            min="0"
            step="any"
            required
            value={counted}
            onChange={(event) => setCounted(event.target.value)}
            placeholder="$ 0.00"
            className={`${inputClass} tabular-nums`}
          />
        </div>
        {liveResult && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${RESULT_STYLE[liveResult].bg} ${RESULT_STYLE[liveResult].border}`}
          >
            <p className="font-ui text-xs font-bold" style={{ color: RESULT_STYLE[liveResult].color }}>
              {RESULT_STYLE[liveResult].label}
            </p>
            {liveResult !== 'cuadra' && (
              <span className="font-ui text-base font-bold tabular-nums" style={{ color: RESULT_STYLE[liveResult].color }}>
                ${formatMxn(Math.abs(difference))}
              </span>
            )}
          </div>
        )}
        <input
          type="text"
          {...noDrag}
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Nota (opcional)"
          className={inputClass}
        />
        <button
          type="submit"
          {...noDrag}
          disabled={isSaving || counted === '' || !data}
          className="min-h-[44px] w-full rounded-xl bg-[#094909] px-4 font-ui text-sm font-bold text-white disabled:opacity-40"
        >
          {isSaving ? 'Guardando corte…' : 'Guardar corte del día'}
        </button>
      </form>

      {lastCut && (
        <p role="status" className="mt-3 font-ui text-xs font-bold text-[#094909]">
          Corte guardado: {RESULT_STYLE[lastCut.result].label.toLowerCase()}
          {lastCut.result !== 'cuadra' ? ` por $${formatMxn(Math.abs(lastCut.difference))}` : ''}.
        </p>
      )}

      {(history.data || []).length > 0 && (
        <div className="mt-4 space-y-1.5">
          <p className="font-ui text-xs font-bold text-[#6A5B53]">Cortes anteriores</p>
          <div className="divide-y divide-[#E5D0B4]/60">
            {history.data.slice(0, 3).map((cut) => (
              <div key={cut.id} className="flex items-center justify-between gap-3 py-2 first:pt-1 last:pb-1">
                <div className="min-w-0">
                  <p className="font-ui text-sm font-bold text-[#2C221E]">
                    {new Date(`${cut.day}T12:00:00`).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })}
                  </p>
                  <p className="font-ui text-xs tabular-nums text-[#6A5B53]">
                    Esperado ${formatMxn(cut.expected)} · contado ${formatMxn(cut.counted)}
                  </p>
                </div>
                <span className="shrink-0 font-ui text-xs font-bold" style={{ color: RESULT_STYLE[cut.result].color }}>
                  {cut.result === 'cuadra' ? 'Cuadró' : `${cut.result === 'sobra' ? '+' : '-'}$${formatMxn(Math.abs(cut.difference))}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </WidgetCard>
  );
}
