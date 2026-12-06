# sparkRadar — Chispas

Es un `game_id` (`spark_radar`) dentro de la familia técnica `circuit_matrix`, no una familia propia: por eso no
tiene `definition.ts`. Lo monta `core/FamilyRuntimeHost.tsx` cuando `config.game_id === 'spark_radar'` (y
`precargarJuego` baja su paquete). En `shared/game_registry.json` está como `runtime_ready` y `offline_ready`.

- `RuntimeScreen.tsx`: la pantalla y la lógica del juego. También es el reto corto de la Cerradura de tres llaves.
- `reglas.ts`: las cuentas sin React (lectura de la config, ecos, chispas de doble toque), probadas en
  `tests/js/auditoria_11_11.cjs` y `tests/js/decisiones_14_11.cjs`.
- La configuración la normaliza el servidor en `backend/app/runtime/minigames.py` (rama `spark_radar` de
  `circuit_matrix`), con topes para que el panel no pueda dejar un reto injugable. Los niveles 1-5 están en
  `backend/app/runtime/niveles_minijuegos.json`.
- El servidor revisa la evidencia (aciertos y tiempo mínimo según las chispas que salen) en
  `backend/app/runtime/evidencia.py`.

Revisado en la auditoría de juegos del 6/12/2026: ya no lleva el aviso de «no usar en un nodo nuevo».
