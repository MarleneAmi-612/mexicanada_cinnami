# Mexicanada

Sistema modular de punto de venta con composición de interfaz asistida por IA y procesamiento de pagos instantáneos CoDi, diseñado para micro y pequeños comercios locales en México.

La persona cuenta qué necesita (escrito o dictado), una IA propone los módulos que le sirven (inventario, ventas, cobros, resumen…), ella aprueba o quita los que quiera y se arma su espacio. Los cobros son por CoDi a través de la API de pey; **un pago solo cuenta cuando el servidor lo confirma con el webhook firmado**, nunca porque el celular lo diga.

## Estructura

| Carpeta | Qué es |
|---|---|
| `Frontend/` | App web (React + Vite). Onboarding, propuesta de módulos, tablero y cobro con QR. |
| `backend/` | API (Node + TypeScript + Express + PostgreSQL). Asistente de IA, módulos, cobros CoDi y webhooks. Su propio `README.md` y `docs/ARCHITECTURE.md` detallan el diseño. |

## Correrlo en local

Backend (puerto 3100):

```bash
cd backend
cp .env.example .env        # ajusta valores (PORT=3100); nunca subas el .env
docker compose up -d        # PostgreSQL local
npm install
npm run migrate && npm run dev
```

Frontend (puerto 3000):

```bash
cd Frontend
cp .env.example .env.local  # VITE_USE_MOCK=false y VITE_API_BASE_URL=http://localhost:3100
npm install
npm run dev
```

Abre `http://localhost:3000` (no `127.0.0.1`: el backend permite ese origen por CORS).
Con `VITE_USE_MOCK=true` el frontend corre solo, con datos simulados en el navegador.

## Producción

El backend corre en Render (Root Directory `backend`) con PostgreSQL. Variables y pasos en `backend/README.md`.
Para que el frontend publicado use la sesión del backend, este debe tener `CORS_ORIGINS` con la URL del frontend y `COOKIE_SAMESITE=none`.
Nunca se guardan llaves ni secretos en el repositorio: viven en variables de entorno.
