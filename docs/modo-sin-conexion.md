# Modo sin conexión

La regla: **se baja todo en la pantalla de carga y después se juega sin red**. Mientras se juega no se baja nada de
fondo. Lo que pasa sin cobertura se guarda en el móvil y se sube solo al volver la red.

No hay comunicación entre móviles sin red: cada uno juega su ruta en local y el servidor lo reconcilia después.

## Pantalla de carga

`frontend/src/player/offline/motorDeCarga.ts` comprueba tres partes y baja lo que falte, con una barra por parte:

- **Aplicación**: todos los paquetes del build que puede necesitar el jugador (y nada del panel), los modelos 3D de
  los avatares y las fotos de perfil del grupo. El build escribe la lista en `player-precache.json`.
- **Misión**: los nodos del jugador, las fotos del mosaico y las fotos de campo.
- **Mapa**: teselas de imagen y relieve de la zona, edificios y la red de caminos. El plan de teselas
  (`mapTileCache.ts`) es el mismo que usa el servidor para precalentar su caché (`plan_teselas.py`).

Al acabar se comprueba el resultado (`comprobacionFinal.ts`). Si nada cambió desde la última vez (huella de versión de
la misión, ver [arquitectura.md](arquitectura.md)), se entra en un segundo.

Se pide `navigator.storage.persist()` para que el navegador no vacíe lo descargado cuando va justo de espacio (Safari
lo hace a los siete días en una web no instalada), y los errores de cuota se enseñan en vez de tragarse
(`almacenamiento.ts`).

## Service worker

`frontend/public/sw.js` sirve sin red todo lo que bajó la pantalla de carga:

- la aplicación desde Cache Storage, con un nombre de caché fijo: los ficheros llevan su hash en la URL, así que dos
  versiones conviven sin que un despliegue deje vacía la caché de quien abre la app sin cobertura;
- las teselas y la red de caminos en cachés propias;
- la misión, la cola y la mochila en IndexedDB (`missionPack.ts`).

El service worker exige HTTPS (o `localhost`).

## Cola de eventos

Hay **una sola cola**, en IndexedDB (`event_queue`), y una sola puerta para usarla: `frontend/src/player/offline/cola.ts`.

- `encolar(evento)` lo guarda en el móvil, haya red o no.
- `subir(user)` lo manda a `POST /api/events/sync`, una subida a la vez y en orden.
- Cada evento lleva un `client_event_id` estable: reenviarlo no duplica nada en el servidor.
- Quedarse sin red no cuenta como fallo del evento; sólo un rechazo del servidor cuenta.
- Al volver el evento `online` se olvida la espera entre reintentos.
- Con Background Sync (Chromium) el service worker sube la misma cola aunque la app esté cerrada.

Eventos que viajan por la cola: `node_opened`, `node_completed`, QR leídos, objetos recogidos y gastados, fotos,
y rastros de posición. La caja negra de la partida (cada paso, cortes de red y de GPS, errores) va aparte, en lotes
pequeños y comprimidos a `POST /api/bitacora`. Las posiciones de un tramo sin cobertura se juntan y se suben en bloque con su
hora original (`rastroSinRed.ts`), para que el registro de partida sepa por dónde fue el jugador.

### El reloj del móvil

Los eventos llevan la hora del móvil. Al subir, el móvil manda también `client_sent_at_ms` y el servidor corrige el
desfase (`backend/app/runtime/reloj_del_movil.py`): así no descarta un avance legítimo por tener el reloj atrasado ni
acepta uno viejo de una partida anterior.

## Versiones nuevas

Una versión nueva se detecta, se baja en la pantalla de carga y se aplica en un momento seguro: sin ninguna hoja,
minijuego, cámara o envío abiertos, o en el siguiente arranque (`recargaSegura.ts`). Nunca se recarga a mitad de un
reto.

## Lo que sigue funcionando sin red

- Abrir la app instalada: arranca desde caché, no se queda en blanco.
- Elegir jugador (los perfiles quedan guardados tras una preparación con red).
- Mapa 3D, guía por caminos, todos los minijuegos y el código de respaldo.
- Leer pegatinas QR y usar la mochila y la mesa de trabajo.
- Hacer fotos de campo (se suben después).
- Ver al resto del grupo en su última posición conocida.

Lo que necesita red: la presencia en directo del grupo, la clasificación al momento, el Relevo de equipo y lo que el
organizador cambie en el panel durante la partida.

## Sin servidor

El servidor puede estar inalcanzable con el móvil en plena cobertura (el bloqueo de IPs en días de partido): entonces
nada contesta, ni con error, y las peticiones sólo se cortan por tiempo. Un corte suelto es red lenta; una racha (dos o
más, separados al menos 20 s, sin ninguna respuesta en medio) cuenta como «sin red» para todo lo que se enseña
(`redEstado.ts`). El chip dice «Sin servidor · sigue jugando, se guarda todo» (o «Sin cobertura…» si el móvil no tiene
interfaz de red), los nodos van directos al móvil sin esperar otro corte, y al primer latido que contesta se sube la
cola. Qué hace cada uno en ese caso: [PLAN-DE-CAIDAS.md](PLAN-DE-CAIDAS.md).

## Cómo probarlo

- En el móvil: preparar con red, poner el modo avión, cerrar y volver a abrir la app instalada, completar un nodo y
  ver que la cola se vacía al volver la red.
- En el navegador: el escenario `offline-descargado-antes` del banco Playwright (ver
  [banco-de-simulacion.md](banco-de-simulacion.md)).
- Los cambios en la estructura de pantalla completa del jugador (`index.html`, estilos globales, `PlayerApp.tsx`,
  `MapSurface.tsx`, la entrada) hay que probarlos en un iPhone real con la app añadida a la pantalla de inicio: la
  emulación del navegador de escritorio no reproduce la zona segura ni la pantalla completa.
