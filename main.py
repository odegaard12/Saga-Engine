from fastapi import FastAPI, Request, Response, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from starlette.middleware.gzip import DEFAULT_EXCLUDED_CONTENT_TYPES
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
import json
import logging
import io
import re
import zipfile
import base64
import os
import hashlib
import hmac
import secrets
import sqlite3
import time
import ipaddress
import threading
from datetime import datetime, timezone
from pathlib import Path
try:
    import httpx as _httpx
    _HTTPX_AVAILABLE = True
except ImportError:
    _HTTPX_AVAILABLE = False

from backend.app.storage.json_store import ErrorDeAlmacen, clean_stale_locks, load_json, save_json, update_json
from backend.app.storage import runtime_store as _runtime_store
from backend.app.storage.runtime_store import load_document, load_stages, save_document, save_stages
from backend.app.storage.game_state_store import (
    get_player_level,
    get_player_superados,
    is_retired_node,
    load_game_state,
    resolve_game_state_backend,
    resolve_game_state_db_path,
    reset_player_level,
    save_game_state,
    set_player_level,
)
from backend.app.storage.event_store import (
    append_event,
    count_events,
    find_event_by_client_id,
    list_events,
    mark_event_status,
)
from backend.app.security import admin_auth as admin_auth_security
from backend.app.security import client_ip as client_ip_security
from backend.app.security import clave_de_sesion as clave_de_sesion_security
from backend.app.security import player_session as player_session_security
from backend.app.security.peticiones import es_https as _es_https

from backend.app.runtime.core_engine import (
    normalize_stage,
    validate_stage,
    preserve_physical_stage_fields
)
from backend.app.runtime.minigames import (
    _clean_code,
    build_stage_minigame_runtime
)
from backend.app.runtime import player_timers as _player_timers
from backend.app.runtime import motivos_de_rechazo as _motivos_de_rechazo
from backend.app.runtime import tiempos_de_nodo as _tiempos_de_nodo
from backend.app.runtime import player_profiles as _player_profiles
from backend.app.runtime import mision_reindex as _mision_reindex
from backend.app.runtime import superados as _superados
from backend.app.runtime import superados_migracion as _superados_migracion
from backend.app.runtime import integridad as _integridad
from backend.app.runtime import live_positions as _live_positions
from backend.app.runtime import personajes as _personajes
from backend.app.runtime import player_events as _player_events
from backend.app.runtime import admin_overview as _admin_overview
from backend.app.runtime import mission_schedule as _mission_schedule
from backend.app.runtime import match_log as _match_log
from backend.app.runtime import entradas as _entradas
from backend.app.runtime import reloj_del_movil as _reloj_del_movil
from backend.app.runtime import revisiones as _revisiones
from backend.app.storage import match_log_store as _match_log_store

def _split_csv_env(name, default=""):
    raw = str(os.getenv(name, default) or "").strip()
    if not raw:
        return []
    return [item.strip() for item in raw.split(",") if item.strip()]


ENABLE_API_DOCS = (os.getenv("SAGA_ENABLE_API_DOCS") or "0").strip() == "1"
API_DOCS_URL = "/docs" if ENABLE_API_DOCS else None
API_REDOC_URL = "/redoc" if ENABLE_API_DOCS else None
API_OPENAPI_URL = "/openapi.json" if ENABLE_API_DOCS else None

app = FastAPI(docs_url=API_DOCS_URL, redoc_url=API_REDOC_URL, openapi_url=API_OPENAPI_URL)
from backend.app.routers import field_proofs, admin, game, assets, public, shell, desbloqueos, registro
from backend.app.routers import admin_jugador
app.include_router(registro.router)
registro.instalar(app)  # errores sin capturar -> registro para analizar (ver routers/registro.py)
app.include_router(field_proofs.router)
app.include_router(admin.router)
app.include_router(game.router)
app.include_router(desbloqueos.router)
app.include_router(admin_jugador.router)
app.include_router(assets.router)
app.include_router(public.router)
from backend.app.routers import integraciones  # noqa: E402
app.include_router(integraciones.router)
integraciones.instalar(app)  # tiempo, salud y avisos por ntfy (ver routers/integraciones.py)
app.include_router(shell.router)

_CORS_ALLOW_ORIGINS = [o for o in _split_csv_env("SAGA_CORS_ALLOW_ORIGINS") if o != "*"]
if "*" in _split_csv_env("SAGA_CORS_ALLOW_ORIGINS"):
    print(
        "[WARN] SAGA_CORS_ALLOW_ORIGINS='*' ignorado: no se puede combinar con "
        "cookies de sesion (allow_credentials). Lista los origenes explicitos."
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ALLOW_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "HEAD", "OPTIONS"],
    allow_headers=["Accept", "Content-Type", "X-Requested-With"],
)

# Comprimir lo que sale. No estaba puesto: todas las respuestas viajaban en
# JSON crudo. Es texto muy repetitivo —los mismos nombres de campo por cada
# nodo y por cada jugador— y encoge entre cinco y diez veces. En el monte, con
# una barra de cobertura, eso es la diferencia entre que un refresco entre y que
# se quede a medias.
#
# El umbral evita gastar en comprimir respuestas diminutas, y va DESPUÉS de CORS
# para que las cabeceras se pongan igual.
#
# 24/10: el umbral baja de 1 024 a 512 bytes. El latido sin equipo, la respuesta de la cola y el tiempo quedaban
# justo por debajo y viajaban en crudo; a partir de ~500 bytes un JSON ya encoge a la mitad, y CPU sobra (el servidor
# está al 0,18 %). Cloudflare no vuelve a comprimir lo que llega comprimido.
#
# Y por DENTRO de la compresión, ETag y 304 para los GET de la API (ver runtime/etag_de_api.py).
from backend.app.runtime.etag_de_api import EtagDeApi  # noqa: E402

app.add_middleware(EtagDeApi)
# 13/11 (auditoría de rendimiento): los modelos 3D (ya con meshopt) y los lotes de teselas (PNG dentro de un octet-stream)
# no se comprimen: es CPU del servidor gastada en datos incompresibles (~50-80 ms por modelo, ~200 ms por lote). Y nivel 6 en
# vez del 9 por defecto: los JSON y paquetes de código salen ~2-3 veces más rápido y sólo un 1-2 % más grandes.
app.add_middleware(
    GZipMiddleware,
    minimum_size=512,
    compresslevel=6,
    exclude_content_types=(*DEFAULT_EXCLUDED_CONTENT_TYPES, "model/*", "application/octet-stream"),
)


# El almacén no pudo escribir ahora (un `.lock` ajeno que no se suelta, SQLite
# ocupada o el disco lleno). Antes el `TimeoutError` se tragaba dentro del
# almacén y el servidor contestaba «ok» sin haber guardado nada (caza de fallos
# S7); ahora sube hasta aquí y el móvil recibe un 503 que sabe reintentar.
@app.exception_handler(Exception)
async def _error_sin_controlar(request, exc):
    # Se apunta en el fichero de eventos (con traza, sin cuerpo ni consulta) y se contesta como siempre.
    logging.getLogger("saga.errores").error(
        "excepción en %s %s", request.method, request.url.path, exc_info=(type(exc), exc, exc.__traceback__)
    )
    return JSONResponse(status_code=500, content={"status": "error", "detail": "internal_error"})


@app.middleware("http")
async def _apuntar_rechazos(request, call_next):
    # 401/403/409/422/429 y 5xx de /api, y las peticiones lentas (>3 s): una línea cada una.
    inicio = time.monotonic()
    respuesta = await call_next(request)
    ruta = request.url.path or ""
    if ruta.startswith("/api/") and ruta not in ("/api/version", "/api/salud"):
        codigo = respuesta.status_code
        ms = int((time.monotonic() - inicio) * 1000)
        if codigo in (401, 403, 409, 422, 429) or codigo >= 500 or ms > 3000:
            logging.getLogger("saga.http").warning("%s %s -> %s en %s ms", request.method, ruta, codigo, ms)
    return respuesta


@app.exception_handler(TimeoutError)
async def _almacen_ocupado(request, exc):
    return JSONResponse(
        status_code=503,
        content={"status": "error", "detail": "storage_busy"},
        headers={"Retry-After": "2"},
    )


@app.exception_handler(ErrorDeAlmacen)
async def _almacen_sin_escribir(request, exc):
    # Disco lleno, EIO o un fichero ilegible que no se pisa (auditoría 23/10):
    # antes el almacén se lo tragaba y el avance contestaba «ok». Con el 503 el
    # móvil reintenta, y el avance es idempotente (penalización y objeto, una vez).
    return JSONResponse(
        status_code=503,
        content={"status": "error", "detail": "storage_write_failed"},
        headers={"Retry-After": "5"},
    )


@app.exception_handler(sqlite3.OperationalError)
async def _almacen_no_disponible(request, exc):
    return JSONResponse(
        status_code=503,
        content={"status": "error", "detail": "storage_unavailable"},
        headers={"Retry-After": "2"},
    )



VALID_PLAYER_THEMES = {"glass", "flame-red", "sage-green", "ria", "dia", "solpor"}

SUPPORTED_UI_LANGS = {"gl", "es"}  # 13/11: sin inglés; un `en` guardado cae a `es`

# Qué motor dibuja el mapa del jugador.
#
# `leaflet` es el de siempre y el único completo: lo que juega la gente.
# `maplibre` es el nuevo, en WebGL, que se está portando por capas -le
# faltan cosas, la lista está en frontend/.../mapSurfaceContract.ts-. Se
# elige por misión para poder comparar los dos en un móvil de verdad sin
# arriesgar una partida. El defecto NO cambia hasta que el nuevo gane en
# todo.
VALID_MAP_ENGINES = {"leaflet", "maplibre"}


def normalize_ui_lang(value):
    """Idioma de la interfaz. El gallego es el idioma de la misión."""
    lang = str(value or "").strip().lower()
    if lang.startswith("gl"):
        return "gl"
    return "es"


def normalize_player_theme(value):
    # 6/11: Pizarra («ria») por defecto. Una misión que ya guardó otro tema se queda con el suyo.
    theme = str(value or "ria").strip().lower()
    return theme if theme in VALID_PLAYER_THEMES else "ria"


def normalize_map_engine(value):
    """Un valor desconocido cae en Leaflet, que es el motor completo.

    Preferir lo conocido no es cobardía aquí: un nombre mal escrito en la
    configuración no puede dejar a alguien en el monte con un mapa a
    medio portar.
    """
    engine = str(value or "leaflet").strip().lower()
    return engine if engine in VALID_MAP_ENGINES else "leaflet"

def resolve_config_db_path():
    data_dir = (
        os.getenv("SAGA_DATA_DIR")
        or os.getenv("DATA_DIR")
        or "data"
    )
    return os.path.join(str(data_dir or "data"), "config.json")


def load_config():
    cfg = load_document(resolve_config_db_path(), "config", {
        "site_name": "PUT TITLE HERE",
        "admin_title": "PUT ADMIN TITLE HERE",
        "admin_subtitle": "PUT ADMIN SUBTITLE HERE",
        "story_title": "",
        "story_text": "",
        "map_center": [40.4168, -3.7038],
        "map_zoom": 13,
        "players": ["PLAYER 1", "PLAYER 2"],
        "ui_lang": "es",
        "player_theme": "ria",
        "data_dir": "data"
    })
    if not isinstance(cfg, dict):
        cfg = {}
    
    cfg["player_theme"] = normalize_player_theme(cfg.get("player_theme", "ria"))
    cfg["map_engine"] = normalize_map_engine(cfg.get("map_engine", "leaflet"))
    
    # Fallback to env if Mapbox token is missing
    if not cfg.get("mapbox_token"):
        env_token = os.getenv("VITE_MAPBOX_TOKEN") or os.getenv("MAPBOX_TOKEN")
        if env_token:
            cfg["mapbox_token"] = env_token

    return cfg

def save_config(cfg):
    save_document(resolve_config_db_path(), "config", cfg)


CONFIG = load_config()

def resolve_data_dir():
    env_dir = (os.getenv("SAGA_DATA_DIR") or "").strip()
    cfg_dir = str(CONFIG.get("data_dir", "data") or "data").strip()
    data_dir = env_dir or cfg_dir or "data"
    if not os.path.isabs(data_dir):
        data_dir = os.path.abspath(data_dir)
    os.makedirs(data_dir, exist_ok=True)
    return data_dir

DATA_DIR = resolve_data_dir()
# Un corte de luz o un `docker kill` a mitad de una escritura deja un `.lock`
# huérfano: sin esto, cada escritura de ese fichero esperaba diez segundos en el
# bucle de eventos y luego se perdía en silencio (caza de fallos S7). A esta
# hora nadie de este proceso puede tener ninguno cogido.
clean_stale_locks(DATA_DIR)

from backend.app.runtime import registro_archivo as _registro_archivo  # noqa: E402

_registro_archivo.instalar(DATA_DIR)
GAME_DB = os.path.join(DATA_DIR, "gamestate.json")
STAGES_DB = os.path.join(DATA_DIR, "stages.json")
POSITIONS_DB = os.path.join(DATA_DIR, "positions.json")
TIMERS_DB = os.path.join(DATA_DIR, "game_timers.json")
PERSONAJES_DB = os.path.join(DATA_DIR, "personajes.json")
ADMIN_AUTH_DB = os.path.join(DATA_DIR, "admin_auth.json")
EVENT_LOG_DB = os.path.join(DATA_DIR, "events.json")
ADMIN_SESSIONS_DB = os.path.join(DATA_DIR, "admin_sessions.json")
# Operaciones del panel ya aplicadas (idempotencia con poca cobertura; ver runtime/operaciones_admin.py).
ADMIN_OPS_DB = os.path.join(DATA_DIR, "admin_ops.json")
INVENTORY_DB = os.path.join(DATA_DIR, "inventory.json")
# Sospechas de trampa (ver backend/app/runtime/anti_cheat.py): FLAG, no
# bloqueo. Fichero aparte de events.json porque esto no es un evento de
# partida, es una anotación para que el organizador la revise.
ANTI_CHEAT_DB = os.path.join(DATA_DIR, "anti_cheat.json")
# Racha de tramos consecutivos con velocidad implausible entre nodos, por
# jugador. Aparte de anti_cheat.json: esto no es una sospecha, es sólo la
# cuenta que decide si la siguiente lo es (ver check_travel_speed).
SPEED_STREAK_DB = os.path.join(DATA_DIR, "speed_streak.json")
# Último nodo que se le rechazó PARA SIEMPRE a cada jugador ({id: {"level", "at"}}): con él, los avances que llegan
# detrás de ese nodo se cierran como rechazo en vez de reenviarse sin fin (ver apply_synced_player_event, rama «behind»).
RECHAZOS_DE_AVANCE_DB = os.path.join(DATA_DIR, "rechazos_de_avance.json")
# Si ya se avisó (nota "info", no sospecha) de que este jugador está en una
# sesión de GPS manual/debug -ver anti_cheat.note_manual_position-. Aparte de
# anti_cheat.json por el mismo motivo que SPEED_STREAK_DB: no es una sospecha,
# es el estado que decide si hace falta anotar otra.
MANUAL_POSITION_NOTICE_DB = os.path.join(DATA_DIR, "manual_position_notice.json")
# Tiempos de partida LIMPIOS (no flagueados) por game_id, en esta misión.
# Es la base de "lo normal aquí" que usa check_completion_time como red de
# seguridad antes de flaguear un tiempo por debajo del suelo físico (ver
# backend/app/runtime/anti_cheat.py, MIN_MUESTRAS_PARA_MEDIANA). Aparte de
# anti_cheat.json: esto no son sospechas, son datos de referencia.
COMPLETION_TIME_SAMPLES_DB = os.path.join(DATA_DIR, "completion_time_samples.json")
# Registro de partida (ver backend/app/runtime/match_log.py): la bitácora
# completa por jugador para revisar después de la ruta. Fichero SQLite propio
# -no events.json- porque tiene su propio límite de tamaño y su propio
# borrado (purga de datos personales), y no depende de qué backend de
# eventos esté activo.
MATCH_LOG_DB = _match_log_store.resolve_match_log_path(DATA_DIR)
# Errores (servidor y móviles) y auditoría del panel, para analizar una partida
# (ver backend/app/runtime/registro_analisis.py). Fichero propio con tope.
REGISTRO_ANALISIS_DB = os.path.join(DATA_DIR, "registro_analisis.sqlite3")
# Clave con la que se firman los pases de jugador cuando no hay SECRET_KEY en el
# entorno (ver backend/app/security/clave_de_sesion.py). Se crea una vez con el
# valor que ya estaba en uso, y a partir de ahí cambiar la contraseña del
# administrador no invalida los pases de los jugadores.
SESSION_KEY_DB = os.path.join(DATA_DIR, "session_key.json")

def load_inventory_state():
    return load_json(INVENTORY_DB, {})

def _iso_a_ms(valor):
    """Convierte '2026-08-05T13:19:43.955Z' a milisegundos. 0 si no se entiende."""
    texto = _as_str(valor).strip()
    if not texto:
        return 0
    try:
        return int(datetime.fromisoformat(texto.replace("Z", "+00:00")).timestamp() * 1000)
    except (TypeError, ValueError, OverflowError, OSError):
        # OverflowError/OSError: `timestamp()` de un año 0001 o 9999 según el sistema.
        return 0


def huella_de_imagen(dato_uri) -> str:
    """Huella corta del contenido de una foto, para meterla en su URL.

    Va en la URL para que la respuesta pueda declararse inmutable y cachearse un
    anio entero. Si la foto cambia, cambia la URL, y nadie se queda con la
    vieja. Una direccion fija con contenido cambiante obligaria al navegador a
    preguntar cada vez, que es justo el viaje que se quiere ahorrar.
    """
    texto = _as_str(dato_uri)
    if not texto:
        return ""
    return hashlib.sha1(texto.encode("utf-8")).hexdigest()[:12]


def player_reset_at(user) -> int:
    """El milisegundo del último reinicio de este jugador. 0 si nunca lo han reiniciado."""
    record = load_inventory_state().get(user)
    if not isinstance(record, dict):
        return 0
    return _entradas.entero_seguro(record.get("reset_at"), 0, minimo=0)


