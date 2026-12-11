/**
 * ============================================================================
 * CAPA CENTRALIZADA DE CONTRATO BACKEND — MEXICANADA
 * ============================================================================
 * Este archivo actúa como traductor único entre el Backend (Node.js + IA + Pey/CoDi)
 * y los componentes visuales del Frontend.
 *
 * REGLA DE ARQUITECTURA:
 * Ningún componente visual (.jsx) debe escribir en duro llaves crudas del JSON
 * del backend (como "inventario", "ventas", "cobros", "resumen"). Toda la
 * comunicación pasa por los diccionarios y funciones adaptadoras aquí definidas.
 */

// [EDITABLE - CONTRATO BACKEND]: Modificar aquí si cambia el nombre de las llaves
// que envía el backend en Node.js (ej. cambiar "inventario" por "stock_module").
export const WIDGET_KEYS_MAP = {
  inventario: {
    uiId: 'inventory',
    backendKey: 'inventario',
    title: 'Inventario Express',
    subtitle: 'Controla existencias al instante y evita quedarte sin mercancía.',
    badgeText: 'Stock en vivo',
    iconName: 'Package',
    accentColor: '#094909',
  },
  ventas: {
    uiId: 'pos_sales',
    backendKey: 'ventas',
    title: 'Punto de Venta Rápido',
    subtitle: 'Toca tus productos para armar la cuenta en segundos.',
    badgeText: 'Mostrador táctil',
    iconName: 'ShoppingBag',
    accentColor: '#163a96',
  },
  cobros: {
    uiId: 'codi_payments',
    backendKey: 'cobros',
    title: 'Cobros CoDi sin comisión',
    subtitle: 'Genera QR bancarios al momento y revisa tus pagos recibidos.',
    badgeText: '0% comisión',
    iconName: 'QrCode',
    accentColor: '#163a96',
  },
  resumen: {
    uiId: 'daily_metrics',
    backendKey: 'resumen',
    title: 'Resumen de ingresos del día',
    subtitle: 'Visualiza tu corte diario, ticket promedio y ventas confirmadas.',
    badgeText: 'Corte al día',
    iconName: 'TrendingUp',
    accentColor: '#a6160b',
  },
  clientes: {
    uiId: 'clients_credit',
    backendKey: 'clientes',
    title: 'Clientes y fiado',
    subtitle: 'Anota a tus clientes de confianza, fía y registra sus abonos.',
    badgeText: 'Libreta de fiado',
    iconName: 'Users',
    accentColor: '#163a96',
  },
  gastos: {
    uiId: 'expenses_tracker',
    backendKey: 'gastos',
    title: 'Gastos del negocio',
    subtitle: 'Anota lo que gastas y sabe cuánto te queda de verdad.',
    badgeText: 'Control de gastos',
    iconName: 'Receipt',
    accentColor: '#a6160b',
  },
  corte: {
    uiId: 'cash_cut',
    backendKey: 'corte',
    title: 'Corte de caja',
    subtitle: 'Cierra el día y revisa si el efectivo de la caja cuadra.',
    badgeText: 'Caja al día',
    iconName: 'Calculator',
    accentColor: '#094909',
  },
};

/**
 * Orden de presentación garantizado para la UI cuando se iteran los widgets.
 */
export const ORDERED_BACKEND_KEYS = ['ventas', 'inventario', 'cobros', 'resumen', 'clientes', 'gastos', 'corte'];

/** Módulos que no vienen activados por defecto en una propuesta de muestra. */
const OPTIONAL_BACKEND_KEYS = new Set(['clientes', 'gastos', 'corte']);

/**
 * // [EDITABLE - CONTRATO BACKEND]: Modificar aquí si cambia la estructura JSON de Node.js.
 *
 * Traduce la respuesta cruda del endpoint de recomendación IA de Node.js
 * hacia un arreglo normalizado listo para renderizar en WidgetProposalScreen y Dashboard.
 *
 * @example
 * // JSON de ENTRADA esperado desde Node.js (POST /api/ai/recommend-widgets):
 * {
 *   "businessSummary": "Negocio de comida rápida con alta rotación",
 *   "recommendedWidgets": {
 *     "ventas": { "enabled": true, "reason": "Ideal para cobrar tacos rápido" },
 *     "inventario": { "enabled": true, "reason": "Controla atole y tortillas" },
 *     "cobros": { "enabled": true, "reason": "Cobra con QR sin comisión" },
 *     "resumen": { "enabled": false, "reason": "Opcional para cierre nocturno" }
 *   }
 * }
 *
 * // JSON de SALIDA normalizado para los componentes React:
 * {
 *   "summary": "Negocio de comida rápida con alta rotación",
 *   "widgets": [
 *     {
 *       "uiId": "pos_sales",
 *       "title": "Punto de Venta Rápido",
 *       "subtitle": "...",
 *       "iconName": "ShoppingBag",
 *       "accentColor": "#163a96",
 *       "enabled": true,
 *       "aiReason": "Ideal para cobrar tacos rápido"
 *     }
 *   ]
 * }
 */
