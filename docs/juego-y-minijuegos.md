# El juego y los minijuegos

Una misión es una lista ordenada de **nodos** sobre el mapa. Cada nodo tiene coordenadas, un radio, textos (historia,
pista, mensaje al superarlo) y un **juego** que dice cómo se supera. El jugador los hace en orden: al entrar en el
radio del siguiente se abre su reto.

## Familias y juegos

Hay dos niveles:

- **Familia técnica**: el motor que sabe ejecutar el móvil (`signal_hunt`, `bearing_hunt`, `circuit_matrix`,
  `motion_challenge`, `word_trap`). El código de cada una está en
  `frontend/src/player/minigames/families/`.
- **Juego**: un preajuste de una familia con su propia configuración, que es lo que elige el organizador en el panel.
  Lo identifica `config.game_id`.

El panel agrupa los juegos en seis **familias de presentación** (Llegar y escanear, Puzles, Movimiento, Orientación,
Sonido y Desafío), que no cambian nada del motor.

Todo esto (títulos, familias, configuración por defecto, claves, estado) vive en un solo sitio,
[`shared/game_registry.json`](../shared/game_registry.json), que leen el servidor y el panel. Para añadir un juego ver
[como-anadir-un-minijuego.md](como-anadir-un-minijuego.md).

| Juego (`game_id`) | Familia | Qué pide | Sensores |
|---|---|---|---|
| Punto de control (`simple_checkpoint`) | `signal_hunt` | Llegar al sitio | GPS |
| Mapa mudo (`mapa_mudo`) | `signal_hunt` | Encontrar el punto con una pista y un círculo difuso | GPS |
| Cuenta las señales (`cuenta_senales`) | `signal_hunt` | Contar algo real del lugar y teclear el número | GPS |
| Pegatina QR (`qr_collectible`), QR · llave (`qr_key_gate`), QR · pista (`clue_card`), QR · extra (`bonus_cache`) | `signal_hunt` | Escanear una pegatina física | Cámara |
| Matriz de circuitos (`logic_circuit`) | `circuit_matrix` | Reparar una ruta de energía memorizando el patrón | — |
| Eco rítmico (`sequence_code`) | `circuit_matrix` | Repetir una secuencia de golpes con su ritmo | — |
| Mosaico del lugar (`place_mosaic`) | `circuit_matrix` | Recomponer una foto del sitio y responder qué se ve (desde el nivel 3, sin referencia) | — |
| Interrogatorio (`interrogatorio`) | `circuit_matrix` | Deducir qué sospechoso dice la verdad | — |
| Mastermind (`mastermind`) | `circuit_matrix` | Descifrar un código de símbolos con pistas (como mucho nivel 3) | — |
| Balanza (`balanza`) | `circuit_matrix` | Encontrar la bola que pesa más con pocas pesadas | — |
| Laberinto de equilibrio (`tilt_maze`) | `circuit_matrix` | Guiar una bola inclinando el móvil | Acelerómetro |
| Chispas (`spark_radar`) | `circuit_matrix` | Reflejos: tocar las señales buenas y esquivar las malas | — |
| Dinamo (`shake_charge`) | `motion_challenge` | Agitar el móvil para girar la manivela y encender un farol | Acelerómetro |
| Faros (`rumbo_doble`) | `bearing_hunt` | Girar con el móvil y encender los faros escondidos alrededor (inventados: no apuntan a ningún sitio real) sin alumbrar los barcos | Giro del móvil |
| Trampa de palabras (`trampa_palabras`) | `word_trap` | Rondas contrarreloj con opciones casi idénticas | — |

Juegos retirados: el Pulso de hierro (`pulso_hierro`, fusionado el 15/11 con el Eco rítmico) y, el 6/12, el Relevo de
equipo (`team_relay`), el Desafío de audio (`audio_challenge`) y la Caza de rumbo (`bearing_hunt` de un solo objetivo).
Siguen en el registro con `retired_for` y un nodo viejo carga con su alias (`minigames.alias_de_juego` en el servidor,
`aliasDeJuego` en `core/resolver.ts`): Eco rítmico (el Pulso), punto de control, Eco rítmico (el Audio) y Faros.
El 01/01 salió también del panel Rumbo compartido: necesita buen GPS en todos los móviles a la vez. Un nodo que ya lo tenga
se sigue jugando; el panel propone cambiarlo por Código partido.
Los juegos de grupo (Cerradura, Semáforo, Contrabando, Código partido y Cadena de códigos) están abajo, en «Equipos y
presencia».

