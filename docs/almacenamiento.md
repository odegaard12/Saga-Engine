# Almacenamiento

Todo lo que cambia en una partida vive en la **carpeta de datos** (`SAGA_DATA_DIR`, por defecto `./data`; en la
imagen Docker, `/app/data`). El código y la imagen no guardan nada.

## SQLite (por defecto)

`SAGA_STORAGE_BACKEND=sqlite` es el valor por defecto y lo que se usa en producción. La base es
`<datos>/saga.sqlite3` (o la ruta de `SAGA_SQLITE_DB`), en modo WAL.

Tablas principales (`backend/app/storage/sqlite_store.py` y vecinos):

| Tabla | Qué guarda |
|---|---|
| `app_documents` | Documentos de configuración: misión, ajustes, credenciales del panel, clave de misión, PIN… |
| `stages` | Los nodos de la misión |
| `game_state` | Progreso de cada jugador |
| `positions` | Última posición en vivo de cada jugador |
| `events` | Eventos de la cola offline y del servidor (idempotentes por `client_event_id`) |
| `player_timers` | Cronómetros por jugador y nodo |
| `field_proofs` | Fotos de campo (los ficheros van aparte, en `proofs/`) |
| `superados` | Nodos superados por jugador |
| `desbloqueos`, `desbloqueos_registro`, `desbloqueos_avisos`, `estrellas_extra` | Tienda y vestuario |
| `contadores_jugador` | Metros andados con GPS válido, por jugador |
| `match_log` | Registro de partida (en su propio fichero, `match_log.sqlite3`) |
| `errores`, `auditoria` | Errores del servidor y del móvil, y acciones del panel (en `registro_analisis.sqlite3`) |
| `schema_meta` | Versión del esquema |

Muchos documentos se siguen nombrando en el código por su fichero JSON de siempre (`stages.json`, `gamestate.json`,
`config.json`…): en modo SQLite ese nombre es sólo la clave del documento. La configuración se escribe además en su
JSON, y si al arrancar la base no la tiene pero el JSON sí, se importa.

El registro de partida y el de errores van en ficheros SQLite aparte a propósito: si uno de ellos está bloqueado o
lleno, anotar en él no tumba un avance que ya está guardado.

## JSON (heredado)

`SAGA_STORAGE_BACKEND=json` guarda cada documento en su fichero JSON, con escrituras atómicas y con cerrojo
(`backend/app/storage/json_store.py`). Se mantiene por compatibilidad; no es lo que se prueba en producción.

Para pasar una carpeta de datos JSON a SQLite, primero en seco:

```bash
python scripts/sqlite_migration_dry_run.py --data-dir data
python scripts/sqlite_migration_dry_run.py --data-dir data --sqlite-db /tmp/prueba.sqlite3   # conservar la base
```

El ensayo lee `gamestate.json`, `positions.json` y `events.json`, los escribe en una base temporal y compara los
recuentos. No toca los JSON ni cambia el modo de la aplicación.

## Otros ficheros de la carpeta de datos

| Ruta | Qué es |
|---|---|
| `proofs/` | Fotos de campo y sus miniaturas |
| `avatares/` | Activos privados de los personajes 3D, si se montan aquí |
| `dem_ign/`, `dem_cache/`, `dem_webp_f0/` | Relieve preparado y caché de relieve |
| `edificios.geojson`, `catastro/` | Edificios 3D de la zona |
| `osm/` | Extracto de OpenStreetMap para la red de caminos |
| Cachés de teselas | Imagen aérea servida por el proxy, con tope de disco |
| `session_key.json` | Clave de firma de las sesiones cuando no hay `SECRET_KEY` |
| `anti_cheat.json`, `speed_streak.json`, `completion_time_samples.json` | Sospechas y estadísticas del antitrampas |
| `mission_auth.json`, `player_pins.json` | Clave de misión y PIN (con hash), copia JSON |
| `avisos_ntfy.json` | Interruptores de los avisos al organizador |

## Copias de seguridad

- Lo más simple: parar el contenedor y copiar la carpeta de datos entera.
- En caliente, copiar las bases SQLite con `sqlite3 saga.sqlite3 ".backup copia.sqlite3"` (no basta con copiar el
  fichero mientras hay escrituras: el WAL queda aparte).
- La **copia de respaldo** del panel baja la misión (nodos, juegos, historia, jugadores y trazado) a un fichero, pero
  no la partida.
- Un corte de luz a mitad de una escritura puede dejar cerrojos huérfanos (`.lock`); se limpian solos al arrancar.

## Lo que no se guarda nunca en git

Ni la carpeta de datos, ni bases SQLite, ni `.env`, ni copias. La guarda del repositorio lo comprueba (ver
[privacidad.md](privacidad.md#guarda-del-repositorio)).
