/**
 * ============================================================================
 * Datos en memoria de los módulos Clientes y fiado, Gastos y Corte de caja
 * ============================================================================
 * Qué hace: en modo demostración (VITE_USE_MOCK=true) estos módulos funcionan sin servidor,
 * con la misma forma de datos que devuelve codiService en modo real. Se pierde al recargar.
 */

const state = {
  clients: [],
  debts: new Map(), // clientId -> [{ saleId, total, paid }]
  expenses: [],
  cashSalesToday: 0,
  abonosToday: 0,
  codiToday: 0,
  fiadoToday: 0,
  cuts: [],
};

let counter = 0;
const nextId = (prefix) => `${prefix}-${Date.now()}-${(counter += 1)}`;
const todayKey = () => new Date().toISOString().slice(0, 10);
const round2 = (value) => Math.round(value * 100) / 100;
const ledger = []; // ventas de mostrador (efectivo / fiado) para el historial

const owesOf = (clientId) =>
  round2((state.debts.get(clientId) || []).reduce((sum, d) => sum + (d.total - d.paid), 0));

const withOwes = (client) => ({ ...client, owes: owesOf(client.id) });

export const mockSalesTotal = (items = [], extraAmountMxn = 0) =>
  round2(
    items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0) +
      Number(extraAmountMxn || 0)
  );

export function mockChargeInCash({ items, extraAmountMxn, receivedMxn }) {
  const total = mockSalesTotal(items, extraAmountMxn);
  const received = receivedMxn === undefined || receivedMxn === null || receivedMxn === '' ? total : Number(receivedMxn);
  if (received < total) throw new Error('El efectivo recibido no cubre el total de la venta');
  state.cashSalesToday = round2(state.cashSalesToday + total);
  const cashId = nextId('cash');
  ledger.push({ id: cashId, concept: 'Venta en efectivo', amount: total, method: 'cash', status: 'paid', createdAt: new Date().toISOString() });
  return { saleId: cashId, totalMxn: total, changeMxn: round2(received - total) };
}

export function mockChargeOnCredit({ items, extraAmountMxn, clientId }) {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) throw new Error('Cliente no encontrado');
  const total = mockSalesTotal(items, extraAmountMxn);
  if (client.creditLimit !== null && owesOf(clientId) + total > client.creditLimit) {
    throw new Error('Con esta venta pasaría el límite de crédito de este cliente');
  }
  const debts = state.debts.get(clientId) || [];
  debts.push({ saleId: nextId('fiado'), total, paid: 0, creditedAt: new Date().toISOString() });
  state.debts.set(clientId, debts);
  state.fiadoToday = round2(state.fiadoToday + total);
  ledger.push({ id: debts[debts.length - 1].saleId, concept: `Fiado · ${client.name}`, amount: total, method: 'fiado', status: 'credit', createdAt: new Date().toISOString() });
  return { saleId: debts[debts.length - 1].saleId, totalMxn: total, owesMxn: owesOf(clientId) };
}

export const mockFetchClients = () => state.clients.map(withOwes);

export function mockCreateClient({ name, phone, creditLimit }) {
  const client = {
    id: nextId('cli'),
    name: String(name).trim(),
    phone: String(phone || '').trim(),
    creditLimit: creditLimit === undefined || creditLimit === null || creditLimit === '' ? null : Number(creditLimit),
    active: true,
  };
  state.clients.push(client);
  return withOwes(client);
}

export function mockFetchClientDebt(clientId) {
  const client = state.clients.find((c) => c.id === clientId);
  return {
    client: client ? withOwes(client) : null,
    openSales: (state.debts.get(clientId) || [])
      .filter((d) => d.total - d.paid > 0.001)
      .map((d) => ({ saleId: d.saleId, total: d.total, paid: d.paid, balance: round2(d.total - d.paid), creditedAt: d.creditedAt })),
  };
}

export function mockRegisterAbono(saleId, amountMxn) {
  for (const debts of state.debts.values()) {
    const debt = debts.find((d) => d.saleId === saleId);
    if (!debt) continue;
    const amount = Number(amountMxn);
    if (amount > round2(debt.total - debt.paid) + 0.001) throw new Error('El abono es mayor que lo que debe');
    debt.paid = round2(debt.paid + amount);
    state.abonosToday = round2(state.abonosToday + amount);
    return { status: debt.total - debt.paid < 0.001 ? 'paid' : 'on_credit', balance: round2(debt.total - debt.paid) };
  }
  throw new Error('Venta no encontrada');
}

export const mockFetchExpenses = () => {
  const expenses = [...state.expenses].reverse();
  const live = expenses.filter((e) => !e.voided);
  return {
    expenses,
    total: round2(live.reduce((sum, e) => sum + e.amount, 0)),
    cashTotal: round2(live.filter((e) => e.method === 'cash').reduce((sum, e) => sum + e.amount, 0)),
  };
};

export function mockCreateExpense({ concept, amount, method, category }) {
  const expense = {
    id: nextId('gas'),
    concept: String(concept).trim(),
    category: String(category || '').trim(),
    amount: Number(amount),
    method: method === 'other' ? 'other' : 'cash',
    spentOn: todayKey(),
    voided: false,
  };
  state.expenses.push(expense);
  return expense;
}

export function mockVoidExpense(expenseId) {
  const expense = state.expenses.find((e) => e.id === expenseId);
  if (!expense) throw new Error('Gasto no encontrado');
  expense.voided = true;
  return expense;
}

function breakdown() {
  const cashExpenses = state.expenses.filter((e) => !e.voided && e.method === 'cash');
  return {
    cashSales: { count: 0, total: state.cashSalesToday },
    abonos: { count: 0, total: state.abonosToday },
    cashExpenses: { count: cashExpenses.length, total: round2(cashExpenses.reduce((s, e) => s + e.amount, 0)) },
    codiSales: { count: 0, total: state.codiToday },
    fiadoGiven: { count: 0, total: state.fiadoToday },
  };
}

export function mockPreviewCashCut(openingMxn) {
  const opening = Number(openingMxn || 0);
  const parts = breakdown();
  return {
    day: todayKey(),
    opening,
    expected: round2(opening + parts.cashSales.total + parts.abonos.total - parts.cashExpenses.total),
    breakdown: parts,
  };
}

export function mockCreateCashCut({ openingMxn, countedMxn }) {
  const preview = mockPreviewCashCut(openingMxn);
  const difference = round2(Number(countedMxn) - preview.expected);
  const cut = {
    id: nextId('cut'),
    day: preview.day,
    expected: preview.expected,
    counted: Number(countedMxn),
    difference,
    result: difference === 0 ? 'cuadra' : difference > 0 ? 'sobra' : 'falta',
  };
  state.cuts.unshift(cut);
  return cut;
}

export const mockFetchCashCuts = () => [...state.cuts];

/** Los cobros CoDi confirmados en modo demostración también cuentan como informativos del corte. */
export function mockNoteCodiSale(amountMxn) {
  state.codiToday = round2(state.codiToday + Number(amountMxn || 0));
}

/** Cifras del día para el Resumen (modo demostración). */
export function mockDaySummary() {
  const today = todayKey();
  const receivable = round2(state.clients.reduce((sum, client) => sum + owesOf(client.id), 0));
  const expenses = round2(
    state.expenses.filter((e) => !e.voided && e.spentOn === today).reduce((sum, e) => sum + e.amount, 0)
  );
  return {
    cash: state.cashSalesToday,
    codi: state.codiToday,
    fiado: state.fiadoToday,
    abonos: state.abonosToday,
    receivable,
    expenses,
  };
}

export const mockLedger = () => ledger.slice().reverse();
