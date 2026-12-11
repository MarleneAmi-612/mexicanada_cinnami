/**
 * ============================================================================
 * COMPONENTE: ClientsWidget (módulo "Clientes y fiado")
 * ============================================================================
 * Qué hace: lista a los clientes de confianza con lo que debe cada uno, permite darlos de alta
 * y registrar abonos a sus ventas fiadas. El fiado en sí se hace desde la barra de cobro
 * ("Fiar a un cliente"), con los productos de la cuenta actual.
 */

import { ChevronDown, ChevronUp, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { createClient, fetchClientDebt, fetchClients, registerClientAbono } from '../services/codiService';
import {
  EmptyLine,
  ErrorLine,
  SmallButton,
  WidgetCard,
  formatMxn,
  inputClass,
  noDrag,
  useLoader,
  useModuleApi,
} from './moduleKit';

function DebtPanel({ client, api, onChanged }) {
  const debt = useLoader(() => api((workspaceId) => fetchClientDebt(workspaceId, client.id)), client.owes);
  const [amounts, setAmounts] = useState({});
  const [busySale, setBusySale] = useState('');
  const [error, setError] = useState('');

  const submitAbono = async (sale) => {
    const amount = Number(amounts[sale.saleId] ?? sale.balance);
    if (!(amount > 0)) return;
    setBusySale(sale.saleId);
    setError('');
    try {
      await api((workspaceId) => registerClientAbono(workspaceId, sale.saleId, amount));
      setAmounts((previous) => ({ ...previous, [sale.saleId]: '' }));
      await onChanged();
    } catch (abonoError) {
      setError(abonoError?.message || 'No se pudo registrar el abono.');
    } finally {
      setBusySale('');
    }
  };

  const sales = debt.data?.openSales || [];
  return (
    <div className="mt-3 space-y-2.5 rounded-2xl border border-[#E5D0B4] bg-[#fffdf9] p-3.5">
      <ErrorLine message={error || debt.error} />
      {debt.loading && <p className="font-ui text-xs text-[#8A786D]">Cargando cuentas…</p>}
      {!debt.loading && sales.length === 0 && (
        <p className="font-ui text-xs text-[#6A5B53]">Este cliente no debe nada.</p>
      )}
      {sales.map((sale) => (
        <div key={sale.saleId} className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="font-ui text-xs text-[#6A5B53]">
              Fiado del {sale.creditedAt ? new Date(sale.creditedAt).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }) : 'día'}
              {sale.paid > 0 ? ` · abonado $${formatMxn(sale.paid)}` : ''}
            </p>
            <p className="font-ui text-sm font-bold tabular-nums text-[#a6160b]">Saldo ${formatMxn(sale.balance)}</p>
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              {...noDrag}
              min="0.01"
              step="any"
              max={sale.balance}
              value={amounts[sale.saleId] ?? ''}
              onChange={(event) => setAmounts((previous) => ({ ...previous, [sale.saleId]: event.target.value }))}
              placeholder={`Abono (hasta $${formatMxn(sale.balance)})`}
              aria-label={`Abono para el saldo de $${formatMxn(sale.balance)}`}
              className={`${inputClass} tabular-nums`}
            />
            <SmallButton
              tone="green"
              disabled={busySale === sale.saleId}
              onClick={() => submitAbono(sale)}
            >
              {busySale === sale.saleId ? 'Guardando…' : amounts[sale.saleId] ? 'Abonar' : 'Liquidar'}
            </SmallButton>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ClientsWidget({ getWorkspaceId, dataVersion, onChanged, tour }) {
  const api = useModuleApi({ getWorkspaceId, backendKey: 'clientes' });
  const clients = useLoader(() => api((workspaceId) => fetchClients(workspaceId)), dataVersion);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [limit, setLimit] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [openClientId, setOpenClientId] = useState(null);

  const list = clients.data || [];
  const totalOwed = list.reduce((sum, client) => sum + client.owes, 0);

  const handleCreate = async (event) => {
    event.preventDefault();
    if (!name.trim() || isSaving) return;
    setIsSaving(true);
    setFormError('');
    try {
      await api((workspaceId) => createClient(workspaceId, { name, phone, creditLimit: limit }));
      setName('');
      setPhone('');
      setLimit('');
      setShowForm(false);
      await clients.reload();
      onChanged?.();
    } catch (error) {
      setFormError(error?.message || 'No se pudo guardar el cliente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <WidgetCard
      tour={tour}
      icon={Users}
      accent="#163a96"
      title="Clientes y fiado"
      subtitle={
        list.length === 0
          ? 'Tu libreta de clientes de confianza'
          : `${list.length} ${list.length === 1 ? 'cliente' : 'clientes'} · te deben $${formatMxn(totalOwed)}`
      }
      action={
        <SmallButton onClick={() => setShowForm((previous) => !previous)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nuevo</span>
        </SmallButton>
      }
    >
      {showForm && (
        <form
          onSubmit={handleCreate}
          className="animate-gentle-pop mb-4 space-y-3 rounded-2xl border border-[#163a96]/40 bg-[#fffdf9] p-4"
        >
          <p className="font-ui text-sm font-bold text-[#2C221E]">Agregar cliente de confianza</p>
          <ErrorLine message={formError} />
          <input
            type="text"
            {...noDrag}
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre (ej. Doña Lupita)"
            className={inputClass}
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="tel"
              {...noDrag}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Teléfono (opcional)"
              className={inputClass}
            />
            <input
              type="number"
              {...noDrag}
              min="0"
              step="any"
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              placeholder="Límite de fiado ($)"
              className={`${inputClass} tabular-nums`}
            />
          </div>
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
              disabled={isSaving || !name.trim()}
              className="min-h-[44px] rounded-xl bg-[#163a96] px-5 font-ui text-sm font-bold text-white disabled:opacity-40"
            >
              {isSaving ? 'Guardando…' : 'Guardar cliente'}
            </button>
          </div>
        </form>
      )}

      <ErrorLine message={clients.error} />
      {clients.loading && <EmptyLine>Cargando clientes…</EmptyLine>}
      {!clients.loading && !clients.error && list.length === 0 && (
        <EmptyLine>
          Aún no tienes clientes. Agrega uno y podrás fiarle desde el botón "Fiar a un cliente" al cobrar.
        </EmptyLine>
      )}

      <div className="divide-y divide-[#E5D0B4]/60">
        {list.map((client) => {
          const isOpen = openClientId === client.id;
          const owes = client.owes > 0;
          return (
            <div key={client.id} className="py-3 first:pt-1 last:pb-1">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-ui text-sm font-bold text-[#2C221E]">{client.name}</p>
                  <p
                    className={`mt-0.5 font-ui text-xs tabular-nums ${
                      owes ? 'font-bold text-[#a6160b]' : 'text-[#6A5B53]'
                    }`}
                  >
                    {owes ? `Debe $${formatMxn(client.owes)}` : 'Al corriente'}
                    {client.creditLimit !== null ? ` · límite $${formatMxn(client.creditLimit)}` : ''}
                    {client.phone ? ` · ${client.phone}` : ''}
                  </p>
                </div>
                {owes && (
                  <SmallButton
                    tone="green"
                    aria-expanded={isOpen}
                    onClick={() => setOpenClientId(isOpen ? null : client.id)}
                  >
                    <span>Abonar</span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    )}
                  </SmallButton>
                )}
              </div>
              {owes && isOpen && (
                <DebtPanel
                  client={client}
                  api={api}
                  onChanged={async () => {
                    await clients.reload();
                    onChanged?.();
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </WidgetCard>
  );
}
