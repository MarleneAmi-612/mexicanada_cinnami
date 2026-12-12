# Kurao · Sistema de Gestión Hospitalaria

Aplicación web integral para la administración de una clínica: pacientes, médicos, citas, consultas clínicas (con diagnósticos y recetas), facturación, pagos y auditoría. Incluye autenticación con autorización por roles, API REST propia, base de datos relacional, integración con inteligencia artificial (Google Gemini), aplicación web progresiva (PWA) instalable con soporte offline, contenedores Docker, pruebas automatizadas, pipeline de integración continua y despliegue en la nube.

---

## Enlaces de la aplicación

| Recurso | URL |
|---------|-----|
| Aplicación (frontend) | https://kurao-nine.vercel.app |
| API (backend) | https://kurao.onrender.com |
| Health check de la API | https://kurao.onrender.com/api/health |

> El backend usa el plan gratuito de Render, que suspende el servicio tras 15 minutos de inactividad. La primera petición tras la inactividad puede tardar 30-60 segundos en responder.

---

## Usuarios de prueba

Usuarios de puesto (ven toda la información):

| Rol | Correo | Contraseña |
|-----|--------|------------|
| Administrador | admin@kurao.local | KuraoAdmin2026! |
| Recepción | recepcion@kurao.local | KuraoRecepcion2026! |

Médicos (cada uno ve solo sus pacientes y citas) — contraseña: Doctor2026!

| Correo | Nombre |
|--------|--------|
| sofia.martinez@kurao.local | Dra. Sofía Martínez |
| daniel.torres@kurao.local | Dr. Daniel Torres |
| laura.gomez@kurao.local | Dra. Laura Gómez |
| ernesto.vazquez@kurao.local | Dr. Ernesto Vázquez |
| patricia.romero@kurao.local | Dra. Patricia Romero |
| raul.jimenez@kurao.local | Dr. Raúl Jiménez |
| monica.aguirre@kurao.local | Dra. Mónica Aguirre |
| javier.cordero@kurao.local | Dr. Javier Cordero |

Pacientes (cada uno ve solo su expediente) — contraseña: Paciente2026!

| Correo | Nombre |
|--------|--------|
| mariana.garcia@kurao.local | Mariana García |
| jorge.ramirez@kurao.local | Jorge Ramírez |
| lucia.fernandez@kurao.local | Lucía Fernández |
| carlos.mendoza@kurao.local | Carlos Mendoza |
| ana.torres@kurao.local | Ana Torres |
| miguel.hernandez@kurao.local | Miguel Hernández |
| sofia.ramos@kurao.local | Sofía Ramos |
| diego.castillo@kurao.local | Diego Castillo |

---

## Arquitectura del sistema

Arquitectura de tres capas desacopladas; cada componente es independiente y se comunica por HTTP/HTTPS:

