# SAGA Engine

<div align="center">

![SAGA Engine](frontend/public/saga-brand-final.svg)

**Un juego de ruta real que se juega con el móvil: GPS, mapa en 2D y 3D, nodos, minijuegos, equipos y clasificación.**
Pensado para funcionar bien con poca cobertura y con caídas del servidor.

[![Version](https://img.shields.io/badge/version-6.15.0-34d399?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.13-3776AB?style=flat-square&logo=python)](https://python.org)
[![React](https://img.shields.io/badge/react-18-61DAFB?style=flat-square&logo=react)](https://react.dev)
[![MapLibre](https://img.shields.io/badge/maplibre-6-396CB2?style=flat-square)](https://maplibre.org)
[![Docker](https://img.shields.io/badge/docker-ready-2496ED?style=flat-square&logo=docker)](Dockerfile)

</div>

---

## Qué es

SAGA convierte una ruta real en un tablero de juego. Quien organiza diseña la misión en un panel web (nodos con
coordenadas, radio, minijuego, objetos e historia) y los jugadores la recorren con el móvil, en una aplicación web
instalable (PWA). Sirve para gymkhanas, rutas guiadas, escape rooms al aire libre y actividades de grupo en el monte.

<p align="center">
  <img src="docs/capturas/carga.jpg" width="19%" alt="Pantalla de carga: se baja todo lo necesario antes de salir">
  <img src="docs/capturas/mapa.jpg" width="19%" alt="Mapa 3D con el siguiente nodo y los personajes del grupo">
  <img src="docs/capturas/clasificacion.jpg" width="19%" alt="Clasificación del grupo">
  <img src="docs/capturas/tienda.jpg" width="19%" alt="Tienda de ropa y gestos del personaje 3D">
</p>
<p align="center">
  <img src="docs/capturas/panel.jpg" width="78%" alt="Panel de administración: la ruta sobre el mapa">
</p>

<sub>Misión de demostración con datos inventados (nodos en un parque público y jugadores ficticios).</sub>

## Estado (diciembre de 2026)

| | |
|---|---|
| Versión | **6.15.0**, en producción (dos servidores con IP flotante y réplica de datos cada minuto) |
| Estable | Juego sin red y cola de subida, panel del organizador, 24 juegos, equipos y clasificación, caja negra y antitrampas |
| En pulido | Mapa 3D con muchos jugadores: cada uno en su sitio sin pisarse ni subirse a la peana del nodo, estable al ampliar y girar |

**Pendientes**

- Mapa: paso más suave entre el relieve lejano y la imagen aérea al cambiar de altura; proporción nodo/personaje
  constante con el zoom; aspecto de los grupos de jugadores vistos de lejos.
- Pantalla de carga: colocación del parte del tiempo y hueco bajo «Cámara» al conceder los permisos.
- Ensayo con 5-8 móviles reales antes de la partida.
- Dependencias: una alerta moderada de Dependabot y sus PR pendientes de revisar.

## Qué trae

| Área | Qué hay |
|---|---|
| Mapa | MapLibre en 2D y 3D con relieve y edificios; guía por caminos; jugadores como retrato o personaje 3D. |
| Nodos | Llegar, escanear una pegatina QR física, minijuego o pregunta; objetos que abren otros nodos. |
| Juegos | 24 juegos activos en 6 familias técnicas, 6 de ellos de equipo para 2-5 jugadores y sin red (cerradura de tres llaves, semáforo de brazos, contrabando, código partido, rumbo compartido y cadena de códigos). Niveles 1-5 y topes para no guardar una configuración injugable. |
| Sensores | GPS, cámara, acelerómetro, brújula y micrófono, siempre con un modo táctil de respaldo con penalización. |
| Equipos y clasificación | 2 o 3 equipos, tiempo medio o «peor por nodo»; solo cuenta el tiempo dentro de cada nodo, no el camino. |
| Personajes | Avatares 3D con ropa, objetos y gestos, y tienda con estrellas (los modelos son privados, ver más abajo). |
| Mochila | Objetos, recetas que los combinan y nodos que piden un objeto. |
| Fotos de campo | Fotos geolocalizadas visibles en el mapa; caducan a los 30 días, como los rastros GPS si se activan. |
| Sin cobertura | Descarga previa, juego completo sin red y cola que sube sola (ver abajo). |
| Panel del organizador | Constructor de misión sobre mapa, editores de cada juego, jugadores y equipos, tarjetas QR imprimibles, preparación offline, registro de la partida, tiempos y panel de campo para el móvil. |
| Caja negra y antitrampas | El móvil apunta cada paso aunque no haya red; el panel lo convierte en incidencias y sugiere el tiempo a devolver. El antitrampas marca velocidades imposibles, retos demasiado rápidos o la hora cambiada a mano; decide quien organiza. |
| Extras | Gallego y castellano, tres temas (Pizarra, Día y Solpor), entrada al panel con bloqueo por intentos. |

Los juegos están descritos en [`docs/juego-y-minijuegos.md`](docs/juego-y-minijuegos.md) y su registro común en
[`shared/game_registry.json`](shared/game_registry.json).

## Cómo se juega

1. **Entrar** en `/player/<nombre>` (o elegir ficha en `/`). Si la misión tiene `MISSION_PASS`, se pide una vez.
2. **Pantalla de carga**: se baja la aplicación, la misión y el mapa de la zona, con una barra por parte.
3. **Permisos** de ubicación, movimiento y cámara, con una explicación de cada uno; se puede seguir sin ellos.
4. **Ruta**: el mapa marca el siguiente nodo; al entrar en su radio se abre el reto.
5. **Respaldo**: todo nodo acepta un código de emergencia (con penalización de tiempo) por si falla el GPS, la cámara o un sensor.
6. **Final**: misión completada y clasificación del grupo.

## Pensado para poca cobertura y caídas

El diseño parte de que en el monte no hay cobertura y de que el servidor también puede caer. Por eso:

- **Descarga previa.** Todo lo necesario para jugar (aplicación, nodos, fotos, mapa y personajes) se baja en la pantalla de
  carga con buena red. Mientras se juega no se baja nada de fondo.
- **Juego sin red.** El móvil abre nodos, valida retos y pegatinas QR, usa la mochila y guarda cada avance con su hora,
  sin necesitar al servidor.
- **Cola que sube sola.** Los avances, fotos y posiciones se encolan en el móvil y se suben en orden al volver la red,
  también con la app cerrada en Chromium. Cada evento tiene un identificador estable: reenviarlo no duplica nada.
- **Avisos claros.** Un aviso fijo dice «Sin servidor», «Sin cobertura» o cuántos avances quedan por subir, y la pantalla
  de carga explica qué falla si el servidor no responde.
- **Plan de caídas.** Una guía para el organizador (qué comprobar antes de salir, qué hacer en ruta y cómo se decide la
  clasificación si la caída dura): [`docs/PLAN-DE-CAIDAS.md`](docs/PLAN-DE-CAIDAS.md).
- **Pocos datos en ruta.** El latido manda solo las diferencias y las peticiones periódicas se espacian: unos 0,24 MB por
  hora y jugador (3-4 KB por minuto), menos aún con «ahorro de datos».
- **Batería.** Los personajes lejanos se dibujan con calidad baja y la pantalla apagada casi no gasta.

Más detalle en [`docs/modo-sin-conexion.md`](docs/modo-sin-conexion.md).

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

Con el servidor en marcha: el panel está en `/admin-react` y el jugador en `/player/<nombre>`. Para probar sin
moverse, el modo prueba del jugador (Herramientas → Modo prueba GPS) deja colocar la posición tocando el mapa.

## Pruebas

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

Los tests de la lógica del móvil (`tests/js/*.cjs`) ejecutan los módulos TypeScript tal cual en un navegador simulado;
necesitan Node y `frontend/node_modules`, y si faltan se saltan. Los bancos de simulación (panel, consola, carga y
navegadores de verdad) están en [`docs/banco-de-simulacion.md`](docs/banco-de-simulacion.md).

## Despliegue

Una sola imagen Docker (Python 3.13 con el frontend compilado dentro), también arm64 con 4 GB de RAM o más.

```bash
docker build -t saga_engine:X.Y.Z .
docker run -d --name saga_engine_app --restart unless-stopped \
  -p 8096:5000 --env-file .env \
  -v /ruta/a/datos:/app/data \
  -v /ruta/a/avatares:/app/avatares:ro \
  saga_engine:X.Y.Z
```

Los datos viven en el volumen de `/app/data`; la línea de avatares es opcional. El service worker exige HTTPS (o
`localhost`). Todas las variables de entorno, el proxy inverso y la contraseña perdida (`ADMIN_RESET`) están en
[`docs/despliegue.md`](docs/despliegue.md) y [`docs/seguridad.md`](docs/seguridad.md).

Sin `MISSION_PASS` ni `SAGA_AVATARS_REQUIRE_SESSION=1`, la lista de jugadores y sus fotos de perfil son públicas. En
una misión con menores o datos reales conviene poner una de las dos ([`docs/privacidad.md`](docs/privacidad.md)).

## Estructura del repositorio

```
.
├── main.py                  # Aplicación FastAPI (pegamento y rutas aún no movidas)
├── backend/app/
│   ├── routers/             # admin, game, public, field_proofs, assets, shell
│   ├── runtime/             # Motor: nodos, juegos, misión por jugador, antitrampas, tiempos, teselas…
│   ├── storage/             # SQLite (por defecto) y JSON heredado
│   └── security/            # Sesiones e IP del cliente detrás de proxy
├── frontend/                # React + TypeScript + Vite (login, player, admin, shared)
│   └── public/sw.js         # Service worker
├── shared/                  # Registro de juegos y textos comunes a servidor y cliente
├── scripts/                 # Guardas del repo, avatares, banco de simulación
├── sim/                     # Bancos con navegador real (opcionales)
├── tests/                   # pytest; los tests de JS (tests/js) se lanzan desde pytest
└── docs/                    # Documentación (índice en docs/README.md)
```

Stack: React 18, TypeScript, Vite y zustand; MapLibre GL y three.js en el jugador, Leaflet en el panel; FastAPI y SQLite
en el servidor. El servidor es quien decide: valida cada avance, proyecta la misión para cada jugador (sin respuestas en
claro) y anota las sospechas para revisarlas.

**Avatares 3D con activos privados.** Los modelos y animaciones de personajes no están en este repositorio ni en la
imagen Docker: parte de las animaciones no se puede redistribuir. Sin ellos la aplicación funciona igual y cada jugador sale con su
retrato redondo. Ver [`docs/arquitectura.md`](docs/arquitectura.md#avatares-3d-con-activos-privados).

## Documentación

Índice completo en [`docs/README.md`](docs/README.md). Lo más útil para empezar:
[arquitectura](docs/arquitectura.md), [juego y minijuegos](docs/juego-y-minijuegos.md),
[modo sin conexión](docs/modo-sin-conexion.md) y [panel de administración](docs/panel-de-administracion.md).
Además: [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md) y [SECURITY.md](SECURITY.md).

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
- **Personajes 3D:** los cuerpos y la mayoría de los movimientos (saludar, aplaudir, andar, correr…) parten de
  [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (Copyright (c) 2020 Microsoft, licencia MIT),
  adaptados aquí: texturas, gestos de cara, manos y peso. El reposo, los giros, asentir y negar son de terceros con licencia
  propia. **Ninguno se incluye** en el repositorio (ver [`docs/arquitectura.md`](docs/arquitectura.md#avatares-3d-con-activos-privados)).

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
