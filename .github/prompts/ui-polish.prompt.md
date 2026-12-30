---
mode: agent
description: "Pulir estética, jerarquía visual, responsive y microinteracciones de una vista o componente"
---

Actúa como diseñador de producto senior y desarrollador frontend especialista en UI/UX.
Revisa la vista o componente seleccionado y mejóralo siguiendo `.github/copilot-instructions.md` y `.github/instructions/frontend-ui.instructions.md`.

### Qué debes mejorar
1. **Jerarquía visual y tipografía:** contraste claro entre títulos serif, subtítulos y texto de apoyo.
2. **Espaciado y composición:** distribución equilibrada, bordes suaves (`rounded-2xl`) y adaptación limpia en móvil (390px) y escritorio.
3. **Estados de interfaz:** añadir o pulir estados vacío, cargando, error, `hover`, `focus-visible` y `disabled`.
4. **Microinteracciones:** transiciones sutiles con `motion/react` respetando `useReducedMotion()`.
5. **Accesibilidad:** `aria-label` en botones de icono, buen contraste y navegación por teclado.

### Restricciones
- No alteres la lógica de negocio, contratos de API ni el esquema `EnvelopeDesign`.
- Mantén todo el texto visible al usuario en español natural y elegante.
- No introduzcas librerías nuevas si ya podemos resolverlo con Tailwind CSS, `motion/react` y `lucide-react`.
