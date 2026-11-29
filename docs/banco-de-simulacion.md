# Banco de simulación

Jugar la ruta sin caminarla y romper la red a propósito para ver qué hace la aplicación. Hay cuatro herramientas:

| Herramienta | Dónde | Qué prueba |
|---|---|---|
| Banco del panel | Panel → Simular (pruebas) | El servidor con jugadores simulados por la misión real |
| `scripts/banco-de-simulacion.js` | Consola del navegador, en la pantalla del jugador | La app de un jugador: GPS, red, pantalla |
| `scripts/simular-carga.py` | Terminal, contra un servidor | Carga y ritmo de peticiones |
| `sim/playwright-bench/` | Terminal, con Chromium | Varios navegadores de verdad, cada uno con su red |

Que la herramienta no cambie entre medición y medición es lo que permite comparar los números.

## Desde el panel

Un botón lanza de 1 a 8 jugadores simulados (`SIM_XX`) por la misión real, cada uno con su perfil de móvil y de
cobertura, y enseña un informe al momento.

- **Dispositivo**: iPhone, Android o mezclado.
- **Cobertura**: buena · mala (lenta, algún eco) · inestable (lenta y con más ecos) · corte a mitad de ruta (el tramo
  central, del 35 % al 65 % de los nodos, se juega en local y se sube de golpe al salir de la franja) · sin cobertura
  (la ruta entera en local y se manda todo al final).
- **El eco**: con «mala» o «inestable», a veces el jugador simulado reenvía la misma petición de avance, como un móvil
  que cree que la primera se perdió. El informe dice si el servidor la reconoció como duplicada o si avanzó de más.
- El informe de cada jugador lleva `nodos_en_corte`: qué nodos cayeron dentro de la franja sin cobertura.
- **No corre con gente de verdad jugando**, salvo que se marque «Lanzar de todos modos».
- **«Limpiar rastro»** borra el nivel, los cronómetros y la posición en vivo de cualquier `SIM_XX` que quede.

Por dentro (`backend/app/runtime/simulation_bench.py`): `httpx.AsyncClient` con `ASGITransport`, es decir,
peticiones de verdad contra `/api/heartbeat`, `/api/advance` y `/api/events/sync`, con el enrutado, los límites y la
sesión de jugador de siempre, pero sin abrir ningún puerto. La sesión de cada `SIM_XX` se firma directamente
(`create_player_session_token`). Como `/api/events/sync` exige un perfil conocido, los `SIM_XX` se registran en
`player_profiles` sólo mientras dura la simulación y la configuración vuelve a como estaba pase lo que pase: con el
panel abierto en otra pestaña se les puede ver aparecer un instante.

## En el navegador: `scripts/banco-de-simulacion.js`

Se pega entero en la consola con la pantalla del jugador abierta.

```js
await saga.arrancar()          // carga los nodos de la misión
saga.nodos()                   // tipo, radio, y si avanza al llegar
await saga.permisos()          // ubicación y cámara

saga.acercarse(5, 20)          // a 20 m del nodo 5
await saga.caminar(0, 1, 6)    // del nodo 0 al 1 en 6 pasos
await saga.jugar()             // pulsa lo que haga falta para superarlo

saga.red.cortar()              // sin cobertura
saga.red.lenta(3000, 10000)    // llega, pero tarda
saga.red.inestable(0.3)        // unas pasan y otras no
saga.bolsillo(true)            // pantalla apagada

saga.medir()                   // cronómetro a cero
saga.diario()                  // cambios de pantalla con su instante
saga.aparecio(/sin conexión/)  // ¿salió eso, y cuándo?
await saga.cola()              // lo que lleva sin subir
await saga.informe()
```

### Tres cosas que no son evidentes

1. **El GPS se simula interceptando sólo la llamada con `fresh=`.** `debugGeolocationShim.ts` sustituye
   `navigator.geolocation` antes de que arranque React y saca la posición de `/api/game/<user>?fresh=<ts>`, que te
   planta en el nodo actual: con `?debug=1` a secas no hay movimiento que observar. La aplicación pide su copia sin
   `fresh=`; reescribiendo sólo la del shim, el jugador se mueve y el nodo se queda quieto. Si se reescriben las dos,
   jugador y nodo viajan juntos y la prueba parece buena sin demostrar nada.
2. **Se mide con `MutationObserver`, no con temporizadores.** Con la pestaña oculta el navegador estrangula
   `setTimeout` hasta una vez por minuto: muestrear «cada 200 ms» acaba midiendo los frenos del navegador.
3. **La red simulada no toca nunca la llamada del GPS.** Si se le corta la red al shim no hay forma de mover al
   jugador.

### Antes de usarlo contra un servidor con partida

- Usa un jugador de pruebas, nunca el de una persona real.
- `saga.nodos()` dice qué nodos avanzan por proximidad: simular la llegada a uno de ésos le hace avanzar de verdad.
  Los nodos QR exigen escanear, así que en ellos se puede simular la llegada sin consecuencias.
- `/api/heartbeat` planta la posición simulada en el mapa de los demás. Al terminar hay que limpiarla:

```bash
docker exec -w /app saga_engine_app python -c \
  "import sys;sys.path.insert(0,'/app');import main;main.clear_live_position('<jugador>')"
```

## Contra el servidor: `scripts/simular-carga.py`

```bash
python scripts/simular-carga.py lectura   --base https://saga.example.org --jugadores 15 --segundos 30
python scripts/simular-carga.py escritura --base http://127.0.0.1:8097
python scripts/simular-carga.py rafaga    --avances 6 --base http://127.0.0.1:8097
```

`lectura` es el único modo que se puede lanzar contra un servidor con partida sin ensuciar nada. `escritura` y
`rafaga` se niegan a correr contra un servidor que no sea local, porque plantan posiciones falsas en el mapa de gente
real (`--si-se-lo-que-hago` lo fuerza). Lo protege `tests/test_o_banco_de_simulacion.py`.

Lo que conviene saber al medir:

- **Usa un `User-Agent` de navegador** (el script ya lo hace): un CDN o un proxy delante puede contestar 403 al agente
  de `urllib` en pocos milisegundos y parecer que todo vuela.
- **El latido real va cada 30 s.** Quince jugadores son 0,5 peticiones por segundo; un banco que mande decenas por
  segundo sólo mide el limitador. Para el ritmo de verdad, `--ritmo 30`.
- **`/api/advance` exige pase de jugador**, que se consigue entrando en `/player/<nombre>`. Sin cookie todo son 403.
- **El cuello suele ser el caudal, no la CPU.** Con 15 jugadores la espera crece mucho mientras el servidor apenas usa
  CPU: lo que pesa son los cientos de KB que se baja cada jugador.

### Una instancia local para escribir a gusto

```bash
SAGA_DATA_DIR=/tmp/saga-pruebas SAGA_STORAGE_BACKEND=sqlite \
  ALLOW_DEFAULT_ADMIN=1 python -m uvicorn main:app --port 8097
```

Con jugadores inventados (`PROBA01`…`PROBA15`) no hay nada que limpiar después.

## Con navegadores de verdad: `sim/playwright-bench/`

El banco del panel no dibuja React, no ejecuta el service worker y no sabe si dos pantallas se ven entre sí. Para eso
está el banco Playwright: N navegadores Chromium, cada uno con su perfil de móvil y su red (incluido un corte real por
CDP), jugando la misión real. Escenarios: `team-relay-cobertura`, `offline-descargado-antes`, `diagnose-tiles` y
`solo-screenshot`.

Instalación, uso y detalles en [sim/playwright-bench/README.md](../sim/playwright-bench/README.md).
