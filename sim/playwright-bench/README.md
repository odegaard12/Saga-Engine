# Banco de pruebas con navegadores de verdad (Playwright)

El banco del panel de administración (`backend/app/runtime/simulation_bench.py`,
pestaña "Banco de pruebas 🧪") simula jugadores con `httpx` — peticiones HTTP
directas contra la app, sin abrir ningún navegador. Es rápido y prueba bien el
servidor, pero no dibuja React, no ejecuta el Service Worker, no sabe si dos
pantallas se ven entre sí. No sirve para la pregunta "¿ve un jugador al otro si
al otro se le corta la cobertura justo al llegar?".

Esto es la otra mitad: **N navegadores de verdad** (Chromium vía Playwright),
cada uno con su perfil de móvil (iPhone/Android) y su propia condición de red
—incluido un corte real, offline de verdad, por CDP—, jugando la misión real
igual que la jugaría alguien. Se pueden correr varios a la vez, cada uno viendo
solo lo que vería su pantalla — que es justo lo que el banco httpx no puede
comprobar.

## Cómo se autentica

No hay login por formulario. `POST /api/admin/simulation/browser-session/start`
(protegido con la sesión de admin, igual que el resto del panel) registra N
`SIM_XX` como perfiles conocidos y devuelve un token de sesión de jugador ya
firmado para cada uno — el mismo mecanismo que usa el banco httpx
(`create_player_session_token`), solo que aquí el token se mete como cookie
`saga_player_session` en un `BrowserContext` real
(`context.addCookies(...)`) en vez de en un cliente HTTP. `.../stop` deshace el
registro al terminar — los escenarios lo llaman siempre en un `finally`,
aunque el escenario falle a mitad.

## Instalación

```bash
cd sim/playwright-bench
npm install
npx playwright install chromium   # ~300 MB, una vez
```

## Uso

```bash
export SAGA_BASE_URL=http://127.0.0.1:8791   # o el servidor, con cuidado (ver abajo)
export SAGA_ADMIN_PASS=tu_contraseña_de_admin
export HEADLESS=0                             # opcional: ver el navegador de verdad
node run.mjs team-relay-cobertura
```

Más contexto sobre los demás bancos en
[docs/banco-de-simulacion.md](../../docs/banco-de-simulacion.md).

Las capturas de cada paso quedan en `out/` (con nombre `SIM_XX-NN-etapa.png`,
ignoradas por git — son evidencia de una corrida, no algo que versionar).

## Escenarios

- **`team-relay-cobertura`**: dos jugadores convergen en el primer nodo
  `team_relay` de la misión activa. Uno mantiene cobertura buena todo el
  rato; al otro se le corta -offline de verdad- 15 s justo al llegar. Se lee
  "Compañeros aquí: N / M" en CADA pantalla por separado -lo que ve el
  jugador, no lo que sabe el servidor- en tres momentos: al llegar, durante
  el corte, y tras recuperar cobertura. Si no hay ningún nodo `team_relay`
  en la misión activa, falla con un mensaje claro en vez de simular nada.
- **`rendimiento-avatares`** (sin servidor, `node scenarios/rendimiento-avatares.mjs`): la capa three.js REAL de los
  avatares (`harness/mapa-avatares`) sobre un mapa sin teselas, con 1, 5 y 15 jugadores, CPU ×4 y GPU de verdad. Mide
  fotogramas por segundo, ms de CPU y de GPU por fotograma de la capa, memoria, y que deje de pintar con todos quietos o
  con la pestaña oculta. Los modelos salen de `SAGA_AVATAR_DIR` (no están en git). `FOTOS=1` guarda el lienzo de cada caso.
- **`bateria`** (`node scenarios/bateria.mjs <base> <cookie> <token> <jugador> <lat> <lon>`, contra
  `sim/ensayo/servidor.py`): un jugador, CPU ×4, cuatro fases (parado, andando, minijuego, pestaña oculta). Por minuto:
  hilo ocupado, despertares (temporizadores y cuadros) con su origen, commits de React, escrituras a `localStorage`,
  repintados WebGL y animaciones CSS en marcha. Para medir antes y después de un cambio de batería.
- **`solo-screenshot`**: un jugador, una captura. No comprueba nada, es para
  verificar algo puntual (colores, un icono, un layout) sin montar un
  escenario completo. Variables: `NOMBRE_SALIDA`, `ESPERA_MS`.
- **`diagnose-tiles`**: lee, cada `INTERVALO_MS` (3 s por defecto), el texto
  real del DOM Y las peticiones de red reales -no una captura- mientras
  carga un jugador. Se construyó para comprobar la pantalla de precarga del
  mapa (ver más abajo) en vez de adivinar desde una imagen, y encontró el
  bug real de raíz -se queda en el arnés para cualquier sospecha parecida
  en el futuro-.
- **`offline-descargado-antes`**: la forma realista de jugar sin cobertura —
  se descarga la misión CON wifi, como en casa antes de salir, y luego se
  corta la red del todo, sin fecha de vuelta. Comprueba, con un navegador de
  verdad: que la app vuelve a arrancar desde caché al recargarla ya sin
  cobertura (no una pantalla en blanco), que se puede completar un nodo
  -código de respaldo, no el minijuego en sí: automatizar los 10 minijuegos
  por UI es otro proyecto aparte- con CERO peticiones de red mientras dura el
  corte, y que al recuperar la señal sincroniza solo, sin que nadie recargue
  nada a mano. Usa `andarHasta()` (ver abajo) para moverse de un nodo a otro
  de verdad, no de un salto. Los selectores salen del código de
  `PlayerApp.tsx`, `InteractionSheet.tsx` y `PlayerHud.tsx`; antes de fiarse
  de él, conviene correrlo una vez contra un servidor de prueba.

