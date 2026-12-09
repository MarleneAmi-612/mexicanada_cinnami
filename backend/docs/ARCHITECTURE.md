# Arquitectura

## Idea central

La persona describe lo que necesita (texto; el frontend manda el texto transcrito si usa voz) → el **asistente**
consulta el **Widget Registry** y devuelve una **propuesta** → la persona **aprueba** → se **instalan** los módulos
→ el frontend dibuja el espacio con `GET /layout`. La IA nunca instala nada, nunca toca la base de datos y nunca
ejecuta código: solo recomienda ids del catálogo, y el servidor valida cada uno.

## Monolito modular

```
src/
  app.ts, server.ts          ensamblado, rutas, arranque
  config/env.ts              variables validadas con Zod (falla al arrancar si algo está mal)
  db/                        interfaz Db (pg), migraciones SQL, transacciones
  http/                      middleware: sesión, membresía de espacio, módulo activo, errores
  lib/                       dinero en centavos, scrypt, errores
  modules/
    auth/  workspaces/       cuentas, sesiones (cookie httpOnly), espacios y miembros
    registry/                manifests de widgets, validación, dependencias (sin ciclos)
    assistant/               Recommender: reglas (sin red) + LLM (con respaldo a reglas)
    composition/             propuestas, aprobación, instalación, activar/desactivar, layout
    inventory/ sales/        módulos comerciales
    payments/                cliente pey, máquina de estados del cobro, webhook, conciliación
    summary/ audit/          resumen de ingresos confirmados y bitácora
```

Cada módulo expone `routes.ts` (HTTP) y, si hace falta, `service.ts` (reglas de negocio). Las rutas de los módulos
comerciales solo responden si el widget está **activo** en ese espacio (`requireWidget`).

## Aislamiento por espacio

Toda ruta de datos vive bajo `/workspaces/:workspaceId/...`. `requireWorkspace` verifica la membresía y responde
**404** (no 403) a quien no es miembro. Todas las consultas filtran por `workspace_id`, incluidas las de ids de
venta/producto que vengan en la URL (una venta ajena da 404 aun usando tu propio espacio).

## Flujo de cobro

```mermaid
sequenceDiagram
  participant FE as Frontend
  participant API as Backend
  participant DB as PostgreSQL
  participant P as pey
  participant B as Banco del cliente
  FE->>API: POST /sales/:id/charge
  API->>DB: guarda intento "creating" + numRef (antes de llamar a pey)
  API->>P: POST /codi/qr (amount, numRef, metadata)
  P-->>API: { id, qrString }
  API->>DB: intento -> "pending"
  API-->>FE: qrString (el frontend dibuja el QR)
  B->>P: el cliente paga con CoDi
  P->>API: POST /webhooks/pey (firmado)
  API->>API: verifica firma sobre el cuerpo CRUDO
  API->>DB: UNA transacción: evento (dedupe) + venta pagada + inventario + bitácora
  FE->>API: GET /sales/:id/charge (cada 2-3 s)
  API-->>FE: status "paid"
```

Un QR **no** es un pago: la venta solo pasa a `paid` con un pago confirmado y validado en el servidor (RN-016/017).

### Cobro libre

`POST /workspaces/:id/charges` `{ amountCents, concept? }` crea una venta de una sola línea **sin producto**
(`sale_items.product_id` es nulo) y de inmediato su cobro CoDi, con el mismo flujo de arriba: el QR no paga, solo el
webhook validado. Esas líneas no descuentan inventario ni cuentan como "más vendidos". `GET /charges/recent` lista
los últimos pagos CoDi confirmados (con productos o libres). Ambas rutas pertenecen al módulo `cobros`.

## Estados

Cobro (`payment_attempts.status`): `creating → pending → paid | expired`, y las ramas `failed` (pey dijo que no
lo creó) y `uncertain` (no sabemos si lo creó).

