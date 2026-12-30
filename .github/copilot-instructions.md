# Instrucciones del Proyecto — Cofre de Recuerdos

## Arquitectura y stack
- Monorepo con `frontend`, `backend` y `@cofre/shared`.
- Frontend: React + TypeScript + Vite + Tailwind CSS + Zustand + TanStack Query + React Hook Form + Zod + `motion/react` + `lucide-react` + `shadcn/ui`.
- 3D (`envelope-studio`): Three.js + React Three Fiber + Drei + `@react-spring/three`.
- Backend: Node.js + Express + TypeScript + MongoDB + Mongoose (API REST bajo `/api/v1`).

## Reglas de negocio y seguridad
- Plataforma **multi-evento**: toda operación de lectura/escritura debe estar aislada por `eventId`.
- Contrato canónico de diseño en `@cofre/shared`: `EnvelopeDesign` (3D). No duplicar esquemas 2D/3D en base de datos.
- Multimedia fuera de MongoDB: subida directa firmada a Cloudinary/S3; MongoDB solo guarda referencias (`assetId`).
- Depósito de sobres idempotente mediante `operationId` (`{ eventId, guestId, operationId }`).
- El bloqueo de apertura del cofre por fecha (`unlockAt`) y zona horaria (`timezone`) se valida siempre en backend, nunca solo en cliente.

## Dirección visual y UI
- Estilo editorial romántico, cálido y atemporal (papelería fina de boda).
- Paleta semántica (preferir clases de Tailwind / tokens, evitar colores hex sueltos en componentes):
  - Fondo claro: marfil cálido (`#FAF7F2`)
  - Fondo inmersivo (cofre y timelapse): carbón cálido (`#14110F`)
  - Superficies: blanco roto (`#FFFFFF` / `#F5EBDD`) con bordes sutiles
  - Acentos: champán/dorado (`#B99A60`), salvia (`#8C9A84`), rosa empolvado (`#C99A9E`)
- Tipografía: títulos en serif elegante, interfaz y cuerpo en sans-serif limpia.
- Mobile-first y responsive (probar mentalmente en 390px y escritorio).
- Todos los controles interactivos deben incluir estados `hover`, `focus-visible`, `disabled`, carga y error en español.

## Animaciones y rendimiento 3D
- Usar `motion/react` para transiciones 2D (300–600 ms, curvas suaves) y `@react-spring/three` para animaciones 3D.
- Respetar siempre `useReducedMotion()` (`prefers-reduced-motion`).
- No montar múltiples `<Canvas>` WebGL en listados o tarjetas; usar `dpr={[1, 1.5]}` y hacer `dispose()` de geometrías creadas manualmente en `useEffect`.
