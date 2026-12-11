import { THEME_CONFIG } from '../config/themeConfig';
import {
  mockChargeInCash,
  mockChargeOnCredit,
  mockCreateCashCut,
  mockCreateClient,
  mockCreateExpense,
  mockDaySummary,
  mockLedger,
  mockFetchCashCuts,
  mockFetchClientDebt,
  mockFetchClients,
  mockFetchExpenses,
  mockPreviewCashCut,
  mockRegisterAbono,
  mockVoidExpense,
} from './mockModuleStore';
import {
  adaptAssistantReply,
  centsToPesos,
  formatCreateCustomChargeRequest,
  formatCreateSaleRequest,
  parseCodiChargeResponse,
  pesosToCents,
} from './apiContract';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3100';

const workspaceCatalogs = new Map();
const TERMINAL_SALE_STATUSES = new Set(['paid', 'expired', 'cancelled']);

function getApiUrl(path) {
  return `${API_BASE_URL.replace(/\/+$/, '')}${path}`;
}

export async function requestJson(path, { method = 'GET', body } = {}) {
  const response = await fetch(getApiUrl(path), {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const responseText = await response.text();
  let responseData = null;

  if (responseText) {
    try {
      responseData = JSON.parse(responseText);
    } catch (parseError) {
      if (response.ok) {
        throw new Error(`La API respondió con JSON inválido en ${path}.`, {
          cause: parseError,
        });
      }
    }
  }

  if (!response.ok) {
    const error = new Error(
      responseData?.error?.message ||
        responseData?.message ||
        `La API respondió con ${response.status} al consultar ${path}.`
    );
    error.status = response.status;
    error.code = responseData?.error?.code;
    throw error;
  }

  if (responseText && responseData === null) {
    throw new Error(`La API respondió con JSON inválido en ${path}.`);
  }

  return responseData;
}

function normalizeProductKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildProductCatalogMap(responseData) {
  const products = Array.isArray(responseData)
    ? responseData
    : responseData?.products || responseData?.data?.products;

  if (!Array.isArray(products)) {
    throw new Error('La respuesta del catálogo no contiene una lista de productos.');
  }

  const productIds = new Map();
  products.forEach((product) => {
    const productId = product.id || product.productId;
    if (!productId) return;

    const nameKey = normalizeProductKey(product.name);
    if (nameKey) productIds.set(`name:${nameKey}`, productId);

    [product.sku, product.localId, product.clientId, product.id].forEach((alias) => {
      if (alias) productIds.set(`id:${alias}`, productId);
    });
  });

  return { products, productIds };
}

async function fetchWorkspaceProductCatalog(workspaceId) {
  const responseData = await requestJson(
    `/workspaces/${encodeURIComponent(workspaceId)}/products`
  );
  const catalog = buildProductCatalogMap(responseData);
  workspaceCatalogs.set(workspaceId, catalog);
  return catalog;
}

export function buildDemoCredentials({ businessName, ownerName, pin } = {}) {
  const normalizedBusinessName = String(businessName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const normalizedPin = String(pin || '');

  if (!/^\d{4}$/.test(normalizedPin)) {
    throw new Error('Se requiere un PIN de cuatro dígitos para iniciar sesión.');
  }

  return {
    email: `${normalizedBusinessName || 'comercio'}@mexicanada.demo`,
    name: ownerName || businessName || 'Comerciante',
    password: `mexicanada-${normalizedPin}`,
  };
}

/** Módulos mínimos que necesita el mostrador para vender y cobrar. */
const REQUIRED_BACKEND_KEYS = ['ventas', 'inventario', 'cobros'];

/** Frases con las que se le pide al asistente cada módulo cuando hay que instalarlo sin pasar por la propuesta. */
const MODULE_PHRASES = {
  ventas: 'Quiero ventas',
  inventario: 'Quiero inventario',
  cobros: 'Quiero cobros con CoDi',
  resumen: 'Quiero un resumen de ingresos',
  clientes: 'Quiero llevar a mis clientes con fiado y abonos',
  gastos: 'Quiero anotar mis gastos',
  corte: 'Quiero el corte de caja para cuadrar el efectivo',
};
const CATEGORY_STORAGE_KEY = 'mexicanada_product_categories';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MX_TIMEZONE = 'America/Mexico_City';

const ws = (workspaceId) => `/workspaces/${encodeURIComponent(workspaceId)}`;

function readStoredCategories() {
  try {
    return JSON.parse(window.localStorage.getItem(CATEGORY_STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/** El backend no guarda categorías: se recuerdan en este dispositivo (por id o por nombre). */
export function rememberProductCategory(productId, category) {
  if (!productId || !category) return;
  try {
    const stored = readStoredCategories();
    stored[productId] = category;
    window.localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Solo se pierde la etiqueta de categoría; el producto sí queda guardado.
  }
}

function categoryFor(product) {
  const stored = readStoredCategories();
  if (stored[product.id]) return stored[product.id];
  const seeded = THEME_CONFIG.initialData.products.find(
    (item) => normalizeProductKey(item.name) === normalizeProductKey(product.name)
  );
  return seeded?.category || 'General';
}

function toUiProduct(product) {
  return {
    id: product.id,
    name: product.name,
    price: centsToPesos(product.priceCents),
    stock: product.stock,
    category: categoryFor(product),
  };
}

function formatTime(isoDate) {
  const date = isoDate ? new Date(isoDate) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return safeDate.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: MX_TIMEZONE,
  });
}

function todayInMexico(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: MX_TIMEZONE });
}

// Una sola sesión "actual": evita crear dos negocios si dos pantallas la piden a la vez.
let currentSession = null;
let currentRecommendation = null;

/** Cuenta + negocio. Devuelve el id del negocio (workspace) y lo crea si es la primera vez. */
export function startLiveSession(profile) {
  const credentials = buildDemoCredentials(profile);
  const key = `${credentials.email}|${credentials.password}`;
  if (currentSession?.key === key) return currentSession.promise;

  const promise = openLiveSession(profile, credentials);
  currentSession = { key, promise };
  promise.catch(() => {
    if (currentSession?.promise === promise) currentSession = null;
  });
  return promise;
}

async function openLiveSession(profile, credentials) {

  try {
    await requestJson('/auth/register', { method: 'POST', body: credentials });
  } catch (error) {
    if (error.status !== 409) throw error;
    try {
      await requestJson('/auth/login', {
        method: 'POST',
        body: { email: credentials.email, password: credentials.password },
      });
    } catch (loginError) {
      if (loginError.status === 401) {
        throw new Error(
          'Ese negocio ya existe con otro PIN. Usa el PIN con el que lo creaste.',
          { cause: loginError }
        );
      }
      throw loginError;
    }
  }

  const list = await requestJson('/workspaces');
  let workspace = list?.workspaces?.[0];
  if (!workspace) {
    const created = await requestJson('/workspaces', {
      method: 'POST',
      body: {
        name: String(profile.businessName || 'Mi negocio').trim().slice(0, 100),
        kind: 'comercial',
      },
    });
    workspace = created?.workspace;
  }
  if (!workspace?.id) {
    throw new Error('No se pudo abrir el negocio en el servidor.');
  }
  return workspace.id;
}

async function installedBackendKeys(workspaceId) {
  const response = await requestJson(`${ws(workspaceId)}/widgets`);
  return new Set(
    (response?.widgets || []).filter((w) => w.status === 'active').map((w) => w.id)
  );
}

/** Pide a la IA una propuesta de módulos para lo que dijo la persona. No instala nada. */
export async function requestAssistantProposal(workspaceId, profile) {
  const text = `Mi negocio se llama ${String(profile.businessName || '').trim()}. ${String(profile.prompt || '').trim()}`
    .trim()
    .slice(0, 1000);
  const reply = await requestJson(`${ws(workspaceId)}/assistant/messages`, {
    method: 'POST',
    body: { text },
  });
  return reply;
}

export async function approveAssistantProposal(workspaceId, proposalId, backendKeys) {
  return requestJson(`${ws(workspaceId)}/proposals/${encodeURIComponent(proposalId)}/approve`, {
    method: 'POST',
    body: { widgetIds: backendKeys },
  });
}

/**
 * Asegura que estén instalados los módulos pedidos. Si falta alguno (por ejemplo, un negocio que
 * nunca pasó por la propuesta), se los pide al asistente y se aprueban SOLO los que faltan.
 */
export async function ensureBackendModules(workspaceId, requiredKeys = REQUIRED_BACKEND_KEYS) {
  const active = await installedBackendKeys(workspaceId);
  const missing = requiredKeys.filter((key) => !active.has(key));
  if (missing.length === 0) return;

  const reply = await requestJson(`${ws(workspaceId)}/assistant/messages`, {
    method: 'POST',
    body: { text: missing.map((key) => MODULE_PHRASES[key]).filter(Boolean).join(', ') },
  });
  const proposal = reply?.proposal;
  if (proposal) {
    const offered = new Set(proposal.items.map((item) => item.widgetId));
    const toApprove = requiredKeys.filter((key) => offered.has(key) && !active.has(key));
    if (toApprove.length > 0) await approveAssistantProposal(workspaceId, proposal.id, toApprove);
  }

  const after = await installedBackendKeys(workspaceId);
  const stillMissing = requiredKeys.filter((key) => !after.has(key));
  if (stillMissing.length > 0) {
    throw new Error(`No se pudieron activar estos módulos: ${stillMissing.join(', ')}.`);
  }
}

async function fetchProducts(workspaceId) {
  const response = await requestJson(`${ws(workspaceId)}/products`);
  return (response?.products || []).filter((product) => product.active !== false);
}

/** Negocio nuevo y vacío: se carga el catálogo de ejemplo para poder vender de inmediato. */
async function seedProductsIfEmpty(workspaceId, products) {
  if (products.length > 0) return products;
  for (const product of THEME_CONFIG.initialData.products) {
    const created = await requestJson(`${ws(workspaceId)}/products`, {
      method: 'POST',
      body: {
        name: product.name,
        priceCents: pesosToCents(product.price),
        stock: product.stock,
      },
    });
    rememberProductCategory(created?.product?.id, product.category);
  }
  return fetchProducts(workspaceId);
}

export async function fetchLiveProducts(workspaceId) {
  const products = await fetchProducts(workspaceId);
  return products.map(toUiProduct);
}

/** Ingresos CONFIRMADOS de hoy y últimos pagos CoDi. Si un módulo no está activo, se devuelve vacío. */
export async function fetchLiveDayFigures(workspaceId) {
  const today = todayInMexico();
  const [summary, recent] = await Promise.all([
    requestJson(`${ws(workspaceId)}/summary?from=${today}&to=${today}`).catch(() => null),
    requestJson(`${ws(workspaceId)}/charges/recent`).catch(() => null),
  ]);

  const transactions = (recent?.payments || []).map((payment) => ({
    id: payment.saleId,
    concept: payment.description || 'Cobro CoDi confirmado',
    amount: centsToPesos(payment.totalCents),
    time: formatTime(payment.paidAt),
    createdAt: payment.paidAt || new Date().toISOString(),
    status: 'confirmed',
  }));
  let todayRevenue;
  if (summary) {
    todayRevenue = centsToPesos(summary.confirmed?.totalCents);
  } else {
    // Sin el módulo de resumen no hay /summary: se suman las ventas pagadas hoy (CoDi, efectivo y fiados ya liquidados).
    const paidSales = await requestJson(`${ws(workspaceId)}/sales?status=paid`).catch(() => null);
    todayRevenue = paidSales
      ? (paidSales.sales || [])
          .filter((sale) => sale.paidAt && todayInMexico(new Date(sale.paidAt)) === today)
          .reduce((total, sale) => total + centsToPesos(sale.totalCents), 0)
      : transactions.reduce((total, tx) => total + tx.amount, 0);
  }

  return { todayRevenue, transactions };
}

/** Toda la información viva que pinta el tablero. */
export async function loadLiveSnapshot(workspaceId, { seed = false } = {}) {
  let products = await fetchProducts(workspaceId).catch((error) => {
    if (error.code === 'widget_not_active') return [];
    throw error;
  });
  if (seed) products = await seedProductsIfEmpty(workspaceId, products);
  const figures = await fetchLiveDayFigures(workspaceId);
  return { products: products.map(toUiProduct), ...figures };
}

export async function registerOrLoginDemoSession(profile) {
  if (USE_MOCK) {
    return { workspaceId: null, productIdMap: {}, products: [], todayRevenue: 0, transactions: [] };
  }

  const workspaceId = await startLiveSession(profile);
  await ensureBackendModules(workspaceId);
  const snapshot = await loadLiveSnapshot(workspaceId, { seed: true });
  workspaceCatalogs.delete(workspaceId);
  return { workspaceId, productIdMap: {}, ...snapshot };
}

/** Recomendación de la IA para la pantalla "Confirma tu espacio" (una por perfil). */
export function requestLiveRecommendation(profile) {
  const credentials = buildDemoCredentials(profile);
  const key = `${credentials.email}|${credentials.password}|${profile.businessName}|${profile.prompt}`;
  if (currentRecommendation?.key === key) return currentRecommendation.promise;

  const promise = (async () => {
    const workspaceId = await startLiveSession(profile);
    const reply = await requestAssistantProposal(workspaceId, profile);
    const installed = await installedBackendKeys(workspaceId);
    return { workspaceId, ...adaptAssistantReply(reply, installed) };
  })();
  currentRecommendation = { key, promise };
  promise.catch(() => {
    if (currentRecommendation?.promise === promise) currentRecommendation = null;
  });
  return promise;
}

/** Tras aprobar o cerrar sesión, la propuesta vieja ya no debe reutilizarse. */
export function forgetLiveRecommendation() {
  currentRecommendation = null;
}

export async function createLiveProduct(workspaceId, { name, price, stock, category }) {
  const response = await requestJson(`${ws(workspaceId)}/products`, {
    method: 'POST',
    body: { name, priceCents: pesosToCents(price), stock: Math.max(0, Number(stock) || 0) },
  });
  rememberProductCategory(response?.product?.id, category);
  return response?.product;
}

export async function adjustLiveStock(workspaceId, productId, delta) {
  return requestJson(`${ws(workspaceId)}/products/${encodeURIComponent(productId)}/stock`, {
    method: 'POST',
    body: { delta },
  });
}

export async function logoutLiveSession() {
  currentSession = null;
  currentRecommendation = null;
  if (USE_MOCK) return;
  await requestJson('/auth/logout', { method: 'POST' }).catch(() => {});
}

function makeMockCharge({ items, fallbackAmountMxn, businessName, concept }) {
  const transactionId = `CODI-${Math.floor(1000 + Math.random() * 9000)}`;
  const totalAmount =
    fallbackAmountMxn ??
    items.reduce(
      (total, item) => total + Number(item.price || 0) * Number(item.quantity || 0),
      0
    );

  return {
    transactionId,
    businessName,
    totalAmount,
    items,
    customConcept: concept,
  };
}

/** Traduce los artículos de la cuenta a productos del backend (por id, o por nombre si el id es local). */
async function resolveBackendItems(workspaceId, items) {
  let catalog = null;
  const backendItems = [];
  for (const item of items) {
    if (UUID_PATTERN.test(String(item.id))) {
      backendItems.push({ productId: item.id, qty: item.quantity });
      continue;
    }
    // Productos con id local (catálogo de ejemplo): se buscan por nombre en el backend.
    if (!catalog) {
      catalog = workspaceCatalogs.get(workspaceId) || (await fetchWorkspaceProductCatalog(workspaceId));
    }
    const productId =
      catalog.productIds.get(`id:${item.id}`) ||
      catalog.productIds.get(`name:${normalizeProductKey(item.name)}`);
    if (!productId) {
      throw new Error(
        `No se encontró "${item.name}" en el catálogo del backend. Sincroniza el producto antes de cobrarlo.`
      );
    }
    backendItems.push({ productId, qty: item.quantity });
  }
  return backendItems;
}


export async function initiateCodiCharge({
  workspaceId,
  items = [],
  fallbackAmountMxn,
  extraAmountMxn,
  concept,
  businessName,
}) {
  if (USE_MOCK) {
    return makeMockCharge({ items, fallbackAmountMxn, businessName, concept });
  }

  if (!workspaceId) {
    throw new Error('No hay una sesión de negocio activa para crear el cobro.');
  }

  const normalizedItems = Array.isArray(items) ? items : [];
  const base = ws(workspaceId);
  let createdSale;
  let chargeResponse;

  if (normalizedItems.length > 0) {
    const backendItems = await resolveBackendItems(workspaceId, normalizedItems);

    if (Number(extraAmountMxn) > 0) {
      // Productos + monto libre (p. ej. un combo sin registrar): una sola venta y un solo QR.
      chargeResponse = await requestJson(`${base}/charges`, {
        method: 'POST',
        body: formatCreateCustomChargeRequest({
          amountMxn: extraAmountMxn,
          concept: concept || 'Cobro libre',
          items: backendItems,
        }),
      });
      createdSale = chargeResponse?.sale;
    } else {
      const createdSaleResponse = await requestJson(`${base}/sales`, {
        method: 'POST',
        body: formatCreateSaleRequest(backendItems),
      });
      createdSale = createdSaleResponse?.sale || createdSaleResponse;
      if (!createdSale?.id) {
        throw new Error('La respuesta de creación de venta no incluyó sale.id.');
      }
      chargeResponse = await requestJson(`${base}/sales/${encodeURIComponent(createdSale.id)}/charge`, {
        method: 'POST',
      });
    }
  } else {
    if (!Number.isFinite(Number(fallbackAmountMxn)) || Number(fallbackAmountMxn) <= 0) {
      throw new Error('El monto del cobro libre debe ser mayor que cero.');
    }
    // Cobro libre: una sola llamada crea la venta de una línea y su QR.
    chargeResponse = await requestJson(`${base}/charges`, {
      method: 'POST',
      body: formatCreateCustomChargeRequest({
        amountMxn: fallbackAmountMxn,
        concept: concept || 'Cobro rápido directo',
      }),
    });
    createdSale = chargeResponse?.sale;
  }

  const responseSale = chargeResponse?.sale || {};
  const normalizedCharge = parseCodiChargeResponse({
    ...chargeResponse,
    sale: { ...createdSale, ...responseSale },
  });

  return {
    ...normalizedCharge,
    saleId: normalizedCharge.saleId || createdSale.id,
    workspaceId,
    businessName,
    concept: concept || createdSale.concept || '',
    items: normalizedItems,
  };
}

export async function refreshCodiCharge(workspaceId, saleId) {
  if (USE_MOCK) {
    throw new Error('La actualización de cobros solo está disponible con el backend activo.');
  }

  const response = await requestJson(
    `/workspaces/${encodeURIComponent(workspaceId)}/sales/${encodeURIComponent(saleId)}/charge/refresh`,
    { method: 'POST' }
  );
  return parseCodiChargeResponse(response);
}

export function pollCodiChargeStatus({ workspaceId, saleId, onUpdate, onError }) {
  if (USE_MOCK) return () => {};

  let isStopped = false;
  let requestInFlight = false;
  let intervalId = null;

  const stopPolling = () => {
    isStopped = true;
    if (intervalId !== null) clearInterval(intervalId);
  };

  const pollOnce = async () => {
    if (isStopped || requestInFlight) return;
    requestInFlight = true;

    try {
      const response = await requestJson(
        `/workspaces/${encodeURIComponent(workspaceId)}/sales/${encodeURIComponent(saleId)}/charge`
      );
      if (isStopped) return;

      const charge = parseCodiChargeResponse(response);
      onUpdate(charge);
      if (TERMINAL_SALE_STATUSES.has(charge.saleStatus)) stopPolling();
    } catch (error) {
      if (!isStopped) {
        if (onError) onError(error);
        else console.error('No se pudo consultar el estado del cobro CoDi.', error);
      }
    } finally {
      requestInFlight = false;
    }
  };

  void pollOnce();
  intervalId = setInterval(pollOnce, 2500);
  return stopPolling;
}


/* ------------------------------------------------------------------------------------------------
 * Efectivo, fiado, clientes, gastos y corte de caja (módulos clientes / gastos / corte)
 * ---------------------------------------------------------------------------------------------- */

/** Instala en el servidor un módulo que se activó desde "Mis módulos" y aún no estaba instalado. */
const pendingInstalls = new Map();
export function installLiveModule(workspaceId, backendKey) {
  if (USE_MOCK) return Promise.resolve();
  // Varias tarjetas pueden pedir el mismo módulo a la vez: se instala una sola vez.
  const key = `${workspaceId}:${backendKey}`;
  if (!pendingInstalls.has(key)) {
    const install = ensureBackendModules(workspaceId, [backendKey]).finally(() => pendingInstalls.delete(key));
    pendingInstalls.set(key, install);
  }
  return pendingInstalls.get(key);
}

/** Crea una venta en el servidor con los artículos de la cuenta (+ un monto libre opcional). */
async function createBackendSale(workspaceId, items, extraAmountMxn, extraConcept) {
  const backendItems = await resolveBackendItems(workspaceId, items);
  const body = { items: backendItems };
  if (Number(extraAmountMxn) > 0) {
    body.extra = {
      amountCents: pesosToCents(extraAmountMxn),
      concept: String(extraConcept || 'Cobro libre').trim().slice(0, 40),
    };
  }
  const response = await requestJson(`${ws(workspaceId)}/sales`, { method: 'POST', body });
  const sale = response?.sale || response;
  if (!sale?.id) throw new Error('La respuesta de creación de venta no incluyó sale.id.');
  return sale;
}

/** Cobro en efectivo: el servidor calcula el cambio; aquí solo se dice cuánto recibió el negocio. */
export async function chargeInCash({ workspaceId, items, extraAmountMxn, extraConcept, receivedMxn }) {
  if (USE_MOCK) return mockChargeInCash({ items, extraAmountMxn, receivedMxn });
  const sale = await createBackendSale(workspaceId, items, extraAmountMxn, extraConcept);
  const received = receivedMxn === undefined || receivedMxn === null || receivedMxn === ''
    ? sale.totalCents
    : pesosToCents(receivedMxn);
  const paid = await requestJson(`${ws(workspaceId)}/sales/${encodeURIComponent(sale.id)}/pay-cash`, {
    method: 'POST',
    body: { receivedCents: received },
  });
  return {
    saleId: sale.id,
    totalMxn: centsToPesos(sale.totalCents),
    changeMxn: centsToPesos(paid?.changeCents || 0),
  };
}

/** Fiado: la mercancía sale ahora y queda como deuda del cliente hasta que abone. */
export async function chargeOnCredit({ workspaceId, items, extraAmountMxn, extraConcept, clientId }) {
  if (USE_MOCK) return mockChargeOnCredit({ items, extraAmountMxn, clientId });
  const sale = await createBackendSale(workspaceId, items, extraAmountMxn, extraConcept);
  const out = await requestJson(`${ws(workspaceId)}/sales/${encodeURIComponent(sale.id)}/fiado`, {
    method: 'POST',
    body: { clientId },
  });
  return {
    saleId: sale.id,
    totalMxn: centsToPesos(sale.totalCents),
    owesMxn: centsToPesos(out?.client?.owesCents || 0),
  };
}

const adaptClient = (client) => ({
  id: client.id,
  name: client.name,
  phone: client.phone || '',
  creditLimit: client.creditLimitCents === null || client.creditLimitCents === undefined
    ? null
    : centsToPesos(client.creditLimitCents),
  owes: centsToPesos(client.owesCents || 0),
  active: client.active !== false,
});

export async function fetchClients(workspaceId) {
  if (USE_MOCK) return mockFetchClients();
  const response = await requestJson(`${ws(workspaceId)}/clients`);
  return (response?.clients || []).filter((client) => client.active !== false).map(adaptClient);
}

export async function createClient(workspaceId, { name, phone, creditLimit }) {
  if (USE_MOCK) return mockCreateClient({ name, phone, creditLimit });
  const body = { name: String(name).trim() };
  if (String(phone || '').trim()) body.phone = String(phone).trim();
  if (creditLimit !== undefined && creditLimit !== null && creditLimit !== '') {
    body.creditLimitCents = pesosToCents(creditLimit);
  }
  const response = await requestJson(`${ws(workspaceId)}/clients`, { method: 'POST', body });
  return adaptClient(response.client);
}

/** Ventas fiadas con saldo de un cliente, para registrar abonos. */
export async function fetchClientDebt(workspaceId, clientId) {
  if (USE_MOCK) return mockFetchClientDebt(clientId);
  const response = await requestJson(`${ws(workspaceId)}/clients/${encodeURIComponent(clientId)}`);
  return {
    client: adaptClient(response.client),
    openSales: (response.openSales || []).map((sale) => ({
      saleId: sale.saleId,
      total: centsToPesos(sale.totalCents),
      paid: centsToPesos(sale.paidCents),
      balance: centsToPesos(sale.balanceCents),
      creditedAt: sale.creditedAt,
    })),
  };
}

/** Abono a una venta fiada. El requestId evita que un reintento se registre dos veces. */
export async function registerClientAbono(workspaceId, saleId, amountMxn) {
  if (USE_MOCK) return mockRegisterAbono(saleId, amountMxn);
  const requestId = (globalThis.crypto?.randomUUID?.() || undefined);
  const response = await requestJson(`${ws(workspaceId)}/sales/${encodeURIComponent(saleId)}/abonos`, {
    method: 'POST',
    body: { amountCents: pesosToCents(amountMxn), ...(requestId ? { requestId } : {}) },
  });
  return {
    status: response?.sale?.status,
    balance: centsToPesos(response?.sale?.balanceCents || 0),
  };
}

const adaptExpense = (expense) => ({
  id: expense.id,
  concept: expense.concept,
  category: expense.category || '',
  amount: centsToPesos(expense.amountCents),
  method: expense.method,
  spentOn: expense.spentOn,
  voided: Boolean(expense.voidedAt),
});

export async function fetchExpenses(workspaceId, { from, to } = {}) {
  if (USE_MOCK) return mockFetchExpenses();
  const query = new URLSearchParams();
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  const suffix = query.toString() ? `?${query}` : '';
  const response = await requestJson(`${ws(workspaceId)}/expenses${suffix}`);
  return {
    expenses: (response?.expenses || []).map(adaptExpense),
    total: centsToPesos(response?.totals?.totalCents || 0),
    cashTotal: centsToPesos(response?.totals?.cashCents || 0),
  };
}

export async function createExpense(workspaceId, { concept, amount, method, category }) {
  if (USE_MOCK) return mockCreateExpense({ concept, amount, method, category });
  const body = {
    concept: String(concept).trim(),
    amountCents: pesosToCents(amount),
    method: method === 'other' ? 'other' : 'cash',
  };
  if (String(category || '').trim()) body.category = String(category).trim();
  const response = await requestJson(`${ws(workspaceId)}/expenses`, { method: 'POST', body });
  return adaptExpense(response.expense);
}

export async function voidExpense(workspaceId, expenseId, reason) {
  if (USE_MOCK) return mockVoidExpense(expenseId);
  const response = await requestJson(`${ws(workspaceId)}/expenses/${encodeURIComponent(expenseId)}/void`, {
    method: 'POST',
    body: { reason },
  });
  return adaptExpense(response.expense);
}

const adaptBreakdown = (breakdown = {}) =>
  Object.fromEntries(
    ['cashSales', 'abonos', 'cashExpenses', 'codiSales', 'fiadoGiven'].map((key) => [
      key,
      { count: breakdown[key]?.count || 0, total: centsToPesos(breakdown[key]?.totalCents || 0) },
    ])
  );

export async function previewCashCut(workspaceId, openingMxn) {
  if (USE_MOCK) return mockPreviewCashCut(openingMxn);
  const opening = pesosToCents(openingMxn || 0);
  const response = await requestJson(`${ws(workspaceId)}/cash-cuts/preview?openingCents=${opening}`);
  return {
    day: response.day,
    opening: centsToPesos(response.openingCents),
    expected: centsToPesos(response.expectedCents),
    breakdown: adaptBreakdown(response.breakdown),
  };
}

export async function createCashCut(workspaceId, { openingMxn, countedMxn, note }) {
  if (USE_MOCK) return mockCreateCashCut({ openingMxn, countedMxn });
  const body = { openingCents: pesosToCents(openingMxn || 0), countedCents: pesosToCents(countedMxn) };
  if (String(note || '').trim()) body.note = String(note).trim();
  const response = await requestJson(`${ws(workspaceId)}/cash-cuts`, { method: 'POST', body });
  const cut = response.cut;
  return {
    id: cut.id,
    day: cut.day,
    expected: centsToPesos(cut.expectedCents),
    counted: centsToPesos(cut.countedCents),
    difference: centsToPesos(cut.differenceCents),
    result: cut.result,
  };
}

export async function fetchCashCuts(workspaceId) {
  if (USE_MOCK) return mockFetchCashCuts();
  const response = await requestJson(`${ws(workspaceId)}/cash-cuts`);
  return (response?.cuts || []).map((cut) => ({
    id: cut.id,
    day: cut.day,
    expected: centsToPesos(cut.expectedCents),
    counted: centsToPesos(cut.countedCents),
    difference: centsToPesos(cut.differenceCents),
    result: cut.result,
  }));
}


const METHOD_LABELS = { codi: 'Cobro CoDi', cash: 'Venta en efectivo', fiado: 'Venta fiada' };

/**
 * Resumen del día y bitácora de ventas de TODOS los métodos (CoDi, efectivo y fiado).
 * Los módulos que no estén instalados simplemente no aportan su parte.
 */
export async function fetchDayOverview(workspaceId, codiTransactions = []) {
  const codiLedger = codiTransactions.map((tx) => ({
    id: tx.id, concept: tx.concept, amount: tx.amount, method: 'codi', status: 'paid',
    createdAt: tx.createdAt, time: tx.time,
  }));

  if (USE_MOCK) {
    const mock = mockDaySummary();
    const extra = mockLedger().map((row) => ({ ...row, time: formatTime(row.createdAt) }));
    const ledger = [...codiLedger, ...extra].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const codiSum = codiLedger.reduce((total, row) => total + Number(row.amount || 0), 0);
    return { summary: { ...mock, codi: codiSum }, ledger };
  }

  const today = todayInMexico();
  const isToday = (iso) => iso && todayInMexico(new Date(iso)) === today;
  const [paid, credit, clients, expenses] = await Promise.all([
    requestJson(`${ws(workspaceId)}/sales?status=paid`).catch(() => null),
    requestJson(`${ws(workspaceId)}/sales?status=on_credit`).catch(() => null),
    requestJson(`${ws(workspaceId)}/clients`).catch(() => null),
    requestJson(`${ws(workspaceId)}/expenses?from=${today}&to=${today}`).catch(() => null),
  ]);

  const paidSales = paid?.sales || [];
  const creditSales = credit?.sales || [];
  const toRow = (sale, status) => ({
    id: sale.id,
    concept: METHOD_LABELS[sale.paymentMethod] || 'Venta',
    amount: centsToPesos(sale.totalCents),
    method: sale.paymentMethod === 'cash' || sale.paymentMethod === 'fiado' ? sale.paymentMethod : 'codi',
    status,
    createdAt: sale.paidAt || sale.createdAt,
    time: formatTime(sale.paidAt || sale.createdAt),
  });
  const known = new Map(codiLedger.map((row) => [row.id, row]));
  const rows = [
    ...paidSales.map((sale) => {
      const row = toRow(sale, 'paid');
      const codi = known.get(sale.id);
      return codi ? { ...row, concept: codi.concept } : row;
    }),
    ...creditSales.map((sale) => toRow(sale, 'credit')),
  ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const sumToday = (list, method) =>
    list
      .filter((sale) => isToday(sale.paidAt || sale.createdAt) && (sale.paymentMethod || 'codi') === method)
      .reduce((total, sale) => total + centsToPesos(sale.totalCents), 0);

  const receivable = clients
    ? (clients.clients || []).reduce((total, client) => total + centsToPesos(client.owesCents || 0), 0)
    : creditSales.reduce((total, sale) => total + centsToPesos(sale.totalCents), 0);

  return {
    summary: {
      cash: sumToday(paidSales, 'cash'),
      codi: sumToday(paidSales, 'codi'),
      fiado: sumToday(creditSales, 'fiado'),
      receivable,
      expenses: expenses ? centsToPesos(expenses.totals?.totalCents || 0) : null,
    },
    ledger: rows,
  };
}
