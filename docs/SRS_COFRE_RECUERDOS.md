# Especificación de requisitos — Cofre de Recuerdos

## Propósito y alcance

Plataforma web multi-evento para que los invitados creen sobres de felicitación personalizados, adjunten recuerdos y los depositen en un cofre digital. Novios y colaboradores autorizados administran y abren los sobres en una zona privada. El evento inicial se configura para el 31 de diciembre de 2026; sus nombres no se fijan en el código.

## Actores

- **Administrador/propietario:** crea eventos, administra colaboradores e invitaciones, consulta sobres y favoritos.
- **Colaborador:** accede a los eventos a los que fue agregado por el propietario; puede administrar invitaciones y consultar sobres.
- **Invitado:** entra con un enlace de invitación ligado a un evento, crea su sobre y deposita una felicitación.

## Requisitos funcionales

1. Crear y editar eventos con título, nombres configurables, fecha y mensaje de bienvenida; asignar slug y configuración del cofre (`timezone`, `unlockAt`, `allowEarlyOpenForOwner`).
2. Autenticar cuentas administrativas con contraseña almacenada mediante hash; controlar acceso por membresía y rol por evento.
3. Emitir invitaciones revocables con tokens aleatorios; asociar nombre de invitado y pertenencia a evento.
4. Crear un sobre con felicitación y `EnvelopeDesign` versionado, validado en cliente y servidor.
5. Depositar con `Idempotency-Key` para evitar repetición de sobres al reintentar.
6. Subir imágenes o videos directamente a Cloudinary mediante firma de servidor y tipo autenticado; guardar en MongoDB únicamente referencias y metadatos, y entregar enlaces de descarga temporales a usuarios autorizados.
7. Limitar imágenes a 15 MB, videos a 100 MB y 3 minutos, además de validar formatos permitidos.
8. Consultar sobres de forma paginada, abrir su mensaje y medios, y marcar/desmarcar favoritos.
9. Bloquear la lectura de sobres hasta `unlockAt` (HTTP 423) salvo apertura anticipada habilitada explícitamente para el propietario.
10. Mostrar una cuenta regresiva sincronizada con hora del servidor en `/boda/:slug/cofre`; habilitar el reproductor al vencer el plazo o con permiso anticipado.
11. Presentar editor 3D diferido y fallback cuando WebGL no está disponible; respetar `prefers-reduced-motion`.
12. Mantener el aislamiento multi-tenant en middleware y en cada consulta de datos de evento.

## Requisitos no funcionales

- Frontend React/TypeScript/Vite; API REST bajo `/api/v1`; backend Express/TypeScript y MongoDB/Mongoose.
- No guardar secretos, archivos multimedia o mallas 3D por invitado en MongoDB.
- Errores HTTP explícitos, límites de solicitudes en autenticación, validación de entradas y configuración por entorno.
- Despliegue portable mediante contenedores y MongoDB administrable por servicio compatible.
- Interfaz adaptable, en español, usable con teclado y compatible con movimiento reducido.

## Contrato de diseño

El esquema canónico `EnvelopeDesign` reside en `shared/src/index.ts`; acepta `version: 1`, forma/tamaño de sobre, textura de papel, color exterior y forro, cinta/moño, sello de cera con emblema e iniciales, además de los campos heredados y hasta 12 decoraciones del catálogo. Los campos nuevos reciben valores seguros al validar diseños existentes; las geometrías no se guardan por invitado.

## Criterios de aceptación

- Un administrador puede iniciar sesión, crear un evento e invitar a un huésped.
- Crear un evento genera su ruta `/boda/:slug/cofre` y `unlockAt` corresponde al inicio de su fecha en la zona horaria configurada (por defecto `America/Bogota`).
- Antes de `unlockAt`, la lectura paginada o detallada de sobres responde HTTP 423 con `unlockAt` y `serverTime`; solo el propietario puede abrir antes si `allowEarlyOpenForOwner` está habilitado.
- La cuenta regresiva usa el tiempo del servidor y no habilita el cofre solo por el reloj local del navegador.
- Un invitado válido puede guardar una felicitación y ver la confirmación; un token revocado/inválido no permite leer ni depositar.
- Repetir un depósito con la misma clave no produce un segundo sobre.
- Las consultas privadas no devuelven sobres ni detalles de otro `eventId`.
- El propietario puede añadir una cuenta existente como colaborador.
- Los medios se validan en servidor y los secretos de Cloudinary nunca llegan al cliente.
- El proyecto pasa `npm run typecheck`, `npm test` y `npm run build`.

## Exclusiones y decisiones iniciales

- Cloudinary se usa como proveedor multimedia inicial; credenciales se suministran por variables de entorno.
- La cuenta inicial se provisiona con script de administración, no hay auto-registro público.
- La infraestructura se entrega portable mediante Docker Compose; no se crea infraestructura específica de nube.
