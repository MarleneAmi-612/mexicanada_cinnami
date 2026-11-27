# Contrato de API (para el frontend)

- JSON siempre; claves en **camelCase**. Dinero en **centavos** enteros (`5000` = $50.00).
- Sesión por cookie `mx_session` (httpOnly): el frontend debe enviar `credentials: 'include'` y estar en un
  origen listado en `CORS_ORIGINS`.
- Errores: `{ "error": { "code": "...", "message": "texto para mostrar", "details"?: ... } }`. Los `message` ya
  están en español y listos para mostrarse.
- Los ids son UUID. Fechas en ISO 8601.

## Flujo de la demo (en orden)

1. `POST /auth/register` → `POST /workspaces` (`kind: "comercial"`)
2. `POST /workspaces/:id/assistant/messages` con lo que dijo/escribió la persona → llega una **propuesta**
3. Mostrar la propuesta (cada módulo con su `reason`) → `POST .../proposals/:pid/approve`
4. `GET .../layout` → dibujar solo los módulos activos
5. Inventario: `POST .../products` · Venta: `POST .../sales` · Cobro: `POST .../sales/:id/charge`
6. Dibujar el QR con `charge.qrString` y consultar `GET .../sales/:id/charge` cada 2–3 s hasta `paid`
7. `GET .../summary`

