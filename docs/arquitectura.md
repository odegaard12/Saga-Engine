# Arquitectura

SAGA es un único servidor FastAPI que sirve la API y el build del frontend (React). El frontend son tres
aplicaciones en un mismo build: la entrada (elegir jugador), el jugador y el panel de administración.

## Estructura del repositorio

```
.
├── main.py                    # Arranque, configuración, middleware y rutas que aún no se han movido
├── backend/app/
│   ├── routers/               # Rutas HTTP agrupadas por tema
│   ├── runtime/               # El motor: misión, avance, minijuegos, tiempos, antitrampas, mapa…
│   ├── storage/               # SQLite (por defecto) y JSON heredado
│   └── security/              # Sesiones, entrada al panel, IP del cliente, defensas de las peticiones
├── shared/game_registry.json  # Registro de juegos común a servidor y cliente
├── frontend/
│   ├── public/sw.js           # Service worker
│   └── src/
│       ├── login/             # Elección de jugador
│       ├── player/            # Jugador: mapa, HUD, hojas, minijuegos, offline, avatares
│       ├── admin/             # Panel
│       ├── i18n/              # Textos en gallego y castellano
│       └── shared/            # API, tipos, identidad, registro de juegos
├── scripts/                   # Guardas del repo, avatares, simulación de carga, migraciones
├── sim/                       # Bancos de prueba con navegador real (opcionales)
└── tests/                     # pytest; los tests de JS (tests/js) se lanzan desde pytest
```

## Servidor

`main.py` arranca la aplicación, carga la configuración, resuelve la carpeta de datos (`SAGA_DATA_DIR`), monta el
middleware (HTTPS, CSRF, tamaño y ritmo de las peticiones, clave de misión) e incluye los routers. Muchas funciones
se han ido moviendo a `backend/app/runtime/`; `main.py` las sigue reexportando con el mismo nombre para que los
routers y los tests que hacen `import main` no cambien.

Routers (`backend/app/routers/`):

| Fichero | Qué sirve |
|---|---|
| `public.py` | `/api/config`, `/api/version`, teselas del mapa y del relieve, red de caminos, edificios, service worker |
| `game.py` | `/api/game/{user}`, `/api/heartbeat`, `/api/advance`, `/api/events/sync`, `/api/team/{user}` |
| `field_proofs.py` | Fotos de campo (subir, listar, miniaturas, borrar) |
| `registro.py`, `desbloqueos.py`, `integraciones.py` | Errores del móvil, tienda de avatares, tiempo |
| `admin.py`, `admin_jugador.py` | Todo `/api/admin/*` |
| `assets.py`, `shell.py` | Ficheros del build y las páginas `/`, `/player/{nombre}` y `/admin-react` |

El motor (`backend/app/runtime/`) es quien decide. Lo más importante:

- **Misión proyectada por jugador** (`mision.py`): cada jugador recibe sus nodos ya preparados, sin respuestas en
  claro (los códigos y las respuestas viajan con hash) y, en algunos juegos, con contenido distinto por jugador.