Algunos tipos antiguos se siguen aceptando como alias (`type_aliases` del registro): por ejemplo un nodo guardado con
`interaction_type: "checkpoint"` se sirve como `signal_hunt` con `game_id: "simple_checkpoint"`.

### Reglas comunes a todos los juegos

- **Topes en el panel**: cada juego limita sus parámetros para no guardar una configuración injugable.
- **Modo táctil**: los juegos que usan un sensor ofrecen una alternativa táctil, con penalización de tiempo, si el
  sensor falta o se deniega.
- **Código de respaldo**: todo nodo acepta un código de emergencia (con penalización) para que nadie se quede
  bloqueado si falla el GPS, la cámara o un sensor.
- **Un fallo cuesta tiempo, nunca bloquea.**
- **Contenido por jugador**: algunos juegos (Cuenta las señales, Balanza, Mastermind…) dan a cada jugador una variante
  distinta con la misma dificultad, para que no se copien.

### Niveles

Cada nodo puede llevar `nivel` (1 a 5) en su configuración. La tabla de parámetros por juego y nivel está en
`backend/app/runtime/niveles_minijuegos.json` (el panel la lee de `niveles.generado.ts`, que se genera con
`node frontend/scripts/generar-niveles.mjs`; un test comprueba que están sincronizados).

- Sin `nivel` la configuración se usa tal cual. El nivel 2 equivale a los valores por defecto.
- Con `nivel`, el nivel manda sobre los parámetros de la tabla, salvo que el organizador haya retocado números a mano
  (`nivel_a_mano: true`).
- Todos los jugadores de un nodo juegan con el mismo nivel: la clasificación premia el tiempo, así que no hay
  dificultad adaptativa.

### Lo que se lee en un nodo

- **Al llegar**: la historia del nodo y, detrás, su «Texto al llegar» (`content`) si lo ha escrito el organizador. El texto
  de serie de cada juego no cuenta: ya lo dice el reto. En una pegatina QR sale una vez, antes de abrir la cámara.
- **Al superarlo**: el mensaje del regalo (`reward_message`, hasta 220 letras) en su ventana. Queda en la mochila, en la ficha
  del objeto.
- **Tras un mapa mudo**: el trazado del tramo siguiente empieza fuera del círculo hasta que se encuentra el punto; si no,
  señalaba el sitio que hay que buscar.

## Mochila, objetos y recetas

- Los **objetos** se definen en el panel (Objetos). Se ganan en un nodo o escaneando una pegatina QR del catálogo de la
  misión; un QR que no sea de la misión no se acepta.
- Las pegatinas QR pueden guardar un objeto, una **llave** (requisito de otro nodo), una **pista** consultable o un
  **extra** opcional. Se leen y validan en el móvil contra la misión descargada, sin servidor.
- Un nodo puede **exigir objetos** para abrirse (`requirements.items`, con `consume` si se gastan al usarlos).
- La **mesa de trabajo** combina objetos según recetas; ocurre entera en el móvil.
- En el servidor la mochila no se guarda como lista: se reconstruye a partir de los eventos (recogido, gastado) y de
  la copia que sube el móvil (`backend/app/runtime/mochila.py`).
- Las tarjetas QR imprimibles salen del panel (Tarjetas QR).

## Tiempos y clasificación

El tiempo que cuenta es el de **dentro de cada nodo**, no el camino entre ellos. Lo fija el servidor
(`backend/app/runtime/tiempos_de_nodo.py`):

- el tiempo de un nodo es el mayor entre lo que declara el móvil y lo que el servidor vio pasar entre `node_opened` y
  el avance aceptado (este último acotado);
- el total es la suma de los nodos más las penalizaciones, con unos mínimos que el servidor suma siempre (código de
  respaldo, 2 min; modo alternativo, 1 min).

