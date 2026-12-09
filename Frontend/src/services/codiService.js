import { THEME_CONFIG } from '../config/themeConfig';
import {
  formatCreateCustomSaleRequest,
  formatCreateSaleRequest,
  parseCodiChargeResponse,
} from './apiContract';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

const workspaceCatalogs = new Map();
const TERMINAL_SALE_STATUSES = new Set(['paid', 'expired', 'cancelled']);

function getApiUrl(path) {
  return `${API_BASE_URL.replace(/\/+$/, '')}${path}`;
}

async function requestJson(path, { method = 'GET', body } = {}) {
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
      responseData?.message ||
        `La API respondió con ${response.status} al consultar ${path}.`
    );
    error.status = response.status;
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

function getWorkspaceId(authResponse) {
  return (
    authResponse?.workspaceId ||
    authResponse?.workspace?.id ||
    authResponse?.user?.workspaceId ||
    authResponse?.user?.workspace?.id ||
    authResponse?.data?.workspaceId ||
    authResponse?.data?.workspace?.id ||
    null
  );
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
    password: `mx-${normalizedPin}`,
  };
}

export async function registerOrLoginDemoSession(profile) {
  if (USE_MOCK) {
    return { workspaceId: null, productIdMap: {}, products: [] };
  }

  const credentials = buildDemoCredentials(profile);
  let authResponse;

  try {
    authResponse = await requestJson('/auth/register', {
      method: 'POST',
      body: credentials,
    });
  } catch (error) {
    if (error.status !== 409) throw error;
    authResponse = await requestJson('/auth/login', {
      method: 'POST',
      body: {
        email: credentials.email,
        password: credentials.password,
      },
    });
  }

  const workspaceId = getWorkspaceId(authResponse);
  if (!workspaceId) {
    throw new Error('La respuesta de autenticación no incluyó el workspaceId.');
  }

  const { products, productIds } = await fetchWorkspaceProductCatalog(workspaceId);
  const productIdMap = {};
  THEME_CONFIG.initialData.products.forEach((product) => {
    const productId =
      productIds.get(`id:${product.id}`) ||
      productIds.get(`name:${normalizeProductKey(product.name)}`);
    if (productId) productIdMap[product.id] = productId;
  });

  return { workspaceId, productIdMap, products };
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

export async function initiateCodiCharge({
  workspaceId,
  items = [],
  fallbackAmountMxn,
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
  let createSaleRequest;

  if (normalizedItems.length > 0) {
    let catalog = workspaceCatalogs.get(workspaceId);
    if (!catalog) catalog = await fetchWorkspaceProductCatalog(workspaceId);

    const backendItems = normalizedItems.map((item) => {
      const productId =
        catalog.productIds.get(`id:${item.id}`) ||
        catalog.productIds.get(`name:${normalizeProductKey(item.name)}`);
      if (!productId) {
        throw new Error(
          `No se encontró "${item.name}" en el catálogo del backend. Sincroniza el producto antes de cobrarlo.`
        );
      }
      return { productId, qty: item.quantity };
    });
    createSaleRequest = formatCreateSaleRequest(backendItems);
  } else {
    if (!Number.isFinite(Number(fallbackAmountMxn)) || Number(fallbackAmountMxn) <= 0) {
      throw new Error('El monto del cobro libre debe ser mayor que cero.');
    }
    createSaleRequest = formatCreateCustomSaleRequest({
      amountMxn: fallbackAmountMxn,
      concept: concept || 'Cobro rápido directo',
    });
  }

  const salesPath = `/workspaces/${encodeURIComponent(workspaceId)}/sales`;
  const createdSaleResponse = await requestJson(salesPath, {
    method: 'POST',
    body: createSaleRequest,
  });
  const createdSale = createdSaleResponse?.sale || createdSaleResponse;
  if (!createdSale?.id) {
    throw new Error('La respuesta de creación de venta no incluyó sale.id.');
  }

  const chargeResponse = await requestJson(
    `${salesPath}/${encodeURIComponent(createdSale.id)}/charge`,
    { method: 'POST' }
  );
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
