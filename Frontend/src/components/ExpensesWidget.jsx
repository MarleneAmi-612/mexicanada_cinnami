/**
 * ============================================================================
 * COMPONENTE: ExpensesWidget (módulo "Gastos del negocio")
 * ============================================================================
 * Qué hace: anota lo que sale del negocio (con concepto, monto y si salió de la caja o no),
 * muestra el total de hoy y permite anular un gasto capturado por error. Un gasto nunca se borra:
 * se anula y queda en la bitácora. Los gastos en efectivo restan en el corte de caja.
 */

import { Plus, Receipt } from 'lucide-react';
import { useState } from 'react';
import { createExpense, fetchExpenses, voidExpense } from '../services/codiService';
import { useGlobalModal } from './GlobalModalProvider';
import {
  EmptyLine,
  ErrorLine,
  SmallButton,
  WidgetCard,
  formatMxn,
  inputClass,
  noDrag,
  todayIso,
  useLoader,
  useModuleApi,
} from './moduleKit';

export default function ExpensesWidget({ getWorkspaceId, dataVersion, onChanged, tour }) {
  const api = useModuleApi({ getWorkspaceId, backendKey: 'gastos' });
  const { confirm } = useGlobalModal();
  const expenses = useLoader(
    () => api((workspaceId) => fetchExpenses(workspaceId, { from: todayIso(), to: todayIso() })),
    dataVersion
  );
  const [showForm, setShowForm] = useState(false);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [method, setMethod] = useState('cash');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const data = expenses.data || { expenses: [], total: 0, cashTotal: 0 };

  const handleCreate = async (event) => {
    event.preventDefault();
    const parsed = Number(amount);
    if (!concept.trim() || !(parsed > 0) || isSaving) return;
    setIsSaving(true);
    setError('');
    try {
      await api((workspaceId) => createExpense(workspaceId, { concept, amount: parsed, method, category }));
      setConcept('');
      setAmount('');
      setCategory('');
      setMethod('cash');
      setShowForm(false);
      await expenses.reload();
      onChanged?.();
    } catch (saveError) {
      setError(saveError?.message || 'No se pudo anotar el gasto.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleVoid = async (expense) => {
    const confirmed = await confirm({
      title: '¿Anular este gasto?',
      message: `"${expense.concept}" por $${formatMxn(expense.amount)} dejará de contar. Queda registrado como anulado.`,
      confirmLabel: 'Anular gasto',
      cancelLabel: 'Conservar',
      tone: 'danger',
    });
    if (!confirmed) return;
    setError('');
    try {
      await api((workspaceId) => voidExpense(workspaceId, expense.id, 'Anulado desde el tablero'));
      await expenses.reload();
      onChanged?.();
    } catch (voidError) {
      setError(
        voidError?.status === 403
          ? 'Solo quien administra el negocio puede anular gastos.'
          : voidError?.message || 'No se pudo anular el gasto.'
      );
    }
  };

  return (
    <WidgetCard
      tour={tour}
      icon={Receipt}
      accent="#a6160b"
      title="Gastos del negocio"
      subtitle={`Hoy has gastado $${formatMxn(data.total)}`}
      action={
        <SmallButton onClick={() => setShowForm((previous) => !previous)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Anotar</span>
        </SmallButton>
      }
    >
      {showForm && (
        <form
          onSubmit={handleCreate}
          className="animate-gentle-pop mb-4 space-y-3 rounded-2xl border border-[#a6160b]/35 bg-[#fffdf9] p-4"
        >
          <p className="font-ui text-sm font-bold text-[#2C221E]">Anotar un gasto</p>
          <input
            type="text"
            {...noDrag}
            required
            maxLength={120}
            value={concept}
            onChange={(event) => setConcept(event.target.value)}
            placeholder="¿En qué gastaste? (ej. Gas, masa, hielo)"
            className={inputClass}
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              {...noDrag}
              required
              min="0.01"
              step="any"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="Monto ($ MXN)"
              className={`${inputClass} tabular-nums`}
            />
            <input
              type="text"
              {...noDrag}
              maxLength={40}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="Categoría (opcional)"
              className={inputClass}
            />
          </div>
          <fieldset>
            <legend className="mb-1.5 font-ui text-xs font-bold text-[#6A5B53]">¿De dónde salió el dinero?</legend>
            <div className="grid grid-cols-2 gap-2">
              {[
                ['cash', 'De la caja (efectivo)'],
                ['other', 'Otro (tarjeta, transferencia)'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  {...noDrag}
                  aria-pressed={method === value}
                  onClick={() => setMethod(value)}
                  className={`min-h-[44px] rounded-xl border px-2 font-ui text-xs font-bold ${
                    method === value
                      ? 'border-[#a6160b] bg-[#a6160b]/8 text-[#a6160b]'
                      : 'border-[#E5D0B4] bg-[#fffdf9] text-[#6A5B53]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              {...noDrag}
              onClick={() => setShowForm(false)}
              className="min-h-[44px] rounded-xl px-4 font-ui text-sm text-[#6A5B53] hover:bg-[#ffeed7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              {...noDrag}
              disabled={isSaving || !concept.trim() || !(Number(amount) > 0)}
              className="min-h-[44px] rounded-xl bg-[#a6160b] px-5 font-ui text-sm font-bold text-white disabled:opacity-40"
            >
              {isSaving ? 'Guardando…' : 'Guardar gasto'}
            </button>
          </div>
        </form>
      )}

      <ErrorLine message={error || expenses.error} />
      {expenses.loading && <EmptyLine>Cargando gastos…</EmptyLine>}
      {!expenses.loading && !expenses.error && data.expenses.length === 0 && (
        <EmptyLine>Hoy no has anotado gastos. Anota lo que sale para saber cuánto te queda de verdad.</EmptyLine>
      )}

      <div className="divide-y divide-[#E5D0B4]/60">
        {data.expenses.slice(0, 6).map((expense) => (
          <div key={expense.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1">
            <div className="min-w-0">
              <p
                className={`truncate font-ui text-sm font-bold ${
                  expense.voided ? 'text-[#8A786D] line-through' : 'text-[#2C221E]'
                }`}
              >
                {expense.concept}
              </p>
              <p className="font-ui text-xs text-[#6A5B53]">
                {expense.voided ? 'Anulado' : expense.method === 'cash' ? 'Salió de la caja' : 'Otro medio'}
                {expense.category ? ` · ${expense.category}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`font-ui text-sm font-bold tabular-nums ${
                  expense.voided ? 'text-[#8A786D] line-through' : 'text-[#a6160b]'
                }`}
              >
                -${formatMxn(expense.amount)}
              </span>
              {!expense.voided && (
                <SmallButton tone="danger" onClick={() => handleVoid(expense)} aria-label={`Anular gasto ${expense.concept}`}>
                  Anular
                </SmallButton>
              )}
            </div>
          </div>
        ))}
      </div>

      {data.expenses.length > 0 && (
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-[#a6160b]/20 bg-[#a6160b]/5 p-3.5">
          <div>
            <p className="font-ui text-xs font-bold text-[#a6160b]">Gastos de hoy</p>
            <p className="mt-0.5 font-ui text-xs text-[#2C221E]">
              De la caja: ${formatMxn(data.cashTotal)}
            </p>
          </div>
          <span className="font-ui text-base font-bold tabular-nums text-[#a6160b]">-${formatMxn(data.total)}</span>
        </div>
      )}
    </WidgetCard>
  );
}
