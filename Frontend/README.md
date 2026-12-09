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