El panel enseña la clasificación y el desglose por nodo, y deja **devolver tiempo** a un jugador cuando el fallo fue
de la app o del servidor (ver [panel-de-administracion.md](panel-de-administracion.md#registro-de-partida-e-incidencias)).

## Horario de la misión

`mission_launch_at` (Ajustes → fecha de salida) deja descargar la misión y conceder permisos con antelación, pero no
completar nodos hasta esa hora. Se compara con la hora del servidor, tanto en `/api/advance` como en la cola offline
(`backend/app/runtime/mission_schedule.py`). El registro de partida sólo escribe con la misión programada y activa.

## Qué comprueba el servidor

El móvil valida en local (sin cobertura es lo único que hay) y, al completar, manda la **evidencia**: respuestas,
rondas con su tiempo, muestras de GPS, texto del QR leído. El servidor la revisa contra la configuración real del nodo
(`evidencia.py`), en el momento si hay red o al sincronizar si no. Además comprueba siempre el orden de los nodos, el
código del nodo y el horario.

La **proximidad** (`proximidad.py`) se calcula con las muestras de GPS de la evidencia (y, en línea, con la última
posición del latido). Por defecto sólo se anota «lejos del nodo»; con «Exigir estar cerca»
(`require_server_proximity`) el servidor rechaza el avance cuando hay al menos una muestra fiable (≤ 100 m de
precisión) y todas quedan fuera. El modo prueba y el rescate sin GPS no se bloquean nunca.

## Antitrampas

`backend/app/runtime/anti_cheat.py` **anota, no bloquea**: un GPS ruidoso o un jugador que sincroniza todo de golpe al
final no puede salir penalizado por algo que no hizo. Lo que anota:

- velocidad imposible entre nodos (con margen por la precisión del GPS);
- retos superados más rápido que el suelo físico del juego (`hard_floor` en el registro) o que lo habitual;
- tiempo declarado que no cuadra con el observado;
- fechas en el futuro (hora del móvil cambiada a mano);
- salir de la app en mitad de un reto;
- evidencia que no cuadra con la configuración del nodo.

Las sospechas se revisan en el panel y decide el organizador.

## Equipos y presencia

- Los jugadores se agrupan en **equipos** desde el panel (Jugadores y equipos).
- Con red, el latido de cada móvil alimenta la presencia del grupo (`/api/team/{user}`) y el mapa enseña a los demás.
- Sin red, el móvil guarda la última presencia conocida y la marca como antigua (`stale`) o sin conexión, en vez de
  dejar el mapa en blanco. No hay comunicación directa entre móviles.
- Todos los juegos de equipo funcionan sin red y ninguno bloquea: quien falta se marca y su parte desaparece.

### Equipos

Desde «Jugadores y equipos» del panel: sin equipos, de 2 a 4 (nombre y color), arrastrar jugadores o «Repartir al azar»
(`backend/app/runtime/equipos.py`, `/api/admin/equipos`). El `team_id` de los eventos sigue siendo el jugador; el
reparto vive en `config.equipos`. Con la misión en marcha (alguien ya superó un nodo) el reparto queda congelado y
cambiarlo pide confirmar: cambia las llaves de los cofres y la media de dos equipos.

- **Media** (por defecto): tiempo del equipo = media de los totales individuales. **Peor por nodo**: en cada nodo, el más
  lento (castiga al equipo grande; mejor con equipos iguales).
- Mientras se juega, lo que le falta a alguien se estima con la mediana de quienes ya lo hicieron: la pestaña «Equipos»
  dice «Provisional · datos de HH:MM» y nombra lo que falta. Sin red, el móvil enseña su última copia.
- Al cerrar la clasificación (panel), quien no acabó paga en cada nodo que le falta `max(mediana + 2 min, el más
  lento + 1 min)`: no acabar nunca sale mejor que ir lento. Es definitiva cuando todos han acabado (su último nodo ya
  está en el servidor, aunque el móvil ya no lata), o al cerrarla. Reiniciar jugadores hasta que nadie lleve ningún nodo
  la reabre: un cierre del ensayo no pasa a la ruta de verdad.

### Cerradura de tres llaves

Juego de grupo (`cerradura_tres_llaves`, `backend/app/runtime/cerradura.py`, `families/cerradura/`). Cada miembro del
grupo (su equipo; sin equipos, toda la misión) tiene una cerradura (◆ ● ▲, por turnos) y gana su llave (0-9) con un
reto corto (Chispas). Las llaves se dicen en voz alta y cada uno teclea las tres en su móvil: su cofre se abre allí, sin
red. «Jugar su llave» cuesta +1 min; una cerradura sin dueño (grupo de 1 o 2) se juega gratis.

- La llave sale de una semilla del servidor (HMAC) que viaja en el paquete: el servidor la rehace.
- El reloj del nodo empieza al teclear: esperar al grupo no cuesta (si costase, compensaría dejar atrás al compañero).
- Al sincronizar, el servidor cruza aperturas y llaves (`llave_ganada` por la cola): combinación ajena, una llave
  tecleada antes de que su dueño la ganase o ganada lejos del cofre quedan **dudosas**. Se anota, no se bloquea: el
  nodo y el tiempo no cambian; el premio (estrellas por abrir, más el de cofre completo del grupo) se quita solo.
- Tras tres fallos el teclado espera 10 s, 20 s…: probar a ciegas no compensa.

### Juegos de grupo ligeros

Cinco juegos de grupo más (`semaforo_brazos`, `dudo_contrabando`, `codigo_partido`, `rumbo_compartido` y
`relevo_encadenado`, `backend/app/runtime/grupo.py`, `families/grupo/`), con la misma regla que la Cerradura (cubo de
siempre con chapa de multijugador, premio sólo en estrellas, nunca bloquean) y una pieza común, la **carta secreta**: cada jugador se baja una clave propia (hash con la clave del
servidor, el nodo, el equipo y él) y de ella salen sus dados o el mensaje que le toca señalar. Lo secreto se ve
manteniendo pulsado. Sin red; al acabar suben unas decenas de bytes (`evidencia.grupo`) y el servidor, que tiene todas
las claves, rehace la partida y anota lo dudoso en el panel de equipos («Juegos de grupo»).

- **Semáforo de brazos:** una fila de 2-4 (con 5 o más, dos filas) a 20-30 m, a la vista y sin hablar. Quien señala
  ve un mensaje de 3-5 gestos y lo hace con los brazos; los del medio apuntan lo que ven y se lo señalan al siguiente; el
  último lo teclea y su móvil lo comprueba contra una huella con sal (3 intentos). Tres rondas y la fila gira. El
  servidor rehace el mensaje y marca `resultado_falso`, `demasiado_rapido` (menos de 0,5 s por gesto marcado),
  `intentos_de_mas` y `atajo` (el último acierta lo que quien se lo señalaba no tenía: vio el móvil del primero).
- **Contrabando ¡dudo!:** dados mentirosos en una mesa de 2-5 (con 6 o más, varias). 3 dados cada uno hasta 3 en la mesa
  y 2 con más, para que dure lo mismo. Se apuesta en voz alta; al dudar se enseña, se cuenta (los 1 valen) y pierde un
  dado quien falle. El servidor rehace cada duda con los dados de todos: `resultado_falso`, `ganador_falso`,
  `jugador_eliminado`. Premio por jugar (≥ 3 dudas) y +1 al que gana. Un móvil apunta cada duda entera y los demás sólo
  confirman con un toque quién perdió; en cada ronda se marca quién deja la mesa (desde ahí está fuera). La mesa se
  juzga junta (`fundir_registros`) y la culpa de una duda mal contada es de quien la apuntó.
- **Código partido** (2-5): el código de cada ronda está partido en un trozo por móvil (6 cifras con 2; 3 cada uno con
  5). Teclea uno (por turnos) y los demás le dictan su trozo, que sólo se ve manteniendo pulsado y poco rato (8 s). El
  móvil de quien teclea comprueba cada trozo con huellas con sal. Servidor: `resultado_falso`, `intentos_de_mas`,
  `demasiado_rapido`, `atajo` (acertó el trozo de quien nunca lo miró) y `mira_de_mas`.
- **Rumbo compartido** (2-5, retirado del panel): el camino del nodo a un sitio escondido (`destino_lat`/`destino_lon`, a 60-200 m) está
  partido en un tramo por jugador (rumbo y metros, con desvíos que sólo se anulan sumándolos todos). El tramo de quien
  falta aparece en todos los móviles. La llegada la nota el GPS del móvil; el servidor la cruza con el GPS del avance
  (`llegada_falsa`). Sin destino, el nodo deja seguir sin jugar. Límite conocido: el destino viaja en la config del
  nodo (el móvil lo necesita para notar la llegada sin red).
- **Cadena de códigos** (`relevo_encadenado`, 2-5): 4 tramos (5 con 5) por turnos; cada tramo es un reto corto
  (Chispas) que da un código de 4 cifras, y el siguiente lo teclea para abrir el suyo. Servidor: `codigo_falso`,
  `demasiado_rapido`, `atajo` y `final_falso`.
- **Tiempo fijo:** los nodos de Semáforo, Contrabando, Código partido, Rumbo compartido y Cadena de códigos cuentan un
  tiempo igual para todos (`tiempo_fijo_s`, 180 s por defecto, 30-900), tarde lo que tarde el grupo
  (`grupo.tiempo_fijo_ms`, fuente «grupo» en los tiempos). La Cerradura no: su reto es contrarreloj.
- **Solo:** quien se queda sin grupo (equipo de uno, o todos los demás marcados ausentes) ve «Seguir la ruta»: pasa el
  nodo sin jugar y sin estrellas.
- **Por tamaño de equipo** (medido en `tests/test_juegos_grupo_escala.py`; la ruta no está fijada: valen para cualquier
  ruta y para 8, 10, 12 o 15 jugadores en 2 a 4 equipos, también desiguales):

  | Equipo | Semáforo (fila · min · mensaje entero) | Contrabando (dados · tope · min) | Cerradura (retos por persona · min) |
  |---|---|---|---|
  | 2 | 1 fila de 2 · 2,9 · 100 % | 3 dados · 6 dudas · 3,1 | 1 + una cerradura libre · 2,8 |
  | 3 | 1 fila de 3 · 3,8 · 85 % | 2 dados · 6 dudas · 3,7 | 1 · 2,0 |
  | 4 | 1 fila de 4 · 4,7 · 72 % | 2 dados · 5 dudas · 4,4 | 1-2 · 2,0 |
  | 5 | filas de 3 + 2 (a la vez) · 3,8 · 85 % | 2 dados · 5 dudas · 4,8 | 1-2 · 2,0 |

  Con 5 o más, el Semáforo reparte en dos filas (no una de 5) y en Contrabando el tope de dudas evita que un equipo de 5
  tarde más de 5 min o que los eliminados se aburran: al llegar al tope gana quien conserve más dados (empate, sin
  ganador). Se admiten de 2 a 4 equipos (`MAX_EQUIPOS` en `equipos.py`).
- **Quién está y quién falta:** al empezar («¿Estáis todos?») y en cualquier momento de la partida («¿Falta alguien o
  estáis atascados?») se toca el nombre de quien falta y el juego se reparte entre los presentes. Todos tienen que marcar
  a los mismos: lo comprueban sin red con la **palabra del grupo**, que sólo coincide si la lista es igual en todos los
  móviles. Cada ronda guarda quién faltaba en ella, así que irse a mitad no le quita las estrellas a nadie.
- **Nadie se queda atascado:** «Terminar aquí» cierra la partida con las rondas ya jugadas y deja seguir la ruta. Quien
  no juega pasa el nodo igual, sin estrellas; sin informe, queda «sin datos».
- **Avisos de equipos:** si la ruta lleva juegos de grupo y hay jugadores sin equipo o equipos de una persona o vacíos,
  el panel lo dice en «Listos para salir» y en «Equipos» (`grupo.avisos_de_equipos`).
- Mentir al apostar es el juego; mentir al contar o al decir quién pierde, no. Enseñar los dados a un compañero es
  una trampa que no se puede vigilar: por eso el premio es pequeño y el juego no depende de que nadie la haga.


## Personajes y tienda

Cada jugador elige personaje 3D, ropa, objetos y gestos. Parte del vestuario se gana jugando (desbloqueables) y parte
se compra con **estrellas**. El servidor concede a partir de lo que él mismo aceptó (avances, fotos, metros andados con
GPS real) y lo guarda por jugador sin duplicados (`backend/app/runtime/desbloqueos.py`). Está apagado por defecto y se
gestiona en el panel (Personajes y tienda).

## Fotos de campo

El jugador hace fotos geolocalizadas que el grupo ve en el mapa. Se guardan sin metadatos y caducan; cada jugador puede
borrar las suyas y el panel puede purgarlas. Ver [privacidad.md](privacidad.md).