## Auth

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /auth/register` | `{ email, name, password (≥8) }` | 201 `{ user: { id, email, name } }` |
| `POST /auth/login` | `{ email, password }` | `{ user }` |
| `POST /auth/logout` | — | 204 |
| `GET /auth/me` | — | `{ user }` |

## Espacios

| Ruta | Notas |
|---|---|
| `POST /workspaces` `{ name, kind: "personal" \| "comercial" }` | 201 `{ workspace: { id, name, kind, role } }` |
| `GET /workspaces` | `{ workspaces: [{ id, name, kind, role, createdAt }] }` |
| `GET /workspaces/:id` | `{ workspace }` (404 si no eres miembro) |
| `PATCH /workspaces/:id` `{ name }` | admin/owner |
| `POST /workspaces/:id/members` `{ email, role: "admin" \| "member" }` | owner |
| `GET /catalog/widgets` | `{ widgets: Manifest[] }` (catálogo completo) |

## Asistente y propuestas (`/workspaces/:id/...`)

`POST /assistant/messages` `{ text }` →

```json
{
  "reply": "Por lo que cuentas, te armaría un espacio con 3 módulos.",
  "clarifyingQuestion": "…solo si falta información; en ese caso no hay proposal",
  "proposal": {
    "id": "uuid", "status": "proposed", "summary": "…", "createdAt": "…", "decidedAt": null,
    "items": [
      { "widgetId": "inventario", "name": "Inventario", "reason": "texto explicativo",
        "source": "ai" | "dependency", "alreadyInstalled": false, "requires": [] }
    ]
  }
}
```

`source: "dependency"` = lo agregó el sistema porque otro módulo lo necesita; muéstralo así ("lo necesita X").

- `GET /assistant/messages` → historial `{ messages: [{ id, role: "user"|"assistant", content, createdAt }] }`
- `GET /proposals` · `GET /proposals/:pid`
- `POST /proposals/:pid/approve` `{ widgetIds?: string[] }` (sin `widgetIds` = todos). Aprobar **instala**.
  → `{ installed: ["inventario", …], proposal }`. Si la selección incumple dependencias: **409**
  `details.faltantes = { cobros: ["ventas"] }`.
- `POST /proposals/:pid/reject`

## Módulos del espacio

- `GET /layout` → `{ widgets: [{ id, name, ui: { component, route, icon }, config }] }` — **solo activos**, en
  orden de dependencias. Es lo que se usa para renderizar dinámicamente: `ui.component` indica qué componente montar.
- `GET /widgets` → todos los instalados (`status: "active" | "disabled"`, `config`, `manifest`).
- `PUT /widgets/:widgetId/active` `{ active: boolean }`. **409** si otros módulos activos dependen de él
  (`details.dependientes`) o si le faltan sus requisitos (`details.necesarios`). Desactivar **no borra datos**.
- `PUT /widgets/:widgetId/config` `{ config: { lowStockThreshold: 3 } }` → `{ config }`

Un módulo desactivado responde **403 `widget_not_active`** en sus rutas.

## Inventario (módulo `inventario`)

- `GET /products?lowStock=true` → `{ products: [{ id, name, priceCents, stock, lowStockThreshold, active }] }`
- `POST /products` `{ name, priceCents, stock?, lowStockThreshold? }` → 201 `{ product }`
- `PATCH /products/:id` `{ name?, priceCents?, active?, lowStockThreshold? }`
- `POST /products/:id/stock` `{ delta }` (suma o resta; no puede ser 0)

## Ventas (módulo `ventas`)

- `POST /sales` `{ items: [{ productId, qty }] }` → 201 `{ sale: { id, status: "draft", totalCents } }`.
  El total lo calcula el servidor; cualquier `totalCents` que mande el cliente se ignora.
- `GET /sales?status=paid` · `GET /sales/:id` → `{ sale, items: [{ productId, name, unitPriceCents, qty }] }`
- `POST /sales/:id/cancel` (solo `draft` o `expired`)

- `POST /sales/:id/pay-cash` `{ receivedCents }` → 200
  `{ sale: { id, status: "paid", totalCents, paidAt }, receivedCents, changeCents }`.
  **El cambio lo calcula el servidor** (`changeCents`): muéstralo grande. Errores: **400 `cash_not_enough`**
  (`details.totalCents`), **409 `insufficient_stock`** (otra venta se llevó el producto), **409** (ya pagada/fiada/cancelada
  o con pago por revisar). Si había un QR de CoDi abierto, queda reemplazado; si el cliente lo paga igual,
  ese pago cae en revisión (no se pierde ni se duplica).
- `GET /sales/:id` y `GET /sales` ahora incluyen `paymentMethod` (`cash` | `codi` | `fiado` | `null`) y `clientId`;
  el detalle suma `cashReceivedCents` y `changeCents`.
- `POST /sales` responde **409 `insufficient_stock`** si pides más de lo que hay (`details.stock`, `details.requested`).

Estados de venta: `draft`, `pending_payment`, `paid`, `expired`, `cancelled`, `needs_review`, **`on_credit`** (fiada, aún sin pagar).

Formas de cobrar una venta `draft`: efectivo (`pay-cash`), CoDi (módulo `cobros`) o fiado (módulo `clientes`).

## Cobros (módulo `cobros`)

- `POST /sales/:id/charge` → 201
  `{ charge: { attemptId, status, amountCents, qrString, expiresAt } }`. Es idempotente: si ya hay un cobro vivo,
  devuelve el mismo. **Dibuja el QR con `qrString`** (cualquier librería de QR).
- `GET /sales/:id/charge` → `{ sale: { id, status, totalCents, paidAt }, latest, attempts, payments }` — para sondear.
- `POST /sales/:id/charge/refresh` → pregunta a pey si ya se pagó (botón "ya pagué" / respaldo).
- `POST /sales/:id/charge/:attemptId/discard` — solo para un cobro `uncertain`.

Estados del cobro y qué mostrar:

| `status` | Qué ve la persona |
|---|---|
| `pending` | QR visible con cuenta regresiva a `expiresAt`; sondear cada 2–3 s |
| `paid` | "¡Pago recibido!" |
| `expired` | "El QR venció" + botón para generar otro |
| `uncertain` | "No pudimos confirmar el cobro; verifícalo antes de intentar otro" (con `refresh` o `discard`) |
| `failed` | "No se pudo generar el cobro, intenta de nuevo" |

Errores de `POST /charge`: **502 `pey_unavailable`** (se puede reintentar), **502 `charge_uncertain`** (no
reintentar sin verificar; `details.attemptId`), **409** (ya pagada, cancelada, en revisión o ya en proceso).

## Clientes y fiado (módulo `clientes`, requiere `ventas`)

- `GET /clients?search=lup&owing=true` → `{ clients: [{ id, name, phone, notes, active, creditLimitCents, owesCents }] }`
  (`creditLimitCents: null` = sin límite; `owing=true` solo los que deben).
- `POST /clients` `{ name, phone?, notes?, creditLimitCents? }` → 201 `{ client }`
- `GET /clients/:id` → `{ client, openSales: [{ saleId, totalCents, paidCents, balanceCents, creditedAt }], recentAbonos }`
- `PATCH /clients/:id` `{ name?, phone?, notes?, creditLimitCents?, active? }` — cambiar límite o `active` exige **admin**.
- `POST /sales/:id/fiado` `{ clientId }` → 201 `{ sale: { status: "on_credit", totalCents, paidCents, balanceCents }, client: { owesCents } }`.
  La mercancía sale ya (baja el inventario); no cuenta como ingreso hasta cobrarse. Errores: **409 `credit_limit_exceeded`**
  (`details.limitCents`, `owesCents`, `saleTotalCents`), **409 `insufficient_stock`**, 404 (cliente de otro espacio), 409 (inactivo).
- `POST /sales/:id/abonos` `{ amountCents, requestId? }` → 201 `{ abono, sale: { status, paidCents, balanceCents }, replay: false }`.
  **Manda `requestId` (uuid nuevo por intento de pago)**: si el usuario da doble clic o se reintenta, responde 200 con
  `replay: true` y NO se abona dos veces. Al llegar el saldo a $0 la venta pasa a `paid`. Errores: **400 `abono_exceeds_balance`** (`details.balanceCents`).

## Gastos (módulo `gastos`, independiente)

- `GET /expenses?from=&to=` → `{ expenses: [{ id, concept, category, amountCents, method, spentOn, voidedAt, voidReason }], totals: { count, totalCents, cashCents } }`
  (los totales no incluyen gastos anulados).
- `POST /expenses` `{ concept, amountCents, method?: "cash"|"other", category?, spentOn?: "YYYY-MM-DD" }` → 201. `cash` = salió de la caja.
  No acepta fechas futuras ni montos ≤ 0.
- `POST /expenses/:id/void` `{ reason }` (**admin**) — los gastos no se borran, se anulan con motivo.

## Corte de caja (módulo `corte`, requiere `ventas`)

- `GET /cash-cuts/preview?date=YYYY-MM-DD&openingCents=10000` →
  `{ day, openingCents, expectedCents, breakdown: { cashSales, abonos, cashExpenses, codiSales, fiadoGiven } }`
  (cada uno `{ count, totalCents }`). `expectedCents = fondo + efectivo + abonos − gastos en efectivo`.
  CoDi y fiado salen como informativos: no pasan por el cajón.
- `POST /cash-cuts` `{ date?, openingCents?, countedCents, note? }` (**admin**) → 201
  `{ cut: { id, day, expectedCents, countedCents, differenceCents, result: "cuadra"|"sobra"|"falta", breakdown } }`.
  Lo esperado lo calcula el servidor; la persona solo cuenta el efectivo.
- `GET /cash-cuts` → historial.

## Resumen (módulo `resumen`, requiere `ventas`)

`GET /summary?from=YYYY-MM-DD&to=YYYY-MM-DD` →

```json
{
  "confirmed": { "count": 1, "totalCents": 5000 },
  "pending": { "count": 0, "totalCents": 0 },
  "expired": { "count": 0, "totalCents": 0 },
  "needsReview": { "sales": 0, "payments": 0 },
  "byMethod": { "cash": { "count": 1, "totalCents": 5000 }, "codi": { "count": 0, "totalCents": 0 }, "fiado": { "count": 0, "totalCents": 0 } },
  "receivable": { "clients": 2, "sales": 3, "totalCents": 16000 },
  "expenses": { "count": 2, "totalCents": 11500 },
  "netAfterExpensesCents": -6500,
  "byStatus": { "paid": { "count": 1, "totalCents": 5000 } },
  "daily": [{ "day": "2026-12-01", "sales": 1, "totalCents": 5000 }],
  "topProducts": [{ "name": "Tamal verde", "units": 2, "totalCents": 5000 }],
  "timezone": "America/Mexico_City"
}
```

Solo `confirmed` cuenta como ingreso: pendientes, vencidos, por revisar y **fiados sin cobrar** (`receivable`) **no** se suman.
`netAfterExpensesCents` = ingresos confirmados − gastos; **no** descuenta el costo de la mercancía (rotúlalo como "después de gastos", no como "ganancia").

## Bitácora

`GET /audit?limit=50&before=<id>` (admin/owner) → `{ events: [{ id, actorKind, action, entity, entityId, details, createdAt }], nextBefore }`

## Datos de demo

`POST /workspaces/:id/dev/seed-demo` (**solo el dueño**, solo en un espacio vacío, 201) instala todos los módulos y carga
un negocio de tamales con 6 productos (uno con poco stock), 3 clientes, 5 días de ventas en efectivo, gastos, ventas de hoy
en efectivo y a fiado con un abono. Fuera de producción siempre está disponible; en producción exige `DEMO_SEED=true`.

## Solo desarrollo (`PEY_MODE=simulated`)

`POST /workspaces/:id/dev/simulate-payment` `{ saleId, amountPesos?, transactionId?, webhookId? }` → simula que el
cliente pagó (emite un webhook firmado a través del handler real). Útil para ensayar el flujo sin dinero.

## Ejemplo de manifest de módulo

```json
{ "id": "cobros", "version": "1.0.0", "name": "Cobros con CoDi", "category": "cobros",
  "pitch": "Para cobrar con QR desde el banco de tu cliente, sin terminal ni comisión.",
  "requires": ["ventas"], "settings": [],
  "ui": { "component": "PaymentsWidget", "route": "/cobros", "icon": "qr-code" } }
```
