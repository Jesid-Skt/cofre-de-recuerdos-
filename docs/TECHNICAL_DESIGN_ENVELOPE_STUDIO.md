# Diseño técnico — `envelope-studio`

## Responsabilidad

Editor/presentación 3D aislado de las pantallas convencionales. La vista usa React Three Fiber y Three.js; el resto de la interfaz usa componentes React/CSS. El diseño no contiene una malla guardada: es un JSON versionado que referencia catálogo estable y valores de personalización.

## Contrato

El contrato `EnvelopeDesign` de `shared/src/index.ts` es la única fuente compartida entre cliente y backend. El servidor valida el contrato antes del depósito y Mongoose vuelve a validar el documento. Cambios incompatibles requieren migración/versionado coordinado.

## Escena y fallback

`EnvelopePreview` dibuja el cuerpo, tarjeta, solapa, cinta, moño y sello con primitivas Three.js y materiales configurables. La forma de solapa y el tamaño se derivan de opciones acotadas; el papel y el relieve del emblema usan `CanvasTexture` generadas localmente y liberadas al cambiar el diseño o desmontar la escena. La escena permite rotación de cámara sin paneo y conserva `dpr={[1, 1.5]}`. Si no se crea WebGL, la propiedad `fallback` presenta una representación 2D accesible. Las preferencias de movimiento reducido se aplican globalmente mediante CSS y las animaciones 3D se mantienen sutiles.

## Catálogo y crecimiento

Los IDs de texturas, sellos, flores, cintas, lazos y modelos deben ser estables y compartidos. El punto de entrada para assets está reservado en `frontend/public/assets/envelopes/`; el MVP funciona sin modelos externos y no permite geometría arbitraria desde cliente. Los thumbnails pueden derivarse en cliente, no son necesarios para guardar el diseño.

## Flujo de datos

1. El invitado ajusta forma, tamaño, textura, color exterior/forro, cinta/moño y emblema del sello desde las pestañas Papel, Cinta y moño y Sello; la vista previa y la apertura se actualizan en el cliente.
2. El estado local se valida con `envelopeDesignSchema`.
3. El editor serializa solo diseño, texto y referencias de medios.
4. `POST /events/:eventId/envelopes` valida la invitación, la clave de idempotencia, el diseño y las referencias de archivos del mismo evento/invitado.
5. El cofre carga el sobre y los recursos autorizados desde la API; los archivos permanecen como recursos autenticados en Cloudinary y la API emite enlaces de descarga temporales.
