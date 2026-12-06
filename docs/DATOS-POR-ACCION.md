# Datos que gasta cada cosa que hace el jugador

Medido el 06/12/2026 con un Chromium con perfil de iPhone 14, el servidor del ensayo (`sim/ensayo/servidor.py`) con una
ruta de prueba de 10 nodos, 8 jugadores y 2 equipos, y un contador entre medias (`sim/datos-por-accion/contador.py`).
El móvil ya tenía la ruta bajada (la pantalla de carga hecha), como en el monte. Se repite con:

```
python sim/ensayo/servidor.py --datos DIR --sembrar --jugadores 8 --tipica ; python sim/ensayo/servidor.py --datos DIR --puerto 18790
python sim/datos-por-accion/contador.py                       # 18791 -> 18790
node sim/datos-por-accion/calentar.mjs DIR PERFIL             # baja la ruta
node sim/datos-por-accion/medir.mjs DIR PERFIL medida.json   # pulsa todo y cuenta
python sim/datos-por-accion/resumen.py medida.json            # tabla por acción
python sim/datos-por-accion/api.py DIR                        # coste de cada endpoint suelto
```

**Cómo leer los bytes.** Son subida + bajada **con cabeceras HTTP/1.1 y el cuerpo ya comprimido** (techo). Con HTTP/2
(Cloudflare) las cabeceras repetidas de una misma conexión se comprimen y cada petición pesa bastante menos: no se pudo
medir aquí, así que la tabla es el peor caso. Un 304 («sin cambios») cuesta ~1,1 KB solo de cabeceras.

## Lo que NO gasta nada (todo sale del móvil)

Clasificación individual (sale de la tabla del equipo que ya llega con el latido), ficha de un compañero y «Ver en el
mapa», cambiar de pestaña Individual/Equipos (ahora), mochila (objetos y mesa), guía, herramientas, idioma, pizarra,
día/solpor, ahorro de batería, ver el mapa plano o inclinado, «Ver todos los nodos» y volver a mi ubicación **dentro de
la zona bajada**, abrir un nodo y jugar cualquier minijuego (el audio se genera en el móvil, las fotos van dentro del
paquete). Los personajes 3D (cara, ficha, tienda, cambiar de personaje) salen de la caché: los 32 ficheros (~9 MB) se
bajan en la pantalla de carga y `cargador.ts` solo los pide a la red desde la tienda, y solo si faltan. En la medición,
cambiar 6 veces de personaje no pidió ni un modelo.

## Tabla, de más a menos bytes

| # | Acción | Petición | Bytes (sub+baj) | ¿En bucle? | ¿Cacheable? | Sin red |
|---|---|---|---|---|---|---|
| 1 | «Volver a bajar el mapa» (Herramientas) | `/api/road-graph` + teselas que falten | **antes 7-21 MB por pulsación**; ahora solo lo que falte (0 si está al día) | sí, era un botón | sí | no baja; avisa «mapa sin completar» |
| 2 | Ruta de camino larga: «Volver a la zona» tras acercar/alejar y arrastrar **fuera de la zona bajada** | `/map-tiles/…` y `/dem-tiles/…` | ~0,6 MB en el ensayo (41 peticiones; 9 KB la tesela sencilla, 35 KB la doble z18, ~20 KB el relieve) | sí: cada zona nueva son otras ~10-30 teselas | sí (la guarda el service worker) | hueco o la base borrosa de z15; reintenta 2 veces y para |
| 3 | Subir una foto de campo (ligera) | `POST /api/field-proofs` | ~330 KB (con ruido, el peor caso; una foto normal 150-250 KB) | tope de 100 por jugador | no | queda en el móvil y sube sola al volver la red |
| 4 | Subir la foto original (2048 px) | `POST /api/field-proofs/original` | 0,6-1 MB, solo con buena red | una por foto | no | espera en el móvil |
| 5 | Ver una foto de campo grande (visor) | `GET /api/field-proofs/<id>/image` | **antes 150-540 KB por foto pasada**; ahora 5 KB (miniatura) y la grande solo si se queda 0,7 s | sí: pasar fotos | sí (24 h + service worker) | sin la grande se queda la miniatura |
| 6 | Paquete de misión entero (entrar / misión cambiada) | `GET /api/game/<u>?offline_pack=1` | 8,4 KB aquí (35 KB sin comprimir); con fotos de mosaico, hasta ~200 KB | no | no | usa el paquete guardado |
| 7 | Tesela suelta de cerca z18 doble / sencilla | `/map-tiles/2x/18/…` | 36 KB / 9 KB | ver 2 | sí | idem |
| 8 | Partida ligera (refresco) | `GET /api/game/<u>` | 2,9 KB; ~1 por minuto | no | no | sigue con lo guardado |
| 9 | Abrir clasificación de **Equipos** | `GET /api/equipos/clasificacion` | 1,5 KB (200) o 1,1 KB (304); mientras está abierta, otra cada 30 s | **antes sí** (cada cambio de pestaña); ahora 1 cada 20 s como mucho | sí (304) | copia guardada + chip «Sin red · datos de las HH:MM»; sin red no pregunta |
| 10 | Latido (cada 30 s, siempre) | `POST /api/heartbeat` | 1,0-1,5 KB (con tabla de equipo) | solo por tiempo | no | se salta; el siguiente lleva la posición buena |
| 11 | Mensaje rápido o gesto | `POST /api/reaccion` | 1,2 KB | **antes sí**; ahora 1 cada 1,5 s (como el servidor) | no | se ve en tu pantalla; no se reintenta |
| 12 | Abrir la tienda | `GET /api/desbloqueos/<u>`, `GET /api/personaje/<u>` | 0,7-1,3 KB + 0,8 KB | **antes sí**; ahora 1 cada 8 s | sí (304) | copia guardada; las compras van a la cola |
| 13 | Completar un nodo | `POST /api/events/sync` | ~1,1 KB | una vez por nodo | no | cola en el móvil, sube sola |
| 14 | Lista de fotos de campo | `GET /api/field-proofs` | 0,75 KB (304: 0,3 KB) | al abrir cosas, ~1/min | sí | copia guardada |
| 15 | Bitácora (diagnóstico) | `POST /api/bitacora` | 0,5-2 KB por minuto con actividad | no (lotes de 60 s) | no | se guarda y sube después |
| 16 | Chip del tiempo | `GET /api/tiempo` | 0,4 KB | no (con la app a la vista) | no | último dato |
| 17 | Cambios del panel (sondeo largo) | `GET /api/jugador/cambios` | 1 KB cada ~55 s (204 vacío) | no | no | para y vuelve con el latido |