## La pantalla de precarga del mapa

`diagnose-tiles` es la forma de comprobar la pantalla de carga del mapa con
datos y no a ojo: lee el texto del DOM y las peticiones de red reales.
`/map-tiles/{z}/{x}/{y}.png` es un proxy en vivo al proveedor de imagen aérea
(`backend/app/routers/public.py`), así que un servidor recién sembrado sí tiene
teselas que servir; si el porcentaje no se mueve, el fallo está en cómo se
pinta el progreso (`SplashScreen.tsx`), no en la descarga.

## Por qué Chromium para los dos perfiles, incluido "iPhone"

El throttling de red de verdad (`Network.emulateNetworkConditions` por CDP,
lo único que da un corte offline real, no solo lento) solo existe en
Chromium. Playwright también trae WebKit -Safari de verdad-, más fiel para
un iPhone, pero sin ese control de red. Para lo que importa ahora -cómo se
comporta bajo mala cobertura o un corte- Chromium con el viewport/UA de
iPhone (`devices['iPhone 14']` de Playwright) es el compromiso correcto.
Un modo "fidelidad de Safari" con WebKit, sin throttling, queda anotado como
mejora futura para bugs específicos de motor.

## `andarHasta()` — GPS interpolado, no teletransportado

`lib/devices.mjs` exporta `andarHasta(context, desde, hasta, { factorVelocidad, pasosPorSegundo })`:
mueve la geolocalización del contexto de un punto a otro en varios pasos
intermedios -no un salto-, al mismo ritmo humano (1.3 m/s) y con el mismo
`factorVelocidad` que `PASO_HUMANO_MPS`/`FACTOR_VELOCIDAD_DEFECTO` del banco
de Python (`backend/app/runtime/simulation_bench.py`) — un paseo real de
minutos se comprime a segundos de prueba, sin dejar de ser un paseo.
`offline-descargado-antes` lo usa; `team-relay-cobertura` todavía pone la
geolocalización una sola vez, al crear el contexto. No hay escenario para
`bearing_hunt`.

## La carga tras un despliegue (13/12)

`despliegue_carga.py` abre un iPhone simulado con los permisos SIN dar y anota, cada 100 ms, la cifra de la barra, el
tiempo, la tarjeta de permisos, la pantalla y las recargas de la página en tres aperturas: en frío, tras cambiar la
versión del servidor (el service worker viejo sirve su caché) y una segunda normal. Falla si la cifra retrocede o salta
(>20 puntos entre dos muestras), si hay más de una recarga, si la tarjeta o el tiempo aparecen más de una vez o si se
entra al mapa sin pulsar «Seguir sin eso». Necesita dos compilaciones de versión distinta (`vite build --outDir`, con
otro `VERSION` en la segunda):

```bash
VERSION_VIEJA=6.12.54 VERSION_NUEVA=6.12.55 python despliegue_carga.py DIST_VIEJO DIST_NUEVO [SEGUNDOS]
```

Un solo navegador; deja `frontend/dist` como estaba y cierra su servidor al acabar.

14/12: anota también qué JavaScript corre en cada apertura (el hash del paquete de arranque -> versión) y falla si la
segunda apertura no corre la nueva; y marca como «brusco» cualquier cambio de más de 8 px (alto o sitio) de la barra, el
tiempo o la tarjeta entre dos muestras con la carga delante, o que aparezcan o desaparezcan a mitad. Opciones:
`CORTAR=8` (el jugador cierra la app a los 8 s de la apertura tras el despliegue), `ALTO=667|844|932` (alto de la
ventana) y `CAPTURAS=ruta/prefijo` (capturas de la segunda apertura al empezar, a la mitad de la barra y al final).

## Sobre el servidor

Nada aquí se despliega en el servidor -es una herramienta de desarrollo, no un
servicio-. Se puede apuntar `SAGA_BASE_URL` a un servidor con partida, pero
con cuidado: usa el mismo
prefijo `SIM_` que el banco httpx y el mismo guardián -no corre si hay
jugadores de verdad con la ruta empezada, salvo que se fuerce-, así que en
principio es seguro, pero un escenario que se quede colgado (Ctrl+C a medio
correr) puede dejar SIM_XX registrados: `POST
/api/admin/simulation/browser-session/stop` + el botón "Limpiar rastro" del
panel lo arregla.

## Nivel rápido de pruebas (19/12)

La batería completa tarda 13-105 min; antes de cada commit basta `powershell scripts/pruebas_rapidas.ps1` (**~3 min**, medido 178 s: tsc 31 s, privacidad 7 s,
propiedades del reparto 32 s, tests `rapido` 108 s). Los `rapido` (`pytest -m rapido`) son los de mapa/reparto/carga que pasan cada uno en <2 s; su lista es
`tests/rapidos.txt` (un módulo por línea; `tests/conftest.py` pone la marca). Ojo: muchos tests comprueban TEXTO literal del código y se rompen con un reformateo;
prettier ya no toca `frontend/src` (`frontend/.prettierignore`; lo ejecutaba el hook de parada del plugin ECC, `stop-format-typecheck`). La prueba sin cobertura
con un móvil de verdad (offline, red lenta, cola local) es `sin_cobertura.py` (necesita `frontend/dist`).