#: Las marcas que sólo pone el servidor (el panel): el móvil no puede moverlas.
#: `reset_at` le dice al MÓVIL «adopta lo del servidor» y la sube cualquier
#: cambio del organizador; estas dos dicen desde cuándo valen los AVANCES y los
#: eventos de MOCHILA. Antes todo colgaba de `reset_at`: quitarle un objeto a
#: alguien desde el panel tiraba también los nodos que tenía hechos sin subir y
#: lo recogido por eventos de los demás objetos.
MARCAS_DEL_SERVIDOR = ("progress_reset_at", "inventory_reset_at")


def _marca_de(record, clave) -> int:
    if not isinstance(record, dict):
        return 0
    if clave in record:
        return _entradas.entero_seguro(record.get(clave), 0, minimo=0)
    # Bases de antes de separar las marcas: valía `reset_at` para todo.
    return _entradas.entero_seguro(record.get("reset_at"), 0, minimo=0)


def player_progress_reset_at(user) -> int:
    """Desde cuándo valen los avances de la cola de este jugador (0 = siempre)."""
    return _marca_de(load_inventory_state().get(user), "progress_reset_at")


def save_player_inventory(user: str, inventory_snapshot: dict, desde_admin: bool = False):
    """Guarda la mochila que sube el jugador, respetando el último reset.

    El reset del panel de administración deja una marca `reset_at`. El móvil no
    se entera hasta la siguiente recarga, y mientras tanto sube su mochila vieja:
    como aquí se reemplazaba el registro entero, esa subida borraba la marca y
    devolvía las piezas, incluidas las ya fabricadas. El jugador empezaba de
    cero pero con el final resuelto, y ya no había forma de limpiarlo.

    La entrada se SANEA antes de guardarla (ver `mochila.sanear_mochila`): una
    marca `reset_at` con basura o unos `items` que no son una lista abortaban
    `/api/events/sync` entero, y luego rompían las acciones del panel sobre esa
    mochila (caza de fallos S16). `desde_admin` es la mochila que escribe el
    organizador: nunca se descarta por «vieja».

    Es UNA lectura-modificación-escritura bajo el cerrojo del fichero.
    """
    entrante = _mochila.sanear_mochila(inventory_snapshot)

    def _guardar(state):
        state = state if isinstance(state, dict) else {}
        anterior = state.get(user) if isinstance(state.get(user), dict) else {}

        # Gana la marca más reciente. Si viene una en la entrada es que ESTO es un
        # reset nuevo y manda sobre la guardada; si no, se conserva la que había.
        # (Quedarse siempre con la vieja hacía que un segundo reset no limpiase los
        # móviles que ya se habían enterado del primero.)
        reset_at = max(
            _entradas.entero_seguro(anterior.get("reset_at"), 0, minimo=0),
            _entradas.entero_seguro(entrante.get("reset_at"), 0, minimo=0),
        )

        nueva = dict(entrante)
        if reset_at > 0:
            subida_at = _iso_a_ms(nueva.get("updated_at"))
            tiene_objetos = bool(nueva.get("items"))
            if not desde_admin and tiene_objetos and subida_at and subida_at < reset_at:
                # Mochila de la partida anterior: se ignora y se deja la marca.
                return state
            # La marca sobrevive para que la lean también los demás dispositivos.
            nueva["reset_at"] = reset_at

        # Las marcas del servidor no las mueve el móvil: se conservan, y sólo el
        # panel puede subirlas.
        for marca in MARCAS_DEL_SERVIDOR:
            previa = _entradas.entero_seguro(anterior.get(marca), 0, minimo=0) if marca in anterior else None
            pedida = _entradas.entero_seguro(entrante.get(marca), 0, minimo=0) if marca in entrante else None
            if desde_admin and pedida is not None:
                nueva[marca] = max(previa or 0, pedida)
            elif previa is not None:
                nueva[marca] = previa
            else:
                nueva.pop(marca, None)

        # El móvil sube su mochila ENTERA y aquí se reemplazaba la guardada. Un
        # objeto que la copia del servidor tenía y la del móvil ni menciona (otro
        # móvil, la caché borrada antes de recuperar la mochila, una pieza
        # forjada que sólo estaba aquí) se perdía. Lo que el móvil gasta lo
        # manda marcado como `used`, nunca lo quita de la lista; quitar de verdad
        # sólo lo hace el panel (`desde_admin`), así que se conservan los que
        # falten.
        # (Una mochila que trae una marca `reset_at` MÁS NUEVA que la guardada es
        # un reinicio y manda entera.)
        es_reinicio = _entradas.entero_seguro(entrante.get("reset_at"), 0, minimo=0) > _entradas.entero_seguro(
            anterior.get("reset_at"), 0, minimo=0
        )
        if not desde_admin and not es_reinicio and isinstance(anterior.get("items"), list):
            presentes = {o.get("item_id") for o in nueva.get("items", []) if isinstance(o, dict)}
            for objeto in anterior["items"]:
                if (
                    isinstance(objeto, dict)
                    and objeto.get("item_id")
                    and objeto.get("item_id") not in presentes
                    and len(nueva.get("items", [])) < _mochila.MAX_OBJETOS_EN_MOCHILA
                ):
                    nueva.setdefault("items", []).append(objeto)
                    presentes.add(objeto.get("item_id"))

        state[user] = nueva
        return state

    update_json(INVENTORY_DB, {}, _guardar)


def bump_reset_marker(user, items_vacios=False, progreso=True, inventario=None):
    """Sube la marca `reset_at` de este jugador: «adopta lo que dice el servidor».

    La marca vive en la mochila del jugador (`inventory.json[user].reset_at`, ms
    desde la época) y viaja al móvil dentro de `inventory_snapshot.reset_at` al
    pedir `/api/game/{user}`. El móvil sólo cede ante su propia copia cuando la
    marca del servidor es más nueva que la última que vio; por eso cualquier
    acción del organizador que BAJE el nivel de alguien o le QUITE objetos tiene
    que subirla (si no, el móvil ignora los niveles más bajos y vuelve a subir
    su mochila vieja: el «✓ Aplicado» del panel no llegaba nunca al jugador).

    Devuelve la marca nueva. Siempre estrictamente mayor que la anterior.
    """
    ahora = int(time.time() * 1000)
    resultado = {"marca": ahora}

    def _subir(state):
        state = state if isinstance(state, dict) else {}
        registro = state.get(user) if isinstance(state.get(user), dict) else {"user": user, "items": []}
        anterior = _entradas.entero_seguro(registro.get("reset_at"), 0, minimo=0)
        marca = max(ahora, anterior + 1)
        resultado["marca"] = marca
        nuevo = {**registro, "reset_at": marca,
                 "updated_at": datetime.fromtimestamp(marca / 1000.0, tz=timezone.utc)
                 .isoformat(timespec="milliseconds").replace("+00:00", "Z")}
        # Desde cuándo valen los avances y la mochila por eventos: sólo se
        # mueven si esta acción lo pide. Si no, se fijan donde estaban (la marca
        # vieja `reset_at` si nunca se separaron) para que subir `reset_at` no
        # tire nada más.
        quita_mochila = items_vacios if inventario is None else inventario
        for clave, mover in (("progress_reset_at", progreso), ("inventory_reset_at", quita_mochila)):
            nuevo[clave] = marca if mover else _marca_de(registro, clave)
        if items_vacios:
            nuevo["items"] = []
        state[user] = nuevo
        return state

    update_json(INVENTORY_DB, {}, _subir)
    return resultado["marca"]

BOOTSTRAP_ADMIN_PASS = (os.getenv("ADMIN_PASS") or "").strip()
ALLOW_DEFAULT_ADMIN = (os.getenv("ALLOW_DEFAULT_ADMIN") or "0").strip() == "1"
ADMIN_RESET = (os.getenv("ADMIN_RESET") or "0").strip() == "1"

ADMIN_LOGIN_WINDOW_SECONDS = 600
ADMIN_LOGIN_MAX_ATTEMPTS = 5
ADMIN_LOGIN_LOCK_SECONDS = 600
ADMIN_LOGIN_ATTEMPTS = {}

# Contraseña de misión: una sola, compartida por todo el grupo. Cierra la
# entrada de jugadores -sin ella, saber un nombre bastaba para colarse y ver
# el mapa del grupo y las fotos-. Se guarda cifrada en data/mission_auth.json
# y se cambia desde el panel de administración. MISSION_PASS (entorno) sólo es
# la semilla inicial: si no hay clave guardada, la primera vez se toma de ahí.
# Sin clave guardada ni semilla, la puerta está desactivada y el motor público
# funciona exactamente igual que antes.
MISSION_PASS = (os.getenv("MISSION_PASS") or "").strip()
# Auditoría 15/10/2026, fase 0: clave compartida temporal en el ENTORNO (nunca en el repo). Si está puesta, manda
# sobre la del panel en cada arranque; cambiarla en el entorno tira todas las sesiones (la cookie va atada a su hash).
CLAVE_TEMPORAL = (os.getenv("SAGA_CLAVE_TEMPORAL") or "").strip()
MISSION_AUTH_DB = os.path.join(DATA_DIR, "mission_auth.json")
PLAYER_PINS_DB = os.path.join(DATA_DIR, "player_pins.json")
# Fase 3 (auditoría 15/10): las fotos de las pruebas y sus coordenadas caducan. 30 días por defecto; con menores, 7.
RETENCION_PRUEBAS_DIAS = 30


def dias_de_retencion(cfg):
    try:
        dias = int((cfg or {}).get("field_proof_retention_days", RETENCION_PRUEBAS_DIAS))
    except (TypeError, ValueError):
        dias = RETENCION_PRUEBAS_DIAS
    return max(0, min(365, dias))  # PIN por jugador, fase 2: runtime/pines_jugador.py
MISSION_COOKIE = "saga_mission"
MISSION_COOKIE_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 días sin usarla (el organizador, 11/11; 24 h desde el 15/10): la comprueba el servidor
MISSION_UNLOCK_WINDOW_SECONDS = 600
# 5 cada 10 min por DISPOSITIVO, con bloqueo progresivo (auditoría 15/10; antes 10). Desde la revisión 22/10 cuenta
# por la marca de la cookie MISSION_DEVICE_COOKIE, no por IP: ver mission_unlock en routers/public.py.
MISSION_UNLOCK_MAX_ATTEMPTS = 5
MISSION_UNLOCK_LOCK_SECONDS = 600
#: Techo por IP, sin escalado: lo que frena a un bot que tira la marca y pide otra. Alto para que un grupo detrás de
#: la misma IP (CGNAT, la wifi del grupo) no se bloquee entre sí.
MISSION_UNLOCK_IP_MAX_ATTEMPTS = int(os.getenv("MISSION_UNLOCK_IP_MAX_ATTEMPTS", "60") or "60")
MISSION_UNLOCK_ATTEMPTS = {}
MISSION_DEVICE_COOKIE = "saga_dispositivo"
MISSION_DEVICE_COOKIE_TTL_SECONDS = 60 * 60 * 24 * 180

ADMIN_SESSION_COOKIE = "saga_admin_session"
ADMIN_SESSION_TTL_SECONDS = int(os.getenv("ADMIN_SESSION_TTL_SECONDS", "3600") or "3600")
ADMIN_SESSIONS = {}
PLAYER_SESSION_COOKIE = "saga_player_session"
# Una semana. Eran doce horas, y en una gimcana que se prepara un dia y se juega
# al siguiente el pase caducaba entre medias: el servidor rechazaba el avance
# con un 403, el nodo no se guardaba, y el movil lo daba por bueno igual. Aqui
# no hay nada delicado que proteger -es un juego de catorce personas-, y que
# caduque a mitad de la ruta cuesta mucho mas que lo que ahorra.
PLAYER_SESSION_TTL_SECONDS = int(os.getenv("PLAYER_SESSION_TTL_SECONDS", "604800") or "604800")
PLAYER_RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("PLAYER_RATE_LIMIT_WINDOW_SECONDS", "60") or "60")
ADVANCE_RATE_LIMIT_MAX = int(os.getenv("ADVANCE_RATE_LIMIT_MAX", "24") or "24")
EVENT_SYNC_RATE_LIMIT_MAX = int(os.getenv("EVENT_SYNC_RATE_LIMIT_MAX", "12") or "12")
CLIENT_ERRORS_RATE_LIMIT_MAX = int(os.getenv("CLIENT_ERRORS_RATE_LIMIT_MAX", "60") or "60")
# Caja negra del móvil (POST /api/bitacora): un lote cada ~minuto; holgura para reintentos al volver la red.
BITACORA_RATE_LIMIT_MAX = int(os.getenv("BITACORA_RATE_LIMIT_MAX", "10") or "10")
# 25/10 (auditoría): los lotes son de 30 teselas desde la 5.53.1 (antes 120): un paquete son ~100 lotes por móvil y
# varios móviles comparten IP (wifi del grupo, CGNAT). 240/min ya lo rozaba un móvil solo.
TESELAS_LOTE_RATE_LIMIT_MAX = int(os.getenv("TESELAS_LOTE_RATE_LIMIT_MAX", "1000") or "1000")
PLAYER_RATE_LIMITS = {"advance": {}, "events_sync": {}, "client_errors": {}, "teselas_lote": {}}


def hash_password(password, salt=None, iterations=200000):
    return admin_auth_security.hash_password(password, salt=salt, iterations=iterations)


def load_admin_auth():
    return admin_auth_security.load_admin_auth(ADMIN_AUTH_DB)


def save_admin_auth(data):
    admin_auth_security.save_admin_auth(ADMIN_AUTH_DB, data)


def verify_admin_password(password):
    return admin_auth_security.verify_admin_password(ADMIN_AUTH_DB, password)


def is_weak_admin_password(password):
    return admin_auth_security.is_weak_admin_password(password)


def set_admin_password(password, must_change=False, source="manual"):
    return admin_auth_security.set_admin_password(
        ADMIN_AUTH_DB,
        password,
        must_change=must_change,
        source=source,
    )


def admin_password_change_required():
    return admin_auth_security.admin_password_change_required(ADMIN_AUTH_DB)


def ensure_admin_auth():
    return admin_auth_security.ensure_admin_auth(
        ADMIN_AUTH_DB,
        bootstrap_admin_pass=BOOTSTRAP_ADMIN_PASS,
        allow_default_admin=ALLOW_DEFAULT_ADMIN,
        admin_reset=ADMIN_RESET,
    )


_ADMIN_RESET_APLICADO = bool(ensure_admin_auth())


def prune_admin_sessions(now=None):
    admin_auth_security.prune_admin_sessions(ADMIN_SESSIONS, now=now)
    admin_auth_security.save_admin_sessions(ADMIN_SESSIONS_DB, ADMIN_SESSIONS)


def create_admin_session(remember=False):
    # 13/11 (auditoría de integridad): con el mismo candado que `verify_admin_session_token`. Sin él, una
    # comprobación que leyó el fichero ANTES de que esta sesión se guardara y escribió DESPUÉS su copia podada
    # se la llevaba por delante: un login que «no se queda».
    with _ADMIN_SESSIONS_LOCK:
        sessions = admin_auth_security.load_admin_sessions(ADMIN_SESSIONS_DB)
        ADMIN_SESSIONS.clear()
        ADMIN_SESSIONS.update(sessions)
        token = admin_auth_security.create_admin_session(ADMIN_SESSIONS, ADMIN_SESSION_TTL_SECONDS, remember=remember)
        admin_auth_security.save_admin_sessions(ADMIN_SESSIONS_DB, ADMIN_SESSIONS)
    return token


_ADMIN_SESSIONS_LOCK = threading.Lock()


def verify_admin_session_token(token):
    """¿Es válida esta sesión de administración?

    Sin cookie no se toca el disco: `GET /api/team/x` sin sesión (o cualquier
    ruta de jugador que pregunta «¿y si es el panel?») cargaba Y GUARDABA
    `admin_sessions` en cada llamada, con su fsync. Y con cookie sólo se guarda
    si algo cambió (una sesión caducada que se poda). Caza de fallos S1.
    """
    token = str(token or "").strip()
    if not token:
        return False

    with _ADMIN_SESSIONS_LOCK:
        sessions = admin_auth_security.load_admin_sessions(ADMIN_SESSIONS_DB)
        antes = set(sessions)
        caduca_antes = (sessions.get(token) or {}).get("expires_at")
        valid = admin_auth_security.verify_admin_session_token(sessions, token)
        ADMIN_SESSIONS.clear()
        ADMIN_SESSIONS.update(sessions)
        # Se guarda si algo cambió: una sesión podada, o la renovación de la deslizante (como mucho una vez por minuto,
        # `RENEW_WRITE_EVERY_SECONDS`: la propia comprobación sólo mueve `expires_at` cuando gana ese minuto).
        if set(sessions) != antes or (valid and (sessions.get(token) or {}).get("expires_at") != caduca_antes):
            admin_auth_security.save_admin_sessions(ADMIN_SESSIONS_DB, sessions)
    return valid


def invalidate_other_admin_sessions(keep_token):
    """Cierra todas las sesiones de administración menos `keep_token`."""
    with _ADMIN_SESSIONS_LOCK:
        cerradas = admin_auth_security.invalidate_other_admin_sessions(ADMIN_SESSIONS_DB, keep_token)
        ADMIN_SESSIONS.clear()
        ADMIN_SESSIONS.update(admin_auth_security.load_admin_sessions(ADMIN_SESSIONS_DB))
    return cerradas


def clear_admin_sessions():
    ADMIN_SESSIONS.clear()
    admin_auth_security.clear_all_admin_sessions(ADMIN_SESSIONS_DB)


if _ADMIN_RESET_APLICADO:
    # ADMIN_RESET=1 recién aplicado: las sesiones abiertas con la contraseña vieja ya no valen y el bloqueo se olvida.
    clear_admin_sessions()
    ADMIN_LOGIN_ATTEMPTS.clear()


def admin_cookie_settings(request: Request):
    return admin_auth_security.admin_cookie_settings(request, ADMIN_SESSION_TTL_SECONDS)


def set_admin_session_cookie(response: Response, request: Request, token: str):
    # La cookie dura el tope de 12 h: quien decide cuándo caduca la sesión (deslizante) es el servidor.
    return admin_auth_security.set_admin_session_cookie(
        response,
        request,
        token,
        admin_auth_security.ABSOLUTE_SESSION_SECONDS,
    )


def admin_device_id(request: Request):
    """El id del móvil del organizador si lleva la cookie firmada `saga_admin_dev`; None si falta o es falsa."""
    return admin_auth_security.verify_device_cookie(
        get_session_signing_secret(), request.cookies.get(admin_auth_security.DEVICE_COOKIE)
    )