export function adaptAIWidgetsResponse(rawBackendResponse) {
  const safeResponse = rawBackendResponse || {};
  const rawWidgets = safeResponse.recommendedWidgets || {};

  const widgets = ORDERED_BACKEND_KEYS.map((backendKey) => {
    const dictionaryEntry = WIDGET_KEYS_MAP[backendKey];
    const backendWidgetConfig = rawWidgets[backendKey] || {};

    return {
      uiId: dictionaryEntry.uiId,
      title: dictionaryEntry.title,
      subtitle: dictionaryEntry.subtitle,
      badgeText: dictionaryEntry.badgeText,
      iconName: dictionaryEntry.iconName,
      accentColor: dictionaryEntry.accentColor,
      enabled:
        typeof backendWidgetConfig.enabled === 'boolean'
          ? backendWidgetConfig.enabled
          : !OPTIONAL_BACKEND_KEYS.has(backendKey),
      aiReason:
        backendWidgetConfig.reason ||
        'Recomendado para agilizar la operación diaria de tu comercio.',
    };
  });

  return {
    summary:
      safeResponse.businessSummary ||
      'Configuración sugerida para iniciar cobros rápidos desde el primer día.',
    widgets,
  };
}

/** Del id de pantalla (p. ej. "pos_sales") a la llave del backend (p. ej. "ventas"). */
export function backendKeyFromUiId(uiId) {
  return ORDERED_BACKEND_KEYS.find((key) => WIDGET_KEYS_MAP[key].uiId === uiId) || null;
}

/**
 * Traduce la respuesta REAL del asistente (POST /workspaces/:id/assistant/messages):
 *   { reply, clarifyingQuestion?, proposal?: { id, summary, items: [{ widgetId, reason, source }] } }
 * a la lista de módulos que dibuja la pantalla de propuesta. Un módulo queda activado si la IA
 * lo propuso (o lo exige otro) o si ya estaba instalado. Si la IA no propuso ninguno de los cuatro
 * módulos del mostrador, se ofrecen todos para que la persona pueda empezar a vender.
 */
export function adaptAssistantReply(reply, installedBackendKeys = new Set()) {
  const proposal = reply?.proposal || null;
  const offered = new Map((proposal?.items || []).map((item) => [item.widgetId, item]));

  const widgets = ORDERED_BACKEND_KEYS.map((backendKey) => {
    const dictionaryEntry = WIDGET_KEYS_MAP[backendKey];
    const item = offered.get(backendKey);
    return {
      uiId: dictionaryEntry.uiId,
      backendKey,
      title: dictionaryEntry.title,
      subtitle: dictionaryEntry.subtitle,
      badgeText: dictionaryEntry.badgeText,
      iconName: dictionaryEntry.iconName,
      accentColor: dictionaryEntry.accentColor,
      enabled: Boolean(item) || installedBackendKeys.has(backendKey),
      aiReason: item?.reason || 'Recomendado para agilizar la operación diaria de tu comercio.',
    };
  });

  // Si la IA no entendió o no hay nada que recomendar, NO se activa nada por su cuenta:
  // se le pide a la persona que cuente mejor qué necesita.
  const needsMoreInfo = !widgets.some((widget) => widget.enabled);

  return {
    summary:
      proposal?.summary ||
      reply?.reply ||
      'Configuración sugerida para iniciar cobros rápidos desde el primer día.',
    needsMoreInfo,
    clarifyingQuestion: needsMoreInfo
      ? reply?.clarifyingQuestion ||
        reply?.reply ||
        '¿Qué vendes o qué te gustaría controlar? Por ejemplo: "vendo tamales y quiero cobrar con QR".'
      : '',
    widgets,
    proposalId: proposal?.id || null,
    /** Módulos que la propuesta ofrece de verdad (solo esos se pueden aprobar en ella). */
    offeredKeys: [...offered.keys()],
  };
}