- **Avance** (`avance.py`, `evidencia.py`, `proximidad.py`, `mission_schedule.py`): el servidor comprueba el orden de
  los nodos, el código, el horario de la misión y la evidencia que manda el móvil. Ver
  [juego-y-minijuegos.md](juego-y-minijuegos.md#qué-comprueba-el-servidor).
- **Tiempos** (`tiempos_de_nodo.py`, `player_timers.py`): el tiempo de cada nodo lo fija el servidor.
- **Antitrampas** (`anti_cheat.py`): anota sospechas, no bloquea.
- **Registro de partida** (`match_log.py`): la bitácora de cada jugador mientras la misión está activa.
- **Mapa** (`teselas.py`, `plan_teselas.py`, `mapa3d.py`, `road_graph.py`): ver «Mapa» más abajo.
- **Huellas de versión** (`revisiones.py`): la del panel (si otra pestaña guardó la misión entretanto, el servidor
  contesta 409 en vez de pisarla) y la del móvil (si cambió algo de lo que se baja el jugador, la pantalla de carga
  vuelve a bajarlo).
- **Registro de juegos** (`game_registry.py`): lee `shared/game_registry.json`.

Almacenamiento: ver [almacenamiento.md](almacenamiento.md). Seguridad: ver [seguridad.md](seguridad.md).

## Cliente

React 18, TypeScript, Vite y zustand.

- **Jugador** (`frontend/src/player/`): el mapa es **MapLibre GL** en 3D con relieve y edificios; los avatares y los
  nodos 3D son **three.js**; el lector de pegatinas QR es jsQR dentro de un Web Worker. Los minijuegos están en
  `player/minigames/` (núcleo en `core/`, una carpeta por familia en `families/`). Todo lo del modo sin cobertura está
  en `player/offline/` (ver [modo-sin-conexion.md](modo-sin-conexion.md)).
- **Panel** (`frontend/src/admin/`): usa Leaflet para el mapa de la ruta. Ver
  [panel-de-administracion.md](panel-de-administracion.md).
- **Idiomas**: la interfaz está en gallego y castellano (`frontend/src/i18n/`). Los textos de la misión los escribe el
  organizador en el panel.
- **Temas**: tres temas para toda la aplicación (Pizarra, Día y Solpor), elegibles desde Ajustes.

En desarrollo, `npm run dev` levanta Vite en el puerto 5173 con proxy al servidor (`SAGA_DEV_BACKEND_URL`). En
producción el servidor sirve `frontend/dist`.

## Rutas de la API del jugador

| Ruta | Para qué |
|---|---|
| `GET /api/config` | Configuración pública, lista de jugadores (si no hay clave de misión) y hora del servidor |
| `GET /api/game/{user}` | La misión proyectada para ese jugador y su progreso |
| `POST /api/heartbeat` | Latido cada 30 s: posición, estado del GPS, presencia |
| `POST /api/advance` | Completar un nodo con cobertura |
| `POST /api/events/sync` | Subir la cola de eventos hechos sin cobertura |
| `GET /api/team/{user}` | Presencia del resto del grupo |
| `POST /api/mission/unlock`, `POST /api/jugador/entrar` | Clave de misión y PIN de jugador |
| `GET /api/version`, `GET /api/salud` | Versión desplegada y salud (la usa el `HEALTHCHECK` de Docker) |

Con `SAGA_ENABLE_API_DOCS=1` FastAPI publica la referencia completa en `/docs`.

## Flujo de una partida

1. El jugador abre `/player/<nombre>` y la pantalla de carga baja la aplicación, su misión y el mapa.
2. Mientras juega, el móvil manda un latido cada 30 s con su posición (si hay red).
3. Al abrir un nodo se anota `node_opened`; al superarlo, el móvil manda el avance con su evidencia: por
   `/api/advance` si hay red, o como `node_completed` en la cola si no.
4. El servidor valida el avance, fija el tiempo del nodo, anota las sospechas del antitrampas y lo apunta en el
   registro de partida.
5. Al terminar, la clasificación cuenta sólo el tiempo dentro de cada nodo más las penalizaciones.

## Mapa

- **Teselas**: `/map-tiles` (imagen aérea) y `/dem-tiles` (relieve) son un proxy propio con caché en disco. Van por el
  mismo origen que la app para que el service worker pueda guardarlas. Sólo se sirve la zona de la misión (más un
  margen que depende del zoom) y la caché tiene un tope de disco. `/api/teselas/lote` agrupa muchas teselas en una
  petición para la pantalla de carga.
- **Relieve y edificios 3D**: «Preparar mapa 3D de la zona» (Ajustes del panel) deja en la carpeta de datos el relieve
  del IGN y los edificios del Catastro para la caja de la misión; sin eso se usa un relieve de respaldo.
- **Red de caminos** (`road_graph.py`): se construye desde el panel a partir de un extracto de OpenStreetMap (con
  Overpass de respaldo), se reduce a un grafo de cruces y tramos y viaja en el paquete del móvil, que calcula la guía
  por caminos sin cobertura.
- **Vista 2D y 3D**: un botón o el gesto de inclinar con dos dedos cambian de vista. En 3D cada jugador se ve como su
  personaje y los nodos como monedas.

## Avatares 3D con activos privados

Los modelos y animaciones de los personajes **no están en el repositorio ni en la imagen Docker**: los cuerpos y los
movimientos grabados salen de Microsoft Rocketbox (MIT), pero van en el mismo fichero que otras animaciones cuya licencia no
permite redistribuirlas. Viven fuera (`assets_privados/`, ignorado por git), se preparan con
`scripts/hornear_avatares_mixamo.py`, `frontend/scripts/preparar-avatares.mjs` y `frontend/scripts/aligerar-cuerpos.mjs`
(menos triángulos y normales de 8 bits; los originales, aparte en `assets_privados/avatares_originales/`), y el servidor los sirve desde la
carpeta que indique `SAGA_AVATAR_DIR` (o un volumen montado en `/app/avatares`). En el repo sólo está el manifiesto
con sus nombres. Sin ellos la aplicación funciona igual: cada jugador sale con su retrato redondo.

## Integraciones opcionales

- **Tiempo en la zona** (`GET /api/tiempo`, `runtime/integraciones/tiempo.py`): previsión de Open-Meteo para el
  centro de la misión y, si se configura, una estación propia con un `/api/weather` compatible (`SAGA_TIEMPO_URL`).
  `SAGA_TIEMPO=0` lo apaga.
- **Avisos al organizador** (`runtime/integraciones/avisos.py`): notificaciones por ntfy (quién acaba, sospechas,
  jugadores sin señal, errores). Hacen falta las variables `SAGA_NTFY_*` y encenderlo en el panel.

Ver la tabla de variables en [despliegue.md](despliegue.md#variables-de-entorno).