def set_admin_device_cookie(response: Response, request: Request, device_id=None):
    """Pone (o renueva) la cookie de dispositivo del organizador. Sin id, se acuña una nueva."""
    secreto = get_session_signing_secret()
    valor = None
    if device_id:
        valor = f"{device_id}.{admin_auth_security._firma_de_dispositivo(secreto, device_id)}"
    admin_auth_security.set_device_cookie(response, request, valor or admin_auth_security.new_device_cookie(secreto))


def clear_admin_session_cookie(response: Response, request: Request):
    return admin_auth_security.clear_admin_session_cookie(response, request)


def get_admin_password_from_payload(data):
    return admin_auth_security.get_admin_password_from_payload(data)


def legacy_admin_password_payload_enabled():
    return admin_auth_security.legacy_admin_password_payload_enabled()


def admin_request_authorized(request: Request, data=None):
    cookie_token = request.cookies.get(ADMIN_SESSION_COOKIE)
    if verify_admin_session_token(cookie_token):
        return True
    if not legacy_admin_password_payload_enabled():
        return False
    return verify_admin_password(get_admin_password_from_payload(data or {}))


def get_session_signing_secret():
    """La clave con la que se firman los pases de jugador y la cookie de misión.

    1. `SECRET_KEY` del entorno, si existe (producción no la tiene).
    2. Si no, la clave del fichero `session_key.json` del directorio de datos.
    3. Si tampoco existe, se crea AHORA con el valor que ya estaba en uso -el
       `sal:hash` de la contraseña del administrador- para que los pases y las
       cookies que ya llevan los móviles sigan valiendo. Desde entonces cambiar la
       contraseña del administrador no toca a los jugadores (caza de fallos S18).
    """
    explicit = str(os.getenv("SECRET_KEY") or "").strip()
    if explicit:
        return explicit

    guardada = clave_de_sesion_security.leer_clave(SESSION_KEY_DB)
    if guardada:
        return guardada

    auth = load_admin_auth()
    salt = str(auth.get("salt") or "").strip()
    password_hash = str(auth.get("password_hash") or "").strip()
    if salt and password_hash:
        return clave_de_sesion_security.crear_clave(
            SESSION_KEY_DB, f"{salt}:{password_hash}", origen="admin-hash-al-crearse"
        )

    raise RuntimeError("SECRET_KEY is required when admin auth has not been initialized.")


def normalize_player_session_user(user):
    # 19/10/2026: antes se quitaba todo lo que no fuese letra, número, espacio, «_» o «-». La sesión salía con
    # «AnaG» para el jugador «Ana.G», pero al comprobarla se compara con el id tal cual: ese jugador entraba y luego
    # el servidor le rechazaba (403) latido, avance y sincronización sin que nadie lo viese. El token va firmado, así
    # que no hace falta limpiar nada: sólo los caracteres de control y la longitud.
    text = _as_str(user).strip()
    safe = "".join(ch for ch in text if ch.isprintable())
    return safe[:120].strip()


def set_player_session_cookie(response: Response, request: Request, user: str):
    profile = resolve_known_player_profile(user)
    if not profile:
        return
    safe_user = normalize_player_session_user(profile.get("id"))
    if not safe_user:
        return
    token = player_session_security.create_player_session_token(
        safe_user,
        ttl_seconds=PLAYER_SESSION_TTL_SECONDS,
        secret=get_session_signing_secret(),
    )
    response.set_cookie(
        PLAYER_SESSION_COOKIE,
        token,
        **player_session_security.player_cookie_settings(request, PLAYER_SESSION_TTL_SECONDS),
    )


def clear_player_session_cookie(response: Response, request: Request):
    response.delete_cookie(
        PLAYER_SESSION_COOKIE,
        path="/",
        secure=_es_https(request),
        httponly=True,
        samesite="lax",
    )


def verify_player_session(request: Request, user: str):
    if not player_session_security.verify_player_session_token(
        request.cookies.get(PLAYER_SESSION_COOKIE),
        user=user,
        secret=get_session_signing_secret(),
    ):
        return False
    # Fase 2 (auditoría 15/10): con PINs puestos, la sesión tiene que venir del PIN.
    return datos_de_la_sesion(request) is not None


def require_player_session(request: Request, user: str):
    if not verify_player_session(request, user):
        raise HTTPException(status_code=403, detail="player session required")


# Clave de la misión (cookie y bloqueo por intentos): ver backend/app/runtime/clave_de_mision_glue.py.
from backend.app.runtime.clave_de_mision_glue import (  # noqa: E402,F401
    load_mission_auth,
    save_mission_auth,
    mission_gate_enabled,
    set_mission_password,
    ensure_mission_auth,
    _mission_cookie_value,
    mission_cookie_valida,
    mission_unlocked,
    require_mission_unlocked,
    check_mission_password,
    set_mission_cookie,
    clear_mission_cookie,
    mission_unlock_lock_remaining_seconds,
    register_mission_unlock_failure,
    clear_mission_unlock_state,
    marca_de_dispositivo,
    poner_marca_de_dispositivo,
    clave_de_intentos_del_dispositivo,
    mission_unlock_ip_remaining_seconds,
    register_mission_unlock_ip_failure,
)


ensure_mission_auth()


# Sesión de jugador, cabeceras de seguridad y límites de ritmo: ver backend/app/runtime/seguridad_jugador_glue.py.
from backend.app.runtime.seguridad_jugador_glue import (  # noqa: E402,F401
    datos_de_la_sesion,
    hay_sesion_de_algun_jugador,
    jugador_de_la_sesion,
    exigir_ser_del_grupo,
    apply_security_headers,
    prune_player_rate_limit_bucket,
    enforce_player_rate_limit,
    clear_player_rate_limits,
)


TRUST_PROXY_HEADERS = client_ip_security.TRUST_PROXY_HEADERS
TRUSTED_PROXY_IPS = client_ip_security.TRUSTED_PROXY_IPS
TRUSTED_PROXY_CIDRS = client_ip_security.TRUSTED_PROXY_CIDRS

if not TRUST_PROXY_HEADERS:
    # Detras de un proxy inverso (Cloudflare) todas las peticiones llegan
    # con la IP del proxy. El lockout de login admin es por IP: sin esto, 5
    # fallos de CUALQUIERA bloquean al admin real, y atacante y admin comparten
    # contador. Con el proxy hay que poner TRUST_PROXY_HEADERS=1 y
    # TRUSTED_PROXY_IPS con la IP del proxy (p.ej. 127.0.0.1).
    print(
        "[WARN] TRUST_PROXY_HEADERS=0: si SAGA corre tras un proxy, el "
        "lockout de login admin es global (DoS trivial). Ver docs/security/client-ip.md"
    )

_split_env_csv = client_ip_security.split_env_csv
_request_client_host = client_ip_security.request_client_host
_ip_in_trusted_proxy_cidrs = client_ip_security.ip_in_trusted_proxy_cidrs
_first_forwarded_ip = client_ip_security.first_forwarded_ip


def is_trusted_proxy_client(host):
    return client_ip_security.is_trusted_proxy_client(
        host,
        trusted_proxy_ips=TRUSTED_PROXY_IPS,
        trusted_proxy_cidrs=TRUSTED_PROXY_CIDRS,
    )


def get_client_ip(request: Request):
    return client_ip_security.get_client_ip(
        request,
        trust_proxy_headers=TRUST_PROXY_HEADERS,
        trusted_proxy_ips=TRUSTED_PROXY_IPS,
        trusted_proxy_cidrs=TRUSTED_PROXY_CIDRS,
    )


def prune_admin_login_attempts(now=None):
    return admin_auth_security.prune_admin_login_attempts(
        ADMIN_LOGIN_ATTEMPTS,
        window_seconds=ADMIN_LOGIN_WINDOW_SECONDS,
        now=now,
    )


def get_admin_login_state(ip, now=None):
    return admin_auth_security.get_admin_login_state(
        ADMIN_LOGIN_ATTEMPTS,
        ip,
        window_seconds=ADMIN_LOGIN_WINDOW_SECONDS,
        now=now,
    )


def clear_admin_login_state(ip):
    return admin_auth_security.clear_admin_login_state(ADMIN_LOGIN_ATTEMPTS, ip)


def register_admin_login_failure(ip, now=None):
    return admin_auth_security.register_admin_login_failure(
        ADMIN_LOGIN_ATTEMPTS,
        ip,
        max_attempts=ADMIN_LOGIN_MAX_ATTEMPTS,
        window_seconds=ADMIN_LOGIN_WINDOW_SECONDS,
        lock_seconds=ADMIN_LOGIN_LOCK_SECONDS,
        now=now,
    )


def admin_login_lock_remaining(ip, device_id=None, now=None):
    return admin_auth_security.login_lock_remaining(
        ADMIN_LOGIN_ATTEMPTS,
        ip,
        device_id,
        window_seconds=ADMIN_LOGIN_WINDOW_SECONDS,
        now=now,
    )


def registrar_fallo_de_login_admin(ip, device_id=None, now=None):
    """Un fallo de contraseña del panel: {remaining_attempts, retry_in}. Ver admin_auth.register_login_failure."""
    return admin_auth_security.register_login_failure(
        ADMIN_LOGIN_ATTEMPTS,
        ip,
        device_id,
        strict_max_attempts=ADMIN_LOGIN_MAX_ATTEMPTS,
        window_seconds=ADMIN_LOGIN_WINDOW_SECONDS,
        lock_seconds=ADMIN_LOGIN_LOCK_SECONDS,
        now=now,
    )


def limpiar_login_admin_ok(ip, device_id=None):
    return admin_auth_security.clear_login_success(ADMIN_LOGIN_ATTEMPTS, ip, device_id)


def get_admin_lock_remaining_seconds(ip, now=None):
    return admin_auth_security.get_admin_lock_remaining_seconds(
        ADMIN_LOGIN_ATTEMPTS,
        ip,
        window_seconds=ADMIN_LOGIN_WINDOW_SECONDS,
        now=now,
    )


from backend.app.runtime.minigames import (
    MINIGAME_OK_CODE,
    MINIGAME_SPECS,
    SUPPORTED_MINIGAME_TYPES,
    _as_bool,
    _as_float,
    _as_radius,
    _as_str,
    _clean_code,
    _clamp_int,
    _coerce_binary_flag,
    _normalize_degree_label,
    _normalize_frequency_label,
    _normalize_string_list,
    build_stage_minigame_runtime,
    get_minigame_spec,
    normalize_minigame_config,
    validate_minigame_config,
)

VALID_PROFILE_MODES = _player_profiles.VALID_PROFILE_MODES

def parse_player_entries(raw_players):
    return _player_profiles.parse_player_entries(raw_players)

def normalize_player_profile(raw, index=0):
    return _player_profiles.normalize_player_profile(raw, index=index)

def get_player_profiles(cfg=None):
    return _player_profiles.get_player_profiles(cfg or load_config())

def profile_matches_user(profile, user_text):
    return _player_profiles.profile_matches_user(profile, user_text)


def get_player_profile(user, cfg=None):
    return _player_profiles.get_player_profile(cfg or load_config(), user)

HEARTBEAT_STALE_SECONDS = _live_positions.HEARTBEAT_STALE_SECONDS
HEARTBEAT_OFFLINE_SECONDS = _live_positions.HEARTBEAT_OFFLINE_SECONDS
HEARTBEAT_MIN_INTERVAL_SECONDS = _live_positions.HEARTBEAT_MIN_INTERVAL_SECONDS
HEARTBEAT_RATE_WINDOW_SECONDS = _live_positions.HEARTBEAT_RATE_WINDOW_SECONDS
# MISMO diccionario que el del módulo, no una copia: game.py lo muta
# directamente (main.HEARTBEAT_LAST_SEEN_BY_KEY[clave] = ahora).
HEARTBEAT_LAST_SEEN_BY_KEY = _live_positions.HEARTBEAT_LAST_SEEN_BY_KEY

VALID_HEARTBEAT_GPS_STATUS = _live_positions.VALID_HEARTBEAT_GPS_STATUS
VALID_HEARTBEAT_SOURCES = _live_positions.VALID_HEARTBEAT_SOURCES

def get_heartbeat_client_ip(request: Request):
    return get_client_ip(request)


def prune_heartbeat_rate_state(now=None):
    _live_positions.prune_heartbeat_rate_state(now or time.time())

def normalize_heartbeat_gps_status(value):
    return _live_positions.normalize_heartbeat_gps_status(value)

def normalize_heartbeat_source(value):
    return _live_positions.normalize_heartbeat_source(value)

def resolve_known_player_profile(user, cfg=None):
    return _live_positions.resolve_known_player_profile(cfg or load_config(), user)

def load_live_positions():
    return _live_positions.load_live_positions(POSITIONS_DB)

def save_live_positions(data):
    _live_positions.save_live_positions(POSITIONS_DB, data)


def get_live_position(user):
    return _live_positions.get_live_position(POSITIONS_DB, user)


def upsert_live_position_for_user(user, position):
    return _live_positions.upsert_live_position_for_user(POSITIONS_DB, user, position)


def _hash_corto(texto: str) -> str:
    return _live_positions._hash_corto(texto)


def aligerar_avatar(perfil: dict) -> dict:
    return _live_positions.aligerar_avatar(perfil)


def load_personajes():
    return _personajes.cargar_elegidos(PERSONAJES_DB)


def load_personajes_configs():
    return _personajes.cargar_configs(PERSONAJES_DB)


def personajes_de_la_mision(cfg=None):
    """(configuraciones elegidas, defectos sin repetir) para toda la tabla de una vez."""
    configs = load_personajes_configs()
    ids = [p.get("id") for p in get_player_profiles(cfg or load_config())]
    return configs, _personajes.calcular_defectos(ids, configs)


def con_personaje(perfil, elegidos=None, defectos=None):
    if elegidos is None:
        elegidos, defectos = personajes_de_la_mision()
    return _personajes.con_personaje(perfil, elegidos, defectos)


def buscar_avatar_de(profile_id: str):
    return _live_positions.buscar_avatar_de(load_config(), profile_id)


def clear_live_position(user):
    _live_positions.clear_live_position(POSITIONS_DB, user)


def load_player_progress():
    return _player_timers.load_player_progress(GAME_DB)


def load_player_timers():
    return _player_timers.load_player_timers(TIMERS_DB)

def save_player_timers(timers):
    _player_timers.save_player_timers(TIMERS_DB, timers)

def record_player_stage_time(user, level, time_ms):
    _player_timers.record_player_stage_time(TIMERS_DB, user, level, time_ms)


def _now_ms():
    return _player_timers._now_ms()


def mark_player_started(user):
    _player_timers.mark_player_started(TIMERS_DB, user)


def relojes_en_una_escritura(user):
    """Ver player_timers.una_escritura: el tiempo, el inicio y la penalización de un avance, en una sola escritura."""
    return _player_timers.una_escritura(TIMERS_DB, user)


def mark_player_finished(user, at_ms=None):
    _player_timers.mark_player_finished(TIMERS_DB, user, at_ms)


def marcar_terminada_por_panel(user):
    """15/11 (M1): el organizador lo llevó al final sin que jugase lo que se saltó: no apto para premio y tras quien acabó
    jugando (ver `player_timers.clave_de_clasificacion`)."""
    _player_timers.marcar_terminada_por_panel(TIMERS_DB, user)


def _suelo_del_reloj(user):
    """Antes de esto no puede empezar ningún nodo: el último reinicio o la hora de salida.

    Revisión 19/10: el primer nodo no tiene «avance anterior» que recorte la
    apertura, así que una apertura vieja (de la partida borrada o de antes de la
    salida) le sumaba horas.
    """
    salida = _mission_schedule.parse_launch_at(load_config().get("mission_launch_at"))
    return max(player_progress_reset_at(user), int(salida.timestamp() * 1000) if salida else 0)


def record_node_opened(user, node_id, at_ms):
    # Revisión 19/10: una apertura de antes del reinicio es de la partida borrada.
    if _player_timers._ms_seguro(at_ms) < player_progress_reset_at(user):
        return None
    return _player_timers.record_node_opened(TIMERS_DB, user, node_id, at_ms, reinicio_ms=_suelo_del_reloj(user))


def record_node_entered(user, node_id, at_ms):
    """11/11: consta que el jugador entró en el nodo (cualquier `node_opened`). Ver `aviso_sin_entrada`."""
    if _player_timers._ms_seguro(at_ms) < player_progress_reset_at(user):
        return
    _player_timers.record_node_entered(TIMERS_DB, user, node_id, at_ms)


#: 11/11 (auditoría): el aviso «OK» sólo vale si el jugador entró en el nodo, llegó a él o juega en modo prueba.
#: Interruptor para las pruebas que avanzan a pelo; en producción, siempre encendido.
EXIGIR_ENTRADA_PARA_OK = True
#: 13/11: /api/advance y /api/game exigen un perfil CONOCIDO (403 «unknown player»): un jugador borrado o renombrado con la
#: cookie aún válida no escribe ni lee nada. Las pruebas de siempre usan nombres sueltos («ProxCerca»): tests/conftest.py
#: lo apaga y tests/test_integridad_13_11.py lo enciende.
EXIGIR_PERFIL_CONOCIDO = True
#: 14/11: llegar a un punto de control SIN GPS cobra el precio del código de respaldo (ver `penalizacion_checkpoint_sin_gps`).
#: Interruptor para las pruebas de tiempos, que completan puntos de control a pelo y sin GPS para comprobar OTRA cosa:
#: tests/conftest.py lo apaga y tests/test_decisiones_14_11.py lo enciende. En producción, siempre encendido.
COBRAR_CHECKPOINT_SIN_GPS = True


