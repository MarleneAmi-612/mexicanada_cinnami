<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/deda8a57-92bb-41cc-9470-4d7b02348dbe

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Conectar con el backend

1. Levanta el backend (puerto 3100 en local) o usa el de Render.
2. Copia `.env.example` a `.env.local` y define `VITE_USE_MOCK=false` y `VITE_API_BASE_URL`.
3. `npm install && npm run dev` y abre `http://localhost:3000`.

Con `VITE_USE_MOCK=false` el tablero lee del servidor: inventario, ingresos confirmados del día y últimos
pagos CoDi. La recomendación de módulos la da la IA del backend (si falla, la pantalla usa una propuesta base),
y los módulos solo se instalan al confirmar. El cobro libre usa `POST /workspaces/:id/charges`.

El backend debe permitir el origen del frontend (`CORS_ORIGINS`) y, si front y API están en dominios distintos,
usar `COOKIE_SAMESITE=none` con `NODE_ENV=production`.


## Módulos de la tarjeta del mostrador

Además de Punto de venta, Inventario, Cobros CoDi y Resumen, el tablero incluye:

| Módulo (backend) | Tarjeta | Qué hace |
|---|---|---|
| `clientes` | `ClientsWidget.jsx` | Clientes de confianza, saldo que debe cada uno y registro de abonos. El fiado se hace desde la barra de cobro ("Fiar a un cliente"). |
| `gastos` | `ExpensesWidget.jsx` | Anotar gastos (de la caja u otro medio), total de hoy y anular con confirmación. |
| `corte` | `CashCutWidget.jsx` | Corte de caja: fondo + efectivo + abonos − gastos en efectivo vs. lo contado. |

`CounterPaymentModal.jsx` agrega **Cobrar en efectivo** (con cambio) y **Fiar a un cliente** a la barra inferior. Una cuenta puede mezclar productos del inventario con un monto libre (por ejemplo, un combo aún no registrado) y se cobra junta por CoDi, efectivo o fiado.
En modo demostración (`VITE_USE_MOCK=true`) estos módulos funcionan en memoria (`mockModuleStore.js`); en modo real hablan con el backend y, si se activan desde "Mis módulos" sin estar instalados en el servidor, se instalan solos.