Venta (`sales.status`): `draft → pending_payment → paid`, más `expired`, `cancelled`, `needs_review` y `on_credit`
(fiada: la mercancía salió, el dinero falta). Una venta `draft` se cobra por **un** medio: CoDi, efectivo o fiado
(`sales.payment_method`). Los abonos (`credit_payments`) llevan una fiada a `paid` cuando el saldo llega a $0.

## Garantías (y dónde se hacen cumplir)

| Garantía | Mecanismo |
|---|---|
| Una notificación repetida no repite nada | `webhook_events.webhook_id UNIQUE` + evento y efecto en **una** transacción |
| Un mismo pago no se aplica dos veces | `payments.transaction_id UNIQUE` + bloqueo de la venta (`FOR UPDATE`) |
| Inventario descontado una sola vez | índice único parcial `inventory_movements (sale_id, product_id) WHERE reason='sale'` |
| Nunca dos QR vivos por venta | índice único parcial `payment_attempts (sale_id) WHERE status IN ('creating','pending','uncertain')` |
| Importe/QR deben corresponder | `processPayment` compara centavos; si no coincide → `needs_review`, no `paid` |
| Segundo pago sobre venta pagada | se registra como `review`; no toca inventario ni ingresos |
| Fallo ambiguo al crear el QR | `uncertain`: **no se reintenta solo** (pey no tiene idempotencia al crear) |
| Webhook falsificado o alterado | firma Standard Webhooks sobre el cuerpo crudo; 401 y no se guarda nada |
| IA acotada | solo ids del catálogo; propuesta ≠ instalación; instalar exige sesión + rol admin/owner |
| Dinero sin errores de decimales | centavos enteros en toda la base |

| Efectivo/fiado se aplican una sola vez | la venta se bloquea (`FOR UPDATE`) y solo `draft`/`expired`/`pending_payment` son cobrables; el resto → 409 |
| No se vende lo que no hay | al armar la venta y otra vez al cobrar en efectivo/fiado (`insufficient_stock`, todo o nada) |
| Cambio y total confiables | los calcula el servidor; el cliente solo dice cuánto recibió |
| Fiado con límite | se revisa bajo bloqueo del cliente: dos fiados simultáneos no pueden rebasar el límite |
| Abono duplicado por doble clic | `credit_payments (workspace_id, request_id) UNIQUE` + replay idempotente |
| Cobrar en efectivo con un QR abierto | el QR queda reemplazado; si igual se paga, cae en `needs_review` (nunca se pierde ni duplica) |
| Fiado exige cliente | `CHECK` en la base (`sales_fiado_needs_client`) |
| Corte de caja no manipulable | el servidor calcula lo esperado; el cliente solo manda lo contado |
| Gastos no se borran | se anulan con motivo (admin) y quedan en la bitácora |
| Módulo apagado = ruta apagada | cada módulo se exige solo en sus propias rutas (`gate` en `app.ts`) |

El orden de bloqueo es fijo (venta → intento/clientes/productos, productos por id) para evitar interbloqueos.

## Decisiones

- **Webhook + respaldo por consulta.** Si el webhook no llega, `POST /sales/:id/charge/refresh` consulta a pey
  (`GET /transaction/codi/qr/{id}`) y aplica los pagos con la misma lógica. Un pago tardío sobre una venta vencida
  se acepta (el dinero sí llegó).
- **Efectivo y fiado no pasan por pey**, pero usan la misma disciplina (bloqueo, una transacción, bitácora).
  `resumen` ya no exige `cobros`: un negocio solo de efectivo no necesita CoDi.
- **Ingreso = dinero cobrado.** Una venta fiada no suma a `confirmed` hasta liquidarse; se ve aparte en `receivable`.
- **Utilidad:** `netAfterExpensesCents` es ingresos − gastos; no descuenta el costo de la mercancía a propósito.
- **Sin reembolsos** en pey: lo que requiere devolver dinero queda en `needs_review` para resolverlo a mano.
- **Monto fijo siempre.** Nunca se crea un QR con monto 0 (que deja al pagador elegir).
- **numRef** (1–7 dígitos) sale de una secuencia de PostgreSQL; `saleId` va en `metadata`. Se envía siempre porque
  otros participantes reportaron que sin `numRef` el cobro fallaba al aprobarse.
