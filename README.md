# Cofre de Recuerdos

Aplicación multi-evento para crear sobres de felicitación, depositarlos en un cofre digital y administrarlos desde un espacio privado. Los nombres de la pareja y los detalles del evento se guardan por evento; no hay nombres de pareja definidos en el código.

## Requisitos

- Node.js 22+
- Docker Desktop con Docker Compose
- Credenciales de Cloudinary para subir y guardar fotos o videos (opcional para desarrollo sin multimedia)

## Inicio local

```powershell
Copy-Item .env.example .env
```

Edita `.env`: establece `JWT_SECRET` con al menos 32 caracteres aleatorios, `ADMIN_EMAIL` y `ADMIN_PASSWORD` (mínimo 12 caracteres). Para multimedia configura las tres variables de Cloudinary. Luego:

```powershell
docker compose up -d mongo
npm install
npm run seed:admin -w backend
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:4000/api/v1/health`

Inicia sesión con el correo y la contraseña de administrador configurados. Crea un evento, selecciona el evento y genera enlaces de invitación individuales.

Para dar acceso a un colaborador, primero provisiona su cuenta administrativa con `NEW_USER_EMAIL` y `NEW_USER_PASSWORD`, y después agrégalo por correo desde la página del evento. En PowerShell:

```powershell
$env:NEW_USER_EMAIL = Read-Host "Correo del colaborador"
$env:NEW_USER_PASSWORD = Read-Host "Contraseña temporal (12 caracteres mínimo)"
npm run create-user -w backend
Remove-Item Env:NEW_USER_EMAIL, Env:NEW_USER_PASSWORD
```

## Despliegue con contenedores

Después de configurar `.env`, ejecuta `docker compose up --build -d`. La web queda en `http://localhost:8080`; la API en `http://localhost:4000`. Para publicar en otra infraestructura, configura `VITE_API_URL` con la URL pública de la API antes de construir la imagen frontend, y configura `FRONTEND_ORIGIN`, MongoDB y las credenciales de Cloudinary según el proveedor.

Provisiona el administrador inicial una sola vez con `docker compose exec api node backend/dist/scripts/seed-admin.js`; el servicio toma `ADMIN_EMAIL` y `ADMIN_PASSWORD` del `.env`.

No uses las credenciales de ejemplo en producción. `JWT_SECRET` debe ser aleatorio y mantenerse privado. Crea la cuenta inicial con `npm run seed:admin -w backend`; el seeder no sobrescribe cuentas existentes.

## Funcionalidad

- API modular Express/Mongoose con separación por `eventId`.
- Admin autenticado por JWT; roles owner/collaborator y eventos aislados.
- Invitaciones con token aleatorio de alta entropía; MongoDB conserva solo el hash.
- Diseños 3D validados por el contrato versionado compartido.
- Depósitos idempotentes, colecciones e índices compuestos por evento.
- Subidas firmadas desde navegador a Cloudinary y verificación de tamaño, formato y duración en servidor.
- Vista de sobres, lectura de mensajes, multimedia y favoritos.
- Editor 3D con alternativa 2D/fallback, controles accesibles y respeto a movimiento reducido.

## Comprobaciones

```powershell
npm run typecheck
npm test
npm run build
```

La aplicación requiere MongoDB. Las subidas requieren Cloudinary y las variables de entorno correspondientes.