/**
 * // [EDITABLE - CONTRATO BACKEND]: Modificar aquí si cambia la estructura JSON de Node.js.
 *
 * Simula la llamada al endpoint de IA en Node.js usando el texto dictado o
 * escrito por el comerciante en el Paso 4.
 *
 * // TODO: CONECTAR BACKEND NODE.JS - POST /api/ai/recommend-widgets
 * // Body esperado: { businessName: string, ownerName: string, prompt: string }
 * // Response esperada: { businessSummary: string, recommendedWidgets: Record<string, { enabled: boolean, reason: string }> }
 */
export function buildMockAIRecommendation(businessInfo) {
  const promptText = (businessInfo?.prompt || '').toLowerCase();

  const wantsFastPos =
    promptText.includes('tacos') ||
    promptText.includes('rápido') ||
    promptText.includes('rapido') ||
    promptText.includes('cobrar') ||
    promptText.length === 0;

  const wantsInventory =
    promptText.includes('inventario') ||
    promptText.includes('tiendita') ||
    promptText.includes('atole') ||
    promptText.includes('stock') ||
    promptText.includes('producto');

  const wantsMetrics =
    promptText.includes('ganancia') ||
    promptText.includes('servicio') ||
    promptText.includes('corte') ||
    promptText.includes('ingreso') ||
    promptText.includes('venta');

  const rawBackendPayload = {
    businessSummary: `Mostrador pensado para ${businessInfo?.businessName || 'tu negocio'} con operación ágil desde celular.`,
    recommendedWidgets: {
      ventas: {
        enabled: true,
        reason: wantsFastPos
          ? 'Te permite sumar productos en 1 toque cuando hay fila.'
          : 'Mantiene un botón rápido para cobrar productos o servicios.',
      },
      inventario: {
        enabled: wantsInventory || !wantsMetrics,
        reason: 'Descuenta existencias cada vez que confirmas un pago CoDi.',
      },
      cobros: {
        enabled: true,
        reason: 'Acepta transferencias CoDi al instante sin pagar comisiones.',
      },
      resumen: {
        enabled: wantsMetrics || !wantsInventory,
        reason: 'Muestra tu total cobrado del día y tu ticket promedio en vivo.',
      },
    },
  };

  return adaptAIWidgetsResponse(rawBackendPayload);
}

export function pesosToCents(pesos) {
  return Math.round(Number(pesos || 0) * 100);
}

export function centsToPesos(cents) {
  return (cents || 0) / 100;
}

/**
 * Crea el cuerpo de POST /workspaces/:workspaceId/sales para ventas de catálogo.
 * Los precios y totales se calculan exclusivamente en el backend.
 */
export function formatCreateSaleRequest(items = []) {
  return {
    items: items.map((item) => ({
      productId: item.productId || item.id,
      qty: Number(item.qty ?? item.quantity),
    })),
  };
}

/**
 * Cuerpo de POST /workspaces/:workspaceId/charges (cobro libre, sin productos).
 * El backend recibe el monto en centavos y un concepto de hasta 40 caracteres.
 */
export function formatCreateCustomChargeRequest({ amountMxn, concept, items }) {
  const body = {};
  if (amountMxn !== undefined && amountMxn !== null) body.amountCents = pesosToCents(amountMxn);
  if (Array.isArray(items) && items.length > 0) body.items = items;
  const cleanConcept = String(concept || '').trim().slice(0, 40);
  if (cleanConcept) body.concept = cleanConcept;
  return body;
}

/**
 * Normaliza las respuestas de creación/consulta de cobros de una venta.
 */
export function parseCodiChargeResponse(rawResponse) {
  const payload = rawResponse || {};
  const sale = payload.sale || payload;
  const charge = payload.charge || null;
  const latest =
    payload.latest ||
    payload.latestAttempt ||
    payload.latestCharge ||
    sale.latest ||
    sale.latestAttempt ||
    sale.latestCharge ||
    null;
  const cents = charge?.amountCents ?? latest?.amountCents ?? sale?.totalCents;
  const saleId = sale.id || payload.saleId || null;

  return {
    saleId,
    saleStatus: sale.status || payload.saleStatus || null,
    attemptId: charge?.attemptId || latest?.attemptId || null,
    attemptStatus: charge?.status || latest?.status || null,
    amountMxn: centsToPesos(cents),
    qrString: charge?.qrString ?? latest?.qrString ?? null,
    expiresAt: charge?.expiresAt ?? latest?.expiresAt ?? null,
    message: charge?.message ?? null,
    confirmedAt:
      charge?.confirmedAt ?? latest?.confirmedAt ?? sale.paidAt ?? null,
    referenceId:
      charge?.referenceId ||
      latest?.referenceId ||
      sale.referenceId ||
      sale.reference_id ||
      saleId,
  };
}