- **Voz.** El backend recibe texto. El frontend puede dictar con la API de voz del navegador y mandar el texto.
- **Auth.** Cookie de sesión `httpOnly`, `SameSite=Lax` (`COOKIE_SAMESITE=none` si el frontend vive en otro dominio), token guardado como hash; además se rechazan peticiones
  que cambian datos desde un origen no listado en `CORS_ORIGINS`.

## Verificado contra pey real (8 de diciembre de 2026)

Un cobro de $0.01 en **producción** (sin sandbox) recorrió el flujo completo contra el servicio desplegado:
`POST /codi/qr` → QR pagado desde otra cuenta CoDi → webhook `codi.qr.payment_received` entregado (200) → venta `paid`
(pago `applied`) → inventario descontado una sola vez → resumen con el ingreso.

- **Secreto del webhook:** es compatible con Standard Webhooks en base64 (`PEY_WEBHOOK_SECRET_FORMAT=base64`, el valor por defecto).
- **`metadata` sí regresa** en el webhook: `metadata.externalMetadata` trae el `saleId` y el `workspaceId` que mandamos al crear el QR.
- **Payload real:** `amount` (pesos, p. ej. 0.01), `codiQrId`, `transactionId` (ULID), `datePaid` (segundos Unix), `numRef`, `concept`,
  `bankAccountId` (null si no se envió al crear el QR) y `metadata` (`clabe` del pagador, `bankCode`, `accountType`, `trackingKey`, `externalMetadata`).
- **Minimización de datos:** de la CLABE del pagador solo se guardan los últimos 4 dígitos (`redactPayload`); se concilia por
  `transactionId`, `codiQrId` y clave de rastreo.
- **Cuenta de destino:** por defecto, la cuenta CoDi ligada a la API key. `PEY_BANK_ACCOUNT_ID` permite apuntar a otra cuenta con CoDi activo.
- **LLM real:** el asistente corre con Gemini en producción, con reglas de respaldo si falla (`FallbackRecommender`).

## Qué NO está probado todavía (honestidad)

- **Reintentos de pey:** la documentación no los describe; el handler responde 200 tras guardar y es idempotente.
- **Conciliación manual:** los pagos en `needs_review` se ven en el resumen y la bitácora, pero no hay pantalla ni
  endpoint de resolución (futuro).
- **Pago por notificación push (`/codi/pn`):** no implementado; el MVP usa QR.
- **Tareas programadas:** el vencimiento se reconcilia al consultar/refrescar; falta un job periódico.
- **Pagos duplicados o con importe distinto en producción:** cubiertos por pruebas automáticas con webhooks firmados, no repetidos con dinero real.
- **Varios comercios:** hoy los cobros llegan a la cuenta ligada a la API key. Un producto multi-comercio debe usar la cuenta
  de cada comercio (el backend ya acepta una cuenta de destino) y no concentrar pagos de terceros en una sola cuenta.

## Pendientes de la ampliación (decidir con el frontend)

- **Cancelar/anular una venta fiada o pagada en efectivo (devoluciones):** hoy no existe. Requiere decidir cómo se
  regresa el inventario y cómo afecta al corte de caja.
- **Pagos con tarjeta/transferencia fuera de CoDi:** no hay método; los gastos sí distinguen `cash`/`other`.
- **Abonos con CoDi:** hoy los abonos son en efectivo.
- **Apertura de caja con persistencia:** el fondo se manda en cada vista previa/corte; no se guarda como "turno".
- **Roles finos:** hoy `member` vende y anota; `admin`/`owner` anulan gastos, fijan límites y hacen cortes.

## Pendiente de producción

HTTPS (cookie `secure` ya se activa con `NODE_ENV=production`), rate limit en más rutas, logs estructurados,
respaldo de la base, y rotar el secreto del webhook si se filtra (reportar a pey en 24 h).
