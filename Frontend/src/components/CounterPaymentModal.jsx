/**
 * ============================================================================
 * COMPONENTE: CounterPaymentModal (cobro en efectivo y fiado desde el mostrador)
 * ============================================================================
 * Qué hace: complementa el cobro CoDi de la barra inferior con dos formas más de cerrar la cuenta
 * actual: EFECTIVO (se captura cuánto entregó el cliente y se muestra el cambio) y FIADO
 * (se elige a qué cliente se le anota). El total lo calcula siempre el servidor.
 */

import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  chargeInCash,
  chargeOnCredit,
  createClient,
  fetchClients,
} from '../services/codiService';
import { ErrorLine, formatMxn, inputClass, useModuleApi } from './moduleKit';

export default function CounterPaymentModal({
  mode,
  total,
  items,
  extraAmount,
  extraConcept,
  getWorkspaceId,
  onClose,
  onDone,
}) {
  const isCash = mode === 'cash';
  const api = useModuleApi({ getWorkspaceId, backendKey: isCash ? 'ventas' : 'clientes' });
  const [received, setReceived] = useState('');
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [loadingClients, setLoadingClients] = useState(!isCash);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (isCash) return undefined;
    let cancelled = false;
    api((workspaceId) => fetchClients(workspaceId))
      .then((list) => {
        if (cancelled) return;
        setClients(list);
        if (list.length === 1) setClientId(list[0].id);
      })
      .catch((loadError) => !cancelled && setError(loadError?.message || 'No se pudieron cargar los clientes.'))
      .finally(() => !cancelled && setLoadingClients(false));
    return () => {
      cancelled = true;
    };
  }, [api, isCash]);

  const receivedNumber = received === '' ? total : Number(received);
  const change = Math.round((receivedNumber - total) * 100) / 100;
  const selectedClient = clients.find((client) => client.id === clientId);

  const handleAddClient = async () => {
    if (!newClientName.trim() || isBusy) return;
    setIsBusy(true);
    setError('');
    try {
      const client = await api((workspaceId) => createClient(workspaceId, { name: newClientName }));
      setClients((previous) => [...previous, client]);
      setClientId(client.id);
      setNewClientName('');
    } catch (addError) {
      setError(addError?.message || 'No se pudo agregar el cliente.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setError('');
    try {
      const done = isCash
        ? await api((workspaceId) =>
            chargeInCash({
              workspaceId,
              items,
              extraAmountMxn: extraAmount,
              extraConcept,
              receivedMxn: received === '' ? undefined : receivedNumber,
            })
          )
        : await api((workspaceId) =>
            chargeOnCredit({ workspaceId, items, extraAmountMxn: extraAmount, extraConcept, clientId })
          );
      setResult(done);
      onDone({ mode, total: done.totalMxn ?? total });
    } catch (confirmError) {
      setError(
        confirmError?.code === 'credit_limit_exceeded'
          ? 'Con esta venta se pasaría el límite de fiado de este cliente.'
          : confirmError?.code === 'insufficient_stock'
            ? `${confirmError.message}`
            : confirmError?.message || 'No se pudo registrar el cobro.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const canConfirm = isCash ? receivedNumber >= total : Boolean(clientId);
  const accent = isCash ? '#094909' : '#163a96';

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="counter-payment-title"
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#2C221E]/10 bg-[#FAF2E6] p-6 shadow-2xl sm:p-8"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="counter-payment-title" className="font-editorial text-2xl font-semibold text-[#2C221E]">
            {isCash ? 'Cobrar en efectivo' : 'Fiar a un cliente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#6A5B53] hover:bg-[#2C221E]/5"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {result ? (
          <div role="status" className="text-center">
            <div
              className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full"
              style={{ backgroundColor: `${accent}1A`, color: accent }}
            >
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>
            <p className="font-editorial text-xl font-semibold text-[#2C221E]">
              {isCash ? 'Cobro registrado' : 'Fiado anotado'}
            </p>
            {isCash ? (
              <p className="mt-2 font-ui text-sm text-[#6A5B53]">
                Total ${formatMxn(result.totalMxn)} ·{' '}
                <span className="font-bold text-[#2C221E]">Cambio ${formatMxn(result.changeMxn)}</span>
              </p>
            ) : (
              <p className="mt-2 font-ui text-sm text-[#6A5B53]">
                {selectedClient?.name} debe ahora{' '}
                <span className="font-bold text-[#a6160b]">${formatMxn(result.owesMxn)}</span>
              </p>
            )}
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="mt-5 min-h-12 w-full rounded-2xl bg-[#1B3687] px-5 font-ui text-base font-bold text-white hover:bg-[#152b6b]"
            >
              Listo
            </button>
          </div>
        ) : (
          <>
            <div className="mb-4 rounded-2xl border border-[#2C221E]/10 bg-[#FFFDF9] px-5 py-3 text-center">
              <p className="font-ui text-xs text-[#6A5B53]">Total de la cuenta</p>
              <p className="font-ui text-3xl font-bold tabular-nums text-[#2C221E]">
                ${formatMxn(total)} <span className="text-sm font-normal text-[#6A5B53]">MXN</span>
              </p>
            </div>
            <ErrorLine message={error} />

            {isCash ? (
              <div className="space-y-3">
                <div>
                  <label htmlFor="cash-received" className="mb-1 block font-ui text-xs font-bold text-[#6A5B53]">
                    ¿Con cuánto pagó el cliente?
                  </label>
                  <input
                    id="cash-received"
                    type="number"
                    autoFocus
                    min="0"
                    step="any"
                    value={received}
                    onChange={(event) => setReceived(event.target.value)}
                    placeholder={`$ ${formatMxn(total)} (exacto)`}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                <div
                  className={`flex items-center justify-between rounded-2xl border p-3.5 ${
                    receivedNumber >= total
                      ? 'border-[#094909]/25 bg-[#094909]/8'
                      : 'border-[#a6160b]/25 bg-[#a6160b]/8'
                  }`}
                >
                  <p className={`font-ui text-xs font-bold ${receivedNumber >= total ? 'text-[#094909]' : 'text-[#a6160b]'}`}>
                    {receivedNumber >= total ? 'Cambio a entregar' : 'Falta por cobrar'}
                  </p>
                  <span className={`font-ui text-lg font-bold tabular-nums ${receivedNumber >= total ? 'text-[#094909]' : 'text-[#a6160b]'}`}>
                    ${formatMxn(Math.abs(change))}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {loadingClients && <p className="font-ui text-sm text-[#8A786D]">Cargando clientes…</p>}
                {!loadingClients && clients.length === 0 && (
                  <p className="font-ui text-sm text-[#6A5B53]">Aún no tienes clientes. Agrega el primero aquí abajo.</p>
                )}
                <div className="max-h-48 space-y-2 overflow-y-auto" role="radiogroup" aria-label="Cliente">
                  {clients.map((client) => (
                    <button
                      key={client.id}
                      type="button"
                      role="radio"
                      aria-checked={clientId === client.id}
                      onClick={() => setClientId(client.id)}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left ${
                        clientId === client.id
                          ? 'border-[#163a96] bg-[#163a96]/8'
                          : 'border-[#E5D0B4] bg-[#FFFDF9]'
                      }`}
                    >
                      <span className="min-w-0 truncate font-ui text-sm font-bold text-[#2C221E]">{client.name}</span>
                      <span className={`shrink-0 font-ui text-xs tabular-nums ${client.owes > 0 ? 'font-bold text-[#a6160b]' : 'text-[#6A5B53]'}`}>
                        {client.owes > 0 ? `Debe $${formatMxn(client.owes)}` : 'Al corriente'}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={100}
                    value={newClientName}
                    onChange={(event) => setNewClientName(event.target.value)}
                    placeholder="Nuevo cliente (nombre)"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    disabled={isBusy || !newClientName.trim()}
                    onClick={handleAddClient}
                    className="min-h-[44px] shrink-0 rounded-xl border border-[#163a96] bg-[#fffdf9] px-3.5 font-ui text-sm font-bold text-[#163a96] disabled:opacity-40"
                  >
                    Agregar
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 rounded-xl border border-[#2C221E]/15 px-4 font-ui text-sm font-bold text-[#2C221E] hover:bg-[#FFFDF9]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBusy || !canConfirm}
                onClick={handleConfirm}
                className="min-h-11 rounded-xl px-5 font-ui text-sm font-bold text-white disabled:opacity-40"
                style={{ backgroundColor: accent }}
              >
                {isBusy
                  ? 'Guardando…'
                  : isCash
                    ? 'Cobrar en efectivo'
                    : selectedClient
                      ? `Fiar a ${selectedClient.name}`
                      : 'Elige un cliente'}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