def aviso_sin_entrada(profile_id, node, code, manual, evidencia, proximidad) -> bool:
    """¿Hay que RECHAZAR este avance por ser un «OK» de un nodo que el jugador ni abrió ni pisó?

    11/11 (auditoría): `{"code": "OK"}` desde la consola superaba cualquier nodo de minijuego, llegada o
    coleccionable sin jugar ni estar allí, y repitiéndolo se terminaba la ruta. Ahora el aviso sólo vale si se cumple
    al menos una (el organizador: «con GPS malo, si entró, llegó o si hizo debug»):

    a) el jugador ENTRÓ en el nodo: consta su apertura en el servidor (evento `node_opened`), o el propio avance
       trae la suya (`evidence.abierto_ms`: sin red, o con un juego rápido, el avance llega antes que el evento);
    b) LLEGÓ: el servidor le vio dentro del radio (latido) o la proximidad de este avance es «cerca»;
    c) modo prueba / depuración (GPS manual, jugador simulado).

    Un jugador con el GPS malo que abrió el nodo pasa. Sólo se rechaza el «OK» sin apertura y sin cercanía. Lo que el
    móvil manda no es una prueba criptográfica (quien fabrique la petición entera puede fabricar también la
    apertura): cierra el atajo de una línea, y lo demás lo siguen anotando el antitrampas y los tiempos.
    """
    if not EXIGIR_ENTRADA_PARA_OK or manual or not _mision.es_aviso_de_minijuego(node, code):
        return False
    from backend.app.runtime import proximidad as _proximidad

    veredicto = proximidad.get("veredicto") if isinstance(proximidad, dict) else None
    if veredicto in (_proximidad.CERCA, _proximidad.MODO_PRUEBA) or es_modo_prueba(profile_id):
        return False
    if isinstance(evidencia, dict) and _player_timers._ms_seguro(evidencia.get("abierto_ms")) > 0:
        return False
    node_id = _as_str(node.get("id")) if isinstance(node, dict) else ""
    return not _player_timers.nodo_con_entrada(TIMERS_DB, profile_id, node_id)


#: (jugador -> id del nodo) cuya llegada ya se anotó: el latido no reescribe los relojes cada 30 s estando dentro.
_LLEGADAS_ANOTADAS: dict = {}


def anotar_llegada_al_nodo(profile_id, posicion, ahora_s):
    """25/10 (auditoría): el servidor apunta cuándo VIO al jugador dentro del radio de su nodo (latido con GPS
    real). Es el suelo de la apertura si el móvil no manda `node_opened`. Nunca rompe el latido."""
    try:
        from backend.app.runtime import proximidad as _proximidad

        stages = get_runtime_stages()
        nivel = get_player_progress_level(profile_id, 0)
        if not (0 <= nivel < len(stages)):
            return
        nodo = stages[nivel]
        node_id = _as_str(nodo.get("id"))
        if not node_id or _LLEGADAS_ANOTADAS.get(profile_id) == node_id:
            return
        veredicto = _proximidad.evaluar_proximidad(nodo, None, posicion_en_vivo=posicion, ahora_s=ahora_s)
        if veredicto.get("veredicto") != _proximidad.CERCA:
            return
        if int(ahora_s * 1000) < _suelo_del_reloj(profile_id):
            return
        _player_timers.record_server_arrival(TIMERS_DB, profile_id, node_id, int(ahora_s * 1000))
        _LLEGADAS_ANOTADAS[profile_id] = node_id
    except Exception as error:  # noqa: BLE001
        print(f"[WARN] llegada al nodo: {error}", flush=True)


def record_node_time(user, level, node_id, declared_ms, completed_at_ms, extra=None, abierto_evidencia_ms=None):
    return _player_timers.record_node_time(
        TIMERS_DB, user, level, node_id, declared_ms, completed_at_ms, extra=extra, reinicio_ms=_suelo_del_reloj(user),
        abierto_evidencia_ms=abierto_evidencia_ms,
    )


#: 15/11 (M4): lo más que se descuenta por «ms desde la victoria». Es la espera que cabe por mala cobertura (dos cortes de 8 s
#: y el vaciado de la cola); más es un dato roto o un móvil que quiere restarse tiempo: se ignora y vale la llegada.
MAX_MS_DESDE_LA_VICTORIA = 30_000


def hora_de_la_victoria(ms_desde_la_victoria, ahora_ms):
    """15/11 (M4): la hora (del servidor) en que el jugador ganó el reto: la llegada de la petición menos lo que el móvil
    dice que pasó desde entonces. Sin el dato (móvil viejo), o implausible (negativo, 0, más de
    `MAX_MS_DESDE_LA_VICTORIA`), la propia llegada: retrocompatible."""
    espera = _entradas.entero_seguro(ms_desde_la_victoria, 0)
    if not espera or espera < 0 or espera > MAX_MS_DESDE_LA_VICTORIA:
        return ahora_ms
    return ahora_ms - espera


def entrada_al_nodo_de_la_evidencia(evidencia, completado_ms, desfase_ms=0):
    """15/11 (H1): la hora de ENTRADA al nodo que manda el móvil con el avance (`evidence.abierto_ms`), en hora del
    servidor, o None si no hay o no es creíble.

    El móvil abre el nodo al entrar en su radio (radio + min(precisión, 35 m)): es la hora buena para contar el tiempo de
    un coleccionable, QR, mapa mudo o punto de control, en vez de la «llegada» que ve el latido a ~90 m. Cordura: se
    corrige con el desfase del reloj del móvil si se conoce; nunca después de completar el nodo (un reloj adelantado se
    recorta, no regala ni cobra de más); y no más de `TOPE_DE_UN_NODO_MS` antes (más atrás es un dato roto, no un
    tiempo): entonces vale la llegada del servidor. El suelo (avance anterior, reinicio, salida) lo pone `tiempo_de_nodo`.
    """
    if not isinstance(evidencia, dict):
        return None
    abierto = _player_timers._ms_seguro(evidencia.get("abierto_ms"))
    completado = _player_timers._ms_seguro(completado_ms) or _now_ms()
    if abierto <= 0:
        return None
    abierto = min(abierto + _player_timers._ms_seguro(desfase_ms), completado)
    if completado - abierto > _tiempos_de_nodo.TOPE_DE_UN_NODO_MS:
        return None
    return abierto


def add_player_penalty(user, penalty_ms):
    _player_timers.add_player_penalty(TIMERS_DB, user, penalty_ms)


def add_node_penalty(user, level, node_id, penalty_ms):
    _player_timers.add_node_penalty(TIMERS_DB, user, level, node_id, penalty_ms)


def record_player_advance(user, at_ms=None):
    return _player_timers.record_player_advance(TIMERS_DB, user, at_ms)


def clear_all_player_timers(user):
    _LLEGADAS_ANOTADAS.pop(user, None)  # 15/11 (H1): reiniciado, la llegada al mismo nodo se anota de nuevo
    _player_timers.clear_all_player_timers(TIMERS_DB, user)

def clear_player_stage_time(user, level):
    _player_timers.clear_player_stage_time(TIMERS_DB, user, level)

def get_player_progress_level(user, default=0):
    return _player_timers.get_player_progress_level(GAME_DB, user, default=default)

def _ids_de_la_mision():
    """Los ids de la misión como `str`, o None si no se pueden leer (entonces el
    avance sigue sin tocar `superados`: el nivel manda y nunca debe fallar por esto)."""
    if resolve_game_state_backend() != "sqlite":
        return None
    try:
        return [_as_str(stage.get("id")) for stage in get_runtime_stages()]
    except Exception as error:  # noqa: BLE001
        print(f"[WARN] superados: no se pudieron leer los nodos de la misión: {error}", flush=True)
        return None


# Entrega 1 de «progreso por id»: además del nivel (que manda) se apunta en
# `superados` qué nodos quedan hechos, en la misma transacción SQLite.
def set_player_progress_level(user, level, penalty_ms=0, desde_admin=False, ts_ms=None, saltos_por_nivel=None):
    _LLEGADAS_ANOTADAS.pop(user, None)  # 15/11 (H1): al volver a un nodo, el latido debe poder anotar su llegada otra vez
    return _player_timers.set_player_progress_level(TIMERS_DB, GAME_DB, user, level, penalty_ms, desde_admin, ids=_ids_de_la_mision(), ts_ms=ts_ms, saltos_por_nivel=saltos_por_nivel)

def reindex_player_levels_on_save(old_stages, new_stages, relojes=True):
    """Recoloca el nivel guardado de cada jugador cuando se edita la misión.

    Se llama desde `save_stages_endpoint` justo después de guardar los nodos
    nuevos, con la lista de ANTES y la de DESPUÉS. Ver
    backend/app/runtime/mision_reindex.py para el porqué y el cómo.
    """
    niveles = load_game_state(GAME_DB)
    reindexados = _mision_reindex.reindex_player_levels(old_stages, new_stages, niveles)
    ids_viejos = [_as_str(stage.get("id")) for stage in old_stages if isinstance(stage, dict)]
    ids_nuevos = [_as_str(stage.get("id")) for stage in new_stages if isinstance(stage, dict)]
    # Los tiempos también van por índice: sin esto, el de un nodo borrado seguía
    # sumando y el del siguiente se perdía (22/10). Siempre, no sólo si cambia
    # algún nivel: quien ya terminó conserva el nivel pero no sus índices.
    if relojes:
        update_json(TIMERS_DB, {}, lambda t: _mision_reindex.reindexar_relojes(t, old_stages, new_stages))
        # 13/11: apunta que los relojes (JSON) YA están reindexados: si un corte deja el reindexado a medias, el
        # arranque lo repite (`reparar_reindex_pendiente`) sin volver a mover los relojes.
        if resolve_game_state_backend() == "sqlite":
            _marcar_relojes_reindexados(resolve_game_state_db_path(GAME_DB))
    cambia = reindexados != niveles
    # Con SQLite se pasa siempre: `superados` también cambia aunque los niveles
    # no (se archivan los ids que salen, se regalan los que entran), en la misma
    # transacción que los niveles. Con el JSON de respaldo sólo si cambian.
    if cambia or resolve_game_state_backend() == "sqlite":
        save_game_state(GAME_DB, reindexados, mision=(ids_viejos, ids_nuevos, niveles))
    if cambia:
        # Quien BAJA de nivel por el guardado (se borró un nodo que ya había
        # superado, se reordenó) tiene que enterarse: el móvil ignora los niveles
        # más bajos que el suyo, así que sin subir su marca `reset_at` seguiría
        # jugando con el número viejo. Quien terminaba y sigue terminado no
        # cuenta: sólo cambia el total.
        for jugador, antes in niveles.items():
            despues = reindexados.get(jugador, antes)
            termino_antes = int(antes or 0) >= len(old_stages)
            termina_despues = int(despues or 0) >= len(new_stages)
            if int(despues or 0) < int(antes or 0) and not (termino_antes and termina_despues):
                bump_reset_marker(jugador)


def _marcar_relojes_reindexados(db):
    from backend.app.storage.sqlite_store import marcar_relojes_reindexados

    marcar_relojes_reindexados(db)


def reparar_reindex_pendiente():
    """Termina un reindexado de niveles que quedó a medias (corte entre guardar la misión y reindexar).

    13/11 (auditoría de integridad): `save_stages` deja una marca EN LA MISMA transacción que los nodos nuevos y el
    guardado de los niveles reindexados la borra en la suya. Si está puesta, los niveles guardados siguen siendo
    índices de la misión vieja: se repite el reindexado con los ids viejos de la marca. Devuelve None si no había
    nada pendiente, o el resultado.
    """
    if resolve_game_state_backend() != "sqlite":
        return None
    from backend.app.storage.sqlite_store import reindex_pendiente

    db = resolve_game_state_db_path(GAME_DB)
    marca = reindex_pendiente(db)
    if not marca:
        return None
    viejos = [{"id": _as_str(i)} for i in marca["ids_viejos"]]
    nuevos = get_runtime_stages()
    print(f"[WARN] reindexado de niveles pendiente de un guardado interrumpido: se repite ({len(viejos)} -> {len(nuevos)} nodos)", flush=True)
    reindex_player_levels_on_save(viejos, nuevos, relojes=not marca.get("timers_hechos"))
    return {"estado": "reparado", "nodos_antes": len(viejos), "nodos_ahora": len(nuevos), "relojes": not marca.get("timers_hechos")}


def asegurar_durabilidad_de_la_partida():
    """Deja en disco lo escrito en la base de la partida y en la de eventos (ver sqlite_store.asegurar_durabilidad)."""
    if resolve_game_state_backend() != "sqlite":
        return
    from backend.app.storage import event_store
    from backend.app.storage.sqlite_store import asegurar_durabilidad

    rutas = {resolve_game_state_db_path(GAME_DB)}
    try:
        rutas.add(event_store.resolve_event_db_path(EVENT_LOG_DB))
    except Exception:  # noqa: BLE001 - con el backend JSON de eventos no hay base que sincronizar
        pass
    for ruta in rutas:
        asegurar_durabilidad(ruta)


def completar_avance_repetido(user, profile_id, indice):
    """Un aviso repetido de un nodo que el servidor YA dio por superado: se completa lo que quedó a medias.

    13/11 (auditoría de integridad): el orden de un avance es relojes, nivel, `finished_at`, premio, vestuario. Un
    fallo de disco o un `docker kill` después del nivel dejaba el avance contado, y el reintento del móvil recibía
    `duplicate` sin pasar por el premio ni por `finished_at`. Los dos son idempotentes (el premio por `grant_id`,
    la hora de fin sólo si falta), así que repetirlos es seguro. Nunca tira el aviso: se registra y se sigue.
    """
    try:
        stages = get_runtime_stages()
        if not isinstance(indice, int) or not (0 <= indice < len(stages)):
            return
        grant_stage_reward(user, profile_id, stages[indice])
        if indice + 1 >= len(stages):
            _player_timers.mark_player_finished_if_missing(TIMERS_DB, profile_id)
    except Exception as error:  # noqa: BLE001 - completar a medias no puede tumbar la respuesta
        print(f"[WARN] no se pudo completar un avance repetido: {error}", flush=True)


def get_player_total_time_ms(user):
    return _player_timers.get_player_total_time_ms(TIMERS_DB, user)

def get_player_is_playing(user):
    return _player_timers.get_player_is_playing(user)

def get_player_stage_time_ms(user, level):
    return _player_timers.get_player_stage_time_ms(TIMERS_DB, user, level)


from backend.app.runtime import anti_cheat as _anti_cheat  # noqa: E402


# Anti-trampas y estado en vivo del perfil: ver backend/app/runtime/anti_trampas_glue.py.
from backend.app.runtime.anti_trampas_glue import (  # noqa: E402,F401
    anti_cheat_check_travel_speed,
    anti_cheat_note_manual_position,
    anti_cheat_check_completion_time,
    anti_cheat_check_future_timestamp,
    anti_cheat_check_client_reported_exit,
    anti_cheat_check_declared_time,
    anti_cheat_count_coordinates,
    anti_cheat_scrub_coordinates,
    anti_cheat_review_evidence,
    list_anti_cheat_suspicions,
    count_anti_cheat_suspicions,
    project_live_profile_status,
)


from backend.app.runtime.core_engine import (
    _build_success_conditions,
    preserve_physical_stage_fields,
    normalize_stage,
    stage_has_manual_fallback,
    evaluate_entry,
    validate_stage,
    _positive_int,
    read_stage_item_requirement,
    reward_grant_id,
    use_grant_id,
)

# Las rutas del frontend compilado, el servidor de estaticos y la version
# viven ahora en backend/app/build_frontend.py. Se reexportan aqui porque
# los routers todavia las piden por main mientras se rompe el ciclo.
from backend.app.build_frontend import (  # noqa: E402
    APP_DIR,
    REACT_ASSETS_DIR,
    REACT_DIST_DIR,
    REACT_INDEX_FILE,
    REACT_MANIFEST_FILE,
    REACT_PUBLIC_MANIFEST_FILE,
    get_runtime_version_payload,
    react_index_or_missing,
    saga_asset_file_response,
)

#: 06/11: los paquetes de Vite llevan una huella en el nombre (`index-j6z62B1u.js`): no cambian nunca, así que van
#: inmutables y la regla de caché de Cloudflare (que respeta el Cache-Control del origen) los guarda en el borde.
_PAQUETE_CON_HUELLA = re.compile(r"-[A-Za-z0-9_-]{8}\.(?:js|css)$")


class _ActivosDeLaApp(StaticFiles):
    async def get_response(self, path, scope):
        respuesta = await super().get_response(path, scope)
        if respuesta.status_code == 200 and _PAQUETE_CON_HUELLA.search(path):
            respuesta.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return respuesta


app.mount("/assets", _ActivosDeLaApp(directory=str(REACT_ASSETS_DIR), check_dir=False), name="react_assets")


# Los iconos, las marcas y el manifiesto viven ahora en
# backend/app/routers/assets.py. Aqui habia ademas DOS manejadores de
# /favicon.ico con el mismo nombre de funcion: solo respondia el primero.


