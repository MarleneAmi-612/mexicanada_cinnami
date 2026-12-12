# Mexicanada

**Tu negocio, armado a tu medida.** Punto de venta modular para micro y pequeños comercios de México, con una IA que arma el tablero según lo que la persona cuenta y cobros instantáneos por CoDi usando la API de pey.

Proyecto del **Hackatón México 2026** (Pey + AI Builders México).

## Enlaces

| | |
|---|---|
| Demo en producción | https://mexicanadacinnami.vercel.app/ |
| Página promocional | https://mexicanada-site.vercel.app/ |
| Video (≤ 3 min) | https://drive.google.com/drive/folders/1Nd8i6OgXnlEUuGVkRoslKCdJQQ-lQoh_?usp=sharing |
| Repositorio | https://github.com/MarleneAmi-612/mexicanada_cinnami |
| API (Render) | https://mexicanada-cinnami.onrender.com (`/health`) |

## Qué hace

La persona describe con sus palabras cómo trabaja ("vendo tacos, cobro con CoDi y le fío a mis clientes"). Una IA recomienda **solo los módulos que esas palabras justifican**; la persona los revisa, quita los que no quiera y se construye su espacio. Los módulos se pueden prender y apagar después.

| Módulo | Para qué sirve |
|---|---|
| Inventario | Productos, precios y existencias. Baja solo con cada venta. |
| Ventas / Mostrador | Carrito, monto libre y cuenta combinada. |
| Cobros CoDi | QR de cobro con la API de pey y confirmación por webhook. |
| Clientes y fiado | Clientes con límite de crédito, deudas y abonos. |
| Gastos | Gastos del día que se restan de la caja y de la ganancia. |
| Corte de caja | Fondo + ventas en efectivo + abonos − gastos = lo que debe haber; compara contra lo contado. |
| Resumen | Cobrado por método, fiado, por cobrar, gastos y ganancia del día. |

Todo está conectado: una venta en efectivo, fiada o por CoDi actualiza inventario, corte, resumen e historial ("Ventas y cobros").

## Cómo usamos CoDi con la API de pey

1. Cada cobro crea un QR con `POST https://api.pey.mx/codi/qr`. El concepto describe lo vendido (máx. 40 caracteres) y el número de referencia es único.
2. **Una venta solo se marca como pagada cuando el servidor recibe el webhook `codi.qr.payment_received`**, verificado con firma (Standard Webhooks). Lo que diga el navegador nunca cuenta.
3. El webhook es idempotente: una reentrega del mismo evento no duplica el pago.
4. Antes de generar un QR nuevo para una venta, el servidor reconcilia el anterior con pey; si no sabe si pey lo creó, no reintenta a ciegas.
5. Se pueden combinar productos del inventario y un monto libre en **una sola cuenta y un solo QR**.

Además de CoDi se cobra en efectivo (con cambio) y a crédito (fiado).

## Cómo probar (para el jurado)

1. Abre https://mexicanadacinnami.vercel.app/. Si la primera carga tarda hasta ~30 s, es porque el servidor gratuito estaba dormido.
2. **Camino rápido:** pulsa **"Entrar a mi negocio"** e ingresa el PIN **`1234`**. No se necesitan cuentas ni contraseñas. Abre un negocio de demostración con productos de ejemplo.
3. **Camino completo:** pulsa "Crear mi espacio", escribe un nombre, un PIN de 4 dígitos y qué hace el negocio. La IA propone módulos; apruébalos y se arma el tablero. Si escribes algo sin sentido, la app pide más información en lugar de activar todo.
4. **Cobro CoDi:** en el Mostrador agrega productos (opcional: monto libre + "Sumar a la cuenta") y cobra con CoDi. Se genera un QR real.
   - La API de pey no tiene entorno de pruebas, así que el pago es real. Para ver el ciclo completo usa un monto libre de **$0.01** y paga desde la app CoDi de otro banco. Al llegar el webhook, la pantalla cambia a "Pago recibido", baja el inventario y sube "Cobrado hoy".
