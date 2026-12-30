---
mode: agent
description: "Levantar la app, ejecutar pruebas reales y verificar el flujo visual en el navegador"
---

Actúa como ingeniero QA y fullstack senior para el proyecto **Cofre de Recuerdos**.

### Flujo de verificación obligatorio
1. **Validación estática:**
   - Ejecuta `tsc --noEmit` y las pruebas unitarias (`vitest run`) en `backend` y `frontend`.
   - Si hay errores de tipos o de *Temporal Dead Zone*, corrígelos antes de seguir.
2. **Arranque del entorno:**
   - Verifica si el backend (`http://localhost:4000`) y el frontend (`http://localhost:5173`) están corriendo. Si no, inícialos en terminales separadas.
3. **Pruebas E2E y revisión visual (con Playwright MCP si está disponible):**
   - Navega a la ruta afectada (por ejemplo `/boda/:slug/cofre` o el editor de sobres).
   - Comprueba la consola del navegador: no debe haber `ReferenceError`, `TypeError` ni advertencias críticas de React Three Fiber / WebGL.
   - Interactúa con el flujo real (crear/abrir sobre, cambiar color, verificar cuenta regresiva o `EnvelopeTimelapsePlayer`).
   - Toma captura de pantalla en escritorio (`1280x720`) y móvil (`390x844`) para confirmar que no haya desbordamientos ni elementos cortados.
4. **Cierre:**
   - Resume qué pruebas pasaron, qué errores encontraste en consola/UI y qué archivos modificaste.