/**
 * // [EDITABLE - CONTRATO BACKEND]: Modificar aquí si cambia la estructura JSON de Node.js.
 *
 * Prepara la petición que el Frontend enviará a Node.js para generar un QR CoDi
 * real a través de la API de Pey.
 *
 * @example
 * // JSON de ENTRADA (estado del carrito en Frontend):
 * {
 *   "transactionId": "CODI-1732761234",
 *   "businessName": "Taquería La Güera",
 *   "totalAmount": 150,
 *   "items": [{ "id": "prod-1", "name": "Orden de Tacos", "quantity": 2, "price": 75 }]
 * }
 *
 * // JSON de SALIDA esperado por Node.js (POST /api/codi/create-charge):
 * {
 *   "reference_id": "CODI-1732761234",
 *   "merchant_label": "Taquería La Güera",
 *   "amount_mxn": 150,
 *   "currency": "MXN",
 *   "concept": "Cobro Mexicanada (2 artículos)",
 *   "line_items": [{ "sku": "prod-1", "qty": 2, "unit_price": 75 }]
 * }
 */
export function formatCodiChargeRequest(orderData) {
  const safeOrder = orderData || {};
  const items = Array.isArray(safeOrder.items) ? safeOrder.items : [];
  const totalQty = items.reduce((acc, item) => acc + (item.quantity || 0), 0);

  const conceptText =
    safeOrder.customConcept ||
    (totalQty > 0
      ? `Cobro ${safeOrder.businessName || 'Mexicanada'} (${totalQty} ${totalQty === 1 ? 'artículo' : 'artículos'})`
      : `Cobro directo ${safeOrder.businessName || 'Mexicanada'}`);

  return {
    reference_id: safeOrder.transactionId || `CODI-${Date.now()}`,
    merchant_label: safeOrder.businessName || 'Comercio Mexicanada',
    amount_mxn: Number(safeOrder.totalAmount || 0),
    currency: 'MXN',
    concept: conceptText,
    line_items: items.map((item) => ({
      sku: item.id,
      name: item.name,
      qty: item.quantity,
      unit_price: item.price,
    })),
  };
}

/**
 * // [EDITABLE - CONTRATO BACKEND]: Modificar aquí si cambia la estructura JSON de Node.js.
 *
 * Traduce el evento Webhook recibido desde Node.js / Pey CoDi hacia un estado
 * uniforme para la pantalla de cobro en vivo.
 *
 * @example
 * // JSON de ENTRADA esperado desde Webhook (POST /api/webhooks/pey-codi):
 * {
 *   "event": "codi.payment.confirmed",
 *   "reference_id": "CODI-9042",
 *   "paid_amount": 150.0,
 *   "confirmed_at": "2026-11-27T20:15:00Z"
 * }
 *
 * // JSON de SALIDA normalizado para el Frontend:
 * {
 *   "transactionId": "CODI-9042",
 *   "status": "confirmed",
 *   "paidAmount": 150.0,
 *   "confirmedAt": "2026-11-27T20:15:00Z"
 * }
 */
export function parseWebhookStatus(rawWebhookPayload) {
  const payload = rawWebhookPayload || {};
  const rawEvent = (payload.event || payload.status || '').toLowerCase();

  let normalizedStatus = 'pending';
  if (
    rawEvent.includes('confirm') ||
    rawEvent.includes('paid') ||
    rawEvent.includes('success') ||
    rawEvent === 'completed'
  ) {
    normalizedStatus = 'confirmed';
  } else if (rawEvent.includes('fail') || rawEvent.includes('cancel') || rawEvent.includes('expired')) {
    normalizedStatus = 'failed';
  }

  return {
    transactionId: payload.reference_id || payload.transactionId || '',
    status: normalizedStatus,
    paidAmount: Number(payload.paid_amount ?? payload.amount ?? 0),
    confirmedAt: payload.confirmed_at || new Date().toISOString(),
  };
}

/**
 * Utilidad auxiliar para consultar los IDs normalizados de widgets sin acoplar
 * las llaves crudas del backend en los componentes JSX.
 */
export const UI_WIDGET_IDS = {
  INVENTORY: WIDGET_KEYS_MAP.inventario.uiId,
  POS_SALES: WIDGET_KEYS_MAP.ventas.uiId,
  CODI_PAYMENTS: WIDGET_KEYS_MAP.cobros.uiId,
  DAILY_METRICS: WIDGET_KEYS_MAP.resumen.uiId,
  CLIENTS: WIDGET_KEYS_MAP.clientes.uiId,
  EXPENSES: WIDGET_KEYS_MAP.gastos.uiId,
  CASH_CUT: WIDGET_KEYS_MAP.corte.uiId,
};