@app.middleware("http")
async def saga_no_cache_html(request, call_next):
    response = await call_next(request)
    path = request.url.path or ""

    # 14/11: la foto de un jugador (`/api/admin/foto/<id>?v=<huella>`) lleva SU caché (privada y para siempre: la URL cambia con la
    # foto); el resto del panel, nada.
    if (path == "/admin" or path.startswith("/admin/") or path.startswith("/api/admin")) and not path.startswith("/api/admin/foto/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        response.headers["CDN-Cache-Control"] = "no-store"
        response.headers["Surrogate-Control"] = "no-store"

        if path.startswith("/api/admin"):
            # 13/11: cuándo caduca la sesión del panel (deslizante): el panel avisa 5 minutos antes (adminSessionClock.ts).
            sesion_del_panel = ADMIN_SESSIONS.get(request.cookies.get(ADMIN_SESSION_COOKIE) or "")
            if sesion_del_panel:
                response.headers["X-Admin-Session-Expires"] = str(int(sesion_del_panel.get("expires_at") or 0))
                response.headers["X-Admin-Session-Absolute"] = str(int(sesion_del_panel.get("abs_expires_at") or 0))

        if request.method == "GET" and path == "/admin":
            cookie = request.headers.get("cookie", "") or ""
            if "saga_csd=1" not in cookie:
                # 13/11: sólo la caché. Con "storage" y "executionContexts" (el mismo origen que el jugador) abrir
                # /admin en el móvil de un jugador le borraba la cola de avances sin subir, el paquete de la misión,
                # el mapa guardado y el service worker.
                response.headers["Clear-Site-Data"] = '"cache"'
                response.headers["Set-Cookie"] = "saga_csd=1; Max-Age=600; Path=/; SameSite=Lax"
        return apply_security_headers(response, request)

    ct = (response.headers.get("content-type") or "").lower()
    if request.method == "GET" and ("text/html" in ct):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        response.headers["CDN-Cache-Control"] = "no-store"
        response.headers["Surrogate-Control"] = "no-store"

    return apply_security_headers(response, request)


from backend.app.security import peticiones as _peticiones  # noqa: E402


def _rechazo_de_peticion(request, status, detail, headers=None):
    respuesta = JSONResponse(status_code=status, content={"status": "error", "detail": detail}, headers=headers)
    return apply_security_headers(respuesta, request)


#: Escrituras del panel que no piden sesión: entrar y salir (más las de API_SIN_CLAVE).
_ADMIN_SIN_SESION = frozenset({"/api/admin/login", "/api/admin/logout"})


@app.middleware("http")
async def saga_sesion_de_admin_antes_del_cuerpo(request, call_next):
    """Revisión 22/10: una escritura a /api/admin sin sesión de panel es un 403 ANTES de leer el cuerpo.

    Cada ruta del panel comprueba la sesión, pero después de `leer_cuerpo_json`, con el tope del panel (64 MB):
    cualquiera sin sesión hacía leer y parsear 64 MB por petición. Aquí se mira sólo la cookie, con la misma
    `admin_request_authorized` que usan las rutas. Con el modo antiguo de contraseña en el cuerpo
    (`SAGA_ALLOW_LEGACY_ADMIN_PASSWORD_PAYLOAD=1`) la contraseña viaja en el cuerpo, así que no se puede decidir sin
    leerlo: entonces se deja pasar y decide la ruta, como antes.

    Registrado ANTES que `saga_defensas_de_entrada` y `saga_clave_de_mision`: Starlette ejecuta primero el último
    registrado, así que esto corre dentro de la puerta de misión y del filtro de origen y tamaño.
    """
    path = request.url.path or ""
    if (
        path.startswith("/api/admin")
        and request.method.upper() in {"POST", "PUT", "PATCH", "DELETE"}
        and path not in _ADMIN_SIN_SESION
        and path not in API_SIN_CLAVE
        and not legacy_admin_password_payload_enabled()
    ):
        # En un hilo, como `_autorizado` en las rutas: comprobar la sesión toca SQLite.
        if not await run_in_threadpool(admin_request_authorized, request, None):
            return _rechazo_de_peticion(request, 403, "forbidden")
    return await call_next(request)


@app.middleware("http")
async def saga_defensas_de_entrada(request, call_next):
    """Antes de tocar ninguna ruta: origen (CSRF), tamaño del cuerpo y ritmo.

    Ver backend/app/security/peticiones.py. Va por fuera de todo lo demás, así
    que sus rechazos se llevan aquí mismo las cabeceras de seguridad.
    """
    path = request.url.path or ""
    if path.startswith("/api/"):
        motivo = _peticiones.origen_rechazado(request)
        if motivo:
            return _rechazo_de_peticion(request, 403, f"cross-site request blocked ({motivo})")
        if _peticiones.cuerpo_demasiado_grande(request):
            return _rechazo_de_peticion(request, 413, "request body too large")
        host = _request_client_host(request)
        # El cliente de pruebas de Starlette (`testclient`) no es una IP: la
        # suite hace miles de escrituras por minuto desde «él».
        if host != "testclient":
            espera = _peticiones.ritmo_excedido(request, get_client_ip(request))
            if espera:
                return _rechazo_de_peticion(request, 429, "rate limit exceeded", {"Retry-After": str(espera)})
    return await call_next(request)

#: Lo único de /api que se puede pedir sin la clave de misión: entrar, el login del panel y la salud (monitores).
API_SIN_CLAVE = frozenset({"/api/acceso", "/api/mission/unlock", "/api/admin/login", "/api/version", "/api/salud"})


@app.middleware("http")
async def saga_clave_de_mision(request, call_next):
    """Auditoría 15/10/2026, fase 0: con clave de misión puesta, TODA /api/* exige su cookie.

    401 si falta. El panel de admin pasa con su propia sesión (su contraseña, aparte; no necesita la clave).
    Sin clave puesta no cambia nada.
    """
    path = request.url.path or ""
    if path.startswith("/api/") and path not in API_SIN_CLAVE and request.method != "OPTIONS":
        # Auditoría 23/10: esto abría SQLite cuatro veces por petición DENTRO del bucle de eventos. Ahora la clave
        # sale de la copia en memoria de los documentos (sqlite_store.load_sqlite_document) y lo poco que queda
        # -una consulta de fecha y la sesión de admin si hace falta- va en un hilo, de una vez.
        veredicto = await run_in_threadpool(_veredicto_de_clave_de_mision, request)
        if veredicto is False:
            if path.startswith("/api/admin"):
                # 13/11: el panel sólo entiende el 403 como «vuelve a entrar»; con la clave de misión puesta y la sesión
                # de admin caducada recibía este 401 y se quedaba zombi, sin volver al login.
                return _rechazo_de_peticion(request, 403, "forbidden")
            return _rechazo_de_peticion(request, 401, "mission key required")
        if veredicto:
            # 19/10/2026 (revisión): la cookie dura 24 h desde que se tecleó la clave y nada la renovaba: quien la
            # metió la víspera o llevaba más de un día en ruta perdía latido, avance y sincronización a mitad de
            # partida. Ahora cada petición válida la renueva: caduca a las 24 h SIN USARLA, no a las 24 h de abrirla.
            respuesta = await call_next(request)
            set_mission_cookie(respuesta, request, valor=veredicto)
            return respuesta
    return await call_next(request)


def _veredicto_de_clave_de_mision(request):
    """Lo que decide `saga_clave_de_mision`, en un hilo: E/S de almacén incluida.

    - `None`: pasa sin tocar nada (sin clave puesta, o el panel con su propia sesión).
    - `False`: 401.
    - el valor de la cookie de misión: pasa y se renueva con ese valor.
    """
    if not mission_gate_enabled():
        return None
    if mission_unlocked(request):
        return _mission_cookie_value()
    # La misma comprobación de admin que usan sus rutas (su cookie de sesión), no una propia.
    return None if admin_request_authorized(request) else False


# Las pantallas -/, /player/{name}, /admin-react y /admin- viven ahora en
# backend/app/routers/shell.py. Con esto main.py se queda sin rutas: solo
# el ensamblado de la aplicacion y los ayudantes que usan los routers.


# /api/version, /api/config, /api/player-avatar, las teselas del mapa y el
# service worker viven ahora en backend/app/routers/public.py.


# Los nodos de la mision -leerlos, validarlos y prepararlos para el jugador-
# viven ahora en backend/app/runtime/mision.py. Se reexportan porque los routers
# todavia los piden por main mientras se rompe el import circular.
from backend.app.runtime.mision import (  # noqa: E402
    fuzzy_search_circle,
    hot_cold_band_es,
    project_stage_for_player,
    stage_accepts_code,
    stage_qr_payloads as _stage_qr_payloads,
    validate_stages,
)
from backend.app.runtime import mision as _mision  # noqa: E402
# `haversine_m` ya vive en `_anti_cheat` (importado más arriba); se reexporta
# aquí con su propio nombre para que game.py lo pida como `main.haversine_m`.
haversine_m = _anti_cheat.haversine_m  # noqa: E402


def mission_is_locked(cfg=None):
    """¿Toca esperar todavía para completar nodos? Ver runtime/mission_schedule.py."""
    cfg = cfg or load_config()
    return _mission_schedule.mission_is_locked(cfg.get("mission_launch_at"))


def match_log_is_active(cfg=None):
    """¿Hay que escribir en el Registro de partida ahora mismo?

    Ver backend/app/runtime/match_log.py: sólo mientras la misión está
    PROGRAMADA (`mission_launch_at` puesta) y ACTIVA (esa hora ya llegó).
    """
    cfg = cfg or load_config()
    locked = mission_is_locked(cfg)
    return _match_log.is_active(cfg, mission_locked=locked)


# Registro de partida: ver backend/app/runtime/registro_partida_glue.py.
from backend.app.runtime.registro_partida_glue import (  # noqa: E402,F401
    match_log_display_name,
    match_log_record,
    match_log_record_many,
    match_log_record_position,
    match_log_record_session_open,
    match_log_list_timeline,
    match_log_count,
    match_log_purge,
    match_log_to_csv,
    match_log_offline_sync_delay_ms,
    _clamp_penalty_ms,
    match_log_offline_context,
    _match_log_anti_cheat_sink,
)


_anti_cheat.configure_match_log_sink(_match_log_anti_cheat_sink)


def get_runtime_stages():
    """Los nodos de la mision, normalizados.

    Se queda aqui porque necesita saber DONDE estan guardados, y eso lo decide
    la configuracion del despliegue.
    """
    raw_stages = load_stages(STAGES_DB)
    if not isinstance(raw_stages, list):
        return []
    return [normalize_stage(stage) for stage in raw_stages]


def count_runtime_stages():
    """Cuántos nodos tiene la misión, sin cargar ni normalizar ninguno.

    Para los sitios que sólo necesitan el total (el latido, la tabla del equipo):
    `len(get_runtime_stages())` leía, decodificaba y normalizaba TODA la misión,
    fotos incluidas, en cada latido de cada móvil.
    """
    return _runtime_store.count_stages(STAGES_DB)


def stages_revision(runtime_stages=None):
    """Huella del contenido de la mision. Ver runtime/mision.py."""
    stages = runtime_stages if runtime_stages is not None else get_runtime_stages()
    return _mision.stages_revision(stages)


_HUELLA_DE_NODOS_EN_MEMORIA = {}


def _huella_de_nodos_cacheada():
    """`stages_revision()` sin releer y normalizar toda la misión en cada petición.

    `/api/config` la pide cada 30 s desde cada móvil. La clave es la firma de los
    nodos guardados (`stages_signature`: cuántos y la fecha del último guardado),
    que cambia con cualquier guardado, también uno que llegue por fuera (el respaldo
    recibe los ficheros con una copia externa); la copia caduca sola a los 5 min por si acaso.
    """
    clave = (STAGES_DB, os.getenv("SAGA_SQLITE_DB") or "", _runtime_store.stages_signature(STAGES_DB))
    ahora = time.monotonic()
    guardada = _HUELLA_DE_NODOS_EN_MEMORIA.get("v")
    if guardada and guardada[0] == clave and ahora - guardada[1] < 300.0:
        return guardada[2]
    huella = stages_revision()
    _HUELLA_DE_NODOS_EN_MEMORIA["v"] = (clave, ahora, huella)
    return huella


def mission_revision(cfg=None, stages_rev=None):
    """Huella de TODO lo que el móvil se baja de la misión (ver runtime/revisiones.py).

    Cambia si cambia el contenido o las coordenadas de los nodos, la versión de la
    proyección por jugador, las fotos de los jugadores, el centro/zoom del mapa o
    la red de caminos. La pantalla de carga del jugador la usa para decidir
    «misión cambiada». Va en `/api/config` y en `/api/game/{user}`.
    """
    from backend.app.runtime import road_graph

    cfg = cfg if isinstance(cfg, dict) else load_config()
    return _revisiones.mission_revision(
        stages_rev if stages_rev is not None else _huella_de_nodos_cacheada(),
        cfg,
        get_player_profiles(cfg),
        str(road_graph.ruta_fichero(DATA_DIR)),
    )


PLAYER_EVENT_TYPES = _player_events.PLAYER_EVENT_TYPES
EVENT_PAYLOAD_MAX_KEYS = _player_events.EVENT_PAYLOAD_MAX_KEYS
EVENT_PAYLOAD_MAX_TEXT_LENGTH = _player_events.EVENT_PAYLOAD_MAX_TEXT_LENGTH

def sanitize_event_text(value, max_length=EVENT_PAYLOAD_MAX_TEXT_LENGTH):
    return _player_events.sanitize_event_text(value, max_length)

def sanitize_event_payload(value):
    return _player_events.sanitize_event_payload(value)

def normalize_player_event(raw_event, user, profile):
    return _player_events.normalize_player_event(raw_event, user, profile)


def _event_payload_code(payload):
    return _player_events.event_payload_code(payload)

def find_existing_player_client_event(user, client_event_id):
    """El evento de este jugador con ese `client_event_id`, si ya estaba guardado.

    Por ÍNDICE (`user`, `client_event_id`), no leyendo y decodificando todos los
    eventos del jugador: con la cola sin cobertura volcándose cada evento
    tardaba más que el anterior (1,7 s el décimo) y el servidor no atendía a
    nadie más hasta acabar (caza de fallos S2).
    """
    client_event_id = sanitize_event_text(client_event_id, 160)
    if not client_event_id:
        return None

    return find_event_by_client_id(EVENT_LOG_DB, user, client_event_id)


def _nodo_del_evento(event, stages, level_before, current_level):
    """El id del nodo de que trata un avance, para poder decirle al jugador cuál.

    Primero el que declara el móvil si existe en la misión; si no, el nodo al que
    decía llegar (`level_before`); si no, el que le toca al servidor.
    """
    ids = [_as_str(stage.get("id")) for stage in stages if isinstance(stage, dict)]
    declarado = _as_str(event.get("node_id")).strip()
    if declarado and declarado in ids:
        return declarado
    if level_before is not None and 0 <= level_before < len(ids):
        return ids[level_before]
    if 0 <= current_level < len(ids):
        return ids[current_level]
    return declarado


def _veredicto_por_id(event, ids, current_level, profile_id):
    """Qué dice el ID del nodo declarado por el móvil sobre un `node_completed`.

    Entrega 1 de «progreso por id»: `level_before` es un índice y se queda viejo si
    se edita la misión con el móvil sin cobertura (el nodo D encolado con el
    índice antiguo se cerraba como eco y D volvía a estar pendiente). El id no se
    desplaza. Devuelve:
      'puntero' - es el nodo en el que está el jugador: se acepta aunque
                  `level_before` no cuadre (el código se valida contra ESE nodo);
      'eco'     - ya está superado, o el nodo ya no existe (borrado);
      'behind'  - existe pero hay un hueco: falta un avance anterior;
      None      - sin id, o id que no se reconoce: se decide por `level_before`.
    El id es una reclamación del cliente, no una orden: el servidor sigue
    validando el código contra el nodo del puntero.
    """
    declarado = _as_str(event.get("node_id")).strip()
    if not declarado:
        return None
    if declarado in ids:
        indice = ids.index(declarado)
        if indice == current_level:
            return "puntero"
        if indice < current_level:
            return "eco"
        filas = get_player_superados(GAME_DB, profile_id) or {}
        if declarado in filas and not int(filas[declarado].get("retirado") or 0):
            return "eco"
        return "behind"
    if is_retired_node(GAME_DB, declarado):
        return "eco"
    return None


def _comprobar_tiempo_declarado(profile_id, node, declarado_ms, instante_ms):
    """Anota cuándo se completó este nodo y MARCA (no bloquea) un tiempo imposible.

    El servidor sólo observa cuándo llega cada avance; lo que el jugador tardó
    dentro del nodo lo declara el móvil. Si lo declarado no cabe entre el avance
    anterior y éste, queda una sospecha: la clasificación no se toca. Sin hora
    fiable del avance (un evento de la cola sin `local_created_at`) no se compara.
    """
    if not instante_ms:
        return None
    previo = record_player_advance(profile_id, instante_ms)
    declarado = _entradas.entero_seguro(declarado_ms, None, minimo=0)
    if previo and declarado:
        return anti_cheat_check_declared_time(profile_id, node, declarado, instante_ms - previo)
    return None


from backend.app.runtime import desbloqueos_glue as _desbloqueos_glue  # noqa: E402


def desbloqueos_tras_evento(profile_id, evento_ref=""):
    """Vestuario ganado tras un evento aceptado (ver runtime/desbloqueos_glue.py)."""
    return _desbloqueos_glue.desbloqueos_tras_evento(profile_id, evento_ref)


def es_modo_prueba(profile_id):
    """¿Está jugando en modo prueba? (GPS manual/depuración o jugador simulado).

    En modo prueba no se gana vestuario (ver runtime/desbloqueos.py): el
    organizador prueba la ruta sin regalarse nada.
    """
    pid = _as_str(profile_id).strip()
    if pid.upper().startswith("SIM_"):
        return True
    # La posición guardada no conserva `source: manual` (el almacén la normaliza
    # a «player»); la marca de sesión manual del antitrampas sí: está puesta
    # mientras el jugador sigue mandando latidos con GPS manual.
    if _anti_cheat._manual_notice_marked(MANUAL_POSITION_NOTICE_DB, pid):
        return True
    try:
        posicion = get_live_position(pid)
    except Exception:
        posicion = None
    return isinstance(posicion, dict) and _as_bool(posicion.get("debug_enabled"))


def _proximidad_motivo_rechazo():
    from backend.app.runtime import proximidad as _proximidad

    return _proximidad.MOTIVO_RECHAZO


def sospecha_de_proximidad(proximidad):
    """La sospecha «lejos del nodo» para la lista `sospechas` del Registro.

    Las notas neutras (modo prueba, sin GPS) no son sospechas: van aparte, en el
    campo `proximidad` del avance y en el antitrampas como «info».
    """
    hallazgo = proximidad.get("hallazgo") if isinstance(proximidad, dict) else None
    if isinstance(hallazgo, dict) and hallazgo.get("severity") == "suspicion":
        return [hallazgo]
    return []


def comprobar_proximidad(profile_id, node, evidencia, *, en_linea, cfg=None):
    """¿Estaba cerca del nodo? Veredicto del servidor (ver runtime/proximidad.py).

    Anota en el antitrampas lo que haya que anotar (modo prueba y «sin GPS» como
    nota neutra con el nodo; «lejos» como sospecha) y devuelve el veredicto. Si
    `veredicto["bloquea"]` es cierto, quien llama rechaza el avance: sólo pasa con
    el interruptor de la misión encendido, GPS real fiable y lejos. El modo prueba
    y el rescate sin GPS no se bloquean nunca.
    """
    from backend.app.runtime import proximidad as _proximidad

    cfg = cfg if isinstance(cfg, dict) else load_config()
    descartada = _descartar_gps_manual(profile_id, node, evidencia)
    if not _proximidad.nodo_con_gps(node):
        return {"veredicto": _proximidad.NO_APLICA, "bloquea": False, **({"hallazgo": descartada} if descartada else {})}
    posicion = None
    if en_linea:
        try:
            posicion = get_live_position(profile_id)
        except Exception:
            posicion = None
    veredicto = _proximidad.evaluar_proximidad(
        node,
        evidencia,
        posicion_en_vivo=posicion,
        modo_prueba=es_modo_prueba(profile_id),
        exigir=_proximidad.exigir_proximidad(cfg),
    )
    nota = _proximidad.nota_para_el_antitrampas(veredicto, node)
    if nota:
        razon, datos, gravedad = nota
        hallazgo = {"reason": razon, "severity": gravedad, "evidence": datos}
        _anti_cheat.record_suspicion(ANTI_CHEAT_DB, profile_id, razon, datos, severity=gravedad)
        veredicto["hallazgo"] = hallazgo
    # La sospecha de GPS manual manda sobre una nota neutra (p. ej. «sin GPS»,
    # que es justo lo que queda tras descartar las muestras).
    if descartada and (veredicto.get("hallazgo") or {}).get("severity") != "suspicion":
        veredicto["hallazgo"] = descartada
    return veredicto


def _descartar_gps_manual(profile_id, node, evidencia):
    """Quita de la evidencia las muestras `src: "manual"` de quien NO está en modo prueba.

    Revisión 19/10: «exigir proximidad» se saltaba mandando las muestras con
    `src: "manual"`: el servidor se fiaba de la etiqueta del móvil y daba el
    avance por modo prueba (y el mapa mudo por bueno con un punto inventado).
    Quién está en modo prueba lo decide el servidor (`es_modo_prueba`). Se
    modifica la evidencia EN SU SITIO para que la revisión de evidencia que va
    después vea lo mismo. Devuelve el hallazgo (sospecha) o None.
    """
    if not isinstance(evidencia, dict) or not isinstance(evidencia.get("gps"), list):
        return None
    manuales = [m for m in evidencia["gps"] if isinstance(m, dict) and str(m.get("src") or "").lower() == "manual"]
    if not manuales or es_modo_prueba(profile_id):
        return None
    evidencia["gps"] = [m for m in evidencia["gps"] if not any(m is x for x in manuales)]
    datos = {"node_id": _as_str(node.get("id")) if isinstance(node, dict) else "", "muestras_descartadas": len(manuales)}
    _anti_cheat.record_suspicion(ANTI_CHEAT_DB, profile_id, "manual_gps_outside_test_mode", datos, severity="suspicion")
    return {"reason": "manual_gps_outside_test_mode", "severity": "suspicion", "evidence": datos}


def anotar_tiempo_de_nodo(
    profile_id, level, node, time_spent_ms, completado_ms, *, penalty_ms, manual, origen, sospechas=(), proximidad=None,
    evidencia=None, desfase_ms=0,
):
    """El registro del nodo superado: tiempo (declarado/observado/aplicado) y lo
    que hace falta para el vestuario (perfecto, prueba, sospechoso).

    Ver backend/app/runtime/tiempos_de_nodo.py para la regla del tiempo.
    """
    hallazgos_graves = [s for s in sospechas if isinstance(s, dict) and s.get("severity", "suspicion") == "suspicion"]
    es_minijuego = _mision.kind_del_nodo(node) == "minijuego" if isinstance(node, dict) else False
    extra = {
        "penalty_ms": int(penalty_ms or 0),
        "manual": bool(manual),
        "origen": origen,
        "es_minijuego": es_minijuego,
        # Perfecto: sin penalización, sin código a mano y sin sospecha. Lo
        # calcula el servidor; el móvil no manda ninguna «nota».
        "perfecto": es_minijuego and not manual and int(penalty_ms or 0) == 0 and not hallazgos_graves,
        "sospechoso": bool(hallazgos_graves),
        "prueba": es_modo_prueba(profile_id),
    }
    # Cómo se comprobó la proximidad en este nodo (modo prueba, sin GPS, cerca,
    # lejos): el panel y la exportación lo enseñan por nodo. Modo prueba cuenta
    # también como «prueba» aunque la marca de sesión ya no esté puesta.
    if isinstance(proximidad, dict) and proximidad.get("veredicto") not in (None, "no_aplica"):
        extra["proximidad"] = proximidad.get("veredicto")
        if proximidad.get("veredicto") == "modo_prueba":
            extra["prueba"] = True
    # 15/11 (H1): fuera de los minijuegos (su reloj arranca con «Comenzar»), el tiempo cuenta desde que el jugador
    # entra en el radio del nodo, según la hora de entrada que manda el móvil con el avance.
    entrada = None if es_minijuego else entrada_al_nodo_de_la_evidencia(evidencia, completado_ms, desfase_ms)
    return record_node_time(
        profile_id,
        level,
        _as_str(node.get("id")) if isinstance(node, dict) else "",
        time_spent_ms,
        completado_ms,
        extra=extra,
        abierto_evidencia_ms=entrada,
    )


def apply_synced_player_event(normalized_event, user, profile, active=None):
    """Apply offline player events that have gameplay side effects.

    node_completed is the key local-first progression event:
    - validates the submitted code against the current official node
    - validates required items against server SQLite event history
    - consumes the required item when configured
    - advances official server progress

    `active` dice si el Registro de partida está escribiendo ahora mismo. Quien
    sincroniza una tanda lo calcula UNA vez y lo pasa (antes se releía la
    configuración por cada muestra de posición). Sin él se calcula aquí, una vez
    por evento.
    """
    event = normalized_event if isinstance(normalized_event, dict) else {}
    if active is None:
        active = match_log_is_active()

    if event.get("type") != "node_completed":
        # Anti-trampas del CLIENTE durante un minijuego (salir de la app /
        # abrir el selector de apps: ver useAntiTrampas.ts). Llega por esta
        # misma cola -no un endpoint aparte- para que funcione también sin
        # cobertura: es exactamente el mismo camino offline-first que ya usa
        # cualquier otro evento del jugador.
        payload = event.get("payload") if isinstance(event.get("payload"), dict) else {}
        razon = _as_str(payload.get("anti_cheat_reason")).strip()
        profile_id_evento = _as_str(profile.get("id") or user).strip() or "PLAYER 1"
        if razon in ("left_app_during_minigame", "opened_app_switcher_during_minigame"):
            anti_cheat_check_client_reported_exit(
                profile_id_evento, razon, {**payload, "node_id": event.get("node_id") or payload.get("node_id")}
            )

        # Registro de partida: todo lo demás que llega por la cola offline
        # -nodo abierto, QR, mochila, minijuego, equipo- se anota tal cual,
        # con su tipo de evento como tipo de fila. node_completed tiene su
        # propio camino más abajo porque además avanza progreso de verdad.
        #
        # Con la hora ORIGINAL del móvil (`client_created_at`), cuánto tardó
        # en llegar y si se creó sin cobertura: al revisar la partida en casa
        # lo que importa es cuándo pasó, no cuándo se subió.
        # Apertura de un nodo: es el «inicio» del tiempo que el servidor observa
        # en ese nodo (ver runtime/tiempos_de_nodo.py). Con la hora en que PASÓ
        # (la del móvil, ya corregida con `client_sent_at_ms`); sin ella, ahora.
        # `inicia_reloj: false` (19/10): abrir la hoja de un juego con «Comenzar» no arranca nada, sólo se registra;
        # la apertura que cuenta llega aparte, al arrancar el reloj del móvil. Sin el campo (móviles viejos), como antes.
        if event.get("type") == "node_opened":
            # 11/11: cualquier apertura (también la de la hoja, que no arranca reloj) deja constancia de que entró.
            record_node_entered(
                profile_id_evento,
                _as_str(event.get("node_id")),
                _iso_a_ms(payload.get("local_created_at")) or _now_ms(),
            )
        if event.get("type") == "node_opened" and str(payload.get("inicia_reloj", "")).strip().lower() not in ("false", "0"):
            record_node_opened(
                profile_id_evento,
                _as_str(event.get("node_id")),
                _iso_a_ms(payload.get("local_created_at")) or _now_ms(),
            )

        contexto = match_log_offline_context(payload)
        if event.get("type") == "qr_scanned":
            # Vestuario: un QR aceptado puede cerrar una regla (ver runtime/desbloqueos.py).
            desbloqueos_tras_evento(profile_id_evento, _as_str(event.get("client_event_id")) or "qr")
        if event.get("type") == "position_track":
            # Los metros andados sin cobertura cuentan para las reglas de km,
            # con las mismas condiciones que el latido (GPS real, a paso de persona).
            _desbloqueos_glue.sumar_track(profile_id_evento, payload.get("samples"))
            # Todas las muestras del evento, en UNA transacción.
            _registrar_track_de_posiciones(profile_id_evento, payload, contexto, profile, active=active)
            # Las posiciones sólo se guardan si hay partida que auditar (misión
            # programada y en marcha). Fuera de esa ventana el evento consta,
            # pero sin coordenadas: no se acumulan sitios donde estuvo la gente
            # sin un motivo.
            if not active:
                event["payload"] = {**payload, "samples": []}
        else:
            match_log_record(
                event.get("type") or "player_event",
                profile_id_evento,
                payload={
                    **payload,
                    "node_id": event.get("node_id"),
                    "via": payload.get("via") or "offline_queue",
                    **contexto,
                },
                client_created_at=_as_str(payload.get("local_created_at")) or None,
                profile=profile,
                active=active,
            )
        return append_event(EVENT_LOG_DB, event)

    profile_id = _as_str(profile.get("id") or user).strip() or "PLAYER 1"
    stages = get_runtime_stages()
    current_level = get_player_progress_level(profile_id, get_player_progress_level(user, 0))

    # level_before dice en qué nodo estaba el jugador al completar. Se lee ya
    # aquí porque también sirve para decir de QUÉ nodo era un avance rechazado.
    raw_payload = event.get("payload") if isinstance(event.get("payload"), dict) else {}
    level_before = _entradas.entero_seguro(raw_payload.get("level_before"), None)

    if current_level >= len(stages):
        event["status"] = "ignored"
        event["error"] = "mission_already_complete"
        event["node_id"] = _nodo_del_evento(event, stages, level_before, current_level)
        _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
        return append_event(EVENT_LOG_DB, event)

    if current_level < 0:
        current_level = 0

    # La misión puede tener fecha de inicio (ver runtime/mission_schedule.py):
    # se puede descargar y prepararse con días de antelación, pero no
    # completar nodos hasta esa hora.
    #
    # A PROPOSITO no se guarda con append_event: si quedara escrito con este
    # client_event_id, el PRÓXIMO intento lo encontraría por
    # find_existing_player_client_event y lo cerraría como "duplicate" antes
    # de volver a pasar por aquí -el mismo camino que ya usa
    # already_advanced-, y el nodo no se completaría NUNCA aunque llegase la
    # hora. Sin guardar nada, cada reintento de la cola vuelve a mirar el
    # reloj desde cero.
    #
    # "failed", no "ignored": según syncPendingOfflineEvents en
    # missionPack.ts, "ignored" cierra el hueco local como si ya estuviera
    # resuelto y deja de reintentarse. "failed" con un motivo que no está en
    # RECHAZOS_DEFINITIVOS es justo lo que hace que el móvil lo vuelva a
    # mandar en el siguiente ciclo, solo.
    if mission_is_locked():
        event["status"] = "failed"
        event["error"] = "mission_not_started_yet"
        event["node_id"] = _nodo_del_evento(event, stages, level_before, current_level)
        return event

    # Idempotencia: el jugador encola node_completed cuando /api/advance falla
    # (timeout con mala cobertura). Si la petición sí llegó al servidor, al
    # sincronizar la cola se avanzaba OTRA VEZ y se saltaba un nodo entero
    # dándolo por completado sin haber estado allí.
    # level_before dice en qué nodo estaba el jugador al completar: si el
    # servidor ya está por delante, el evento es un duplicado.
    #
    # Entrega 1 de «progreso por id»: si el móvil declara el id del nodo y es
    # reconocible, MANDA el id sobre `level_before` (ver `_veredicto_por_id`).
    # Un nodo borrado se contesta con el MISMO `already_advanced`: es lo que el
    # móvil viejo trata como definitivo y sin aviso (un texto nuevo se reintentaría
    # para siempre).
    ids_de_la_mision = [_as_str(stage.get("id")) for stage in stages]
    veredicto = _veredicto_por_id(event, ids_de_la_mision, current_level, profile_id)
    if veredicto == "eco" or (veredicto is None and level_before is not None and level_before < current_level):
        event["status"] = "ignored"
        event["error"] = "already_advanced"
        # 13/11: el avance original pudo cortarse tras subir el nivel: se completan su premio y su hora de fin.
        indice_repetido = level_before if isinstance(level_before, int) else None
        if veredicto == "eco" and _as_str(event.get("node_id")) in ids_de_la_mision:
            indice_repetido = ids_de_la_mision.index(_as_str(event.get("node_id")))
        if event.get("type") == "node_completed":
            completar_avance_repetido(user, profile_id, indice_repetido)
        if veredicto != "eco":
            # (con el id reconocido ya consta; el de un nodo borrado se conserva tal cual)
            event["node_id"] = _nodo_del_evento(event, stages, level_before, current_level)
        event["payload"] = {
            **raw_payload,
            "server_level": current_level,
            "duplicate_of_level": level_before,
        }
        _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
        return append_event(EVENT_LOG_DB, event)

    # Un reinicio tiene que aguantar a la cola vieja del móvil.
    #
    # El candado de arriba es por NIVEL y protege contra avances repetidos: si el
    # servidor ya va por delante, el evento es un eco. Pero después de reiniciar a
    # alguien a 0, un evento de la partida ANTERIOR con `level_before: 0` encaja
    # perfectamente —el servidor está en 0, el evento dice que venía del 0— y le
    # vuelve a avanzar.
    #
    # Visto en producción el 2026-08-17: se reinicia a un jugador con el móvil
    # abierto y al rato el servidor está otra vez en 1 él solo. El móvil seguía
    # marcando 2/10 hasta borrarle localStorage y las tres bases de IndexedDB. En
    # día de ruta eso deja al organizador sin forma de arreglar nada.
    #
    # Lo que distingue una cosa de la otra ya viajaba y nadie lo miraba: el móvil
    # manda `payload.local_created_at` con la fecha en que encoló el avance, y
    # aquí está `reset_at`. Anterior al reinicio = partida borrada.
    #
    # Esa fecha es la del RELOJ DEL MÓVIL: quien sincroniza (ver
    # `sync_player_events`) la corrige con `client_sent_at_ms` antes de llegar
    # aquí si el móvil la manda, para que un reloj atrasado o adelantado no
    # descarte un avance legítimo ni deje resucitar uno viejo.
    reset_at = player_progress_reset_at(profile_id) or player_progress_reset_at(user)
    creado_ms = _iso_a_ms(raw_payload.get("local_created_at"))
    # Revisión 19/10: sin fecha y con un reinicio puesto no hay forma de saber de
    # qué partida es (el móvil SIEMPRE la manda, ver eventToSyncPayload en
    # missionPack.ts): lo seguro es no dejar que deshaga el reinicio. Sin
    # reinicio no hay nada que proteger y cuenta como «ahora» (más abajo).
    if reset_at and (not creado_ms or creado_ms < reset_at):
        event["status"] = "ignored"
        event["error"] = "stale_before_reset"
        event["node_id"] = _nodo_del_evento(event, stages, level_before, current_level)
        event["payload"] = {
            **raw_payload,
            "reset_at": reset_at,
            "event_created_ms": creado_ms,
        }
        _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
        return append_event(EVENT_LOG_DB, event)

    # Va por DELANTE del servidor: el móvil dice que completó el nodo N+k y el
    # servidor sigue en N. Aplicarlo era dar por bueno el nodo N (el código
    # 'OK' de un minijuego lo acepta cualquier nodo) sin que nadie lo jugara:
    # falta un avance anterior en la cola, que llegará en otra tanda. Igual que
    # /api/advance, se contesta "voy por detrás" y NO se guarda: guardado con su
    # client_event_id, el siguiente intento lo cerraría como duplicado y el nodo
    # no se completaría nunca. "failed" (no "ignored") para que el móvil lo
    # vuelva a mandar.
    if veredicto == "behind" or (veredicto is None and level_before is not None and level_before > current_level):
        event["node_id"] = _nodo_del_evento(event, stages, level_before, current_level)
        event["payload"] = {
            **raw_payload,
            "server_level": current_level,
        }
        # 19/10/2026 (revisión): si el nodo en el que está el jugador ya se le rechazó PARA SIEMPRE (código que no
        # cuadra, objeto que falta, lejos del nodo), el avance que falta no va a llegar nunca: este y los siguientes se
        # reenviaban cada ciclo sin fin y el jugador se quedaba clavado en el servidor y en la clasificación. Se cierran
        # como rechazo definitivo; el móvil deja de insistir, vuelve al nivel del servidor y repite ese nodo.
        if _hubo_rechazo_definitivo_en(profile_id or user, current_level, reset_at):
            event["status"] = "failed"
            event["error"] = "after_rejected_node"
            _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
            return append_event(EVENT_LOG_DB, event)
        event["status"] = "failed"
        event["error"] = "behind"
        return event

    current_node = stages[current_level]
    # The server is authoritative for progression. Never trust client supplied node_id
    # for node_completed events, even when the submitted code is valid.
    event["node_id"] = _as_str(current_node.get("id"))
    payload = event.get("payload") if isinstance(event.get("payload"), dict) else {}
    submitted_code = _event_payload_code(payload)

    # Un nodo completado sin conexión llega por aquí al recuperar la red. Si se
    # encoló desde la casilla de respaldo escrita a mano, sigue sin valer el
    # aviso interno de los minijuegos.
    if not stage_accepts_code(current_node, submitted_code, manual=_as_bool(payload.get("manual"))):
        event["status"] = "failed"
        event["error"] = "invalid_completion_code"
        _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
        return append_event(EVENT_LOG_DB, event)

    requirement_status = evaluate_stage_item_requirement(current_node, profile_id)
    if requirement_status.get("required") and not requirement_status.get("ok"):
        event["status"] = "failed"
        event["error"] = "missing_required_item"
        event["payload"] = {
            **payload,
            "requirement": requirement_status,
            "level_before": current_level,
        }
        _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
        return append_event(EVENT_LOG_DB, event)

    # Proximidad (ver runtime/proximidad.py): sin cobertura sólo cuentan las
    # muestras que trae el propio evento. Por defecto sólo anota; con «exigir
    # proximidad» encendido rechaza un avance con GPS real fiable y lejos.
    proximidad = comprobar_proximidad(profile_id, current_node, payload.get("evidence"), en_linea=False)
    if proximidad.get("bloquea"):
        event["status"] = "failed"
        event["error"] = _proximidad_motivo_rechazo()
        event["payload"] = {
            **payload,
            "level_before": current_level,
            "proximidad": {
                clave: proximidad.get(clave) for clave in ("distancia_minima_m", "tolerancia_m", "radio_m")
            },
        }
        _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
        return append_event(EVENT_LOG_DB, event)

    # 11/11: el aviso «OK» de un nodo que ni abrió ni pisó no vale (ver `aviso_sin_entrada`). Rechazo definitivo: el
    # móvil no lo reintenta, vuelve al nivel del servidor y repite el nodo.
    if aviso_sin_entrada(
        profile_id, current_node, submitted_code, _as_bool(payload.get("manual")), payload.get("evidence"), proximidad
    ):
        event["status"] = "failed"
        event["error"] = _motivos_de_rechazo.SIN_ENTRADA
        event["payload"] = {**payload, "level_before": current_level}
        _registrar_avance_rechazado(event, profile_id, profile, current_level, active=active)
        return append_event(EVENT_LOG_DB, event)

    if requirement_status.get("required") and requirement_status.get("consume"):
        append_inventory_item_used_event(user, profile_id, current_node, requirement_status)

    # Anti-trampas (ver backend/app/runtime/anti_cheat.py): sólo anota, nunca
    # bloquea la sincronización. Un evento que llegó por la cola offline es
    # justo el caso que más hace falta vigilar -nadie estaba mirando en
    # directo mientras pasaba- y el que más hay que perdonar -sin cobertura
    # el reloj del móvil y el GPS son los que hay-.
    sospechas_del_nodo = [
        anti_cheat_check_completion_time(profile_id, current_node, payload.get("time_spent_ms")),
        anti_cheat_check_future_timestamp(
            profile_id, _iso_a_ms(raw_payload.get("local_created_at")) or None, node_id=current_node.get("id")
        ),
    ]

    # Igual que level_before arriba: un evento de la cola offline puede llegar
    # con este campo corrupto (móvil viejo, IndexedDB a medias...). Ver
    # `tiempos_de_nodo.tiempo_de_nodo`: lo que no es un número cuenta 0.
    time_spent_ms = payload.get("time_spent_ms")

    # Sólo FLAG: ¿cabe el tiempo declarado entre el avance anterior y éste?
    # `instante_ms` es la hora en que PASÓ; sin ella (o con una hora en el
    # futuro) no se compara nada.
    instante_ms = creado_ms if creado_ms and creado_ms <= _now_ms() + 5 * 60 * 1000 else None
    sospechas_del_nodo.append(_comprobar_tiempo_declarado(profile_id, current_node, time_spent_ms, instante_ms))
    # Revisión 19/10: para el TIEMPO DEL NODO, sin fecha (sólo llega aquí si no
    # hay reinicio, ver arriba) se completa AHORA; antes quedaba «sin_hora» sin
    # observado, y un móvil que no mandaba fecha se libraba de lo que el
    # servidor vio. La comparación de arriba sigue sin hacerse: la hora de
    # subida no es la de cuando pasó y movería el ancla de avances.
    creado_ms = creado_ms or _now_ms()

    # El cronómetro y las penalizaciones, igual que en /api/advance.
    #
    # Aquí sólo se guardaba el tiempo del nodo: lo completado sin cobertura no
    # arrancaba el reloj de la travesía, perdía la penalización (código de
    # respaldo, fallos en el reto) y, si era el último nodo, no paraba nunca
    # el cronómetro del jugador. Justo lo que pasa cuando alguien acaba la ruta
    # en un tramo sin cobertura.
    # El mínimo lo pone el servidor, no el móvil: código a mano (2 min) y modo
    # alternativo de un juego de sensores (1 min). Ver `penalizacion_minima`.
    evidencia = payload.get("evidence")
    # 25/10 (auditoría): el respaldo paga aunque el móvil lo mande con `manual: false`.
    manual_evento = _as_bool(payload.get("manual")) or _mision.es_codigo_de_respaldo(current_node, submitted_code)
    penalizacion_ms = penalizacion_minima(
        _clamp_penalty_ms(payload.get("penalty_ms")),
        manual=manual_evento,
        evidencia=evidencia,
        node_id=current_node.get("id") if isinstance(current_node, dict) else None,
    )
    # 14/11: un punto de control sin GPS paga lo mismo que el código de respaldo (ver la función).
    penalizacion_ms = penalizacion_checkpoint_sin_gps(penalizacion_ms, current_node, proximidad)

    # La evidencia se revisa sólo para ANOTAR: pase lo que pase aquí, el
    # jugador avanza (motor antitrampas: flag, no bloqueo).
    hallazgos = anti_cheat_review_evidence(
        profile_id,
        current_node,
        evidencia,
        penalty_ms=penalizacion_ms if "penalty_ms" in payload else None,
        manual=manual_evento,
    )

    # El tiempo del nodo lo decide el servidor (ver runtime/tiempos_de_nodo.py):
    # max(declarado, observado entre la apertura y este avance), con la hora en
    # que pasó según el móvil -ya corregida- y nunca en el futuro.
    # 25/10: inicio, tiempo del nodo y penalización en una sola escritura de los relojes.
    with relojes_en_una_escritura(profile_id):
        mark_player_started(profile_id)
        anotar_tiempo_de_nodo(
            profile_id,
            current_level,
            current_node,
            time_spent_ms,
            creado_ms,
            penalty_ms=penalizacion_ms,
            manual=manual_evento,
            origen="offline",
            sospechas=[s for s in sospechas_del_nodo if s]
            + list(hallazgos or [])
            + ([proximidad["hallazgo"]] if proximidad.get("hallazgo") else []),
            proximidad=proximidad,
            evidencia=evidencia,
            # la hora de entrada va en el reloj del móvil: la misma corrección que ya se aplicó a `local_created_at`
            desfase_ms=_entradas.entero_seguro(payload.get("clock_offset_ms"), 0),
        )
        # Después del registro del nodo y una vez por nodo (auditoría 23/10): si una
        # escritura de después falla, la cola reintenta y no se cobra dos veces.
        add_node_penalty(profile_id, current_level, event["node_id"], penalizacion_ms)

    set_player_progress_level(profile_id, current_level + 1, ts_ms=creado_ms)

    if current_level + 1 >= len(stages):
        mark_player_finished(profile_id, min(creado_ms, _now_ms()) if creado_ms else None)

    # El premio del minijuego, si lo tiene: igual que en /api/advance.
    premio = grant_stage_reward(user, profile_id, current_node)

    # Vestuario (ver runtime/desbloqueos.py): lo que este avance haya ganado.
    # Idempotente: reprocesar la cola no concede dos veces.
    nuevos_desbloqueos = desbloqueos_tras_evento(profile_id, _as_str(event.get("client_event_id")) or f"sync:{current_level}")

    event["status"] = "synced"
    event["payload"] = {
        **payload,
        "requirement": requirement_status,
        "level_before": current_level,
        "level_after": current_level + 1,
        "server_applied": True,
        **({"reward_item_id": premio.get("item_id")} if premio else {}),
        **({"desbloqueos": nuevos_desbloqueos} if nuevos_desbloqueos else {}),
    }

    match_log_record(
        "advance",
        profile_id,
        payload=payload_de_avance_para_el_registro(
            current_node,
            current_level,
            time_spent_ms=time_spent_ms,
            penalty_ms=penalizacion_ms,
            manual=_as_bool(payload.get("manual")),
            evidencia=evidencia,
            hallazgos=list(hallazgos or []) + sospecha_de_proximidad(proximidad),
            via=raw_payload.get("via") or "offline_queue",
            contexto=match_log_offline_context(raw_payload),
            proximidad=proximidad,
        ),
        client_created_at=_as_str(payload.get("local_created_at")) or None,
        profile=profile,
        active=active,
    )

    return append_event(EVENT_LOG_DB, event)


def payload_de_avance_para_el_registro(
    node, level_before, *, time_spent_ms, penalty_ms, manual, evidencia, hallazgos, via, contexto, proximidad=None
):
    """La fila «avance» del Registro de partida, igual venga del móvil con red
    (/api/advance) o de la cola: nodo, tipo, juego, evidencia resumida y las
    sospechas que salieron de revisarla."""
    from backend.app.runtime import evidencia as _evidencia

    config = _mision._config_del_nodo(node) if isinstance(node, dict) else {}
    payload = {
        "node_id": node.get("id") if isinstance(node, dict) else None,
        "node_index": level_before,
        "kind": _mision.kind_del_nodo(node) if isinstance(node, dict) else None,
        "game_id": _as_str(config.get("game_id")) or None,
        "level_before": level_before,
        "level_after": level_before + 1,
        "time_spent_ms": time_spent_ms,
        "penalty_ms": penalty_ms,
        "manual": manual,
        "via": via,
        **_evidencia.resumen_de_evidencia(node, evidencia),
        **(contexto or {}),
    }
    from backend.app.runtime import proximidad as _proximidad

    payload.update(_proximidad.resumen_para_el_registro(proximidad))
    if hallazgos:
        payload["sospechas"] = [hallazgo["reason"] for hallazgo in hallazgos]
    return payload


# Rechazos que no se arreglan reenviando: el mismo evento volvería a fallar igual.
RECHAZOS_DEFINITIVOS_DE_AVANCE = {
    "invalid_completion_code",
    "missing_required_item",
    "too_far_from_node",
    "invalid_completion_code:not_opened",  # motivos_de_rechazo.SIN_ENTRADA
}


def _anotar_rechazo_definitivo(jugador, nivel):
    if not jugador:
        return
    ahora = int(time.time() * 1000)

    def poner(datos):
        datos = datos if isinstance(datos, dict) else {}
        datos[str(jugador)] = {"level": int(nivel), "at": ahora}
        return datos

    update_json(RECHAZOS_DE_AVANCE_DB, {}, poner)


def _hubo_rechazo_definitivo_en(jugador, nivel, reset_at=None):
    """¿Se le rechazó para siempre a este jugador el nodo del nivel `nivel` (y después del último reinicio)?"""
    datos = load_json(RECHAZOS_DE_AVANCE_DB, {})
    marca = datos.get(str(jugador)) if isinstance(datos, dict) else None
    if not isinstance(marca, dict) or marca.get("level") != nivel:
        return False
    return not (reset_at and int(marca.get("at") or 0) < reset_at)


def _registrar_avance_rechazado(event, profile_id, profile, current_level, active=None):
    """Un node_completed que el servidor NO aplicó, en el Registro de partida.

    Sin esto una cola que llegaba con nodos rechazados -un código que ya no
    cuadraba, un eco de otro dispositivo- no dejaba rastro: al revisar la
    partida el jugador aparecía con nodos «que no constan».
    """
    payload = event.get("payload") if isinstance(event.get("payload"), dict) else {}
    if event.get("error") in RECHAZOS_DEFINITIVOS_DE_AVANCE:
        _anotar_rechazo_definitivo(profile_id or event.get("user"), current_level)
    match_log_record(
        "advance_rejected",
        profile_id,
        payload={
            "node_id": event.get("node_id") or payload.get("node_id"),
            "server_level": current_level,
            "level_before": payload.get("level_before"),
            "error": event.get("error"),
            "status": event.get("status"),
            "via": payload.get("via") or "offline_queue",
            **match_log_offline_context(payload),
        },
        client_created_at=_as_str(payload.get("local_created_at")) or None,
        profile=profile,
        active=active,
    )


def _registrar_track_de_posiciones(profile_id, payload, contexto, profile, active=None):
    """Las posiciones que el móvil fue guardando SIN cobertura (el latido no
    llegaba): cada una entra en el Registro de partida con su hora original.

    Todas las muestras del evento van en UNA transacción (`match_log_record_many`):
    antes cada muestra abría su conexión y hacía su commit, y un lote de 50
    eventos dejaba el servidor bloqueado ≈ 80 s (caza de fallos S2).
    """
    muestras = payload.get("samples") if isinstance(payload.get("samples"), list) else []
    nombre_visible = match_log_display_name(profile_id, profile)
    entradas = []
    for muestra in muestras[:60]:
        if not isinstance(muestra, dict):
            continue
        try:
            iso = datetime.fromtimestamp(float(muestra.get("t")) / 1000.0, tz=timezone.utc).isoformat()
        except (TypeError, ValueError, OverflowError, OSError):
            iso = None
        entradas.append(
            {
                "event_type": "position_sample",
                "user": profile_id,
                "display_name": nombre_visible,
                "payload": {
                    "lat": muestra.get("lat"),
                    "lon": muestra.get("lon"),
                    "accuracy": muestra.get("acc"),
                    "source": muestra.get("src") or "real",
                    "via": "offline_track",
                    **contexto,
                },
                "client_created_at": iso,
            }
        )
    return match_log_record_many(entradas, active=active)


def _admin_react_stage_summary(stage, index, raw_stage=None):
    return _admin_overview.admin_stage_summary(stage, index, raw_stage)


def _admin_react_profile_summary(profile, gamestate, positions, inventory_state=None):
    return _admin_overview.admin_profile_summary(profile, gamestate, positions, inventory_state)


# Las cuatro rutas de administracion que vivian aqui (react-overview,
# mission-status, stages y save-config) estaban escritas TAMBIEN en
# backend/app/routers/admin.py, que es el que responde: los routers se
# incluyen en la primera linea de este fichero, asi que estas copias no se
# ejecutaban nunca. Editarlas no cambiaba nada. Ver tests/test_rutas_duplicadas.py.

# La mochila -que objetos lleva un jugador y si le sirven para abrir un nodo-
# vive ahora en backend/app/runtime/mochila.py. Aqui se quedan las dos funciones
# que necesitan saber DONDE estan guardados los eventos y el inventario.
from backend.app.runtime import mochila as _mochila  # noqa: E402

_event_payload = _mochila.payload_del_evento
_event_inventory_item_id = _mochila.item_del_evento
_event_inventory_quantity = _mochila.cantidad_del_evento


def count_player_inventory_item(user, item_id):
    """Cuantas unidades de un objeto tiene alguien.

    La mochila no se guarda como una lista: se reconstruye sumando los eventos
    y contrastandolos con la copia que sube el movil. Los eventos cubren lo que
    se recoge en un nodo; la copia cubre lo que se forja en la mesa de trabajo,
    que pasa entero en el telefono y no deja evento. Ver runtime/mochila.py.
    """
    user_key = _as_str(user).strip()
    if not user_key:
        return 0

    eventos, copia = _eventos_y_copia_de_mochila(user)
    return _mochila.contar_objeto(eventos, copia, user_key, item_id)


def _eventos_y_copia_de_mochila(user):
    """El registro de eventos de mochila de alguien y la copia que subió su móvil."""
    user_key = _as_str(user).strip()
    # Sin los rastros de posiciones ni los avisos de sincronización: no traen
    # objetos, y con un tramo largo sin cobertura eran miles de filas grandes
    # que había que decodificar en cada avance.
    eventos = list_events(
        EVENT_LOG_DB,
        user=user_key,
        limit=10000,
        exclude_types=("position_track", "offline_sync_received"),
    ) if user_key else []

    try:
        inventario = load_inventory_state()
        copia = inventario.get(user_key)
        if not isinstance(copia, dict):
            copia = inventario.get(_as_str(user))
    except Exception:
        copia = {}

    return eventos, (copia if isinstance(copia, dict) else {})


def inventory_snapshot_for_player(user):
    """La mochila que viaja al móvil en /api/game: copia + lo que dicen los eventos.

    Con la caché del navegador borrada (o al cambiar de móvil) la copia local
    está vacía; lo recogido que el servidor conoce por sus eventos vuelve así.
    Ver `mochila.mochila_para_el_movil`.
    """
    eventos, copia = _eventos_y_copia_de_mochila(user)
    base = copia if copia else {"items": []}
    try:
        return _mochila.mochila_para_el_movil(base, eventos)
    except Exception:
        return base


def grant_stage_reward(user, profile_id, current_node):
    """Entrega el premio del minijuego al aceptar su avance. Una vez por jugador.

    Lo llaman /api/advance y la sincronización de la cola: los dos caminos por
    los que un nodo queda superado en el servidor. Si el premio ya está anotado
    (`grant_id` = `reward:<nodo>`, también lo manda el móvil por su cola) no se
    vuelve a anotar, y aunque llegase dos veces la mochila lo cuenta una sola.
    Devuelve el premio entregado (o el ya entregado), o None si el nodo no da nada.
    """
    premio = current_node.get("reward") if isinstance(current_node, dict) else None
    if not isinstance(premio, dict) or not _as_str(premio.get("item_id")).strip():
        return None

    node_id = _as_str(current_node.get("id")).strip()
    grant_id = reward_grant_id(node_id)
    eventos, copia = _eventos_y_copia_de_mochila(profile_id)
    if _mochila.ya_entregado(eventos, grant_id, _mochila.marca_de_inventario(copia)):
        return {**premio, "grant_id": grant_id, "duplicate": True}

    append_event(
        EVENT_LOG_DB,
        {
            "type": "inventory_item_collected",
            "status": "synced",
            "source": "backend_reward",
            "user": profile_id,
            "team_id": profile_id,
            "node_id": node_id,
            "payload": {
                "inventory_item_id": premio.get("item_id"),
                "inventory_label": premio.get("label"),
                "inventory_action": "collected",
                "inventory_quantity": _positive_int(premio.get("quantity"), 1),
                "grant_id": grant_id,
                "requested_by": _as_str(user).strip(),
            },
        },
    )
    return {**premio, "grant_id": grant_id}


#: Mínimo que cuesta un nodo superado con el código de respaldo tecleado a mano (el del nodo, que es lo que tardan
#: los demás en él con un mínimo de 1 min, lo da `penalizacion_de_respaldo_ms`).
PENALIZACION_CODIGO_A_MANO_MS = 60_000
#: Mínimo que cuesta un minijuego jugado en su modo alternativo (sin sensor).
PENALIZACION_MODO_ALTERNATIVO_MS = 60_000
#: 26/10 (antitrampas V2): lo que cuesta cada salida de la app durante un reto (el móvil ya la suma; el servidor la exige).
PENALIZACION_POR_SALIDA_MS = 30_000
#: Tope de salidas que se cobran de golpe (un móvil que reporta 500 no se lleva 4 h de penalización).
SALIDAS_COBRABLES_MAX = 20


#: 15/11 (M3): los precios del código de respaldo, FIJADOS por nodo. Antes eran la mediana viva de los demás con caché
#: de 60 s: el mismo acto costaba 60 s a uno y 100 s a otro según cuándo pulsara. Ahora, en cuanto un nodo tiene datos
#: suficientes (`PENALIZACION_RESPALDO_MUESTRAS` jugadores) se calcula UNA vez y se guarda aquí; no se recalcula más
#: (hasta que cambie la fecha de salida de la misión, que empieza otra partida). Antes de tener datos vale el mínimo.
PRECIOS_RESPALDO_DB = os.path.join(DATA_DIR, "precios_respaldo.json")
#: Caché de 60 s sólo del COSTE de recorrer los relojes en busca de nodos aún sin precio fijado; los fijados no cambian.
_RESPALDO_CACHE = {"hasta": 0.0, "valores": {}}


def _salida_de_la_mision_ms():
    salida = _mission_schedule.parse_launch_at(load_config().get("mission_launch_at"))
    return int(salida.timestamp() * 1000) if salida else 0


def olvidar_precios_de_respaldo():
    """Borra los precios fijados (nueva partida, o pruebas): se volverán a calcular con los datos que haya."""
    _RESPALDO_CACHE["hasta"] = 0.0
    _RESPALDO_CACHE["valores"] = {}
    try:
        save_json(PRECIOS_RESPALDO_DB, {})
    except Exception as error:  # noqa: BLE001
        print(f"[WARN] precios de respaldo: no se pudieron borrar: {error}", flush=True)


def penalizaciones_de_respaldo():
    """{id de nodo: ms} que cuesta el código de respaldo en cada nodo (mediana de los demás, 1-3 min), FIJADO por nodo."""
    import time as _t

    ahora = _t.monotonic()
    if ahora < _RESPALDO_CACHE["hasta"]:
        return _RESPALDO_CACHE["valores"]
    muestras = {}
    try:
        timers = load_player_timers()
    except Exception:  # noqa: BLE001 - sin relojes legibles vale el mínimo
        timers = {}
    for entrada in (timers or {}).values():
        nodos = entrada.get("nodos") if isinstance(entrada, dict) else None
        if not isinstance(nodos, dict):
            continue
        for dato in nodos.values():
            if not isinstance(dato, dict) or dato.get("manual") or dato.get("prueba"):
                continue
            nid = _as_str(dato.get("node_id")).strip()
            if nid:
                muestras.setdefault(nid, []).append(dato.get("applied_ms"))

    salida = _salida_de_la_mision_ms()
    fijados = {}

    def _fijar(guardado):
        guardado = guardado if isinstance(guardado, dict) else {}
        previos = guardado.get("precios") if guardado.get("salida") == salida and isinstance(guardado.get("precios"), dict) else {}
        precios = {k: int(v) for k, v in previos.items() if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0}
        for nid, m in muestras.items():
            validas = [x for x in m if isinstance(x, (int, float)) and not isinstance(x, bool) and x > 0]
            if nid not in precios and len(validas) >= _tiempos_de_nodo.PENALIZACION_RESPALDO_MUESTRAS:
                precios[nid] = _tiempos_de_nodo.penalizacion_de_respaldo(validas)
        fijados.update(precios)
        return {"salida": salida, "precios": precios}

    try:
        update_json(PRECIOS_RESPALDO_DB, {}, _fijar)
    except Exception as error:  # noqa: BLE001 - sin poder guardar, vale lo que había en memoria (nunca recalcular distinto)
        print(f"[WARN] precios de respaldo: no se pudieron guardar: {error}", flush=True)
        fijados = dict(_RESPALDO_CACHE["valores"])
    _RESPALDO_CACHE["valores"] = fijados
    _RESPALDO_CACHE["hasta"] = ahora + 60.0
    return fijados


def penalizacion_de_respaldo_ms(node_id):
    """Lo que cuesta teclear el código de respaldo en ESE nodo."""
    return int(penalizaciones_de_respaldo().get(_as_str(node_id).strip(), PENALIZACION_CODIGO_A_MANO_MS))


def penalizacion_minima(penalty_ms, manual=False, evidencia=None, node_id=None):
    """La penalización que se aplica de verdad: la del móvil, nunca por debajo del mínimo.

    El móvil decidía cuánto costaba escribir el código de respaldo: bastaba con
    mandar `penalty_ms: 0` y `manual: true` para saltarse un nodo gratis. Ahora
    el servidor impone el mínimo (1 min el código a mano, 1 min el modo táctil
    de un juego de sensores marcado en la evidencia). Si el móvil pide más, se
    respeta lo que pide.
    """
    try:
        base = max(0, min(3_600_000, int(penalty_ms or 0)))
    except (TypeError, ValueError, OverflowError):
        base = 0
    if manual:
        base = max(base, penalizacion_de_respaldo_ms(node_id) if node_id is not None else PENALIZACION_CODIGO_A_MANO_MS)
    if isinstance(evidencia, dict) and _as_bool(evidencia.get("modo_alternativo")):
        minimo_alternativo = PENALIZACION_MODO_ALTERNATIVO_MS
        # 15/11: en Faros y Pulso (los botones ya son más lentos que girar) el móvil cobra +25 s; en el resto, 60 s.
        # Solo esos dos juegos pueden bajar de 60 s, y nunca por debajo de 25 s: así no se puede declarar 25 s en
        # Laberinto o Dinamo para denegar el permiso con ventaja.
        if _as_str(evidencia.get("game")).strip() in ("rumbo_doble", "pulso_hierro"):
            try:
                declarado = int(evidencia.get("penalizacion_modo_alternativo_ms") or 0)
            except (TypeError, ValueError, OverflowError):
                declarado = 0
            if 25_000 <= declarado < PENALIZACION_MODO_ALTERNATIVO_MS:
                minimo_alternativo = declarado
        base = max(base, minimo_alternativo)
    # Salidas de la app en este nodo (el móvil las anota en la evidencia): al menos 30 s cada una. `max` y no suma: el
    # móvil ya incluye esos 30 s en su penalización, así que nunca se cobran dos veces; esto sólo tapa a un móvil que
    # las declara y no las suma.
    if isinstance(evidencia, dict):
        try:
            salidas = int(evidencia.get("salidas_app") or 0)
        except (TypeError, ValueError, OverflowError):
            salidas = 0
        if salidas > 0:
            base = max(base, PENALIZACION_POR_SALIDA_MS * min(salidas, SALIDAS_COBRABLES_MAX))
    return base


#: 15/11 (M2): los nodos que no cuestan tiempo de juego por sí mismos y por eso pagan el respaldo sin GPS. El minijuego
#: no: su reto ya se mide con el reloj, con GPS o sin él.
KINDS_QUE_PAGAN_SIN_GPS = ("checkpoint", "qr", "coleccionable", "mapa_mudo")


def penalizacion_checkpoint_sin_gps(penalty_ms, node, proximidad):
    """14/11 (decisión del organizador), 15/11 extendida a todos los tipos sin reto: llegar a un nodo SIN GPS cobra lo mismo que
    el código de respaldo de ese nodo.

    Con el GPS denegado o roto, «He llegado» se habilitaba en cualquier sitio y gratis, y el servidor dejaba pasar el
    veredicto `sin_gps` sin más: saltarse un punto de control costaba 0 s y el código de respaldo, 1-3 min. Hasta el
    14/11 sólo pagaba el punto de control: QR, coleccionable y mapa mudo seguían a 0 s, o sea, negar el GPS regalaba la
    ventaja (M2). Ahora pagan todos los de `KINDS_QUE_PAGAN_SIN_GPS`: el servidor impone el precio de ESE nodo
    (`penalizacion_de_respaldo_ms`), venga o no la marca `modo_alternativo` de la evidencia, así que mandar `penalty_ms:
    0` no lo esquiva. `max` y no suma: el móvil ya lo manda. No se RECHAZA: un móvil con la app vieja, o con el GPS roto
    de verdad, se quedaría atascado en el monte. Modo prueba (veredicto `modo_prueba`) y nodos sin proximidad
    (`no_aplica`) no pagan.
    """
    from backend.app.runtime import proximidad as _prox

    if not COBRAR_CHECKPOINT_SIN_GPS or not isinstance(node, dict) or not isinstance(proximidad, dict):
        return penalty_ms
    if proximidad.get("veredicto") != _prox.SIN_GPS or _mision.kind_del_nodo(node) not in KINDS_QUE_PAGAN_SIN_GPS:
        return penalty_ms
    return max(int(penalty_ms or 0), penalizacion_de_respaldo_ms(node.get("id")))


def evaluate_stage_item_requirement(raw_stage, user):
    """Puede abrirse este nodo con lo que lleva encima."""
    requisito = read_stage_item_requirement(raw_stage)
    tiene = (
        count_player_inventory_item(user, str(requisito.get("item_id") or "").strip())
        if requisito
        else 0
    )
    estado = _mochila.evaluar_requisito(raw_stage, tiene)
    # Auditoría 23/10: si este nodo YA gastó el objeto (un avance que falló
    # después de gastarlo y el móvil reintenta), el requisito está pagado: ni
    # `missing_required_item` ni un segundo gasto.
    if estado.get("required") and estado.get("consume") and not estado.get("ok"):
        node_id = _as_str(raw_stage.get("id")).strip() if isinstance(raw_stage, dict) else ""
        eventos, copia = _eventos_y_copia_de_mochila(user)
        if node_id and _mochila.ya_gastado(eventos, use_grant_id(node_id), _mochila.marca_de_inventario(copia)):
            estado = {**estado, "ok": True, "already_consumed": True}
    return estado


def append_inventory_item_used_event(user, profile_id, current_node, requirement_status):
    if requirement_status.get("already_consumed"):
        return None  # ya se gastó en el intento anterior de este mismo nodo
    node_id = _as_str(current_node.get("id")).strip()
    quantity = _positive_int(requirement_status.get("required_quantity"), 1)

    return append_event(
        EVENT_LOG_DB,
        {
            "type": "inventory_item_used",
            "status": "synced",
            "source": "backend_requirement",
            "user": profile_id,
            "team_id": profile_id,
            "node_id": node_id,
            "payload": {
                "inventory_item_id": requirement_status.get("item_id"),
                "inventory_label": requirement_status.get("label"),
                "inventory_action": "used_by_backend",
                "inventory_quantity": quantity,
                # Una vez por nodo: la mochila cuenta este gasto una sola vez.
                "grant_id": use_grant_id(node_id),
                "requested_by": _as_str(user).strip(),
            },
        },
    )


# El banco de pruebas del panel: jugadores simulados recorriendo la misión
# real. Ver backend/app/runtime/simulation_bench.py.
from backend.app.runtime import simulation_bench as _simulation_bench  # noqa: E402


# Banco de pruebas del panel: ver backend/app/runtime/simulacion_glue.py.
from backend.app.runtime.simulacion_glue import (  # noqa: E402,F401
    run_simulation_bench,
    run_long_session_pause_bench,
    registrar_jugadores_de_simulacion,
    quitar_jugadores_de_simulacion,
    mint_simulation_player_tokens,
    simulation_bench_jugadores_reales_en_marcha,
    limpiar_rastro_de_simulacion,
)




def migrar_superados_al_arrancar():
    """Rellena `superados` desde los niveles si la marca no está (ver
    runtime/superados_migracion.py). Un fallo NO impide arrancar: se registra y el
    servidor sigue en modo antiguo (sólo el nivel), que es lo que hacía antes."""
    if resolve_game_state_backend() != "sqlite":
        return None
    try:
        db = resolve_game_state_db_path(GAME_DB)
        ids = [_as_str(stage.get("id")) for stage in get_runtime_stages()]
        # Copia previa antes de tocar nada; si no se puede hacer, no se migra.
        from backend.app.storage.sqlite_store import init_sqlite_schema, superados_activos, connect_sqlite

        init_sqlite_schema(db)
        conn = connect_sqlite(db)
        try:
            hecha = superados_activos(conn)
        finally:
            conn.close()
        if hecha:
            return {"estado": "ya_hecha"}
        copias = _superados_migracion.hacer_copias(db, DATA_DIR)
        timers = load_json(TIMERS_DB, {})
        resultado = _superados_migracion.migrar(db, ids, timers if isinstance(timers, dict) else {})
        print(f"[INFO] superados migrada ({copias}): {resultado}", flush=True)
        return resultado
    except Exception as error:  # noqa: BLE001 - arrancar siempre; modo antiguo
        print(f"[WARN] superados NO migrada, sigo en modo antiguo: {error}", flush=True)
        return None


def _bases_a_comprobar():
    """{nombre: ruta} de las bases SQLite de la partida (las que existen en disco se comprueban; las demás, no)."""
    from backend.app.storage import event_store

    bases = {"partida": resolve_game_state_db_path(GAME_DB), "registro": MATCH_LOG_DB, "analisis": REGISTRO_ANALISIS_DB}
    try:
        bases["eventos"] = event_store.resolve_event_db_path(EVENT_LOG_DB)
    except Exception:  # noqa: BLE001
        pass
    return {nombre: ruta for nombre, ruta in bases.items() if ruta}


@app.on_event("startup")
def _comprobar_integridad_al_arrancar():
    """Antes de tocar nada: la hora, y `quick_check` de las bases (sin tumbar el arranque; ver runtime/integridad.py)."""
    try:
        from backend.app.storage.runtime_store import importar_documento_si_falta

        if importar_documento_si_falta(resolve_config_db_path(), "config"):
            print("[WARN] la configuración no estaba en SQLite: importada de config.json (que no se ha tocado)", flush=True)
    except Exception as error:  # noqa: BLE001 - arrancar siempre
        print(f"[WARN] importar config.json: {error}", flush=True)
    _integridad.iniciar_reloj(DATA_DIR)
    try:
        if not _integridad.esperar_hora_sana():
            print("[WARN] la hora del servidor no es creíble (¿sin RTC ni red?): arranco igualmente; no se borrará nada por fecha", flush=True)
    except Exception as error:  # noqa: BLE001
        print(f"[WARN] comprobación de la hora: {error}", flush=True)
    try:
        _integridad.comprobar_bases(_bases_a_comprobar())
    except Exception as error:  # noqa: BLE001
        print(f"[WARN] comprobación de las bases: {error}", flush=True)

    def vigilante():
        while True:
            try:
                _integridad.apuntar_instante()
                _integridad.latido_de_hilo("reloj", 60)
            except Exception as error:  # noqa: BLE001
                _integridad.latido_de_hilo("reloj", 60, error=error)
            time.sleep(60)

    threading.Thread(target=vigilante, daemon=True, name="reloj-vigilante").start()


@app.on_event("startup")
def _arrancar_superados():
    migrar_superados_al_arrancar()


def reparar_y_comprobar_al_arrancar():
    """Tras la migración: termina un reindexado a medias, comprueba la coherencia y barre fotos sin fichero."""
    resultado = {}
    try:
        resultado["reindex"] = reparar_reindex_pendiente()
    except Exception as error:  # noqa: BLE001 - arrancar siempre
        print(f"[WARN] reindexado pendiente NO reparado: {error}", flush=True)
    try:
        if resolve_game_state_backend() == "sqlite":
            perfiles = [_as_str(p.get("id")) for p in get_player_profiles() if isinstance(p, dict)]
            resultado["coherencia"] = _integridad.comprobar_coherencia(
                resolve_game_state_db_path(GAME_DB), [_as_str(s.get("id")) for s in get_runtime_stages()], perfiles
            )
            if resultado["coherencia"]["corregidos"] or resultado["coherencia"]["avisos"]:
                print(f"[WARN] coherencia de la partida: {resultado['coherencia']}", flush=True)
    except Exception as error:  # noqa: BLE001
        print(f"[WARN] coherencia NO comprobada: {error}", flush=True)
    try:
        from backend.app.routers import field_proofs

        resultado["fotos"] = field_proofs.barrer_fotos_perdidas()
    except Exception as error:  # noqa: BLE001
        print(f"[WARN] barrido de fotos NO hecho: {error}", flush=True)
    return resultado


@app.on_event("startup")
def _reparar_al_arrancar():
    reparar_y_comprobar_al_arrancar()


# Fase 3 (auditoría 15/10): caducidad de las fotos de las pruebas, una vez por hora mientras corre el servidor.
# En arranque y no al importar: los tests (TestClient sin `with`) no la lanzan.
@app.on_event("startup")
def _arrancar_caducidad_de_pruebas():
    def bucle():
        while True:
            try:
                caducar_con_guarda(load_config())
                _integridad.latido_de_hilo("caducidad", 3600)
            except Exception as error:  # noqa: BLE001 - que un fallo no pare el bucle
                _integridad.latido_de_hilo("caducidad", 3600, error=error)
                print(f"[WARN] caducidad de pruebas: {error}", flush=True)
            time.sleep(3600)

    threading.Thread(target=bucle, daemon=True, name="caducar-pruebas").start()


def caducar_con_guarda(cfg, ahora=None):
    """Caduca fotos de campo y rastros GPS, SALVO que el reloj del servidor no sea de fiar.

    13/11 (auditoría de integridad): la caducidad borra con la hora del servidor, y un servidor sin RTC arranca con la hora
    que tenga hasta que NTP la corrige: con el reloj adelantado se borraban fotos y rastros que no tocaban, sin
    vuelta atrás. No se borra nada en los primeros 10 minutos tras arrancar, ni con una hora imposible o más atrasada
    que el último instante visto, ni si `ahora` queda antes que la foto más reciente. Devuelve qué hizo.
    """
    from backend.app.routers import field_proofs
    from backend.app.runtime import caducidad_de_rastros

    puede, motivo = _integridad.puede_borrar_por_fecha(field_proofs.ultima_creacion(), ahora)
    if not puede:
        return {"saltada": motivo}
    dias = dias_de_retencion(cfg)
    hecho = {}
    borradas = field_proofs.caducar_pruebas(dias, ahora)
    hecho["pruebas"] = borradas
    if borradas:
        print(f"[INFO] pruebas caducadas y borradas: {borradas}", flush=True)
    # 13/11: los rastros GPS caducan con el mismo plazo, pero SÓLO si el organizador lo encendió (SAGA_CADUCAR_RASTROS o
    # el ajuste del panel con BORRAR): un borrado automático nuevo que alcanza datos ya guardados.
    if caducidad_de_rastros.activa(cfg):
        quitados = caducidad_de_rastros.caducar(dias, ahora)
        hecho["rastros"] = quitados
        if quitados["total"]:
            print(f"[INFO] rastros GPS caducados: {quitados}", flush=True)
    return hecho


# Las conexiones de SQLite se reutilizan, una por hilo (ver sqlite_store.sqlite_connection): al apagar se cierran
# todas, y la última de cada fichero hace el checkpoint del WAL y deja la base en un solo fichero.
@app.on_event("shutdown")
def _cerrar_conexiones_sqlite():
    from backend.app.storage.sqlite_store import cerrar_conexiones

    cerrar_conexiones()