5. **Efectivo y fiado:** "Cobrar en efectivo" (calcula el cambio) y "Fiar a un cliente". En Clientes se registran abonos y se liquidan deudas.
6. **Gastos y corte:** anota un gasto; el Corte de caja muestra si cuadra, sobra o falta.
7. La sesión se mantiene al recargar. "Salir" la cierra.

## Arquitectura

```
Navegador ── Vercel (React + Vite) ──/api──▶ Render (Node + Express) ──▶ PostgreSQL (Neon)
                                                  │  ▲
                                          POST /codi/qr   webhook firmado
                                                  ▼  │
                                                API de pey
```

- `Frontend/`: React + Vite, Tailwind, dnd-kit. El tablero es de tarjetas arrastrables. Modo demostración con datos simulados (`VITE_USE_MOCK=true`).
- `backend/`: Node 20 + TypeScript + Express, PostgreSQL, Zod, `standardwebhooks`. Sesiones por cookie `httpOnly`. Montos en centavos. Pruebas con Vitest, supertest y PGlite. Más detalle en `backend/README.md` y `backend/docs/ARCHITECTURE.md`.
- El frontend publicado reenvía `/api` al backend (`Frontend/vercel.json`), así la cookie de sesión es de primer nivel.
- La IA recomienda módulos con un modelo de lenguaje; la respuesta se valida contra el catálogo de módulos y, si falla, se usan reglas locales. Las dependencias entre módulos las agrega el código, no el modelo. Una propuesta no instala nada hasta que la persona la aprueba.

## Correrlo en local

Backend (puerto 3100):

```bash
cd backend
cp .env.example .env        # ajusta valores; nunca subas el .env
docker compose up -d        # PostgreSQL local
npm install
npm run migrate && npm run dev
npm test                    # pruebas del backend
```

Frontend (puerto 3000):

```bash
cd Frontend
cp .env.example .env.local  # VITE_USE_MOCK=false y VITE_API_BASE_URL=http://localhost:3100
npm install
npm run dev
```

Abre `http://localhost:3000` (no `127.0.0.1`: el backend permite ese origen por CORS). Con `VITE_USE_MOCK=true` el frontend corre solo, con datos simulados en el navegador. En local el backend usa un cliente de pey **simulado** (`PEY_MODE=simulated`); los cobros reales solo se hacen en producción.

## Producción

- **Backend:** Render (Root Directory `backend`), rama `main`. Necesita `NODE_ENV=production`, `DATABASE_URL`, `CORS_ORIGINS` con la URL del frontend, `PEY_MODE=real`, `PEY_API_KEY` y `PEY_WEBHOOK_SECRET`. Variables y pasos en `backend/README.md`.
- **Frontend:** Vercel (Root Directory `Frontend`) con `VITE_USE_MOCK=false` y `VITE_API_BASE_URL=/api`.
- **Base de datos:** PostgreSQL en Neon.
- Nunca se guardan llaves ni secretos en el repositorio: viven en variables de entorno.

## Seguridad

Cookie de sesión `httpOnly` y `secure` en producción, verificación de origen en peticiones que modifican datos, `helmet`, límite de intentos en el inicio de sesión, firma verificada en cada webhook y endpoints de simulación deshabilitados en producción.

## Componentes previos y terceros

Todo el código de la aplicación se escribió durante el hackatón. Se usaron librerías y servicios públicos o de código abierto: React, Vite, Tailwind CSS, dnd-kit, lucide-react, Node.js, Express, Zod, `pg`, `standardwebhooks`, Vitest, supertest y PGlite. Servicios: API de pey (CoDi), un modelo de lenguaje para recomendar módulos, y Vercel, Render y Neon para el despliegue.

## Equipo

- [@Yadimmm](https://github.com/Yadimmm): backend, integración con pey, despliegue.
- [@MarleneAmi-612](https://github.com/MarleneAmi-612): frontend y diseño.
