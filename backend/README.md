# Mexicanada · backend

Tu espacio de trabajo, hecho a tu medida: la persona dice (o escribe) lo que necesita, una IA le **propone** módulos
de un catálogo, ella **aprueba**, y el espacio se arma. Cada venta se cobra con **CoDi vía la API de pey** y el
servidor confirma el pago con un webhook firmado.

Monolito modular · Node 20+ · TypeScript · Express · PostgreSQL.

## Arrancar

```bash
cp .env.example .env        # si no ves el archivo (empieza con punto), usa: cp env.example .env
docker compose up -d db          # PostgreSQL 17
npm install
npm run dev                      # migra la base solo al arrancar y escucha en :3000
npm test                         # pruebas (PGlite en memoria, no necesitan Docker)
```

Pruebas de concurrencia contra un PostgreSQL real (borra el esquema `public` de esa base):

```bash
TEST_DATABASE_URL=postgres://mexicanada:mexicanada@localhost:5442/postgres npm test
```

## Probar el flujo completo sin pey (solo desarrollo)

Con `PEY_MODE=simulated` el cobro lo genera un adaptador local y hay un endpoint que emite un **webhook firmado**
como lo haría pey y lo pasa por el mismo handler real (verificación de firma, deduplicación, etc.):

`POST /workspaces/:id/dev/simulate-payment  { "saleId": "...", "webhookId"?: "...", "amountPesos"?: 50 }`

> El simulador **no cuenta** para el hackatón (las integraciones simuladas no califican, y `PEY_MODE=simulated`
> está prohibido con `NODE_ENV=production`). Es para que el frontend y las pruebas avancen mientras llega producción.

## Pasar a pey de verdad

1. Cuenta en pey.build y acceso a **producción** (requiere actividad registrada y CLABE a tu nombre).
2. Crear una API key y, en el portal (Desarrollador → engrane), un **webhook** apuntando a
   `https://TU-DOMINIO/webhooks/pey`. El secreto se muestra **una sola vez**: guárdalo en `PEY_WEBHOOK_SECRET`.
   Pey permite un webhook por API key.
3. `.env`: `PEY_MODE=real`, `PEY_API_KEY=...`, `PEY_WEBHOOK_SECRET=...`, `NODE_ENV=production`.
4. Primer cobro real de **$0.01** (no hay sandbox ni reembolsos). Revisa en el portal "Webhook Logs".
5. El secreto de pey es compatible con el formato por defecto (`base64`), verificado con un cobro real. Solo si en otro
   entorno la firma fallara con un secreto válido, prueba `PEY_WEBHOOK_SECRET_FORMAT=raw`.
6. Opcional: `PEY_BANK_ACCOUNT_ID` para cobrar a otra cuenta con CoDi activo.

## Cuenta de demostración para el Jurado

Define `DEMO_USER_EMAIL` y `DEMO_USER_PASSWORD` (en el panel del hosting, nunca en el repo): al arrancar se crea, una sola
vez, ese usuario con su negocio de tamales ya cargado (módulos, productos, clientes, historia, gastos). Es idempotente.

## Despliegue (Render)

Servicio web con *Root Directory* `backend`, build `npm ci --include=dev && npm run build`, start `npm start`, health check
`/health`, y una base PostgreSQL. Variables: `NODE_ENV=production`, `DATABASE_URL` (la interna), `PEY_MODE=real`,
`PEY_API_KEY`, `PEY_WEBHOOK_SECRET`, `ASSISTANT_MODE=llm`, `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `COOKIE_SAMESITE=none`,
`CORS_ORIGINS` (dominio del frontend). Ver `render.yaml`.

Las claves viven solo en el servidor: nunca en el repositorio ni en el cliente.

## Documentos

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): arquitectura, flujo de cobro, estados, decisiones, qué falta.
- [`docs/API.md`](docs/API.md): contrato para el frontend (endpoints, formas JSON, estados).
