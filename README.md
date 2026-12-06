# SAGA Engine — misiones de campo con GPS

<div align="center">

![SAGA Engine](frontend/public/saga-brand-final.svg)

**Un motor de misiones de campo geolocalizadas que se juega con el móvil, también sin cobertura.**
Nodos en el mapa, pegatinas QR físicas, minijuegos con los sensores del teléfono, mochila,
equipos y clasificación.

[![Version](https://img.shields.io/badge/version-6.12.29-34d399?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.13-3776AB?style=flat-square&logo=python)](https://python.org)
[![React](https://img.shields.io/badge/react-18-61DAFB?style=flat-square&logo=react)](https://react.dev)
[![MapLibre](https://img.shields.io/badge/maplibre-6-396CB2?style=flat-square)](https://maplibre.org)
[![Docker](https://img.shields.io/badge/docker-ready-2496ED?style=flat-square&logo=docker)](Dockerfile)

</div>

---

## Qué es

SAGA convierte una ruta real en un tablero de juego. Quien organiza diseña la misión en un panel
web (nodos con coordenadas, radio, minijuego, objetos, historia) y los jugadores la recorren con el
móvil: una aplicación web instalable (PWA) que se baja **todo** lo necesario antes de salir y se
puede jugar entera en modo avión. Lo que pasa sin cobertura se guarda en una cola y se sube solo al
volver la red.

Pensado para gymkhanas, rutas guiadas, escape rooms al aire libre y actividades de grupo en el monte.

## Capturas

<p align="center">
  <img src="docs/capturas/carga.jpg" width="19%" alt="Pantalla de carga: se baja todo lo necesario antes de salir">
  <img src="docs/capturas/mapa.jpg" width="19%" alt="Mapa 3D con el siguiente nodo y el avatar del jugador">
  <img src="docs/capturas/clasificacion.jpg" width="19%" alt="Clasificación del grupo">
  <img src="docs/capturas/tienda.jpg" width="19%" alt="Tienda de ropa del personaje 3D">
</p>
<p align="center">
  <img src="docs/capturas/panel.jpg" width="78%" alt="Panel de administración: la ruta sobre el mapa">
</p>

<sub>Misión de demostración con datos inventados (nodos en un parque público y jugadores ficticios).</sub>

## Cómo se juega

1. **Entrar.** Cada jugador abre `/player/<su-nombre>` (o elige su ficha en `/`). Si la misión tiene
   contraseña (`MISSION_PASS`), se pide una vez.
2. **Pantalla de carga.** Antes de jugar se comprueba y se baja, con una barra por parte, lo que el
   móvil necesita sin cobertura: la **aplicación** (todos sus paquetes, los modelos 3D de los avatares
   y las fotos de perfil del grupo), la **misión** (nodos completos, fotos del mosaico, fotos de campo)
   y el **mapa** (teselas de imagen y relieve de la zona y la red de caminos). Si nada cambió, se entra
   en un segundo. Mientras se juega no se baja nada de fondo.
3. **Permisos.** Ubicación, movimiento (brújula y laberinto) y cámara (pegatinas QR), en un panel que
   explica para qué es cada uno. Se puede seguir sin ellos.
4. **Ruta.** El mapa 3D marca el siguiente nodo y la guía por caminos. Al entrar en su radio se abre el
   reto: llegar, escanear la pegatina, un minijuego o una pregunta.
5. **Respaldo.** Todo nodo acepta un código de emergencia (con penalización de tiempo) para que nadie
   se quede bloqueado si falla el GPS, la cámara o un sensor.
6. **Final.** Pantalla de misión completada y clasificación del grupo; sólo cuenta el tiempo dentro de
   cada nodo, no el camino entre ellos.

### Minijuegos

Hay **familias** (el motor de cada tipo de juego, en `frontend/src/player/minigames/families/`) y
**juegos** (preajustes de una familia que se eligen en el panel). El registro común de servidor y
cliente es [`shared/game_registry.json`](shared/game_registry.json).

| Juego | Qué pide | Sensores |
|---|---|---|
| Punto de control | Llegar al sitio | GPS |
| Mapa mudo | Encontrar el punto con una pista y un círculo difuso | GPS |
| Cuenta las señales | Contar algo del lugar (pregunta distinta por jugador) | GPS |
| Pegatina QR (objeto, llave, pista o extra) | Escanear una pegatina física | Cámara |
| Matriz de circuitos | Reparar una ruta de energía memorizando el patrón | — |
| Eco rítmico | Repetir una secuencia de golpes con su ritmo | — |
| Mosaico del lugar | Recomponer una foto del sitio y responder qué se ve | — |
| Interrogatorio / Mastermind / Balanza | Puzles de deducción | — |
| Laberinto de equilibrio | Guiar una bola inclinando el móvil | Acelerómetro |
| Dinamo / Pulso de hierro | Agitar o mantener el pulso | Acelerómetro |
| Caza de rumbo / Faros | Apuntar con la brújula a uno o varios rumbos | Brújula |
| Chispas | Reflejos: tocar las señales buenas | — |
| Desafío de audio | Soplar o hacer ruido | Micrófono |
| Trampa de palabras | Rondas contrarreloj con opciones casi idénticas | — |
| Relevo de equipo | Varios jugadores a la vez | GPS |

Cada juego tiene topes en el panel para no guardar una configuración injugable, y los que usan un
sensor ofrecen un modo táctil con penalización si el sensor falta o se deniega. Más detalle en
[`docs/juego-y-minijuegos.md`](docs/juego-y-minijuegos.md); para añadir uno nuevo,
[`docs/como-anadir-un-minijuego.md`](docs/como-anadir-un-minijuego.md).

### Más piezas del juego

- **Mochila y mesa de trabajo:** objetos que se ganan, recetas que los combinan y nodos que piden un
  objeto para abrirse.
- **Fotos de campo:** el jugador hace fotos geolocalizadas que el grupo ve en el mapa; cada uno puede
  borrar las suyas, y el panel puede purgarlas todas.
- **Avatares 3D:** cada jugador elige personaje, ropa, objetos y gestos, y el grupo se ve en el mapa.
- **Caja negra de la partida:** el móvil apunta cada paso (nodos, «Comenzar», fallos del reto, salidas de la app,
  cortes de red y de GPS, cierres inesperados, errores) aunque no haya cobertura, y lo sube en lotes pequeños y
  comprimidos al volver la red. El panel lo convierte en incidencias por jugador y sugiere el **tiempo a devolver**
  cuando el fallo fue de la app o del servidor; el organizador lo aplica con un botón.
- **Antitrampas:** velocidad imposible entre nodos, retos superados demasiado rápido, salir de la app en mitad de
  un reto, la hora del móvil cambiada a mano, evidencia de la partida que no cuadra. Sólo marca: decide quien organiza.
- **Idiomas:** interfaz en gallego y castellano.
- **Tres temas** para toda la app (Pizarra, Día y Solpor), elegibles desde Ajustes.
- **Mapa 2D y 3D:** el botón o el gesto de inclinar con dos dedos cambian de vista; en 3D se ven todos los
  jugadores como personaje y los nodos como monedas en 2D.
- **Datos personales con caducidad:** las fotos de campo (y, si se activa, los rastros GPS) caducan a los 30 días.
- **Entrada al panel:** sesión que se renueva con el uso, dispositivo reconocido y bloqueo por intentos; si se pierde
  la contraseña, `ADMIN_RESET` (ver «Variables de entorno»).
- **Panel de administración** (`/admin-react`): constructor de misión sobre mapa, editores de cada
  minijuego, jugadores y equipos, tarjetas QR imprimibles, estado de preparación offline, registro de
  la partida, tiempos y revisión antes de dar premios.

---

## Arquitectura

El detalle está en [`docs/arquitectura.md`](docs/arquitectura.md) y
[`docs/modo-sin-conexion.md`](docs/modo-sin-conexion.md).

```
.
├── main.py                  # Aplicación FastAPI (rutas aún no movidas y pegamento)
├── backend/app/
│   ├── routers/             # admin, game (avance, latido), public (config, teselas,
│   │                        #   red de caminos, sw), field_proofs, assets, shell
│   ├── runtime/             # Motor: nodos, minijuegos, misión proyectada por jugador,
│   │                        #   antitrampas, tiempos, teselas, red de caminos…
│   ├── storage/             # SQLite (por defecto) y JSON heredado
│   └── security/            # Sesiones, IP del cliente detrás de proxy
├── shared/game_registry.json
├── frontend/                # React + TypeScript + Vite
│   ├── public/sw.js         # Service worker
│   └── src/
│       ├── login/           # Elección de jugador
│       ├── player/          # Jugador: mapa, HUD, hojas, minijuegos, offline, avatares
│       ├── admin/           # Panel
│       └── shared/          # API, tipos, identidad
├── scripts/                 # Guardas del repo, avatares, banco de simulación
├── sim/                     # Bancos con navegador real (opcionales)
└── tests/                   # pytest; los tests de JS (tests/js) se lanzan desde pytest
```

**Cliente.** React 18, TypeScript, Vite y zustand. El mapa del jugador es **MapLibre GL** en 3D con
relieve; los avatares y los nodos 3D son **three.js**. El lector de pegatinas es jsQR dentro de un Web
Worker. El panel usa Leaflet.

**Servidor.** FastAPI con SQLite (`SAGA_STORAGE_BACKEND=sqlite`, por defecto). El servidor es quien
decide: valida cada avance, proyecta la misión para cada jugador (sin respuestas en claro: van con
hash y sal), lleva los tiempos y anota sospechas para revisarlas. Las teselas del mapa y el relieve
pasan por un proxy propio con caché en disco (mismo origen, para que el service worker pueda
guardarlas); la red de caminos se construye en el panel a partir de un extracto de OpenStreetMap.

**Offline.** El build escribe `player-precache.json` con todos los paquetes que puede necesitar el
jugador (y nada del panel). La pantalla de carga baja esa lista, la misión y el mapa a Cache Storage e
IndexedDB, y comprueba el resultado; el service worker (`frontend/public/sw.js`) sirve después todo eso
sin red. Los avances, fotos y posiciones hechos sin cobertura van a una cola que se sube en orden al
volver la red (y con Background Sync en Chromium aunque la app esté cerrada). Una versión nueva se
detecta, se baja en la pantalla de carga y se aplica cuando no hay ningún reto abierto.

**Avatares 3D con activos privados.** Los modelos y animaciones de personajes **no están en este
repositorio ni en la imagen Docker**: su licencia no permite redistribuirlos. Viven fuera
(`assets_privados/`, ignorado por git), se preparan con `scripts/hornear_avatares_mixamo.py` y
`frontend/scripts/preparar-avatares.mjs`, y el servidor los sirve desde la carpeta que indique
`SAGA_AVATAR_DIR` (o un volumen montado en `/app/avatares`). En el repo sólo está el manifiesto con sus
nombres. Sin ellos la aplicación funciona igual: cada jugador sale con su retrato redondo.

---

## Arrancar en local

Requisitos: Python 3.13 y Node.js 22 (el lint de la integración continua también pasa con 20).

```bash
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env          # referencia de variables (el servidor lee el entorno)

# Servidor (sirve el build de frontend/dist y la API)
ADMIN_PASS=una-clave SAGA_DATA_DIR=./data uvicorn main:app --host 127.0.0.1 --port 8097

# Frontend en desarrollo, con proxy a ese servidor
cd frontend
npm ci
npm run dev                   # http://localhost:5173  (SAGA_DEV_BACKEND_URL cambia el destino)
npm run build                 # tsc -b + vite build → frontend/dist
```

Con el servidor en marcha: el panel está en `/admin-react` y el jugador en `/player/<nombre>`. Para
probar sin moverse, el modo prueba del jugador (Herramientas → Modo prueba GPS) deja colocar la
posición tocando el mapa.

## Tests

```bash
python -m pytest -q                       # rápido: en paralelo y sin las marcadas `slow`
python -m pytest -q -m ""                 # completo, como en la integración continua
python -m pytest -q -n0 tests/test_x.py   # uno solo, sin paralelo

cd frontend
npx tsc -b                                # tipos
npx eslint src                            # lint (0 errores)
npm audit                                 # dependencias

python scripts/check_repo_privacy.py      # que no se cuele nada privado en el repo público
```

Los tests de la lógica del móvil (`tests/js/*.cjs`) ejecutan los módulos TypeScript tal cual en un
navegador simulado; necesitan Node y `frontend/node_modules` (`cd frontend && npm ci`), y si faltan se saltan.
Los bancos de simulación (panel, consola, carga y navegadores de verdad) están en
[`docs/banco-de-simulacion.md`](docs/banco-de-simulacion.md).

---

## Despliegue

Una sola imagen Docker (Python 3.13 con el frontend ya compilado dentro). Funciona en un servidor
Linux cualquiera, también arm64 (con 4 GB de RAM o más). La guía completa, con todas las variables, está en
[`docs/despliegue.md`](docs/despliegue.md).

```bash
docker build -t saga_engine:X.Y.Z .
docker run -d --name saga_engine_app --restart unless-stopped \
  -p 8096:5000 \
  --env-file .env \
  -v /ruta/a/datos:/app/data \
  -v /ruta/a/avatares:/app/avatares:ro \
  saga_engine:X.Y.Z
```

- Los datos (misión, partida, fotos, cachés de teselas) viven en el volumen de `/app/data`.
- La línea de avatares es opcional (ver «Avatares 3D con activos privados»).
- Detrás de un proxy: `TRUST_PROXY_HEADERS=1` y `TRUSTED_PROXY_IPS`/`TRUSTED_PROXY_CIDRS`; si
  no, los bloqueos por intentos fallidos cuentan la IP del proxy.
- El service worker exige HTTPS (o `localhost`) para el modo sin cobertura.

### Variables de entorno

| Variable | Para qué | Por defecto |
|---|---|---|
| `SECRET_KEY` | Firma de las sesiones de jugador y panel (recomendada) | una generada y guardada en la carpeta de datos |
| `ADMIN_PASS` | Contraseña inicial del panel; después se cambia desde el panel | — |
| `ALLOW_DEFAULT_ADMIN` | `1` permite el respaldo de desarrollo sin `ADMIN_PASS` | `0` |
| `ADMIN_RESET` | `1` + `ADMIN_PASS` nuevo: restablece la contraseña del panel **una vez por valor** y cierra las sesiones abiertas. Quítalo después (ver [`docs/seguridad.md`](docs/seguridad.md#contraseña-perdida-admin_reset)) | `0` |
| `MISSION_PASS` | Contraseña de misión compartida por el grupo; vacía = sin puerta | vacía |
| `SAGA_AVATARS_REQUIRE_SESSION` | `1` exige sesión para ver las fotos de perfil aunque no haya `MISSION_PASS` | `0` |
| `SAGA_DATA_DIR` | Carpeta de datos | `./data` |
| `SAGA_STORAGE_BACKEND` | `sqlite` o `json` (heredado) | `sqlite` |
| `SAGA_SQLITE_DB` | Ruta de la base SQLite | `<datos>/saga.sqlite3` |
| `SAGA_AVATAR_DIR` | Carpeta de los activos de avatares | la primera que exista: `<app>/avatares`, `<datos>/avatares`, `assets_privados/avatares` |
| `TRUST_PROXY_HEADERS` | `1` si hay proxy delante | `0` |
| `TRUSTED_PROXY_IPS` / `TRUSTED_PROXY_CIDRS` | Proxies de confianza | vacías |
| `SAGA_CORS_ALLOW_ORIGINS` | Orígenes CORS permitidos | vacía |
| `SAGA_ENABLE_API_DOCS` | `1` publica `/docs` de FastAPI | `0` |

Sin `MISSION_PASS` ni `SAGA_AVATARS_REQUIRE_SESSION=1`, la lista de jugadores y sus fotos de perfil son
públicas (la pantalla de entrada las enseña antes de que nadie tenga sesión). En una misión con menores
o datos reales conviene poner una de las dos (ver [`docs/privacidad.md`](docs/privacidad.md)).

---

## Licencias de terceros

El código de SAGA es MIT ([LICENSE](LICENSE)). Usa, entre otras, estas piezas de terceros:

- **Librerías:** React y react-dom (MIT), MapLibre GL JS (BSD-3-Clause), three.js (MIT), Leaflet
  (BSD-2-Clause), jsQR (Apache-2.0), qrcode.react (ISC), JSZip (MIT o GPLv3, a elección),
  meshoptimizer (MIT), zustand (MIT); FastAPI, Starlette, Pydantic y Uvicorn (MIT
  / BSD-3-Clause), httpx (BSD-3-Clause), Pillow (licencia HPND/MIT-CMU), osmium (BSD-2-Clause).
- **Datos de mapa:** imagen aérea de Esri World Imagery (sujeta a sus condiciones de uso; la ortofoto PNOA ©
  IGN / Xunta, CC BY 4.0, está apagada desde 5.54), relieve MDT05/MDT25 © IGN (CC BY 4.0), edificios ©
  Dirección General del Catastro (INSPIRE, uso libre citando la fuente); de respaldo, relieve de los *Terrain Tiles* de AWS Open Data (Mapzen;
  incluye fuentes como SRTM y otras); red de caminos y mapas del panel a partir de © colaboradores de
  OpenStreetMap (ODbL). Estos créditos también salen, discretos, al pie de la pantalla de carga de la aplicación
  (castellano y gallego); el mapa no lleva botón de atribución.
- **Personajes 3D:** activos de terceros con licencia propia; **no se incluyen** ni se redistribuyen
  (ver «Avatares 3D con activos privados»).

---

## Más documentación

- [CHANGELOG.md](CHANGELOG.md): qué cambia en cada versión y por qué.
- [SECURITY.md](SECURITY.md): cómo informar de un fallo de seguridad.
- [`docs/`](docs/README.md): arquitectura, juego, modo sin conexión, panel, almacenamiento, despliegue,
  seguridad, privacidad y banco de simulación.
- [CONTRIBUTING.md](CONTRIBUTING.md): tests, commits y versiones.

---

## In English

**SAGA Engine** is a location-based field game engine played on the phone, with or without mobile coverage. The
organiser designs a mission in a web admin panel (nodes on a map with a radius, a minigame, items and story text) and
players walk the route with an installable web app (PWA) that downloads everything it needs before leaving and can be
played entirely in airplane mode. Actions taken offline are queued on the phone and synced when the network returns.
Minigames use the phone's GPS, camera (physical QR stickers), compass, accelerometer and microphone; there is also an
inventory, teams, a leaderboard, 3D avatars and a server-side anti-cheat that flags (never blocks) suspicious runs.

Stack: FastAPI + SQLite on the server, React 18 + TypeScript + Vite + MapLibre GL + three.js on the client. The player
UI is in Galician and Spanish.

Quick start (Python 3.13, Node.js 22):

```bash
pip install -r requirements.txt -r requirements-dev.txt
ADMIN_PASS=change-me SAGA_DATA_DIR=./data uvicorn main:app --host 127.0.0.1 --port 8097
cd frontend && npm ci && npm run build     # or `npm run dev` on http://localhost:5173
```

Admin panel at `/admin-react`, player at `/player/<name>`. Tests: `python -m pytest -q`. Production: a single Docker
image (also arm64), see [`docs/despliegue.md`](docs/despliegue.md). Documentation (in Spanish) lives in
[`docs/`](docs/README.md). The code is MIT licensed ([LICENSE](LICENSE)); third-party 3D character assets are not
included.

<div align="center">

Hecho para misiones de campo reales, con o sin cobertura.

</div>