Comprobado a mano: tocar compañero, ficha, «Saludar» (solo el POST de la fila 11), menú de gestos, mochila, guía,
herramientas, idioma, pizarra, «Actualizar para jugar sin cobertura» (1 petición de 1 KB cuando ya está al día) y abrir
nodo: sin peticiones propias.

## Consumo típico de una ruta de 3 horas

Supuestos: 180 min en pantalla; 40 vistas de clasificación (10 de Equipos, ~1 min abierta cada una); 25 mensajes o
gestos (con el tope, no más de uno cada 1,5 s); 60 fichas de compañeros; 10 aperturas de tienda; 10 nodos; 10 fotos de
campo propias; 20 fotos ajenas vistas de pasada y 5 miradas con calma; 3 salidas del mapa fuera de la zona bajada.

| Concepto | Cálculo | Con cabeceras (techo) |
|---|---|---|
| Reposo (latido, partida, sondeo, tiempo) | 180 min × ~13 KB/min (solo cuerpos: ~3,5 KB/min) | 2,3 MB |
| Clasificaciones | 10 × 1 min de Equipos ≈ 3 KB + 30 individuales a 0 | 40 KB |
| Mensajes y fichas | 25 × 1,2 KB; fichas a 0 | 30 KB |
| Tienda | 10 × 2 KB | 20 KB |
| Nodos | 10 × 1,1 KB | 11 KB |
| **Subtotal sin fotos ni mapa libre** | | **≈ 2,4 MB** |
| Fotos propias | 10 ligeras × 0,25 MB (+ 10 originales × 0,8 MB solo con buena red) | 2,5 MB (+8 MB) |
| Fotos ajenas | 20 miniaturas × 5 KB + 5 grandes × 0,4 MB | 2,1 MB |
| Mapa fuera de la zona | 3 × 0,6 MB | 1,8 MB |
| **Total** | | **≈ 9 MB** (17 MB si suben las originales) |

Antes de estos cambios la misma ruta sumaba ~6 MB más en fotos pasadas de largo y hasta 21 MB por cada pulsación en
«Volver a bajar el mapa». Lo que manda ahora son las fotos y el reposo, no las pantallas.

## Qué se arregló (06/12)

- **«Volver a bajar el mapa»** ya no tira la red de caminos para bajarla otra vez (7-21 MB y se borraba la buena antes
  de tener la nueva). Si el panel la reconstruye cambia `road_graph_version` y entonces sí se baja.
- **Visor de fotos**: sale la miniatura (que el mapa ya tiene) y la grande solo si la foto se queda 0,7 s.
- **Clasificación de equipos**: una sola petición a la vez y sin repetir en 20 s (`unaALaVez`).
- **Tienda**: los desbloqueos, igual (8 s); tras una compra, un 409 o un nodo hecho se pregunta de verdad.
- **Mensajes y gestos**: como mucho uno cada 1,5 s y uno en vuelo (el servidor ya rechazaba el resto con un 400).
- Un test por arreglo: `tests/test_datos_por_accion.py`.

## Cabeceras: qué se midió y qué se propone

- Cookie de sesión: 152 B. Respuestas del servidor: ~240 B de cabeceras (`date`, `content-type`, `vary`, `nosniff`,
  `x-robots-tag`, `content-security-policy`). El resto de los ~750 B por petición los añade el navegador (User-Agent,
  Accept, Accept-Language, Referer, Sec-Fetch-*): no se pueden recortar desde aquí y HTTP/2 los comprime tras la primera.
- **Propuesto, no aplicado** (toca el latido, que `main` ha cambiado con `por_subir`, y la seguridad de cabeceras):
  1. juntar «latido + partida ligera» en una sola petición cuando toque refresco: ahorra ~1 petición/min;
  2. quitar `x-robots-tag` y la CSP de las respuestas JSON de `/api/*` (~100 B por respuesta; HTTP/2 ya las comprime);
  3. el sondeo largo de cambios devuelve un 204 de 1 KB cada ~55 s: alargarlo a 110 s lo reduce a la mitad.

## Lo que queda propuesto

- **Tope de teselas fuera de la zona** (fila 2): un presupuesto por sesión en el service worker (p. ej. 3 MB; pasado,
  la base z15 y un aviso «fuera de la zona descargada»). No se tocó `sw.js` por el riesgo de afectar a la descarga.
- **Foto «de visor»** en el servidor (1024 px, ~100 KB) entre la miniatura (3 KB) y la original (hasta 540 KB:
  `quitar_metadatos` recomprime a calidad 95 y una ligera de 330 KB pasa a 535 KB).
- Retratos de perfil: hasta 300 KB cada uno, todos en la pantalla de carga (hasta 4,5 MB con 15 fotos); reducir a 256 px
  en el panel al subirlos.
