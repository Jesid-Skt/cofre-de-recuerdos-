---
applyTo: "frontend/src/**/*.{ts,tsx,css}"
---

# Reglas de UI y Componentes Frontend

- Priorizar componentes accesibles (`shadcn/ui` / Radix) e iconos de `lucide-react`.
- Mantener jerarquía clara y espaciado generoso (`gap-6`, `p-6`, `max-w-6xl`, bordes `rounded-2xl`, sombras suaves).
- Evitar lógica de negocio compleja dentro de componentes de presentación; extraer estado a Zustand (`useEnvelopeStudioStore`) o hooks con TanStack Query.
- En el editor 3D (`envelope-studio`), mantener controles acotados a la superficie del sobre y ofrecer fallback 2D si WebGL no está disponible.
- En el cofre y en `EnvelopeTimelapsePlayer`, usar vista a pantalla completa sin distracciones del panel administrativo.
- Limpiar siempre `setTimeout`, `setInterval` y listeners al desmontar.
- No usar `any` en TypeScript; reutilizar tipos desde `@cofre/shared`.