\`\`\`
   Navegador  --HTTPS-->  Frontend (React+Vite, Vercel)  --REST-->  Backend (Node+Express, Render)
                                                                          |  SQL
                                                                    PostgreSQL (Render)
                                                                          |
                                                                    Google Gemini (API externa)
\`\`\`

Justificación:
- Separación de responsabilidades: frontend (interfaz), backend (lógica y datos), base de datos (información). Cada parte se desarrolla y despliega por separado.
- El frontend nunca accede directo a la base de datos; todo pasa por la API REST, que centraliza seguridad y validación.
- La clave de la IA vive solo en el backend, nunca se expone al navegador.

Patrones: arquitectura por capas, rutas por entidad, middleware de autenticación/autorización, pool de conexiones a la BD, y capa de servicio en el frontend (api.ts).

---

## Tecnologías utilizadas

| Capa | Tecnología |
|------|------------|
| Frontend | React 19, Vite 6, TypeScript, TailwindCSS 4, React Router 7 |
| Backend | Node.js 20, Express 5 |
| Autenticación | jsonwebtoken (JWT), bcryptjs |
| Base de datos | PostgreSQL 16 (cliente pg) |
| Inteligencia artificial | @google/genai (Google Gemini) |
| PWA / Offline | Service Worker, Web App Manifest, IndexedDB, localStorage |
| Contenedores | Docker, Docker Compose, nginx |
| Pruebas | Vitest, Supertest |
| CI/CD | GitLab CI |
| Despliegue | Vercel (frontend), Render (backend + base de datos) |

---

## Funcionalidades principales

- Gestión de pacientes, médicos y citas (CRUD completo).
- Consultas clínicas con diagnósticos y recetas (historial médico por paciente).
- Facturación y pagos.
- Bitácora de auditoría automática.
- Autorización por roles: administrador, recepción, médico y paciente.
- Resumen clínico con IA (Google Gemini).
- Signos vitales por paciente.
- Horarios de médicos: al agendar cita se muestran las horas disponibles del médico según el día, excluyendo las ocupadas.
- Cambio de contraseña para todos los roles.
- PWA instalable con soporte offline: registrar pacientes y citas sin conexión, con sincronización automática al reconectar.
- Manejo de sesión: al expirar el token, la app redirige al login.

---

## Autorización por roles

El sistema distingue roles de puesto y roles de persona:
- Administrador y Recepción (puestos): acceso a toda la información para administrar, agendar y facturar.
- Médico (persona): cada médico ve solo sus pacientes y citas.
- Paciente (persona): cada paciente ve solo su expediente, citas, historial y facturas.

El backend resuelve, a partir del token, qué médico o paciente es el usuario, y filtra los datos. Se valida el acceso individual (un paciente no puede ver el expediente de otro).

---

## Integración de IA (Gemini)

Genera un resumen clínico automático del paciente a partir de sus datos (edad, tipo de sangre, alergias, antecedentes, medicamentos, signos vitales e historial).

Flujo: Frontend (botón "Generar resumen con IA") -> POST /api/ai/resumen-paciente/:id -> el backend arma el prompt con datos reales -> llama a Gemini -> devuelve un resumen estructurado (resumen general, factores de riesgo, antecedentes y recomendaciones).

- La API key vive solo en el backend (GEMINI_API_KEY), nunca en el navegador.
- Ruta protegida: solo admin y doctor.
- El backend prueba varios modelos y reintenta si alguno está saturado.

---

## PWA y modo offline

La aplicación es una PWA instalable:
- Web App Manifest (public/manifest.json) con nombre, colores e íconos: se instala en celular/escritorio y abre como app.
- Service Worker (public/sw.js) cachea los archivos base para abrir sin conexión.

Soporte offline con sincronización:
- Las listas de pacientes y médicos se cachean cuando hay conexión, para consultarlas offline.
- Se pueden registrar pacientes y crear citas sin conexión: se guardan en IndexedDB como pendientes.
- Al recuperar la conexión, los pendientes se sincronizan automáticamente (también hay botón manual).
- Un indicador visual muestra el estado: sin conexión, pendientes, sincronizando, sincronizado.

El modo offline está implementado para registro de pacientes y creación de citas, como demostración del patrón de captura offline con sincronización.

---

## Seguridad

- Contraseñas con hash bcrypt (nunca en texto plano).
- Autenticación JWT con expiración; al expirar, la app redirige al login.
- Autorización por roles en cada ruta.
- Validación de datos de entrada en el backend.
- Variables sensibles en variables de entorno, fuera del control de versiones (.env en .gitignore).
- Cambio de contraseña que exige la contraseña actual.
- HTTPS en producción (Vercel y Render).

---

## Cómo ejecutar el proyecto con Docker

Requisitos: Docker y Docker Compose.

\`\`\`bash
git clone <URL_DEL_REPO>
cd Kurao
npm install
npm run build
docker compose up --build -d
\`\`\`

Servicios: Frontend http://localhost:3000 · API http://localhost:4000/api/health · BD puerto 5544
Detener: \`docker compose down\`

---

## Cómo ejecutar sin Docker (desarrollo)

Backend:
\`\`\`bash
cd backend
npm install
# crear backend/.env (ver Variables de entorno)
psql "\$DATABASE_URL" -f db/schema.sql
node src/server.js
\`\`\`

Frontend:
\`\`\`bash
npm install
npm run dev
# o para probar PWA/offline: npm run build && npx serve -s dist -l 3000
\`\`\`

---

## Variables de entorno

Backend (backend/.env):

| Variable | Descripción | Ejemplo |
|----------|-------------|---------|
| PORT | Puerto del servidor | 4000 |
| DATABASE_URL | Conexión a PostgreSQL | postgres://kurao:kurao123@localhost:5544/kurao |
| JWT_SECRET | Secreto para los tokens JWT | una_cadena_larga_y_secreta |
| GEMINI_API_KEY | Clave de Google Gemini | AIza... |

Frontend:

| Variable | Descripción | Ejemplo |
|----------|-------------|---------|
| VITE_API_URL | URL base de la API | https://kurao.onrender.com/api |

Ninguna variable sensible se sube al repositorio (.env en .gitignore).

---

## Datos iniciales (seeds)

Desde backend/:
\`\`\`bash
node db/seed.js                      # roles y usuarios base
node db/seed-demo.js                 # 20 pacientes, 8 médicos, 30 citas
node db/seed-demo-clinico.js         # consultas clínicas y facturas
node db/seed-vitales.js              # signos vitales
node db/seed-usuarios-roles.js       # un usuario por cada médico y paciente
node db/seed-demo-pacientes-login.js # citas e historial para pacientes con login
node db/seed-horarios.js             # horarios semanales de los médicos
\`\`\`

---

## API REST

Todas las rutas, excepto el login, requieren el encabezado Authorization: Bearer <token>.

Autenticación:
- POST /api/auth/login — inicia sesión, devuelve el token
- GET /api/auth/me — datos del usuario autenticado
- PUT /api/auth/password — cambiar la propia contraseña

Pacientes:
- GET /api/pacientes — lista (filtrada por rol)
- GET /api/pacientes/:id — detalle (incluye signos vitales)
- POST /api/pacientes — crear (admin, doctor)
- PUT /api/pacientes/:id — actualizar (admin, doctor)
- DELETE /api/pacientes/:id — baja lógica (admin)

Médicos:
- GET /api/medicos — lista
- GET /api/medicos/:id — detalle
- GET /api/medicos/:id/horarios-disponibles?fecha= — horas libres ese día
- POST/PUT/DELETE /api/medicos — crear/actualizar/baja (admin)

Citas:
- GET /api/citas — lista (filtrada por rol)
- GET /api/citas/:id — detalle
- POST /api/citas — crear
- PUT /api/citas/:id — actualizar
- PATCH /api/citas/:id/confirmar | /completar | /cancelar — cambiar estado

Consultas clínicas:
- GET /api/consultas/paciente/:id — historial de un paciente
- GET /api/consultas/:id — detalle
- POST /api/consultas — crear (admin, doctor)
- PUT /api/consultas/:id — actualizar (admin, doctor)

Facturación:
- GET /api/facturas — lista (filtrada por rol)
- GET /api/facturas/billed-appointments — citas ya facturadas
- POST /api/facturas — crear
- PATCH /api/facturas/:id/pagar — registrar pago (admin, recepción)

Auditoría:
- GET /api/auditoria — bitácora
- POST /api/auditoria — registrar evento

Inteligencia artificial:
- POST /api/ai/resumen-paciente/:id — resumen clínico con IA (admin, doctor)

---

## Pruebas

\`\`\`bash
cd backend
npm test
\`\`\`

Pruebas de integración con Vitest y Supertest (health check, validación de login, credenciales, login exitoso, protección de rutas).

---

## Integración continua (CI/CD)

Pipeline en .gitlab-ci.yml que se ejecuta en cada push: levanta una BD temporal, instala el backend, carga el esquema, siembra usuarios y ejecuta las pruebas. Si todas pasan, el pipeline queda aprobado.

---

## Despliegue

Los tres componentes se despliegan por separado:

| Componente | Servicio |
|------------|----------|
| Frontend | Vercel (incluye vercel.json con reescrituras para el router) |
| Backend | Render (servicio web Node.js) |
| Base de datos | Render (PostgreSQL administrado) |

Vercel está optimizado para frontend estático; el backend y la BD van en Render porque soportan servidor de larga vida y bases de datos. El frontend se conecta al backend con VITE_API_URL y el backend a la BD con DATABASE_URL. HTTPS lo proveen Vercel y Render.

---

## Estructura del proyecto

\`\`\`
Kurao/
├── src/                      # Frontend (React + Vite)
│   ├── components/           # ResumenIA, OfflineIndicator, CambiarPassword, ...
│   ├── pages/                # Vistas
│   ├── context/ hooks/
│   └── services/
│       ├── api.ts            # Llamadas al backend + lógica offline
│       └── offline.ts        # IndexedDB, cola de pendientes y caché
├── backend/
│   ├── src/
│   │   ├── server.js app.js db.js
│   │   ├── middleware/auth.js   # autenticar, autorizar, resolverActor
│   │   └── routes/              # auth, pacientes, medicos, citas, consultas, facturas, auditoria, ai
│   ├── db/                      # schema.sql, init-db.js, seeds
│   ├── tests/api.test.js
│   └── Dockerfile
├── public/                   # manifest.json, sw.js, iconos (PWA)
├── docker-compose.yml
├── Dockerfile.frontend  nginx.conf
├── vercel.json
├── .gitlab-ci.yml
└── README.md
\`\`\`

---

## Equipo

Proyecto desarrollado para la materia de Desarrollo Web Integral.
