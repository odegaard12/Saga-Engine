import base64
import copy
import hashlib
import json
import logging
import math
import os
import re
import threading
import time
from urllib.parse import quote, unquote
from fastapi import APIRouter, Request, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from backend.app.runtime import caducidad_de_rastros as _caducidad_rastros
from backend.app.runtime import cambios_del_jugador as _cambios_del_jugador
from backend.app.runtime import descargas as _descargas
from backend.app.runtime import listos as _listos
from backend.app.runtime import entradas as _entradas
from backend.app.runtime import equipos as _equipos
from backend.app.runtime import mission_schedule as _mission_schedule
from backend.app.runtime import nodos_cercanos as _nodos_cercanos
from backend.app.runtime import operaciones_admin as _operaciones
from backend.app.runtime import purga_datos as _purga
from backend.app.runtime import revisiones as _revisiones
from backend.app.runtime import teselas as _teselas
from backend.app.runtime.textos_por_defecto import TEXTOS_POR_DEFECTO, texto_o_defecto
from backend.app.runtime.core_engine import _as_str, _as_bool, normalize_stage
from backend.app.runtime.mision import mensaje_al_recoger
from backend.app.runtime.game_registry import (
    DISPLAY_FAMILIES as REGISTRY_DISPLAY_FAMILIES,
    FAMILIES as REGISTRY_FAMILIES,
    GAME_ID_DISPLAY_FAMILY as REGISTRY_GAME_ID_DISPLAY_FAMILY,
    TYPE_DISPLAY_FAMILY_FALLBACK as REGISTRY_TYPE_DISPLAY_FAMILY_FALLBACK,
)
from backend.app.security import client_ip as _client_ip
from backend.app.security import imagenes as _imagenes
from backend.app.security import peticiones as _peticiones
from backend.app.storage import json_store as _json_store

_log = logging.getLogger("saga.admin")
router = APIRouter()


# Agrupación de PRESENTACIÓN para el admin: las mismas 5 familias claras que
# frontend/src/admin/lib/displayFamilies.ts. Solo reordena cómo se cuentan y
# muestran los nodos en el panel; no cambia ningún "type"/game_id que viaje
# en datos de misión ni la family técnica que usa el runtime del jugador.
# Familias y mapas de presentación: salen de shared/game_registry.json (la misma
# fuente que el frontend, frontend/src/admin/lib/displayFamilies.ts), no de
# listas escritas aquí. Antes había dos copias a mano y un juego llegó a estar
# en «Movimiento» en el servidor y en «Desafío» en el admin.
DISPLAY_FAMILIES = REGISTRY_DISPLAY_FAMILIES
GAME_ID_DISPLAY_FAMILY = REGISTRY_GAME_ID_DISPLAY_FAMILY
# Cuando el nodo no lleva game_id (nodos viejos), se agrupa por su family
# técnica.
TYPE_DISPLAY_FAMILY_FALLBACK = REGISTRY_TYPE_DISPLAY_FAMILY_FALLBACK

#: 15/11 (criterio del organizador): saltar un nodo desde el panel («+1 nodo», «Dar por terminada») NO cobra tiempo por sí
#: solo (antes, 5 min fijos: injusto con un coleccionable o con quien jugó y falló algo). El organizador elige en la
#: petición: `tiempo_modo` «ninguno» (por defecto), «respaldo» (lo que cuesta el código de respaldo de cada nodo
#: saltado) o «cifra» (`tiempo_ms`). Tope de lo que se cobra de una vez: una hora.
TIEMPO_MAXIMO_DE_SALTO_MS = 3_600_000
# 24/11: «nodo» = el tiempo que tardó de verdad en el reto (lo vio el organizador en su móvil): se apunta como el tiempo de
# ESE nodo, igual que si lo hubiera superado él (ver `_apuntar_tiempo_del_organizador`). Sólo con «+1 nodo».
_MODOS_DE_TIEMPO = ("ninguno", "respaldo", "cifra", "nodo")


class _AvanceRechazado(Exception):
    """Un «+1 nodo» con tiempo que no se puede aplicar tal cual: no se ha tocado nada."""

    def __init__(self, status, detail, mensaje):
        super().__init__(mensaje)
        self.status, self.detail, self.mensaje = status, detail, mensaje


def _tiempo_de_nodo_pedido(valor):
    """Los ms del tiempo jugado que manda el panel, o el texto del rechazo. Entero entre 1 s y el tope de un nodo (el
    mismo que se aplica al móvil, `tiempos_de_nodo.TOPE_DE_UN_NODO_MS`): ni negativos ni cifras absurdas."""
    from backend.app.runtime.tiempos_de_nodo import TOPE_DE_UN_NODO_MS

    if isinstance(valor, bool) or not isinstance(valor, (int, float, str)):
        return "Falta el tiempo del nodo (por ejemplo 2:54)."
    try:
        numero = float(valor)
    except ValueError:
        return "El tiempo del nodo no es un número."
    if not math.isfinite(numero) or numero != int(numero):
        return "El tiempo del nodo tiene que ir en milisegundos enteros."
    if numero < 0:
        return "El tiempo del nodo no puede ser negativo."
    if numero < 1000:
        return "El tiempo del nodo tiene que ser de al menos 1 s. Si no tardó nada, pásalo «sin tiempo»."
    if numero > TOPE_DE_UN_NODO_MS:
        return f"Más de {TOPE_DE_UN_NODO_MS // 60000}:00 en un nodo no cuenta (es el tope de un nodo). Revisa la cifra."
    return int(numero)


def _error(status, detail, mensaje):
    """Respuesta de error del panel: `detail` es el código para los clientes (no cambia) y `mensaje`, el texto en
    castellano para el organizador."""
    return JSONResponse(status_code=status, content={"status": "error", "detail": detail, "mensaje": mensaje})

#: Un guardado de la misión a la vez: comprobar la revisión, escribir y
#: reindexar no puede intercalarse con el de otro administrador.
_CERROJO_MISION = threading.Lock()


def _bajo_el_candado_del_jugador(main, user, accion, *args):
    """Ejecuta una acción del panel sobre un jugador con SU candado: el mismo que toman su avance y su sincronización
    (game.py). Sin él, «−1 nodo» o «Reiniciar» desde el panel podían intercalarse con un avance del móvil en curso y
    quedarse a medias (nivel bajado y el avance aplicado encima, o el reinicio pisado). Revisión 19/10."""
    from backend.app.routers.game import candado_del_jugador

    perfil_id = main.get_player_profile(user).get("id") or user
    with candado_del_jugador(perfil_id):
        resultado = accion(*args)
    # 24/11: el móvil se entera en segundos (ver runtime/cambios_del_jugador.py). Un reintento con el mismo `op_id`
    # no cambia nada y no la sube.
    if not (isinstance(resultado, dict) and resultado.get("repetida")):
        _cambios_del_jugador.marcar(perfil_id)
    return resultado


def display_family_for_stage(stage_type, game_id):
    key = _as_str(game_id).strip().lower()
    if key in GAME_ID_DISPLAY_FAMILY:
        return GAME_ID_DISPLAY_FAMILY[key]
    return TYPE_DISPLAY_FAMILY_FALLBACK.get(_as_str(stage_type).strip().lower(), "llegar_y_escanear")


def _clave_por_cambiar(main):
    """403 si la contraseña del administrador sigue siendo la de arranque.

    Mientras `must_change` esté puesto, NADA del panel funciona salvo cambiarla
    (y entrar/salir): ni las descargas, ni la purga, ni el reinicio. Varias rutas
    destructivas no lo miraban (caza de fallos A15).
    """
    if main.admin_password_change_required():
        return JSONResponse(
            status_code=403,
            content={"status": "error", "detail": "password change required"},
        )
    return None


def mision_congelada_desde(main) -> str:
    """04/12: la hora (ISO, zona de la misión) desde la que la misión está congelada; '' si se puede editar."""
    valor = (main.load_config().get("mision_congelada") or {})
    return _as_str(valor.get("desde")) if isinstance(valor, dict) else ""


def _hora_corta(iso: str) -> str:
    from datetime import datetime

    try:
        return datetime.fromisoformat(iso).strftime("%H:%M del %d/%m")
    except ValueError:
        return iso


def _congelada(main):
    """04/12: 423 en las rutas que EDITAN la misión (ruta, nodos, historias, juegos, equipos, ajustes) mientras está
    congelada. Las acciones de partida en directo (+1 min, mover de nodo, dar objetos, salida, abrir la entrada) no lo
    miran: siguen funcionando. Ocultar botones en el panel no basta: esto es lo que lo hace cumplir."""
    desde = mision_congelada_desde(main)
    if not desde:
        return None
    return JSONResponse(
        status_code=423,
        content={
            "status": "error",
            "detail": "mission_frozen",
            "reason": "mission_frozen",
            "congelada_desde": desde,
            "mensaje": f"La misión está congelada desde las {_hora_corta(desde)}: para editarla, desbloquéala en Ajustes "
            "(hay que escribir CAMBIAR). Las acciones de partida en directo siguen funcionando.",
        },
    )


def _auditar(request: Request, accion: str, objetivo: str = "", detalle=None, resultado: str = "ok") -> None:
    """Auditoría del panel: quién (huella de la sesión), qué y cuándo.

    Ver backend/app/runtime/registro_analisis.py. Nunca lanza: anotar no puede
    tumbar un guardado.
    """
    from backend.app.runtime import registro_analisis as _registro

    _registro.auditar(request, accion, objetivo, detalle, resultado)


async def _autorizado(main, request: Request, data) -> bool:
    # En un hilo: comprobar la sesión toca SQLite (y, con el modo antiguo de
    # contraseña en el cuerpo, hace PBKDF2).
    return bool(await run_in_threadpool(main.admin_request_authorized, request, data))


def reiniciar_jugador_por_completo(main, profile_id: str) -> None:
    """Todo lo que significa «reiniciar a este jugador», en un solo sitio.

    Había DOS reinicios y no hacían lo mismo:

        /api/admin/profile-action  nivel + relojes + mochila con reset_at + posición
        /api/reset                 sólo el nivel

    Medido en el banco de ensayo con el segundo: el servidor se ponía a 0 y el
    móvil seguía marcando 2/10, con su IndexedDB en el nivel 1. El organizador
    reiniciaba a alguien y esa persona seguía jugando como si nada.

    La razón es `reset_at`. El móvil manda sobre su propio progreso -tiene que
    ser así, porque en el monte avanza sin cobertura-, y la ÚNICA señal que le
    hace ceder es esa marca dentro del inventario. Sin ella no hay reinicio que
    valga: el cliente da por buena su copia y sigue.

    Los cronómetros y la posición van aquí por lo mismo: un jugador reiniciado
    volvía al nodo 1 con el reloj de la partida anterior corriendo, y su última
    coordenada seguía en el mapa de los demás como si ya estuviera en la ruta.
    """
    main.clear_all_player_timers(profile_id)

    # La mochila de verdad vive en el móvil: el cliente compara su marca con
    # ésta y se vacía solo. Sin esto sólo se limpia el servidor y el jugador
    # sigue viendo sus objetos viejos -llegaba al nodo final con el Sello ya
    # forjado y se saltaba media misión-.
    ahora_ms = int(time.time() * 1000)
    main.save_player_inventory(
        profile_id,
        {
            "user": profile_id,
            "updated_at": "",
            "items": [],
            "reset_at": ahora_ms,
            # Un reinicio completo corta las dos cosas: la cola de avances y la
            # mochila por eventos de la partida anterior.
            "progress_reset_at": ahora_ms,
            "inventory_reset_at": ahora_ms,
        },
        desde_admin=True,
    )

    main.clear_live_position(profile_id)


#: 23/11 (M2): lo mínimo de una clave de misión puesta desde el panel (la misma regla que la contraseña del panel).
MIN_CLAVE_DE_MISION = 10


def _contexto_de_claves(cfg):
    """Lo que una contraseña del panel o una clave de misión no puede ser: el usuario y los nombres de la misión."""
    cfg = cfg if isinstance(cfg, dict) else {}
    return ("admin", "administrador", _as_str(cfg.get("site_name")), _as_str(cfg.get("admin_title")))
MAX_PERFILES = 60
MAX_AVATAR_CHARS = 400_000  # ~300 KB de foto ya comprimida en data URI
#: 23/11 (B7): por encima de esto ni se intenta limpiar una foto (ningún campo la acepta tan grande: se descarta después).
MAX_FOTO_A_LIMPIAR_CHARS = 2_000_000

#: 14/11: con poca cobertura el panel no puede bajarse 100 KB de fotos en base64 cada vez que entra. La vista general
#: ligera las cambia por una URL (`/api/admin/foto/<id>?v=<huella>`, cacheable para siempre porque la huella cambia
#: con la foto). Al guardar, esa misma URL vuelve y significa «déjale la foto que ya tiene».
_FOTO_RASTER = re.compile(r"^data:image/(?:jpeg|jpg|png|webp);base64,", re.IGNORECASE)
_PREFIJO_FOTO = "/api/admin/foto/"


def foto_sin_metadatos(dato):
    """Una foto en `data:` URL, recodificada SIN metadatos (EXIF con su GPS, XMP, ICC, comentarios) si los lleva.

    23/11 (auditoría de seguridad, B7): las fotos de perfil y de nodo que sube el panel se validaban pero se guardaban
    con sus bytes tal cual, y luego se sirven a todos los jugadores: una foto del móvil subida por la API llevaba dentro
    dónde se hizo. Se limpia con el mismo `quitar_metadatos` de las fotos de prueba.

    Sólo se recodifica la que LLEVA metadatos (`imagenes.lleva_metadatos`): la que comprime el panel con `canvas` no
    lleva ninguno y se queda byte a byte -recodificarla a calidad 95 la engordaría para cada móvil y cambiaría la
    huella de la foto de cada nodo en cada guardado-. Lo que no es una foto raster en `data:` se devuelve como está
    (los topes de tamaño y de tipo de cada campo se aplican después, como siempre); una que dice ser imagen, lleva
    metadatos y Pillow no puede recodificar se vacía.
    """
    texto = _as_str(dato)
    if not _FOTO_RASTER.match(texto.lstrip()[:40]) or len(texto) > MAX_FOTO_A_LIMPIAR_CHARS:
        return dato
    leida = _imagenes.decodificar_data_url_de_imagen(texto)
    if leida is None or not _imagenes.lleva_metadatos(leida[1]):
        return dato
    from backend.app.routers.field_proofs import quitar_metadatos

    try:
        limpia = quitar_metadatos(leida[1], leida[0])
    except HTTPException as error:
        if error.status_code == 503:
            raise  # 24/11: sin turno para recodificar (fotos de campo a la vez); que el panel reintente, no perderla
        return ""
    return "data:%s;base64,%s" % (leida[0], base64.b64encode(limpia).decode("ascii"))


def nodos_sin_metadatos(valor):
    """Los nodos de la misión con cada foto incrustada (mosaico, pistas…) pasada por `foto_sin_metadatos`. En el sitio."""
    if isinstance(valor, dict):
        for clave, hijo in valor.items():
            valor[clave] = nodos_sin_metadatos(hijo)
    elif isinstance(valor, list):
        for indice, hijo in enumerate(valor):
            valor[indice] = nodos_sin_metadatos(hijo)
    elif isinstance(valor, str) and valor[:11].lower() == "data:image/":
        return foto_sin_metadatos(valor)
    return valor


def foto_por_url(perfil_id, avatar):
    """La foto de un perfil como URL cacheable; lo que no sea una foto raster en data URI se deja como está."""
    texto = _as_str(avatar)
    if not _FOTO_RASTER.match(texto):
        return texto
    huella = hashlib.sha1(texto.encode("utf-8")).hexdigest()[:10]
    return f"{_PREFIJO_FOTO}{quote(_as_str(perfil_id), safe='')}?v={huella}"


def _id_de_foto_por_url(avatar):
    """El id de la URL de foto, o None si `avatar` no es una."""
    texto = _as_str(avatar).strip()
    if not texto.startswith(_PREFIJO_FOTO):
        return None
    return unquote(texto[len(_PREFIJO_FOTO):].split("?", 1)[0])


def nombre_normalizado(texto):
    """04/12: «Ána », «ana» y «A na» son el mismo nombre: sin mayúsculas, tildes ni espacios."""
    import unicodedata

    plano = unicodedata.normalize("NFKD", _as_str(texto))
    return "".join(c for c in plano if not unicodedata.combining(c) and not c.isspace()).casefold()


def nombres_repetidos(perfiles):
    """Pares de nombres (id o nombre visible) que chocan entre fichas DISTINTAS, en el orden en que salen."""
    vistos, pares = {}, []
    for indice, perfil in enumerate(perfiles):
        for nombre in {_as_str(perfil.get("id")).strip(), _as_str(perfil.get("display_name")).strip()} - {""}:
            clave = nombre_normalizado(nombre)
            previo = vistos.setdefault(clave, (indice, nombre))
            if previo[0] != indice and (previo[1], nombre) not in pares:
                pares.append((previo[1], nombre))
    return pares


def _normalize_incoming_profiles(raw, avisos=None, existentes=None, fotos=None):
    """Valida las fichas de jugador que llegan del panel.

    Devuelve None si no venían (para no pisar las guardadas) y una lista limpia
    si venían. Los ids se deduplican porque son la clave con la que el jugador
    entra: dos iguales harían que compartiesen partida sin saberlo (y el candado y el progreso van sin distinguir
    mayúsculas: «Ana» y «ana» compartían estado, así que cuentan como el mismo id).

    13/11: lo que se descarta ya no es silencioso. Si se pasa un dict en `avisos` se rellena con `perfiles_de_mas`
    (los que pasan de MAX_PERFILES), `fotos_demasiado_grandes` (ids a los que se les quitó la foto), `ids_repetidos`
    (descartados por repetirse) e `ids_parecidos` (se CONSERVAN porque ya estaban guardados así: nadie se borra,
    pero conviene renombrar uno). `existentes` = ids que ya había guardados.

    `fotos` (id -> foto guardada) resuelve las URL de foto de la vista ligera: una URL `/api/admin/foto/<id>` se
    sustituye por la foto que ya tenía ESE id (aunque se le haya cambiado el id a la ficha), y si no la tiene queda sin foto.
    """
    if not isinstance(raw, list):
        return None

    avisos = avisos if avisos is not None else {}
    ya_guardados = {str(e) for e in (existentes or ())}
    perfiles = []
    vistos = {}  # id sin mayúsculas -> el primero que llegó

    if len(raw) > MAX_PERFILES:
        avisos["perfiles_de_mas"] = len(raw) - MAX_PERFILES

    for index, item in enumerate(raw[:MAX_PERFILES]):
        if not isinstance(item, dict):
            continue

        pid = _as_str(item.get("id")).strip()[:120] or f"PLAYER {index + 1}"
        clave = pid.casefold()
        if clave in vistos:
            primero = vistos[clave]
            if pid != primero and pid in ya_guardados and primero in ya_guardados:
                # Ya estaban guardados los dos: se conservan (no se borra a nadie) y se avisa.
                avisos.setdefault("ids_parecidos", []).append(pid)
            else:
                avisos.setdefault("ids_repetidos", []).append(pid)
                continue
        else:
            vistos[clave] = pid

        avatar = _as_str(item.get("avatar_url")).strip()
        id_de_foto = _id_de_foto_por_url(avatar)
        if id_de_foto is not None:
            avatar = _as_str((fotos or {}).get(id_de_foto)).strip()
        if len(avatar) <= MAX_AVATAR_CHARS and id_de_foto is None:
            # 24/11 (pruebas de ataque, H7): sólo una foto JPEG/PNG/WebP incrustada y que lo sea de verdad; ni
            # `javascript:`, ni una URL externa (rastreo), ni un `data:` de otro tipo.
            if avatar and (
                not _FOTO_RASTER.match(avatar) or _imagenes.decodificar_data_url_de_imagen(avatar) is None
            ):
                avatar = ""
                avisos.setdefault("fotos_no_validas", []).append(pid)
            # 23/11 (B7): sin EXIF/GPS ni otros metadatos antes de guardarla. El tope se mira después, ya limpia.
            avatar = _as_str(foto_sin_metadatos(avatar))
        if len(avatar) > MAX_AVATAR_CHARS:
            # Mejor sin foto que romper el fichero de configuración entero.
            avatar = ""
            avisos.setdefault("fotos_demasiado_grandes", []).append(pid)

        miembros = item.get("members")
        miembros = (
            [_as_str(m).strip()[:120] for m in miembros if _as_str(m).strip()]
            if isinstance(miembros, list)
            else []
        )

        perfiles.append(
            {
                "id": pid,
                "display_name": _as_str(item.get("display_name")).strip()[:120] or pid,
                "mode": "team" if _as_str(item.get("mode")).strip() == "team" else "solo",
                "members": miembros,
                "status": _as_str(item.get("status")).strip()[:40] or "active",
                "color": _as_str(item.get("color")).strip()[:40],
                "avatar_url": avatar,
                "avatar_initials": _as_str(item.get("avatar_initials")).strip()[:3].upper(),
            }
        )

    return perfiles


def _engine_version(main) -> str:
    """Versión del motor, para saber con qué se generó una copia."""
    try:
        return (main.APP_DIR / "VERSION").read_text().strip()
    except Exception:
        return "dev"


def _copia_de_respaldo(main):
    cfg = main.load_config()
    raw_stages = main.load_stages(main.STAGES_DB)
    if not isinstance(raw_stages, list):
        raw_stages = []

    progress = main.load_player_progress()
    timers = main.load_player_timers()
    inventories = main.load_inventory_state()

    perfiles = []
    for profile in main.get_player_profiles(cfg):
        profile_id = profile.get("id")
        perfiles.append(
            {
                **profile,
                "level": main.get_player_progress_level(profile_id, 0),
                "total_time_ms": main.get_player_total_time_ms(profile_id),
                "stage_times_ms": (timers.get(str(profile_id)) or {}).get("stage_times_ms", {}),
                "inventory": inventories.get(profile_id, {"items": []}),
            }
        )

    # El trazado va aparte además de dentro de cada nodo, para poder
    # reconstruir el GPX sin tener que recorrer la ruta entera.
    trazado = []
    for stage in raw_stages:
        for punto in stage.get("route_track") or []:
            if isinstance(punto, (list, tuple)) and len(punto) >= 2:
                trazado.append([punto[0], punto[1]])
            elif isinstance(punto, dict) and "lat" in punto and "lon" in punto:
                trazado.append([punto["lat"], punto["lon"]])

    return {
        "status": "ok",
        "format": "saga-backup",
        "format_version": 1,
        "exported_at": int(time.time()),
        "engine_version": _engine_version(main),
        "config": cfg,
        "stages": raw_stages,
        "stages_revision": _revisiones.admin_stages_revision(raw_stages),
        "route_track": trazado,
        "profiles": perfiles,
        "progress": progress,
        "counts": {
            "stages": len(raw_stages),
            "profiles": len(perfiles),
            "route_points": len(trazado),
        },
    }


@router.post("/api/admin/export")
async def admin_export(request: Request):
    """Copia de respaldo de la misión entera, en un solo fichero.

    El botón de administración exportaba sólo un GPX con el trazado, que no
    sirve para recuperar nada: si se pierde la tarjeta del servidor se van
    con ella los nodos, la configuración de cada juego, los textos de la
    historia, los jugadores y sus fotos. Esto se lo lleva todo.
    """
    import main

    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    _auditar(request, "copia_de_respaldo")
    return await run_in_threadpool(_copia_de_respaldo, main)


def _resumen_del_panel(main, ligero=False):
    cfg = main.load_config()
    # Los nodos GUARDADOS (crudos) y, a partir de ellos, los normalizados: la
    # ficha del panel necesita los crudos para devolver los campos que el
    # normalizador tira (requisito de objeto, código de emergencia, premio...).
    raw_stages = main.load_stages(main.STAGES_DB)
    if not isinstance(raw_stages, list):
        raw_stages = []
    # La huella se saca ANTES de normalizar: `normalize_stage` muta el nodo que le
    # pasan (le fija el `game_id` de los tipos con alias), y entonces esta huella
    # no coincidiría con la de `/api/admin/stages` ni con la que compara el guardado.
    revision = _revisiones.admin_stages_revision(raw_stages)
    stages = [normalize_stage(copy.deepcopy(stage)) for stage in raw_stages]
    profiles = main.get_player_profiles(cfg)

    gamestate = main.load_player_progress()
    positions = main.load_live_positions()
    inventory_state = main.load_inventory_state()

    stage_summaries = [
        main._admin_react_stage_summary(stage, idx, raw_stages[idx])
        for idx, stage in enumerate(stages)
    ]

    # Las seis familias del editor (familyConfigs.ts), no sólo tres.
    family_counts = {family["id"]: 0 for family in REGISTRY_FAMILIES}
    # Las 5 familias de PRESENTACIÓN del admin (displayFamilies.ts), sobre
    # las mismas plantillas: agrupación distinta de las técnicas de arriba.
    display_family_counts = {family["id"]: 0 for family in DISPLAY_FAMILIES}
    for stage in stage_summaries:
        stage_type = stage.get("type")
        if stage_type in family_counts:
            family_counts[stage_type] += 1

        game_id = (stage.get("config") or {}).get("game_id") if isinstance(stage.get("config"), dict) else None
        display_family = display_family_for_stage(stage_type, game_id)
        display_family_counts[display_family] = display_family_counts.get(display_family, 0) + 1

    profile_summaries = [
        main._admin_react_profile_summary(profile, gamestate, positions, inventory_state, len(stage_summaries))
        for profile in profiles
    ]
    # 14/11: el tiempo de cada jugador (total, penalizaciones y lo sumado a mano) para la ficha del panel; una lectura de
    # los relojes para todos.
    timers = main.load_player_timers()
    for resumen in profile_summaries:
        entrada = timers.get(str(resumen.get("id")))
        entrada = entrada if isinstance(entrada, dict) else {}
        resumen["tiempo"] = {
            "total_time_ms": main._player_timers.total_de_la_entrada(entrada),
            "penalties_ms": int(entrada.get("penalties_ms") or 0),
            "ajuste_admin_ms": int(entrada.get("ajuste_admin_ms") or 0),
        }

    return {
        "status": "ok",
        # Huella de los nodos tal como están guardados. El panel la manda de vuelta
        # en `POST /api/admin/save` (campo `stages_revision`) y el servidor
        # contesta 409 si entretanto otra pestaña u otro administrador cambió la
        # misión (caza de fallos A7).
        "stages_revision": revision,
        # Cuántas escrituras han fallado desde que arrancó el servidor (un
        # `.lock` que no se soltó, el disco lleno...): antes se tragaban.
        "storage": _json_store.storage_health(),
        "config": {
            "site_name": cfg.get("site_name"),
            # 23/11: un valor de serie viejo en inglés («Mission editor») guardado en datos antiguos sale como el de
            # hoy; lo que el organizador escribió de verdad no se toca.
            "admin_title": texto_o_defecto(cfg, "admin_title"),
            "admin_subtitle": texto_o_defecto(cfg, "admin_subtitle"),
            "player_theme": cfg.get("player_theme"),
            "map_center": cfg.get("map_center"),
            "map_zoom": cfg.get("map_zoom"),
            "login_title": cfg.get("login_title"),
            "login_subtitle": cfg.get("login_subtitle"),
            "login_instructions": cfg.get("login_instructions"),
            "prologue_title": cfg.get("prologue_title"),
            "prologue_subtitle": cfg.get("prologue_subtitle"),
            "prologue_image_url": cfg.get("prologue_image_url"),
            "prologue_body": cfg.get("prologue_body"),
            "mapbox_token": cfg.get("mapbox_token"),
            "mapbox_style": cfg.get("mapbox_style"),
            # Sólo el estado, nunca la clave.
            "mission_pass_enabled": main.mission_gate_enabled(),
            # 04/12: cambia con la clave; el panel sabe si el enlace de invitación que recuerda sigue valiendo.
            "mission_pass_huella": main.huella_de_clave_de_mision(),
            # 04/12: '' o la hora desde la que está congelada (las rutas de edición contestan 423).
            "mision_congelada": mision_congelada_desde(main),
            # 14/11: si la clave la fija el ENTORNO (SAGA_CLAVE_TEMPORAL), cambiarla aquí se revierte en cada arranque.
            "mission_pass_from_env": bool(getattr(main, "CLAVE_TEMPORAL", "")),
            # 04/12: el código de salida, para dictarlo sin cobertura (sólo el panel lo ve).
            "salida_codigo": (_codigo_de_salida_panel(main) or {}).get("codigo", ""),
            # 14/11: la caducidad de rastros GPS se decide por entorno o por el ajuste del servidor, no desde este panel.
            "position_expiry_active": bool(_caducidad_rastros.activa(cfg)),
            "ui_lang": main.normalize_ui_lang(cfg.get("ui_lang", "es")),
            "require_server_proximity": bool(cfg.get("require_server_proximity")),
            "field_proof_retention_days": main.dias_de_retencion(cfg),
            # 26/12: sin ella, Ajustes salía «sin fecha de inicio» al entrar con la sesión abierta y guardar cualquier cosa la borraba.
            "mission_launch_at": _mission_schedule.con_zona(cfg.get("mission_launch_at")),
        },
        "counts": {
            "players": len(cfg.get("players", [])) if isinstance(cfg.get("players"), list) else 0,
            "profiles": len(profiles),
            "stages": len(stage_summaries),
            "finished_profiles": sum(1 for item in profile_summaries if item.get("finished")),
            "family_counts": family_counts,
            # Nuevo: mismos nodos, contados por las 5 familias de admin.
            "display_family_counts": display_family_counts,
        },
        "families": [{"id": family["id"], "label": family["label"]} for family in REGISTRY_FAMILIES],
        # Nuevo: las 6 familias que ve el admin en el selector de juegos.
        # "families" (arriba) se mantiene por compatibilidad con quien ya lo
        # lea.
        "display_families": DISPLAY_FAMILIES,
        "stages": stage_summaries,
        "profiles": profile_summaries,
        # Los perfiles completos, con la foto incrustada.
        #
        # El panel las sacaba de /api/config, que es público. Dos motivos para
        # traerlas por aquí: allí eran 134 KB de los 135 KB que el jugador se
        # bajaba cada 30 segundos —16 MB por hora y por móvil mandando las
        # mismas caras—, y además dejaban los retratos de los catorce al alcance
        # de cualquiera que pidiese la URL.
        #
        # El panel las necesita enteras para editarlas: si le llegan vacías,
        # guardar borra las fotos de todo el mundo.
        "player_profiles": (
            [{**p, "avatar_url": foto_por_url(p.get("id"), p.get("avatar_url"))} for p in profiles] if ligero else profiles
        ),
    }


@router.post("/api/admin/react-overview")
async def admin_react_overview(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if main.admin_password_change_required():
        return {
            "status": "password_change_required",
            "message": "Admin password change required before using the React admin overview.",
        }

    # `ligero`: las fotos van como URL cacheable (ver `foto_por_url`) en vez de base64: con poca cobertura son 4 de cada 5 bytes.
    return await run_in_threadpool(_resumen_del_panel, main, bool(data.get("ligero")))


def _codigo_de_salida_panel(main):
    from backend.app.runtime import codigo_de_salida as _codigo_de_salida

    return _codigo_de_salida.asegurar(main)


def _huella_de_seccion(valor) -> str:
    """Huella corta de una parte del arranque (para no repetirla si el panel ya tiene la misma)."""
    crudo = json.dumps(valor, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha1(crudo.encode("utf-8")).hexdigest()[:16]


def _arranque(main, request: Request, huellas=None):
    """TODO lo que el panel pide al entrar, en UNA respuesta (15/11, entrar con muy poca cobertura).

    Antes eran 3 rondas seguidas tras teclear la clave (entrar, vista general + nodos, configuración pública) y con
    2G (1,2 s de latencia por ronda) la latencia pesaba más que los bytes. Aquí van juntas: la vista general ligera, los
    nodos guardados enteros (con su huella), la configuración pública y el estado en vivo de los jugadores.

    `huellas` = lo que el panel ya tiene de una entrada anterior: si una parte no ha cambiado se manda
    `{"sin_cambios": true}` en vez de repetirla (recargar sin cambios no vuelve a bajar los nodos). El estado en
    vivo va siempre: es lo que cambia y es pequeño.
    """
    from backend.app.routers import public as _public

    huellas = huellas if isinstance(huellas, dict) else {}
    vista = _resumen_del_panel(main, True)
    nodos = main.load_stages(main.STAGES_DB)
    nodos_resp = {
        "status": "ok",
        "stages": nodos,
        "stages_revision": _revisiones.admin_stages_revision(nodos),
    }
    publica = _public.get_config(request)
    # La hora del servidor cambia en cada petición: fuera de la huella, o nunca habría «sin cambios».
    publica_estable = {k: v for k, v in publica.items() if k != "server_time_ms"}
    secciones = {"overview": vista, "stages": nodos_resp, "config": publica_estable}
    salida = {"status": "ok", "server_ts": int(time.time())}
    nuevas = {}
    for nombre, valor in secciones.items():
        huella = _huella_de_seccion(valor)
        nuevas[nombre] = huella
        if huellas.get(nombre) == huella:
            salida[nombre] = {"sin_cambios": True}
        else:
            # La configuración pública se manda con su hora del servidor, como la daría /api/config.
            salida[nombre] = publica if nombre == "config" else valor
    salida["huellas"] = nuevas
    salida["live"] = _estado_con_huella(main)
    # 24/11: la cifra del botón «Avisos» desde el primer momento (fuera de la huella del estado).
    salida["live"]["a"] = _avisos_sin_revisar(main)
    return salida


@router.post("/api/admin/arranque")
async def admin_arranque(request: Request):
    """La vista general, los nodos, la configuración y el estado en vivo en una sola ida y vuelta (ver `_arranque`).

    Mismas puertas que `react-overview`: sesión de administrador (el bloqueo por intentos del login no cambia) y la
    contraseña de arranque ya cambiada."""
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if main.admin_password_change_required():
        return {
            "status": "password_change_required",
            "message": "Admin password change required before using the React admin overview.",
        }

    return await run_in_threadpool(_arranque, main, request, data.get("huellas"))


def _en_el_nodo_desde(entrada, node_id):
    """Desde cuándo (segundos) está alguien en su nodo actual, o None si no se sabe.

    Lo más reciente entre su último avance, su arranque y la primera vez que abrió ESE nodo: abrirlo es llegar, y
    el avance cubre el camino hasta él. Con eso el panel distingue a quien lleva media hora en el mismo nodo (se ha
    atascado) de quien acaba de llegar. Un «+1 nodo» (o un retroceso) del panel deja `nivel_cambiado_en_panel_ms`
    (player_timers): cuenta como llegar al nodo nuevo.
    """
    if not isinstance(entrada, dict):
        return None
    aperturas = entrada.get("aperturas") if isinstance(entrada.get("aperturas"), dict) else {}
    marcas = []
    for valor in (
        entrada.get("last_advance_at_ms"),
        entrada.get("started_at"),
        aperturas.get(str(node_id or "")),
        entrada.get("nivel_cambiado_en_panel_ms"),
    ):
        try:
            marcas.append(int(valor or 0))
        except (TypeError, ValueError):
            continue
    mayor = max(marcas, default=0)
    return mayor // 1000 if mayor > 0 else None


def _estado_de_la_mision(main):
    cfg = main.load_config()
    runtime_stages = main.get_runtime_stages()
    state = main.load_player_progress()
    positions = main.load_live_positions()
    # Una lectura de cada fichero para todos, no tres por jugador (project_live_profile_status relee la ruta, los
    # tiempos y el progreso si no se los dan). Esto lo pide el panel cada 15 s mientras mira a los jugadores.
    timers = main.load_player_timers()
    now = int(time.time())

    items = []
    for profile in main.get_player_profiles(cfg):
        profile_id = profile.get("id")
        lvl = state.get(profile_id, 0)
        finished = lvl >= len(runtime_stages)

        current_stage = ""
        node_id = ""
        if not finished and 0 <= lvl < len(runtime_stages):
            current_stage = runtime_stages[lvl]["presentation"]["title"]
            node_id = runtime_stages[lvl].get("id") or ""

        vivo = main.project_live_profile_status(
            profile, positions.get(profile_id), now, total_nodes=len(runtime_stages), timers=timers, progress=state
        )
        # Sin la foto: viaja en data URI (decenas de KB por jugador) y esto se pide una y otra vez con poca
        # cobertura. El panel ya la tiene de la vista completa.
        vivo.pop("avatar_url", None)
        items.append({
            **vivo,
            "level": lvl,
            "finished": finished,
            "current_stage": current_stage,
            "en_nodo_desde": None if finished else _en_el_nodo_desde(timers.get(str(profile_id)), node_id),
        })
        # 06/12: avances que su móvil dijo tener sin subir en su último latido (sin hora: cambiaría la huella de la
        # ficha en cada latido; la del último contacto ya la tiene el panel).
        pendientes = main._live_positions.por_subir(profile_id)
        if pendientes:
            items[-1]["por_subir"] = pendientes[0]

    return {
        "status": "ok",
        "server_ts": now,
        "profiles": items
    }


def _estado_con_huella(main, huella_del_panel=None):
    """El estado en vivo con su huella (`etag`). Si el panel manda la que ya tiene y no ha cambiado nada, sólo se contesta
    `{"status": "sin_cambios"}` (con la hora del servidor): con poca cobertura, la mayoría de los sondeos con la
    partida quieta pasan a ser unas decenas de bytes (15/11)."""
    estado = _estado_de_la_mision(main)
    huella = _huella_de_seccion({k: v for k, v in estado.items() if k != "server_ts"})
    if huella_del_panel and huella_del_panel == huella:
        return {"status": "sin_cambios", "server_ts": estado["server_ts"], "etag": huella}
    estado["etag"] = huella
    return estado


#: Lo que el panel necesita de cada jugador y casi nunca cambia (nombre, nodo, presencia...). Va aparte de la posición.
_CAMPOS_DE_FICHA = ("user", "display_name", "presence", "gps_status", "level", "finished", "en_nodo_desde",
                    "total_time_ms", "pos_at", "terminada_por_panel", "por_subir")
#: Huella de las fichas ya enviadas -> {jugador: huella de su ficha, "": orden}. Con ella se manda sólo lo que cambió.
#: ponytail: en memoria y por proceso; con varios procesos, un panel que cae en otro recibe las fichas enteras (correcto).
_FICHAS_ENVIADAS: "dict[str, dict]" = {}
_FICHAS_CANDADO = threading.Lock()
_FICHAS_MAXIMO = 64


def _avisos_sin_revisar(main) -> int:
    """Tarjetas por revisar (una por jugador y motivo): el número del botón «Avisos». Ver `grupos_sin_revisar`."""
    return main._anti_cheat.grupos_sin_revisar(main._anti_cheat.list_suspicions(main.ANTI_CHEAT_DB))


def _estado_compacto(main, huella_fichas=None, huella_posiciones=None):
    """El estado en vivo en pocos bytes (24/11, modo pocos datos).

    Dos huellas: la de las FICHAS (nombre, nodo, presencia: cambian al pasar de nodo) y la de las POSICIONES redondeadas
    a ~10 m. Antes una sola huella con `last_seen` dentro cambiaba en cada latido y el «sin cambios» no salía nunca en
    partida. Ahora: si nada cambió, sólo la hora; si la gente anda, sólo `p` (posiciones, ver abajo); si alguien pasa de
    nodo, sólo SU ficha (`fd`).
    """
    estado = _estado_de_la_mision(main)
    ahora = estado["server_ts"]
    fichas, posiciones = [], []
    for perfil in estado["profiles"]:
        ficha = {k: perfil[k] for k in _CAMPOS_DE_FICHA if perfil.get(k) not in (None, "")}
        if perfil.get("presence") == "offline" and perfil.get("last_seen"):
            ficha["last_seen"] = perfil["last_seen"]
        fichas.append(ficha)
        lat, lon = perfil.get("lat"), perfil.get("lon")
        if lat is not None and lon is not None:
            edad = max(0, ahora - int(perfil.get("last_seen") or ahora))
            posiciones.append([perfil["user"], round(lat * 1e5), round(lon * 1e5), edad])
    por_jugador = {str(f["user"]): _huella_de_seccion(f) for f in fichas}
    orden = [str(f["user"]) for f in fichas]
    nueva_fichas = _huella_de_seccion([orden, por_jugador])
    # ~11 m: andar dentro de esa celda no cambia la huella.
    nueva_posiciones = _huella_de_seccion([[u, round(la / 10), round(lo / 10)] for u, la, lo, _ in posiciones])
    salida = {"status": "ok", "v": 2, "server_ts": ahora, "e": nueva_fichas, "q": nueva_posiciones,
              "a": _avisos_sin_revisar(main)}
    if huella_fichas != nueva_fichas:
        with _FICHAS_CANDADO:
            previas = _FICHAS_ENVIADAS.get(huella_fichas or "")
            _FICHAS_ENVIADAS.pop(nueva_fichas, None)
            _FICHAS_ENVIADAS[nueva_fichas] = {"jugadores": por_jugador, "orden": orden}
            while len(_FICHAS_ENVIADAS) > _FICHAS_MAXIMO:
                _FICHAS_ENVIADAS.pop(next(iter(_FICHAS_ENVIADAS)))
        if previas is None:
            salida["f"] = fichas
        else:
            salida["fd"] = [f for f in fichas if previas["jugadores"].get(str(f["user"])) != por_jugador[str(f["user"])]]
            if previas["orden"] != orden:
                salida["ids"] = orden
    if huella_posiciones != nueva_posiciones:
        # En el cable, cada posición es `[nº del jugador en el orden, Δlat, Δlon, edad]` respecto a la primera (`o`, en
        # 1e-5 grados): cifras de 3-4 dígitos en vez de 7 y un número en vez del id. Medido: 472 → ~250 B por sondeo.
        indice = {u: i for i, u in enumerate(orden)}
        if posiciones:
            base_lat, base_lon = posiciones[0][1], posiciones[0][2]
            salida["o"] = [base_lat, base_lon]
            salida["p"] = [[indice[str(u)], la - base_lat, lo - base_lon, edad] for u, la, lo, edad in posiciones]
        else:
            salida["p"] = []
    return salida


@router.post("/api/admin/mission-status")
async def admin_mission_status(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    if data.get("v") == 2:
        e, q = data.get("e"), data.get("q")
        respuesta = await run_in_threadpool(
            _estado_compacto, main, e if isinstance(e, str) else None, q if isinstance(q, str) else None
        )
    else:
        etag = data.get("etag")
        respuesta = await run_in_threadpool(_estado_con_huella, main, etag if isinstance(etag, str) else None)
    # 26/11: quién contesta (cambia en cada arranque). Si cambia, el panel reenvía sus últimas acciones con su `op_id`:
    # tras un cambio de servidor, la copia puede no tener lo último que se hizo.
    if isinstance(respuesta, dict):
        respuesta = {**respuesta, "servidor": _cambios_del_jugador.EPOCA}
    return respuesta


def _sospechas_de_trampa(main):
    import backend.app.runtime.anti_cheat as _anti_cheat

    cfg = main.load_config()
    perfiles_por_id = {p.get("id"): p for p in main.get_player_profiles(cfg)}
    sospechas = main.list_anti_cheat_suspicions()

    jugadores = []
    for profile_id, lista in sospechas.items():
        if not isinstance(lista, list) or not lista:
            continue
        perfil = perfiles_por_id.get(profile_id)
        desglose = _anti_cheat.count_by_severity(lista)
        jugadores.append({
            "user": profile_id,
            "display_name": (perfil or {}).get("display_name") or profile_id,
            # Compatibilidad con paneles viejos: "count" sigue siendo el
            # total (sospechas + info neutra).
            "count": len(lista),
            "suspicion_count": desglose["suspicion_count"],
            "info_count": desglose["info_count"],
            # Las más recientes primero: son las que importa mirar primero.
            # 24/11 (panel 2): sin coordenadas (el panel sólo enseña distancias y velocidades) ni claves vacías.
            "suspicions": [_aviso_para_el_panel(e) for e in list(reversed(lista))[:50]],
        })

    jugadores.sort(key=lambda item: item["suspicion_count"], reverse=True)

    return {
        "status": "ok",
        "server_ts": int(time.time()),
        "players": jugadores,
    }


def _aviso_para_el_panel(entrada):
    if not isinstance(entrada, dict):
        return entrada
    import backend.app.runtime.anti_cheat as _anti_cheat

    salida = {k: v for k, v in entrada.items() if v not in (None, "", {})}
    evidencia = entrada.get("evidence")
    if isinstance(evidencia, dict):
        limpia = {k: v for k, v in evidencia.items() if k not in _anti_cheat.CLAVES_CON_COORDENADAS and v is not None}
        if limpia:
            salida["evidence"] = limpia
        else:
            salida.pop("evidence", None)
    return salida


def _sospechas_con_huella(main, huella_del_panel=None):
    """La lista con su huella: si el panel ya la tiene, `sin_cambios` (unas decenas de bytes en vez de varios KB)."""
    datos = _sospechas_de_trampa(main)
    huella = _huella_de_seccion(datos["players"])
    if huella_del_panel and huella_del_panel == huella:
        return {"status": "sin_cambios", "etag": huella}
    datos["etag"] = huella
    return datos


@router.post("/api/admin/anti-cheat-flags")
async def admin_anti_cheat_flags(request: Request):
    """Sospechas de trampa anotadas por el servidor (ver runtime/anti_cheat.py).

    Sólo lectura: esto NUNCA toca la clasificación por sí solo. El organizador
    decide caso por caso, a mano, mirando el motivo y la prueba de cada
    sospecha -no hay aquí ningún botón que la aplique automáticamente-.
    """
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    etag = data.get("etag")
    return await run_in_threadpool(_sospechas_con_huella, main, etag if isinstance(etag, str) else None)


@router.post("/api/admin/listos")
async def admin_listos(request: Request):
    """Panel «¿Listo para salir?»: sólo lo que cambió desde `since` (ver runtime/listos.py). Unas decenas de bytes si
    nada cambió."""
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    return await run_in_threadpool(
        _listos.panel, main, data.get("since"), data.get("h"), data.get("mr"), _engine_version(main), data.get("pk")
    )


@router.post("/api/admin/listos/visto")
async def admin_listos_visto(request: Request):
    """«Lo he visto en su móvil»: deja anotada la comprobación a mano con la hora del organizador (`hora_ms`).
    Idempotente por `op_id` (la cola del panel lo reenvía igual si se perdió la respuesta)."""
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    usuario = _entradas.texto_seguro(data.get("user"), 120).strip()
    perfil = next((p for p in main.get_player_profiles() if usuario and str(p.get("id") or "") == usuario), None)
    if not perfil:
        raise HTTPException(status_code=404, detail="unknown player")
    op_id = _entradas.texto_seguro(data.get("op_id"), 80).strip()
    resultado = await run_in_threadpool(_listos.marcar_visto, main, str(perfil["id"]), data.get("hora_ms"), op_id)
    if not resultado.get("repetida"):
        _auditar(request, "listos_visto", str(perfil["id"]))
    return resultado


@router.post("/api/admin/anti-cheat-flags/revisar")
async def admin_revisar_sospecha(request: Request):
    """«Revisado» desde la tarjeta de un aviso (24/11, panel de campo): queda guardado y deja de contar en el botón
    «Avisos». `como` = «penalizado» cuando el organizador sumó tiempo desde el mismo aviso (el tiempo va aparte, por
    `jugador/tiempo`, con su cola y su `op_id`). Sólo marca: no toca la clasificación ni borra la prueba."""
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    usuario = _entradas.texto_seguro(data.get("profile_id"), 120).strip()
    motivo = _entradas.texto_seguro(data.get("reason"), 120).strip()
    try:
        cuando = int(data.get("at"))
    except (TypeError, ValueError):
        cuando = 0
    if not usuario or not motivo or cuando <= 0:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "faltan datos del aviso"})
    como = data.get("como") if data.get("como") in main._anti_cheat.COMO_SE_REVISO else "revisado"
    entrada = await run_in_threadpool(main._anti_cheat.mark_reviewed, main.ANTI_CHEAT_DB, usuario, cuando, motivo, como)
    if entrada is None:
        return JSONResponse(status_code=404, content={"status": "error", "detail": "ese aviso ya no existe"})
    _log.info("aviso revisado: %s %s (%s)", usuario, motivo, entrada.get("revisada_como"))
    return {
        "status": "ok",
        "profile_id": usuario,
        "revisada_en": entrada.get("revisada_en"),
        "revisada_como": entrada.get("revisada_como"),
        "sin_revisar": _avisos_sin_revisar(main),
    }


@router.post("/api/admin/stages")
async def get_stages(request: Request):
    """Los nodos tal como están guardados, y su huella (`stages_revision`).

    La respuesta ya no es la lista a pelo sino `{status, stages, stages_revision}`
    (el cliente del panel acepta las dos formas): la huella es lo que el panel
    manda de vuelta al guardar para que el servidor detecte un guardado que
    pisaría el de otra pestaña.
    """
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(
            status_code=403,
            content={"status": "error", "detail": "bad password"}
        )

    if main.admin_password_change_required():
        return JSONResponse(
            status_code=403,
            content={"status": "error", "detail": "password change required"}
        )

    def _leer():
        nodos = main.load_stages(main.STAGES_DB)
        revision = _revisiones.admin_stages_revision(nodos)
        return JSONResponse(
            {"status": "ok", "stages": nodos, "stages_revision": revision},
            # Por si un cliente sólo mira cabeceras.
            headers={"X-Stages-Revision": revision},
        )

    return await run_in_threadpool(_leer)


def _ajuste_invalido(campo, mensaje):
    """400 que el panel enseña al organizador cuando un ajuste no se puede leer (y no se guarda nada)."""
    _log.warning("save-config rechazado: %s inválido", campo)
    return JSONResponse(
        status_code=400,
        content={"status": "error", "detail": f"invalid_{campo}", "reason": f"invalid_{campo}", "message": mensaje},
    )


@router.post("/api/admin/save-config")
async def save_config_endpoint(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    if (bloqueo := _congelada(main)):
        return bloqueo

    # Sólo vale `{"config": {...}}`. Antes `data.get("config") or {}` aceptaba
    # cualquier cuerpo, no cambiaba nada y contestaba «ok»: el panel probaba tres
    # formas distintas y daba por bueno el primer «ok» aunque no se hubiera
    # guardado nada (caza de fallos A3).
    incoming = data.get("config")
    if not isinstance(incoming, dict):
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "detail": "missing_config",
                "reason": "missing_config",
                "message": 'El cuerpo tiene que ser {"config": {...}}.',
            },
        )
    # 23/11 (auditoría de seguridad, M2): la clave de misión se aceptaba con cualquier longitud («a» valía). Ahora, como
    # la contraseña del panel, 10 caracteres como poco. Se mira ANTES de guardar nada; la cadena vacía sigue siendo
    # «quitar la clave».
    if "mission_pass" in incoming:
        nueva_clave = _as_str(incoming.get("mission_pass")).strip()
        if nueva_clave and len(nueva_clave) < MIN_CLAVE_DE_MISION:
            return JSONResponse(
                status_code=400,
                content={
                    "status": "error",
                    "detail": "Mission key must be at least %d characters long." % MIN_CLAVE_DE_MISION,
                    "reason": "mission_pass_too_short",
                    "message": "La clave de misión tiene que tener al menos %d caracteres." % MIN_CLAVE_DE_MISION,
                },
            )
    cfg = main.load_config()
    # 24/11 (H4): la misma regla de «débil» que la contraseña del panel, sólo si la clave CAMBIA (la guardada sigue).
    if "mission_pass" in incoming:
        nueva_clave = _as_str(incoming.get("mission_pass")).strip()
        contexto = _contexto_de_claves({**cfg, **{k: incoming.get(k) for k in ("site_name", "admin_title") if k in incoming}})
        if (
            nueva_clave
            and nueva_clave != _as_str(cfg.get("mission_pass")).strip()
            and main.is_weak_admin_password(nueva_clave, contexto)
        ):
            return JSONResponse(
                status_code=400,
                content={
                    "status": "error",
                    "detail": "Mission key is too weak. Avoid common words or simple patterns.",
                    "reason": "mission_pass_weak",
                    "message": "La clave de misión es demasiado fácil: evita palabras comunes, series (1234…, qwerty…) "
                    "y el nombre de la misión.",
                },
            )

    updated = {
        **cfg,
        "site_name": _as_str(incoming.get("site_name") if "site_name" in incoming else cfg.get("site_name")).strip() or TEXTOS_POR_DEFECTO["site_name"],
        "admin_title": _as_str(incoming.get("admin_title") if "admin_title" in incoming else cfg.get("admin_title")).strip() or TEXTOS_POR_DEFECTO["admin_title"],
        "admin_subtitle": _as_str(incoming.get("admin_subtitle") if "admin_subtitle" in incoming else cfg.get("admin_subtitle")).strip() or TEXTOS_POR_DEFECTO["admin_subtitle"],
        "login_title": _as_str(incoming.get("login_title") if "login_title" in incoming else cfg.get("login_title", "")).strip(),
        "login_subtitle": _as_str(incoming.get("login_subtitle") if "login_subtitle" in incoming else cfg.get("login_subtitle", TEXTOS_POR_DEFECTO["login_subtitle"])).strip(),
        "login_instructions": _as_str(incoming.get("login_instructions") if "login_instructions" in incoming else cfg.get("login_instructions", "")).strip(),
        "story_title": _as_str(incoming.get("story_title") if "story_title" in incoming else cfg.get("story_title", "")).strip(),
        "story_text": _as_str(incoming.get("story_text") if "story_text" in incoming else cfg.get("story_text", "")).strip(),
        "prologue_title": _as_str(incoming.get("prologue_title") if "prologue_title" in incoming else cfg.get("prologue_title", "")).strip(),
        "prologue_subtitle": _as_str(incoming.get("prologue_subtitle") if "prologue_subtitle" in incoming else cfg.get("prologue_subtitle", "")).strip(),
        "prologue_body": _as_str(incoming.get("prologue_body") if "prologue_body" in incoming else cfg.get("prologue_body", "")).strip(),
        "prologue_image_url": _as_str(incoming.get("prologue_image_url") if "prologue_image_url" in incoming else cfg.get("prologue_image_url", "")).strip(),
        "mapbox_token": _as_str(incoming.get("mapbox_token") if "mapbox_token" in incoming else cfg.get("mapbox_token", "")).strip(),
        "mapbox_style": _as_str(incoming.get("mapbox_style") if "mapbox_style" in incoming else cfg.get("mapbox_style", "")).strip(),
        # Fecha desde la que se puede completar un nodo (ver
        # runtime/mission_schedule.py). Vacío = sin bloqueo.
        "ui_lang": main.normalize_ui_lang(incoming.get("ui_lang") if "ui_lang" in incoming else cfg.get("ui_lang", "es")),
        "mission_launch_at": _as_str(incoming.get("mission_launch_at") if "mission_launch_at" in incoming else cfg.get("mission_launch_at", "")).strip(),
        # «Exigir proximidad en el servidor» (runtime/proximidad.py): apagado por
        # defecto; sin la clave en el cuerpo no se toca.
        "require_server_proximity": (
            _as_bool(incoming.get("require_server_proximity"))
            if "require_server_proximity" in incoming
            else bool(cfg.get("require_server_proximity"))
        ),
        # 13/11: caducidad de los rastros GPS (runtime/caducidad_de_rastros.py). Apagada por defecto; encenderla exige
        # la confirmación nominal (más abajo, junto a los demás rechazos), porque borra solo datos ya guardados.
        "position_expiry_enabled": bool(cfg.get("position_expiry_enabled")) if "position_expiry_enabled" not in incoming
        else _as_bool(incoming.get("position_expiry_enabled")),
        # Días que se guardan las fotos de las pruebas con sus coordenadas (fase 3; 0 = sin caducidad).
        "field_proof_retention_days": main.dias_de_retencion(
            incoming if "field_proof_retention_days" in incoming else cfg
        ),
    }

    # 14/11: una fecha de salida que no se puede leer se interpretaba como «sin bloqueo» y se decía «guardado».
    if updated["mission_launch_at"] and _mission_schedule.parse_launch_at(updated["mission_launch_at"]) is None:
        return _ajuste_invalido("mission_launch_at", "La fecha de salida no es válida (usa el selector de fecha y hora).")

    # 14/11: el token de Mapbox del ENTORNO lo copia `load_config` al cfg; guardarlo escribiría en data/config.json un secreto
    # que no es del organizador. Si es el mismo, no se guarda.
    _env_token = os.getenv("VITE_MAPBOX_TOKEN") or os.getenv("MAPBOX_TOKEN")
    if _env_token and updated.get("mapbox_token") == _env_token:
        updated.pop("mapbox_token", None)

    if updated["position_expiry_enabled"] and not cfg.get("position_expiry_enabled"):
        if _as_str(incoming.get("position_expiry_confirm")).strip() != CONFIRMACION_BORRADO:
            return _ajuste_invalido(
                "position_expiry_enabled",
                "Encender la caducidad de los rastros GPS borra datos ya guardados: escribe %s para confirmarlo."
                % CONFIRMACION_BORRADO,
            )

    raw_center = incoming.get("map_center")
    if isinstance(raw_center, list) and len(raw_center) == 2:
        try:
            lat = float(raw_center[0])
            lon = float(raw_center[1])
        except (ValueError, TypeError):
            return _ajuste_invalido("map_center", "El centro del mapa no es válido (latitud y longitud en números).")
        # Mismos rangos que el panel (adminConfigVerify.ts): una llamada directa no debe saltárselos.
        if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
            return _ajuste_invalido("map_center", "El centro del mapa no es válido (latitud entre -90 y 90, longitud entre -180 y 180).")
        updated["map_center"] = [lat, lon]

    # Vacío = «no tocar»; con algo que no es un número se avisa en vez de decir «guardado» sin haberlo guardado.
    if incoming.get("map_zoom") not in (None, ""):
        try:
            zoom = int(incoming["map_zoom"])
        except (ValueError, TypeError, OverflowError):
            return _ajuste_invalido("map_zoom", "El zoom del mapa tiene que ser un número entero.")
        if not 1 <= zoom <= 22:
            return _ajuste_invalido("map_zoom", "El zoom del mapa tiene que estar entre 1 y 22.")
        updated["map_zoom"] = zoom

    if incoming.get("player_theme") is not None:
        updated["player_theme"] = main.normalize_player_theme(incoming["player_theme"])

    # Jugadores y sus fichas.
    #
    # Esto NO estaba: la respuesta se armaba campo a campo y ni "players" ni
    # "player_profiles" se copiaban nunca, así que {**cfg} devolvía siempre la
    # lista vieja. El panel enviaba los cambios, el servidor contestaba "ok" y
    # los descartaba: los jugadores nuevos desaparecían al recargar y las fotos
    # subidas desde administración no llegaban a guardarse, por eso no salían
    # ni en el login, ni en el mapa, ni en la clasificación.
    avisos_de_perfiles = {}
    guardados = {
        _as_str(p.get("id")).strip() for p in (cfg.get("player_profiles") or []) if isinstance(p, dict)
    }
    fotos_guardadas = {
        _as_str(p.get("id")).strip(): _as_str(p.get("avatar_url"))
        for p in (cfg.get("player_profiles") or [])
        if isinstance(p, dict)
    }
    perfiles = _normalize_incoming_profiles(incoming.get("player_profiles"), avisos_de_perfiles, guardados, fotos_guardadas)
    crudos = incoming.get("player_profiles")
    if isinstance(crudos, list):
        repetidos = nombres_repetidos([p for p in crudos[:MAX_PERFILES] if isinstance(p, dict)])
    else:
        repetidos = nombres_repetidos([{"id": i} for i in incoming.get("players") or [] if isinstance(i, str)])
    if repetidos:
        return _ajuste_invalido(
            "player_profiles",
            "Hay jugadores con el mismo nombre (sin contar mayúsculas, tildes ni espacios): "
            + "; ".join(" y ".join(f"«{n}»" for n in par) for par in repetidos)
            + ". Cambia uno para que se distingan. No se ha guardado nada.",
        )
    if perfiles is not None:
        updated["player_profiles"] = perfiles
        updated["players"] = [p["id"] for p in perfiles]
    elif isinstance(incoming.get("players"), list):
        ids = []
        for item in incoming["players"]:
            texto = _as_str(item).strip()[:120]
            if texto and texto not in ids:
                ids.append(texto)
        if ids:
            updated["players"] = ids

    main.save_config(updated)
    # El centro del mapa puede haber cambiado: la zona de teselas se recalcula.
    _teselas.olvidar_area()
    if perfiles is not None:
        # 24/11: quien tenga la ficha cambiada (nombre, color, foto…) se entera en segundos, no los demás.
        fichas_antes = {_as_str(p.get("id")).strip(): p for p in (cfg.get("player_profiles") or []) if isinstance(p, dict)}
        for perfil in perfiles:
            if fichas_antes.get(perfil["id"]) != perfil:
                _cambios_del_jugador.marcar(perfil["id"])
    if _as_str(updated.get("mission_launch_at")) != _as_str(cfg.get("mission_launch_at")):
        # 24/12: como en «Dar la salida»: quien espera con la cortina puesta se entera ya de la hora nueva.
        for perfil in main.get_player_profiles(updated):
            if perfil.get("id"):
                _cambios_del_jugador.marcar(str(perfil["id"]))

    # La clave de misión NO va en config.json: se guarda cifrada aparte. Sólo
    # se toca si el panel manda la llave `mission_pass` de forma explícita.
    # Cadena vacía = quitar la puerta; ausente = no tocar nada.
    if "mission_pass" in incoming:
        await run_in_threadpool(main.set_mission_password, incoming.get("mission_pass"))

    _auditar(
        request,
        "guardar_ajustes",
        detalle={
            # Sólo QUÉ campos llegaron (nunca el valor de la clave de misión).
            "campos": sorted(str(k) for k in incoming.keys())[:40],
            "inicio_programado": updated.get("mission_launch_at") or "",
            "jugadores": len(updated.get("players") or []),
        },
    )
    respuesta = {
        "status": "ok",
        "mission_pass_enabled": main.mission_gate_enabled(),
        "mission_pass_huella": main.huella_de_clave_de_mision(),
        # 03/12: si la fija el entorno, quitarla aquí dura hasta el próximo reinicio del servidor (el panel lo avisa).
        "mission_pass_from_env": bool(getattr(main, "CLAVE_TEMPORAL", "")),
    }
    if perfiles is not None:
        # Con los PIN puestos, quien se acaba de añadir no tiene el suyo y no puede entrar: el panel lo avisa al
        # guardar (revisión 24/10). Sólo al guardar jugadores; los demás ajustes no cambian quién falta.
        respuesta["jugadores_sin_pin"] = _estado_de_los_pines(main)["sin_pin"]
        if avisos_de_perfiles:
            # Lo que se dejó fuera al guardar (13/11): el panel lo enseña en vez de decir «guardado» sin más.
            respuesta["descartados"] = avisos_de_perfiles
    return respuesta


#: 03/12: las acciones de misión del panel (quitar la clave, dar la salida) se aplican de una en una: dos reintentos del
#: mismo `op_id` a la vez no se cruzan.
_CERROJO_MISION = threading.Lock()
_ACCIONES_DE_MISION = ("quitar_clave", "salida", "congelar", "descongelar")
#: 04/12: lo que hay que escribir para descongelar (lo pide también el servidor, no sólo el panel).
PALABRA_PARA_DESCONGELAR = "CAMBIAR"


def _aplicar_accion_de_mision(main, accion, op_id, hace_ms=0):
    """Aplica `accion` UNA vez por `op_id` y devuelve el estado de la puerta y de la salida (unas decenas de bytes).

    Idempotente: un reintento con el mismo `op_id` (respuesta perdida con poca cobertura) contesta lo que ya se hizo y NO
    vuelve a aplicarlo. Importa con la clave: si entre el primer envío y el reintento el organizador puso una clave nueva,
    el reintento no la quita.
    """
    def _estado():
        from backend.app.runtime import codigo_de_salida as _codigo_de_salida

        cfg = main.load_config()
        return {
            "mission_pass_enabled": main.mission_gate_enabled(),
            "mission_pass_from_env": bool(getattr(main, "CLAVE_TEMPORAL", "")),
            "mission_launch_at": _as_str(cfg.get("mission_launch_at")),
            "mision_congelada": mision_congelada_desde(main),
            # 04/12: para dictarlo si en la salida no hay cobertura (ver codigo_de_salida.py).
            "salida_codigo": (_codigo_de_salida.asegurar(main) or {}).get("codigo", ""),
        }

    with _CERROJO_MISION:
        previa = _operaciones.buscar(main.ADMIN_OPS_DB, op_id, "*mision*", accion) if op_id else None
        if previa is not None:
            # El estado de AHORA, no el anotado: si entretanto se puso otra clave, el panel tiene que verla puesta.
            return {**previa, **_estado(), "repetida": True}
        if accion == "quitar_clave":
            main.set_mission_password("")
        elif accion in ("congelar", "descongelar"):
            cfg = main.load_config()
            if accion == "descongelar":
                cfg.pop("mision_congelada", None)
            elif not mision_congelada_desde(main):
                # Ya congelada: se queda la hora de la primera vez.
                cfg["mision_congelada"] = {"desde": _ahora_en_madrid().isoformat(timespec="seconds")}
            main.save_config(cfg)
        else:
            # La hora la pone el servidor: un móvil con el reloj mal no deja la salida en el futuro.
            cfg = main.load_config()
            cfg["mission_launch_at"] = _mission_schedule.hora_de_la_salida(
                cfg.get("mission_launch_at"), _ahora_en_madrid(), hace_ms
            ).isoformat(timespec="seconds")
            main.save_config(cfg)
            # 04/12: los móviles con algo de red esperan la escucha de cambios: se despiertan ya y piden la config.
            for perfil in main.get_player_profiles(cfg):
                if perfil.get("id"):
                    _cambios_del_jugador.marcar(str(perfil["id"]))
        resultado = {"status": "ok", "accion": accion, **_estado()}
        if op_id:
            _operaciones.anotar(main.ADMIN_OPS_DB, op_id, "*mision*", accion, resultado)
    return {**resultado, "repetida": False}


@router.post("/api/admin/accion-de-mision")
async def admin_accion_de_mision(request: Request):
    """03/12: las acciones críticas de la misión con cobertura mínima: una petición de ~100 B y una respuesta de ~250 B,
    sin releer la vista general. `quitar_clave` abre la entrada a todos; `salida` pone la salida AHORA (hora del servidor).
    Con `op_id` (lo pone la cola del panel) un reintento no repite nada."""
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    accion = _as_str(data.get("accion")).strip()
    if accion not in _ACCIONES_DE_MISION:
        return _error(400, "invalid action", "Esa acción no existe.")
    if accion == "descongelar" and _as_str(data.get("palabra")).strip().upper() != PALABRA_PARA_DESCONGELAR:
        return _error(400, "palabra", f"Para desbloquear la misión hay que escribir {PALABRA_PARA_DESCONGELAR}.")
    op_id = _operaciones.id_valido(data.get("op_id"))
    try:
        resultado = await run_in_threadpool(
            _aplicar_accion_de_mision, main, accion, op_id, _entradas.entero_seguro(data.get("hace_ms"), 0)
        )
    except _operaciones.OperacionReutilizada:
        return _error(409, "op_id reused", "Esa operación ya se había enviado con otros datos.")
    if not resultado.get("repetida"):
        nombre = {"quitar_clave": "quitar_clave_de_mision", "salida": "dar_la_salida",
                  "congelar": "congelar_mision", "descongelar": "descongelar_mision"}[accion]
        _auditar(request, nombre, detalle={"inicio": resultado.get("mission_launch_at") or "",
                                           "congelada_desde": resultado.get("mision_congelada") or ""})
    return resultado


def _perfil_conocido(main, user):
    """¿Es `user` el id de un jugador de la ficha? (13/11: restaurar/reiniciar un id inventado dejaba estados fantasma)."""
    ids = {_as_str((p or {}).get("id")).strip() for p in main.get_player_profiles(main.load_config())}
    return user in ids


@router.post("/api/reset")
async def reset(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    user = _as_str(data.get("user")).strip()
    if not user:
        raise HTTPException(status_code=400, detail="user is required")
    if not _perfil_conocido(main, user):
        raise HTTPException(status_code=404, detail="unknown profile")

    # El mismo reinicio que el del panel de perfiles, no una versión corta.
    # Aquí sólo se bajaba el nivel, y eso no llega al móvil: ver
    # `reiniciar_jugador_por_completo`.
    def _reiniciar():
        main.set_player_progress_level(user, 0)
        reiniciar_jugador_por_completo(main, user)
        _equipos.reabrir_si_nadie_ha_empezado(main)

    await run_in_threadpool(_bajo_el_candado_del_jugador, main, user, _reiniciar)
    _auditar(request, "jugador:reset_profile", user)
    return {"status": "ok"}


def _mochila_saneada(main, profile_id):
    """La mochila guardada de un jugador, con la forma que esperan las acciones.

    Una mochila sin `items`, con `items` que no es una lista o con elementos que
    no son objetos rompía `give_item`/`remove_item` con un 500 (caza de fallos S16).
    """
    from backend.app.runtime import mochila as _mochila

    guardada = main.load_inventory_state().get(profile_id)
    return _mochila.sanear_mochila(guardada if isinstance(guardada, dict) else {"user": profile_id})


@router.post("/api/admin/profile-action")
async def admin_profile_action(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        return JSONResponse(
            status_code=403,
            content={"status": "error", "detail": "bad password"}
        )

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    profile_id = _as_str(data.get("profile_id")).strip()
    accion_cruda = _as_str(data.get("action")).strip()
    action = accion_cruda.lower()
    # El id del objeto conserva sus mayúsculas: pasar toda la acción a
    # minúsculas entregaba «llave_Dorada» como «llave_dorada», otro objeto que
    # ningún nodo pide.
    for prefijo in ("give_item:", "remove_item:"):
        if action.startswith(prefijo):
            action = prefijo + accion_cruda[len(prefijo):].strip()
    # Cuántas unidades da «Dar objeto» (1-99). Sin decir, las que entrega el
    # nodo de donde sale el objeto.
    cantidad_pedida = _entradas.entero_seguro(data.get("quantity"), 0, minimo=0, maximo=99)

    allowed_actions = {
        "reset_profile",
        "level_prev",
        "level_next",
        "mark_finished",
        "clear_inventory",
        "restore_node",
    }

    if action not in allowed_actions and not action.startswith("give_item:") and not action.startswith("remove_item:"):
        return _error(400, "invalid action", "Esa acción no existe.")

    if action.startswith("give_item:") or action.startswith("remove_item:"):
        # 13/11: el id del objeto se acepta tal cual en «Escribir ID manualmente»; sin límite se colaban ids de
        # longitud absurda o con caracteres de control en la mochila del jugador.
        objeto = action.split(":", 1)[1]
        if not objeto or len(objeto) > 80 or any(ord(c) < 32 or ord(c) == 127 for c in objeto):
            return _error(400, "invalid item id", "El identificador del objeto no es válido (máximo 80 caracteres y sin símbolos raros).")

    cfg = main.load_config()
    profiles = {
        _as_str((p or {}).get("id")).strip(): (p or {})
        for p in main.get_player_profiles(cfg)
    }

    if not profile_id or profile_id not in profiles:
        return _error(404, "unknown profile", "Ese jugador no existe.")

    # 15/11: el tiempo que se cobra al saltar nodos lo elige el organizador (ver TIEMPO_MAXIMO_DE_SALTO_MS).
    modo_de_tiempo = _as_str(data.get("tiempo_modo")).strip().lower() or "ninguno"
    if modo_de_tiempo not in _MODOS_DE_TIEMPO:
        return _error(400, "invalid tiempo_modo", "El tiempo a cobrar debe ser «ninguno», «respaldo» o «cifra».")
    tiempo_ms = (
        _entradas.entero_seguro(data.get("tiempo_ms"), 0, minimo=0, maximo=TIEMPO_MAXIMO_DE_SALTO_MS)
        if modo_de_tiempo == "cifra"
        else 0
    )
    # 24/11: el tiempo jugado de UN nodo. Con `nodo_id` (el nodo que el organizador tenía delante al pulsar), si el
    # jugador ya va por otro (lo superó él mientras la acción esperaba en la cola) no se aplica a un nodo equivocado.
    nodo_esperado = ""
    if modo_de_tiempo == "nodo":
        if action != "level_next":
            return _error(400, "invalid tiempo_modo", "El tiempo jugado sólo se apunta con «+1 nodo».")
        tiempo_ms = _tiempo_de_nodo_pedido(data.get("tiempo_ms"))
        if isinstance(tiempo_ms, str):
            return _error(400, "invalid tiempo_ms", tiempo_ms)
        nodo_esperado = _entradas.texto_seguro(data.get("nodo_id"), 64).strip()
    tiempo = (modo_de_tiempo, tiempo_ms)
    motivo = _entradas.texto_seguro(data.get("motivo"), 120).strip()
    # 26/11: un REENVÍO del panel tras un cambio de servidor trae el nodo en que estaba el jugador al pulsar. Si ya va
    # por otro (lo superó él o ya se aplicó), no se toca nada: el panel lo olvida sin ruido.
    nivel_antes = None
    if data.get("reenvio") is True and action in ("level_next", "level_prev", "mark_finished"):
        nivel_antes = _entradas.entero_seguro(data.get("nivel_antes"), -1, minimo=-1, maximo=10_000)
        if nivel_antes < 0:
            nivel_antes = None

    # 14/11: con `op_id` (lo genera el panel UNA vez por pulsación) un reintento tras una respuesta perdida devuelve
    # lo que ya se hizo en vez de repetirlo («+1 nodo» no sube dos).
    op_id = _operaciones.id_valido(data.get("op_id"))
    try:
        resultado = await run_in_threadpool(
            _bajo_el_candado_del_jugador, main, profile_id, _aplicar_una_vez, main, profile_id, action, cantidad_pedida, op_id, tiempo,
            nodo_esperado, nivel_antes,
        )
    except _operaciones.OperacionReutilizada:
        return _error(409, "op_id reused", "Esa operación ya se había enviado con otros datos. Comprueba el estado del jugador antes de repetirla.")
    except _AvanceRechazado as rechazo:
        return _error(rechazo.status, rechazo.detail, rechazo.mensaje)
    if not resultado.get("repetida"):
        _auditar(
            request,
            f"jugador:{action}"[:60],
            profile_id,
            {
                "nivel_antes": resultado.get("previous_level"),
                "nivel_despues": resultado.get("level"),
                "tiempo_cobrado_ms": resultado.get("tiempo_cobrado_ms", 0),
                **({"tiempo_del_nodo_ms": resultado["tiempo_del_nodo_ms"]} if resultado.get("tiempo_del_nodo_ms") else {}),
                **({"cantidad": cantidad_pedida} if cantidad_pedida else {}),
                **({"motivo": motivo} if motivo else {}),
            },
        )
        _huella_en_el_registro(main, profile_id, action, resultado, motivo)
    return resultado


def _huella_en_el_registro(main, profile_id, accion, resultado, motivo=""):
    """Cada acción del organizador sobre un jugador queda en el Registro de partida (15/11): nivel antes y después,
    tiempo cobrado o devuelto, lo entregado y el motivo. Sin datos personales: ids, cifras y claves. Nunca lanza."""
    try:
        main.match_log_record(
            "accion_de_admin",
            profile_id,
            payload={
                "accion": _as_str(accion)[:60],
                "nivel_antes": resultado.get("previous_level"),
                "nivel_despues": resultado.get("level"),
                "tiempo_cobrado_ms": resultado.get("tiempo_cobrado_ms", 0),
                "tiempo_devuelto_ms": resultado.get("tiempo_devuelto_ms", 0),
                # 24/11: «avance del organizador»: el tiempo jugado de un nodo apuntado a mano, y el que borra retroceder.
                **(
                    {
                        "avance_del_organizador": True,
                        "node_id": resultado.get("nodo_cronometrado"),
                        "tiempo_del_nodo_ms": resultado.get("tiempo_del_nodo_ms", 0),
                    }
                    if resultado.get("avance_del_organizador")
                    else {}
                ),
                **({"tiempo_borrado_ms": resultado["tiempo_borrado_ms"]} if resultado.get("tiempo_borrado_ms") else {}),
                "entregado": [
                    {"item_id": e.get("item_id"), "quantity": e.get("quantity")}
                    for e in (resultado.get("entregado") or [])[:10]
                    if isinstance(e, dict)
                ],
                "desbloqueos": [d.get("clave") for d in (resultado.get("desbloqueos") or [])[:10] if isinstance(d, dict)],
                **({"motivo": motivo} if motivo else {}),
            },
            profile=main.resolve_known_player_profile(profile_id),
        )
    except Exception:  # noqa: BLE001 - anotar no puede tumbar la acción
        logging.getLogger(__name__).exception("registro: no se pudo anotar la acción de admin")


def estado_del_jugador(main, profile_id):
    """Cómo ha quedado un jugador tras una acción del panel: su ficha resumida (la misma de la vista general) y sus
    tiempos. Va en la respuesta para que el panel NO tenga que volver a pedir la vista general entera (con poca
    cobertura eran decenas de KB y segundos por cada pulsación)."""
    cfg = main.load_config()
    perfil = next(
        (p for p in main.get_player_profiles(cfg) if _as_str((p or {}).get("id")).strip() == profile_id), None
    )
    salida = {}
    if perfil is not None:
        resumen = main._admin_react_profile_summary(
            perfil, main.load_player_progress(), main.load_live_positions(), main.load_inventory_state()
        )
        resumen.pop("avatar_url", None)
        salida["perfil"] = resumen
    entrada = main.load_player_timers().get(profile_id)
    entrada = entrada if isinstance(entrada, dict) else {}
    salida["tiempo"] = {
        "total_time_ms": main._player_timers.total_de_la_entrada(entrada),
        "penalties_ms": int(entrada.get("penalties_ms") or 0),
        "ajuste_admin_ms": int(entrada.get("ajuste_admin_ms") or 0),
    }
    return salida


def _clave_de_operacion(action, tiempo):
    """Lo que identifica una operación: la acción y, al saltar nodos, el tiempo elegido. Reintentar el MISMO `op_id`
    con otro tiempo no es un reintento (`OperacionReutilizada`)."""
    if action in ("level_next", "mark_finished"):
        modo, cifra = tiempo or ("ninguno", 0)
        return f"{action}|{modo}|{cifra if modo in ('cifra', 'nodo') else 0}"[:60]
    return action


def _aplicar_una_vez(main, profile_id, action, cantidad_pedida, op_id, tiempo=None, nodo_esperado="", nivel_antes=None):
    """`_aplicar_accion_de_perfil` una sola vez por `op_id`; el resto de veces, el resultado anotado.

    `nivel_antes` (sólo en un reenvío tras un cambio de servidor): si el jugador ya no está en ese nodo, `_AvanceRechazado`
    sin tocar nada. Se mira DESPUÉS de buscar el `op_id`: donde ya se aplicó, el reenvío contesta «repetida»."""
    clave = _clave_de_operacion(action, tiempo)
    previa = _operaciones.buscar(main.ADMIN_OPS_DB, op_id, profile_id, clave) if op_id else None
    if previa is not None:
        resultado = {**previa, "repetida": True}
    else:
        if nivel_antes is not None:
            ahora = main.get_player_progress_level(profile_id, 0)
            if ahora != nivel_antes:
                raise _AvanceRechazado(
                    409, "stale", f"El jugador ya no está en ese nodo (ahora va por el {ahora + 1}): no se ha tocado nada."
                )
        resultado = _aplicar_accion_de_perfil(main, profile_id, action, cantidad_pedida, tiempo, nodo_esperado)
        if op_id:
            _operaciones.anotar(main.ADMIN_OPS_DB, op_id, profile_id, clave, resultado)
    return {**resultado, **estado_del_jugador(main, profile_id)}


def _anotar_evento_de_mochila(main, profile_id, item_id, label, cantidad, accion, grant_id=None, mensaje=""):
    """Lo que hace el panel con la mochila queda también en el registro de eventos.

    La copia de la mochila la reescribe el móvil cada vez que sube la suya: un
    objeto dado desde el panel sólo en la copia se perdía en la siguiente
    subida y, si el móvil ya tenía ese objeto, nunca le llegaba la unidad de
    más (sólo se incorporan ids nuevos). Como evento cuenta siempre en el
    servidor y viaja al móvil como entrega con su `grant_id`.
    """
    import secrets

    return main.append_event(
        main.EVENT_LOG_DB,
        {
            "type": "inventory_item_collected" if accion == "collected" else "inventory_item_used",
            "status": "synced",
            "source": "admin",
            "user": profile_id,
            "team_id": profile_id,
            "node_id": "",
            "payload": {
                "inventory_item_id": item_id,
                "inventory_label": label or item_id,
                "inventory_message": mensaje,
                "inventory_action": accion,
                "inventory_quantity": max(1, int(cantidad or 1)),
                "grant_id": grant_id or f"admin:{secrets.token_hex(6)}",
            },
        },
    )


def _unidades_que_entrega(stage):
    """Cuántas unidades da el nodo del que sale un objeto (coleccionable o premio)."""
    if not isinstance(stage, dict):
        return 1
    premio = stage.get("reward") if isinstance(stage.get("reward"), dict) else {}
    config = _config_del_nodo(stage)
    for valor in (stage.get("physical_item_quantity"), config.get("physical_item_quantity"), premio.get("quantity")):
        try:
            numero = int(valor)
        except (TypeError, ValueError):
            continue
        if numero > 0:
            return min(99, numero)
    return 1


def _dict(valor):
    return valor if isinstance(valor, dict) else {}


def _config_del_nodo(stage):
    """La config efectiva: `normalize_stage` la mueve a `interaction.config` y deja `config` en None."""
    return {**_dict(_dict(stage.get("interaction")).get("config")), **_dict(stage.get("config"))} if isinstance(stage, dict) else {}


def _nombre_del_nodo(stage):
    if not isinstance(stage, dict):
        return ""
    return _as_str(stage.get("title") or _dict(stage.get("presentation")).get("title") or stage.get("id")).strip()


def _nodo_para_el_panel(stages, nivel):
    """Un nodo como lo cuenta el panel: «Nodo {indice} de {total}» (1-based) y su nombre. Con el nivel al final
    (partida terminada) es el último nodo y `terminado` va a true."""
    total = len(stages)
    if not total:
        return {"indice": 0, "total": 0, "nombre": "", "terminado": False}
    nivel = max(0, int(nivel))
    return {
        "indice": min(nivel + 1, total),
        "total": total,
        "nombre": _nombre_del_nodo(stages[min(nivel, total - 1)]),
        "terminado": nivel >= total,
    }


def _es_coleccionable(stage):
    """¿Este nodo es un coleccionable? Mismo criterio que el motor (`core_engine`): casilla de mapa en el nodo o en su
    config, clase física «collectible», o un QR coleccionable con objeto."""
    if not isinstance(stage, dict):
        return False
    config = _config_del_nodo(stage)
    config_juego = _dict(_dict(stage.get("minigame")).get("config"))
    clase = _as_str(
        stage.get("physical_node_kind") or stage.get("physical_item_kind")
        or config.get("physical_node_kind") or config.get("physical_item_kind")
    ).strip().lower()
    if (
        _as_bool(stage.get("is_map_collectible"))
        or _as_bool(config.get("is_map_collectible"))
        or _as_bool(config_juego.get("is_map_collectible"))
        or "collectible" in clase
        or "coleccionable" in clase
    ):
        return True
    juego = _as_str(config.get("game_id") or config_juego.get("game_id")).strip().lower()
    return juego == "qr_collectible" and bool(_stage_item_id(stage))


def _es_pegatina_con_objeto(stage):
    """¿Nodo de pegatina QR que da un objeto al superarse? Mismo criterio que `objetoDePegatina` del móvil: clase
    coleccionable, pista o extra, no de mapa, con pegatina y con el id del objeto."""
    if not isinstance(stage, dict):
        return False
    config = _config_del_nodo(stage)
    fisico = _dict(stage.get("physical_qr"))
    clase = _as_str(stage.get("physical_node_kind") or stage.get("physical_item_kind") or fisico.get("kind")).strip().lower()
    if clase not in ("collectible", "clue", "bonus"):
        return False
    if _as_bool(stage.get("is_map_collectible")) or _as_bool(config.get("is_map_collectible")):
        return False
    if not (stage.get("qr_payload") or stage.get("qr_hashes") or stage.get("physical_qr") or config.get("qr_payload")):
        return False
    return bool(_stage_item_id(stage))


def _alinear_copia_de_mochila(main, profile_id, item_id, label):
    """Deja la copia de la mochila (la que ve el panel) con las unidades que cuenta el servidor: eventos + copia -
    gastado. Es lo que el móvil recibe en /api/game, así que panel y móvil dicen lo mismo."""
    eventos, copia = main._eventos_y_copia_de_mochila(profile_id)
    total = main._mochila.contar_objeto(eventos, copia, profile_id, item_id)
    if total <= 0:
        return
    inventario = _mochila_saneada(main, profile_id)
    existente = next((i for i in inventario["items"] if i.get("item_id") == item_id), None)
    if existente:
        existente["quantity"] = total
        existente["state"] = "collected"
        if not existente.get("label") or existente.get("label") == item_id:
            existente["label"] = label
    else:
        inventario["items"].append({"item_id": item_id, "label": label, "state": "collected", "quantity": total})
    main.save_player_inventory(profile_id, inventario, desde_admin=True)


def _dar_objeto_unico(main, profile_id, item_id, label, unidades, grant_id, equivalentes=(), mensaje=""):
    """Entrega un objeto de un nodo UNA vez por `grant_id` (`collect:<nodo>`, el mismo que usa el móvil al recogerlo):
    si el móvil ya lo había recogido, no se duplica. `equivalentes` son otras claves que cuentan como la misma entrega.
    Devuelve False si ya estaba entregado."""
    eventos, copia = main._eventos_y_copia_de_mochila(profile_id)
    marca = main._mochila.marca_de_inventario(copia)
    if any(main._mochila.ya_entregado(eventos, clave, marca) for clave in (grant_id, *equivalentes)):
        return False
    _anotar_evento_de_mochila(main, profile_id, item_id, label, unidades, "collected", grant_id=grant_id, mensaje=mensaje)
    _alinear_copia_de_mochila(main, profile_id, item_id, label)
    return True


def _entregar_lo_del_nodo(main, profile_id, stage):
    """Lo que habría recibido el jugador al completar este nodo, SIN el tiempo: el objeto si es un coleccionable
    (`collect:<nodo>`) o el premio de objeto de un minijuego o punto de control (`reward:<nodo>`). Idempotente.
    Devuelve (entregado, avisos)."""
    entregado, avisos = [], []
    node_id = _as_str(stage.get("id")).strip()
    nombre = _nombre_del_nodo(stage)
    mensaje = mensaje_al_recoger(stage)
    if _es_pegatina_con_objeto(stage):
        # La pegatina del nodo (coleccionable, pista o extra) la entrega el móvil con `qr-nodo:<nodo>`, no con
        # `collect:<nodo>`: con otra clave el objeto entraba dos veces si el jugador ya lo había recogido sin red.
        item_id = _stage_item_id(stage)
        label = _stage_item_label(stage) or nombre or item_id
        unidades = _unidades_que_entrega(stage)
        if _dar_objeto_unico(main, profile_id, item_id, label, unidades, f"qr-nodo:{node_id}", (f"collect:{node_id}",), mensaje):
            origen = "coleccionable" if _es_coleccionable(stage) else "pegatina"
            entregado.append({"item_id": item_id, "label": label, "quantity": unidades, "origen": origen})
        else:
            avisos.append(f"«{label}» ya lo tenía recogido: no se duplica.")
        return entregado, avisos
    if _es_coleccionable(stage):
        item_id = _stage_item_id(stage) or f"item_{node_id}"
        label = _stage_item_label(stage) or nombre or item_id
        unidades = _unidades_que_entrega(stage)
        if _dar_objeto_unico(main, profile_id, item_id, label, unidades, f"collect:{node_id}", mensaje=mensaje):
            entregado.append({"item_id": item_id, "label": label, "quantity": unidades, "origen": "coleccionable"})
        else:
            avisos.append(f"«{label}» ya lo tenía recogido: no se duplica.")
        return entregado, avisos
    premio = stage.get("reward") if isinstance(stage.get("reward"), dict) else None
    if premio and _as_str(premio.get("item_id")).strip():
        item_id = _as_str(premio.get("item_id")).strip()
        label = _as_str(premio.get("label")).strip() or item_id
        entrega = main.grant_stage_reward("admin", profile_id, stage)
        if entrega and entrega.get("duplicate"):
            avisos.append(f"«{label}» ya estaba entregado: no se duplica.")
        elif entrega:
            _alinear_copia_de_mochila(main, profile_id, item_id, label)
            unidades = main._positive_int(premio.get("quantity"), 1)
            entregado.append({"item_id": item_id, "label": label, "quantity": unidades, "origen": "premio"})
    return entregado, avisos


def _accesorios_ganados(main, profile_id, referencia):
    """Evalúa las reglas de accesorios tras mover al jugador (incluida «final de misión») y devuelve lo concedido
    ahora: `[{clave, label}]`. En modo prueba no concede nada (ver `desbloqueos_tras_evento`)."""
    from backend.app.runtime import desbloqueables_catalogo as _catalogo

    claves = main.desbloqueos_tras_evento(profile_id, referencia) or []
    return [{"clave": c, "label": _catalogo.nombre_de(c)} for c in claves]


def _tiempo_del_salto(main, tiempo, saltados):
    """Lo que se cobra por saltar estos nodos, según lo elegido por el organizador (ver TIEMPO_MAXIMO_DE_SALTO_MS)."""
    modo, cifra = tiempo or ("ninguno", 0)
    if modo == "cifra":
        return max(0, min(int(cifra or 0), TIEMPO_MAXIMO_DE_SALTO_MS))
    if modo == "respaldo":
        total = sum(int(main.penalizacion_de_respaldo_ms(_as_str(stage.get("id")))) for stage in saltados)
        return max(0, min(total, TIEMPO_MAXIMO_DE_SALTO_MS))
    return 0


def _reparto_del_salto(main, tiempo, saltados, nivel_de_partida, total_cobrado_ms):
    """15/11: en modo «respaldo» cada nodo saltado cuesta SU precio: se apunta por nivel, para que retroceder devuelva sólo
    lo de los nodos que se rehacen (si no, al repetir el nodo se pagaba dos veces). None con cifra fija, o si lo cobrado
    no es la suma de los precios (tope): entonces todo se apunta en el nivel de partida, como siempre."""
    modo, _ = tiempo or ("ninguno", 0)
    if modo != "respaldo" or total_cobrado_ms <= 0:
        return None
    reparto = {
        nivel_de_partida + i: int(main.penalizacion_de_respaldo_ms(_as_str(stage.get("id"))))
        for i, stage in enumerate(saltados)
    }
    return reparto if sum(reparto.values()) == total_cobrado_ms else None


def _comprobar_nodo_con_tiempo(runtime_stages, nivel, nodo_esperado):
    """Antes de tocar nada: el nodo al que se le apunta el tiempo jugado existe, es el que el organizador tenía delante y
    tiene reto propio. Si no, `_AvanceRechazado` (el panel lo enseña y no se reintenta)."""
    from backend.app.runtime import mision as _mision

    if nivel >= len(runtime_stages):
        raise _AvanceRechazado(409, "already finished", "Ya ha terminado: no queda ningún nodo al que apuntarle tiempo.")
    nodo = runtime_stages[nivel]
    if nodo_esperado and _as_str(nodo.get("id")).strip() != nodo_esperado:
        raise _AvanceRechazado(
            409,
            "node changed",
            f"El jugador ya no está en ese nodo (ahora va por el {nivel + 1}): no se ha tocado nada. Mira su ficha antes de repetirlo.",
        )
    if not _mision.lleva_tiempo(nodo):
        raise _AvanceRechazado(
            400, "node without time", "Este nodo no tiene reto con tiempo (coleccionable o punto de control): pásalo sin tiempo."
        )
    return nodo


def _apuntar_tiempo_del_organizador(main, profile_id, nivel, nodo, tiempo_ms):
    """24/11: «+1 nodo» con el tiempo que tardó el jugador (lo vio el organizador en su móvil). El MISMO registro que deja
    un avance del jugador (`record_node_time`: `nodos[nivel]` y `stage_times_ms[nivel]`, que suman al total y a la
    clasificación, y que retroceder borra), con el mismo inicio del reloj, la misma marca de avance y la misma revisión
    del antitrampas (un tiempo imposible queda como sospecha). Lo distingue `origen: organizador` y fuente «organizador»:
    el tiempo vale tal cual, sin observado. Nunca es «perfecto» (nadie vio la partida)."""
    from backend.app.runtime import mision as _mision

    ahora = main._now_ms()
    sospecha = main.anti_cheat_check_completion_time(profile_id, nodo, tiempo_ms)
    with main.relojes_en_una_escritura(profile_id):
        main.mark_player_started(profile_id)
        registro = main.record_node_time(
            profile_id,
            nivel,
            _as_str(nodo.get("id")).strip(),
            tiempo_ms,
            ahora,
            extra={
                "penalty_ms": 0,
                "manual": False,
                "origen": "organizador",
                "avance_del_organizador": True,
                "es_minijuego": _mision.kind_del_nodo(nodo) == "minijuego",
                "perfecto": False,
                "sospechoso": bool(sospecha),
                "prueba": main.es_modo_prueba(profile_id),
            },
            fijo=True,
        )
    main.record_player_advance(profile_id, ahora)
    return int(registro.get("applied_ms") or tiempo_ms)


def _suma_de_nodos(main, profile_id):
    entrada = _dict(main.load_player_timers().get(profile_id))
    return sum(_entradas.entero_seguro(v, 0) for v in _dict(entrada.get("stage_times_ms")).values())


def _penalizaciones_de(main, profile_id):
    entrada = _dict(main.load_player_timers().get(profile_id))
    try:
        return max(0, int(entrada.get("penalties_ms") or 0))
    except (TypeError, ValueError):
        return 0


def _aplicar_accion_de_perfil(main, profile_id, action, cantidad_pedida=0, tiempo=None, nodo_esperado=""):
    runtime_stages = main.get_runtime_stages()
    max_level = len(runtime_stages)

    previous_level = max(0, min(main.get_player_progress_level(profile_id, 0), max_level))
    penalizaciones_antes = _penalizaciones_de(main, profile_id) if action in ("level_prev", "restore_node") else 0
    nodos_antes = _suma_de_nodos(main, profile_id) if action in ("level_prev", "restore_node") else 0
    # 24/11: con el tiempo jugado, se comprueba ANTES de entregar nada (un rechazo no deja nada a medias).
    con_tiempo_jugado = action == "level_next" and (tiempo or ("ninguno", 0))[0] == "nodo"
    nodo_cronometrado = _comprobar_nodo_con_tiempo(runtime_stages, previous_level, nodo_esperado) if con_tiempo_jugado else None
    tiempo_del_nodo_ms = 0

    entregado, avisos, desbloqueos, mueve_nivel = [], [], [], None
    saltados = []
    intermedios = []  # 14/11: nodos que se saltan al dar a mano el objeto de uno posterior (se entregan tras guardar la mochila)

    if action == "reset_profile":
        new_level = 0
        reiniciar_jugador_por_completo(main, profile_id)
    elif action == "level_prev":
        new_level = max(0, previous_level - 1)
    elif action == "restore_node":
        new_level = max(0, previous_level - 1)
        main.clear_player_stage_time(profile_id, new_level)
    elif action == "level_next":
        new_level = min(max_level, previous_level + 1)
        saltados = runtime_stages[previous_level:new_level]
    elif action == "mark_finished":
        new_level = max_level
        saltados = runtime_stages[previous_level:max_level]
    else:
        new_level = previous_level

    # 15/11: saltar un nodo es «como si lo hubiera completado el jugador, salvo el tiempo»: se le entrega el objeto del
    # coleccionable y el premio de objeto del nodo (una sola vez: no duplica lo que el móvil ya recogió) y, al fijar el
    # nivel, se evalúan sus accesorios. Antes sólo se entregaba el coleccionable en su forma más común, y saltar un
    # minijuego con premio dejaba al jugador bloqueado en el nodo que exigía ese objeto.
    for stage in saltados:
        e, a = _entregar_lo_del_nodo(main, profile_id, stage)
        entregado += e
        avisos += a
    if saltados:
        # 24/11 (panel 2): nota neutra por salto del organizador. Una sola no dice nada; muchas al mismo jugador, sí
        # (el panel junta las de cada uno y las sube a «media» desde la tercera).
        main._anti_cheat.record_suspicion(
            main.ANTI_CHEAT_DB, profile_id, "organizer_advance",
            {"node_id": _as_str(saltados[0].get("id")), "nodos": len(saltados),
             "veces": main._anti_cheat.contar(main.ANTI_CHEAT_DB, profile_id, "organizer_advance") + 1},
            severity="info",
        )

    quita_objetos = False
    objeto_conocido = None
    tiempo_cobrado_ms = 0

    if action.startswith("give_item:") or action.startswith("remove_item:") or action == "clear_inventory":
        inventory = _mochila_saneada(main, profile_id)

        if action == "clear_inventory":
            inventory["items"] = []
            quita_objetos = True
        elif action.startswith("give_item:"):
            item_id = action.replace("give_item:", "")

            # ¿De qué nodo sale este objeto? Sirve para dos cosas: poner la
            # etiqueta bonita en vez del id crudo, y dar el nodo por hecho.
            source_index = None
            source_label = item_id
            unidades = 1
            for index, stage in enumerate(runtime_stages):
                premio = stage.get("reward") if isinstance(stage, dict) and isinstance(stage.get("reward"), dict) else {}
                if _stage_item_id(stage) == item_id or premio.get("item_id") == item_id:
                    source_index = index
                    if _stage_item_id(stage) == item_id:
                        source_label = _stage_item_label(stage) or item_id
                    else:
                        source_label = premio.get("label") or item_id
                    unidades = _unidades_que_entrega(stage)
                    break
            if cantidad_pedida:
                unidades = cantidad_pedida
            # 13/11: ningún nodo da ese objeto (id escrito a mano): se entrega igual, pero el panel lo avisa.
            objeto_conocido = source_index is not None

            existing = next((i for i in inventory["items"] if i.get("item_id") == item_id), None)
            if existing:
                actuales = existing.get("quantity", 0) if existing.get("state") != "used" else 0
                existing["quantity"] = actuales + unidades
                existing["state"] = "collected"
                if not existing.get("label") or existing.get("label") == item_id:
                    existing["label"] = source_label
            else:
                inventory["items"].append({
                    "item_id": item_id,
                    "label": source_label,
                    "state": "collected",
                    "quantity": unidades,
                })
            _anotar_evento_de_mochila(main, profile_id, item_id, source_label, unidades, "collected")
            entregado.append({"item_id": item_id, "label": source_label, "quantity": unidades, "origen": "manual"})

            # Entregar a mano el objeto de un nodo equivale a haberlo hecho: si
            # no, el jugador se quedaba con el objeto en la mochila y el nodo
            # seguía bloqueado delante de él.
            if source_index is not None and previous_level <= source_index:
                new_level = min(max_level, source_index + 1)
                main.set_player_progress_level(profile_id, new_level, 0, desde_admin=True)
                if new_level >= max_level > previous_level:
                    main.mark_player_finished(profile_id)
                    main.marcar_terminada_por_panel(profile_id)  # M1: el último nodo se dio por hecho sin jugarlo
                saltados_n = max(0, source_index - previous_level)
                intermedios = runtime_stages[previous_level:source_index]
                mueve_nivel = {
                    "de": min(previous_level + 1, max_level),
                    "a": min(new_level + 1, max_level),
                    "saltados": saltados_n,
                }
                if saltados_n:
                    avisos.append(
                        f"Pasa al jugador del nodo {previous_level + 1} al {mueve_nivel['a']} sin tiempo (da por hecho el nodo "
                        f"{source_index + 1}, que da este objeto): salta {saltados_n} nodo{'s' if saltados_n != 1 else ''} "
                        f"antes de él y se le entregan sus objetos y premios, sin tiempo."
                    )
                else:
                    avisos.append(f"Da por hecho el nodo {source_index + 1} (sin tiempo).")
        elif action.startswith("remove_item:"):
            item_id = action.replace("remove_item:", "")
            # Lo que quedaba por eventos también se gasta: si no, el servidor lo
            # seguía contando para abrir nodos y volvía al móvil al recargar.
            # Revisión 19/10: sólo lo recogido por eventos menos lo ya gastado; lo
            # que estaba sólo en la copia se va al borrarlo de la copia (abajo).
            eventos, copia = main._eventos_y_copia_de_mochila(profile_id)
            unidades = main._mochila.pendiente_por_eventos(eventos, copia, item_id)
            if unidades > 0:
                _anotar_evento_de_mochila(main, profile_id, item_id, item_id, unidades, "used")
            inventory["items"] = [i for i in inventory["items"] if i.get("item_id") != item_id]
            quita_objetos = True

        main.save_player_inventory(profile_id, inventory, desde_admin=True)
        # Después de guardar: entregar reescribe la copia de la mochila y la guardada arriba la pisaría.
        for stage in intermedios:
            e, a = _entregar_lo_del_nodo(main, profile_id, stage)
            entregado += e
            avisos += a
    else:
        # 15/11: sin tiempo automático. Sólo se cobra lo que el organizador ha pedido (`tiempo_modo`), y sólo si de
        # verdad se avanza: «Dar por terminada» a quien ya había terminado no cobra nada.
        penalty_ms = 0
        reparto = None
        if action in ("level_next", "mark_finished") and new_level > previous_level:
            penalty_ms = _tiempo_del_salto(main, tiempo, saltados)
            reparto = _reparto_del_salto(main, tiempo, saltados, previous_level, penalty_ms)
        tiempo_cobrado_ms = penalty_ms
        # 24/11: el tiempo jugado va al nodo, ANTES de fijar el nivel (como el avance del móvil: fijar el nivel borra
        # los tiempos de los nodos que quedan por delante, no el de éste).
        if nodo_cronometrado is not None and new_level > previous_level:
            tiempo_del_nodo_ms = _apuntar_tiempo_del_organizador(
                main, profile_id, previous_level, nodo_cronometrado, tiempo[1]
            )
        main.set_player_progress_level(profile_id, new_level, penalty_ms, desde_admin=True, saltos_por_nivel=reparto)
        # Revisión 19/10: llevarlo al final desde el panel es acabar, igual que
        # en /api/advance; sin finished_at no desempataba. Sólo si de verdad
        # avanza: «Finalizar» dos veces no le cambia la hora.
        if new_level >= max_level > previous_level:
            main.mark_player_finished(profile_id)
            # 15/11 (M1): acabar por el panel no es haber jugado: «terminada por el panel», no apto para premio y
            # DETRÁS de quien acabó jugando (aunque lo cobrado sea menos que lo que tardaron ellos).
            # 24/11: con el tiempo jugado del último nodo sí acabó jugando: cuenta como cualquier otro final.
            if saltados and not tiempo_del_nodo_ms:
                main.marcar_terminada_por_panel(profile_id)

    if new_level > previous_level:
        desbloqueos = _accesorios_ganados(main, profile_id, f"admin:{action.split(':')[0]}:{new_level}")

    # Lo que BAJA el nivel de alguien o le QUITA objetos tiene que llegar al
    # móvil: éste ignora los niveles más bajos que el suyo y vuelve a subir su
    # mochila vieja. La única señal que le hace ceder es la marca `reset_at`
    # (`inventory_snapshot.reset_at`, ms desde la época), que se sube aquí. Así
    # el «✓ Aplicado» del panel deja de ser mentira (caza de fallos A11).
    marca = None
    if action == "reset_profile":
        marca = main.player_reset_at(profile_id)  # el reinicio ya la dejó puesta
        _equipos.reabrir_si_nadie_ha_empezado(main)
    elif new_level < previous_level or quita_objetos:
        # Sólo se mueve lo que esta acción toca: bajar de nivel corta la cola
        # de avances viejos; vaciar la mochila corta los eventos de mochila.
        # Quitar UN objeto no corta nada (ya se anotó como gastado arriba).
        marca = main.bump_reset_marker(
            profile_id,
            progreso=new_level < previous_level,
            inventario=action == "clear_inventory",
        )

    # Retroceder: lo que dicen los textos tiene que ser verdad. El nodo que se deshace pierde su tiempo (el jugador lo
    # repite desde cero) y se le devuelve lo que costó el salto del panel que lo había llevado más allá.
    tiempo_devuelto_ms = 0
    tiempo_borrado_ms = 0
    if action in ("level_prev", "restore_node") and new_level < previous_level:
        tiempo_devuelto_ms = max(0, penalizaciones_antes - _penalizaciones_de(main, profile_id))
        tiempo_borrado_ms = max(0, nodos_antes - _suma_de_nodos(main, profile_id))
        avisos.append(
            f"Vuelve al nodo {new_level + 1}: se borra el tiempo que tenía en él y lo repetirá desde cero."
            + (f" Se le quitan {tiempo_borrado_ms // 1000} s de tiempo del nodo." if tiempo_borrado_ms else "")
            + (f" Se le devuelven {tiempo_devuelto_ms // 1000} s de tiempo cobrado por el salto." if tiempo_devuelto_ms else "")
        )
    if action in ("level_prev", "restore_node") and new_level < previous_level:
        avisos.append("No se le quitan los objetos ni los accesorios que ya tenía.")

    return {
        "status": "ok",
        "profile_id": profile_id,
        "action": action,
        "previous_level": previous_level,
        "level": new_level,
        "finished": new_level >= max_level,
        "total_stages": max_level,
        "reset_at": marca,
        "nodo_antes": _nodo_para_el_panel(runtime_stages, previous_level),
        "nodo_despues": _nodo_para_el_panel(runtime_stages, new_level),
        "entregado": entregado,
        "desbloqueos": desbloqueos,
        "tiempo_cobrado_ms": tiempo_cobrado_ms,
        "tiempo_devuelto_ms": tiempo_devuelto_ms,
        **(
            {
                "tiempo_del_nodo_ms": tiempo_del_nodo_ms,
                "avance_del_organizador": True,
                "nodo_cronometrado": _as_str(nodo_cronometrado.get("id")),
            }
            if tiempo_del_nodo_ms
            else {}
        ),
        **({"tiempo_borrado_ms": tiempo_borrado_ms} if tiempo_borrado_ms else {}),
        "avisos": avisos,
        **({"mueve_nivel": mueve_nivel} if mueve_nivel is not None else {}),
        **({"objeto_conocido": objeto_conocido} if objeto_conocido is not None else {}),
    }


def _stage_item_id(stage):
    """id del coleccionable de un nodo, mire donde mire la forma del nodo."""
    if not isinstance(stage, dict):
        return None
    config = _config_del_nodo(stage)
    physical = stage.get("physical_qr") if isinstance(stage.get("physical_qr"), dict) else {}
    for value in (
        stage.get("physical_item_id"),
        config.get("physical_item_id"),
        physical.get("item_id"),
    ):
        if value:
            return str(value)
    return None


def _stage_item_label(stage):
    if not isinstance(stage, dict):
        return None
    config = _config_del_nodo(stage)
    physical = stage.get("physical_qr") if isinstance(stage.get("physical_qr"), dict) else {}
    for value in (
        stage.get("physical_item_label"),
        config.get("physical_item_label"),
        physical.get("label"),
    ):
        if value:
            return str(value)
    return None


def _guardar_mision(main, data, stages):
    """Guarda (o simula guardar) la misión. Un solo guardado a la vez.

    Devuelve la respuesta ya hecha: 409 si la huella que manda el panel no es la
    de lo guardado, la lista de afectados si es un ensayo (`dry_run`), o `ok`.
    """
    with _CERROJO_MISION:
        # El nivel guardado de cada jugador es un índice en esta lista, no un id
        # de nodo: hay que leer la lista VIEJA antes de pisarla, para poder decir
        # a qué nodo apuntaba cada jugador antes del cambio. Ver
        # backend/app/runtime/mision_reindex.py.
        # 13/11: si un guardado anterior se cortó antes de reindexar los niveles, se termina AHORA: si no, `old_stages`
        # ya sería la misión nueva, el reindexado no vería diferencias y los niveles quedarían desalineados para siempre.
        main.reparar_reindex_pendiente()
        old_stages = main.load_stages(main.STAGES_DB)
        actual = _revisiones.admin_stages_revision(old_stages)

        # Si el panel dice de qué versión partió y no es la actual, alguien ha
        # cambiado la misión entretanto: guardar la pisaría sin avisar (A7).
        esperada = _entradas.texto_seguro(data.get("stages_revision"), 64)
        if esperada and esperada != actual:
            return JSONResponse(
                status_code=409,
                content={
                    "status": "conflict",
                    "reason": "stages_changed",
                    "current_revision": actual,
                },
            )

        # 26/10: nodos encima o demasiado pegados (ver runtime/nodos_cercanos.py). Viajan en el ensayo y en el
        # guardado; dejar dos nodos a menos de 3 m que antes no lo estaban pide que el organizador lo acepte
        # (`aceptar_nodos_encima`).
        cercanos = _nodos_cercanos.pares_cercanos(stages)

        if _as_bool(data.get("dry_run")):
            niveles = main.load_player_progress()
            perfiles = main.get_player_profiles()
            afectados = _revisiones.calcular_afectados(old_stages, stages, niveles, perfiles)
            return {
                "status": "ok",
                "dry_run": True,
                "afectados": afectados,
                # Nodos añadidos al final con gente ya terminada: no los jugarán
                # (no se reabre a nadie). El panel lo avisa y pide confirmar.
                "terminados_sin_nodos_nuevos": _revisiones.terminados_sin_nodos_nuevos(
                    old_stages, stages, niveles, perfiles
                ),
                "stages_revision": actual,
                "nodos_cercanos": cercanos,
            }

        if _nodos_cercanos.encima_nuevos(old_stages, stages) and not _as_bool(data.get("aceptar_nodos_encima")):
            return JSONResponse(
                status_code=422,
                content={
                    "status": "nodos_encima",
                    "detail": "Hay nodos uno encima de otro (a menos de 3 m).",
                    "nodos_cercanos": cercanos,
                },
            )

        # Con los candados de TODOS los jugadores (en orden fijo, para no cruzarse): la reindexación cambia el nivel de
        # cada uno y no puede intercalarse con un avance en curso (revisión 19/10).
        from contextlib import ExitStack

        from backend.app.routers.game import candado_del_jugador

        with ExitStack() as pila:
            for pid in sorted({str(p.get("id") or "").strip().casefold() for p in main.get_player_profiles()} - {""}):
                pila.enter_context(candado_del_jugador(pid))
            main.save_stages(
                main.STAGES_DB, stages,
                reindexar_desde=[_as_str(s.get("id")) for s in old_stages if isinstance(s, dict)],
            )
            main.reindex_player_levels_on_save(old_stages, stages)
        # Los nodos definen la zona de teselas que se sirve: se recalcula.
        _teselas.olvidar_area()

        return {
            "status": "ok",
            "stages_revision": _revisiones.admin_stages_revision(main.load_stages(main.STAGES_DB)),
            "nodos_cercanos": cercanos,
        }


@router.post("/api/admin/save")
async def save_stages_endpoint(request: Request):
    """Guarda los nodos de la misión.

    - `stages_revision` (opcional): la huella con la que el panel cargó los
      nodos. Si no es la actual, 409 `{status: "conflict", reason:
      "stages_changed", current_revision}`. Sin él, se guarda como siempre.
    - `dry_run: true`: valida y calcula a quién movería la reindexación SIN
      escribir nada: `{status: "ok", dry_run: true, afectados: [...],
      terminados_sin_nodos_nuevos: N}` (N = ya terminados que no jugarán los
      nodos añadidos detrás del último).
    - `nodos_cercanos` (ensayo y guardado): pares de nodos a menos de 15 m. Si
      el guardado deja a menos de 3 m nodos que antes no lo estaban, 422
      `{status: "nodos_encima"}` salvo con `aceptar_nodos_encima: true`.
    """
    import main
    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    if (bloqueo := _congelada(main)):
        return bloqueo

    # 23/11 (B7): las fotos incrustadas en los nodos, sin metadatos (EXIF/GPS) antes de validar y guardar.
    stages = await run_in_threadpool(nodos_sin_metadatos, data.get("stages"))
    errors = main.validate_stages(stages)
    if errors:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "invalid stages", "errors": errors}
        )

    respuesta = await run_in_threadpool(_guardar_mision, main, data, stages)
    if isinstance(respuesta, JSONResponse) and respuesta.status_code == 409:
        _auditar(request, "guardar_nodos", detalle={"nodos": len(stages)}, resultado="conflicto_409")
    elif isinstance(respuesta, dict) and not respuesta.get("dry_run"):
        _auditar(
            request,
            "guardar_nodos",
            detalle={"nodos": len(stages), "revision": respuesta.get("stages_revision")},
        )
    return respuesta


@router.post("/api/admin/login")
async def admin_login(request: Request):
    import main
    # Sin sesión y sin clave: una contraseña cabe en 4 KB. Con el tope del panel (64 MB) cualquiera hacía leer y
    # parsear 64 MB antes de llegar al bloqueo (revisión 22/10).
    data = await _entradas.leer_cuerpo_json(request, max_bytes=_peticiones.MAX_CUERPO_ENTRADA)
    now = time.time()
    # Los intentos fallidos se cuentan por /64 en IPv6 (quien ataca desde una
    # dirección IPv6 cambia de dirección dentro de su /64 cuando quiere).
    ip = _client_ip.lockout_key(main.get_client_ip(request))
    # 13/11: el móvil que ya entró bien lleva una cookie firmada y se cuenta aparte (10 fallos, espera corta creciente,
    # tope de 1 h); quien no la lleva sigue con 5 por IP y bloqueo progresivo. Encima hay un techo por IP que la
    # cookie no se salta (admin_auth.IP_TOTAL_MAX_ATTEMPTS).
    device_id = main.admin_device_id(request)

    remaining = main.admin_login_lock_remaining(ip, device_id, now)
    if remaining > 0:
        raise HTTPException(
            status_code=429,
            detail=f"too many failed attempts; retry in {remaining}s"
        )

    # PBKDF2 (200 000 vueltas: décimas de segundo, más en el servidor) en un
    # hilo: hecho aquí, cada intento de login paraba a todos los jugadores.
    if await run_in_threadpool(main.verify_admin_password, data.get("password")):
        main.limpiar_login_admin_ok(ip, device_id)
        # «Mantener la sesión» (casilla del login): hasta 6 h sin usarla en vez de 1 h. Siempre con tope de 12 h.
        token = main.create_admin_session(remember=bool(data.get("remember")))
        sesion = main.ADMIN_SESSIONS.get(token) or {}
        expires_at = int(sesion.get("expires_at") or (int(time.time()) + main.ADMIN_SESSION_TTL_SECONDS))
        cuerpo_login = {
            "status": "ok",
            "must_change": main.admin_password_change_required(),
            "session_expires_at": expires_at,
            # Sin usarla aguanta esto; el panel avisa 5 min antes y puede renovarla (/api/admin/session/ping).
            "session_idle_seconds": int(sesion.get("idle_ttl") or main.ADMIN_SESSION_TTL_SECONDS),
            "session_absolute_expires_at": int(sesion.get("abs_expires_at") or expires_at),
        }
        # 15/11: con `arranque: true` la respuesta del login trae ya lo que el panel pide al entrar (una ronda menos con
        # 2G). La contraseña acaba de comprobarse en esta misma petición; si algo falla, el panel lo pide aparte.
        if data.get("arranque") is True and not cuerpo_login["must_change"]:
            try:
                cuerpo_login["arranque"] = await run_in_threadpool(_arranque, main, request, None)
            except Exception:  # noqa: BLE001 - entrar no puede fallar por esto
                _log.warning("arranque en el login: no se pudo preparar", exc_info=True)
        response = JSONResponse(cuerpo_login)
        main.set_admin_session_cookie(response, request, token)
        main.set_admin_device_cookie(response, request, device_id)
        from backend.app.runtime import registro_analisis as _registro

        try:
            _registro._store.anadir_auditoria(
                _registro.ruta_db(),
                {
                    "sesion": _registro.huella(token),
                    "accion": "login",
                    "dispositivo": _registro.resumir_agente(request.headers.get("user-agent")),
                },
            )
        except Exception:
            pass
        return response

    fallo = main.registrar_fallo_de_login_admin(ip, device_id, now)
    _auditar(request, "login", resultado="contraseña_incorrecta")
    return JSONResponse(
        status_code=401,
        content={
            "status": "error",
            "detail": "invalid admin password",
            # Cuántos intentos quedan antes del bloqueo (el panel dice «te quedan N») y, si este fallo ya bloquea,
            # cuántos segundos esperar.
            "remaining_attempts": fallo["remaining_attempts"],
            "retry_in": fallo["retry_in"],
        },
    )


@router.post("/api/admin/session/ping")
async def admin_session_ping(request: Request):
    """Renueva la sesión del panel (la sesión deslizante ya se renueva con cualquier petición) y dice cuándo caduca.
    El panel lo usa para el aviso «tu sesión caduca» y su botón «Seguir»."""
    import main
    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")
    sesion = main.ADMIN_SESSIONS.get(request.cookies.get(main.ADMIN_SESSION_COOKIE) or "") or {}
    return {
        "status": "ok",
        "session_expires_at": int(sesion.get("expires_at") or 0),
        "session_idle_seconds": int(sesion.get("idle_ttl") or main.ADMIN_SESSION_TTL_SECONDS),
        "session_absolute_expires_at": int(sesion.get("abs_expires_at") or 0),
    }


@router.post("/api/admin/logout")
async def admin_logout(request: Request):
    import main
    token = request.cookies.get(main.ADMIN_SESSION_COOKIE)
    if token:
        main.ADMIN_SESSIONS.pop(token, None)
        main.admin_auth_security.clear_persistent_admin_session(main.ADMIN_SESSIONS_DB, token)

    response = JSONResponse({"status": "ok"})
    main.clear_admin_session_cookie(response, request)
    # 13/11: ya no se borra la cookie de JUGADOR: un organizador que prueba como jugador en el mismo móvil perdía su
    # pase al cerrar la sesión del panel (son sesiones distintas).
    return response


@router.post("/api/admin/change-password")
async def admin_change_password(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    current_password = _entradas.texto_seguro(data.get("password"), 500)
    new_password = _entradas.texto_seguro(data.get("new_password"), 500)
    confirm_password = _entradas.texto_seguro(data.get("confirm_password"), 500)

    # 13/11: probar la contraseña actual desde un móvil con la sesión abierta no tenía límite: ahora cuenta los
    # fallos y respeta el bloqueo, igual que el login.
    ip = _client_ip.lockout_key(main.get_client_ip(request))
    device_id = main.admin_device_id(request)
    restante = main.admin_login_lock_remaining(ip, device_id, time.time())
    if restante > 0:
        raise HTTPException(status_code=429, detail=f"too many failed attempts; retry in {restante}s")

    if not await run_in_threadpool(main.verify_admin_password, current_password):
        fallo = main.registrar_fallo_de_login_admin(ip, device_id)
        return JSONResponse(
            status_code=403,
            content={
                "status": "error",
                "detail": "bad password",
                "remaining_attempts": fallo["remaining_attempts"],
                "retry_in": fallo["retry_in"],
            },
        )

    if not new_password:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "new password required"})

    if len(new_password) < 10:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "detail": "Password must be at least 10 characters long.",
            },
        )

    if main.admin_auth_security.una_sola_palabra(new_password):
        # Aparte de «débil»: sin decir por qué, quien la cambia no sabe qué arreglar (24/12).
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "detail": "Password is a single word. Add a separator, number or symbol in the middle, or use 16 characters.",
            },
        )

    if main.is_weak_admin_password(new_password, _contexto_de_claves(main.load_config())):
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "detail": "Password is too weak. Avoid common words or simple patterns.",
            },
        )

    if new_password != confirm_password:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "New passwords do not match."},
        )

    await run_in_threadpool(main.set_admin_password, new_password)

    # Cambiar la contraseña cierra TODAS las demás sesiones del panel (un
    # portátil olvidado, alguien que ya la conocía); la de quien la cambia sigue
    # abierta. Antes seguían valiendo hasta que caducaban (caza de fallos A15).
    cerradas = await run_in_threadpool(
        main.invalidate_other_admin_sessions, request.cookies.get(main.ADMIN_SESSION_COOKIE)
    )
    _auditar(request, "cambiar_contrasena", detalle={"sesiones_cerradas": cerradas})
    return {"status": "ok", "closed_sessions": cerradas}


@router.post("/api/admin/events")
async def admin_events(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    limit = _entradas.entero_seguro(data.get("limit"), 100, minimo=1, maximo=500)

    status = main.sanitize_event_text(data.get("status"), 80) or None
    user = main.sanitize_event_text(data.get("user"), 120) or None
    event_type = main.sanitize_event_text(data.get("type"), 80) or None

    # Los `limit` eventos MÁS RECIENTES, de viejo a nuevo. Antes eran los más
    # viejos (`ORDER BY ... ASC LIMIT`) y el panel de Actividad nunca enseñaba lo
    # último (caza de fallos A8).
    def _leer():
        eventos = main.list_events(
            main.EVENT_LOG_DB,
            status=status,
            user=user,
            event_type=event_type,
            limit=limit,
        )
        # Los totales salen de un COUNT, no de lo que cabe en `limit`: el panel
        # contaba «N pendientes» sobre los 200 que trae (caza de fallos A17).
        return {
            "status": "ok",
            "events": eventos,
            "total_count": main.count_events(main.EVENT_LOG_DB, status=status, user=user, event_type=event_type),
            "pending_count": main.count_events(main.EVENT_LOG_DB, status="pending", user=user, event_type=event_type),
        }

    return await run_in_threadpool(_leer)


@router.post("/api/admin/events/mark")
async def admin_mark_event(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    event_id = main.sanitize_event_text(data.get("event_id"), 120)
    next_status = main.sanitize_event_text(data.get("status"), 40)

    if not event_id:
        raise HTTPException(status_code=400, detail="event_id is required")

    updated = main.mark_event_status(
        main.EVENT_LOG_DB,
        event_id,
        next_status,
        error=main.sanitize_event_text(data.get("error"), 300) or None,
    )

    if not updated:
        raise HTTPException(status_code=404, detail="event not found")

    _auditar(request, "marcar_evento", event_id, {"estado": next_status})
    return {
        "status": "ok",
        "event": updated,
    }


def _filtros_del_registro(main, data):
    user = main.sanitize_event_text(data.get("user"), 120) or None
    date_from = main.sanitize_event_text(data.get("desde"), 40) or None
    date_to = main.sanitize_event_text(data.get("hasta"), 40) or None
    return user, date_from, date_to


@router.post("/api/admin/match-log")
async def admin_match_log(request: Request):
    """Registro de partida: línea de tiempo de un jugador entre dos fechas.

    Sólo lectura -esto no decide nada por sí solo, es la bitácora completa
    para que el organizador revise después de la ruta-. Ver
    backend/app/runtime/match_log.py para qué se anota y cuándo.
    """
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    user, date_from, date_to = _filtros_del_registro(main, data)
    event_type = main.sanitize_event_text(data.get("type"), 80) or None
    limit = _entradas.entero_seguro(data.get("limit"), 5000, minimo=1, maximo=20000)

    # Filtros de revisión: sólo sospechas / sólo lo hecho sin cobertura. Las
    # filas salen ordenadas por CUÁNDO OCURRIERON (hora del móvil), no por
    # cuándo se subieron, y con `occurred_at` para poder agruparlas. Con `limit`
    # se devuelven las más RECIENTES (por ocurrencia), y `desde`/`hasta` filtran
    # por cuándo pasó, no por cuándo se subió.
    entries = await run_in_threadpool(
        lambda: main.match_log_list_timeline(
            user=user,
            date_from=date_from,
            date_to=date_to,
            event_type=event_type,
            limit=limit,
            only_suspicions=bool(data.get("solo_sospechas")),
            only_offline=bool(data.get("solo_sin_cobertura")),
            by_occurrence=True,
        )
    )

    return {
        "status": "ok",
        "entries": entries,
        "count": len(entries),
    }


@router.post("/api/admin/match-log/export")
async def admin_match_log_export(request: Request):
    """Igual que /api/admin/match-log, pero para descargar: JSON o CSV.

    El CSV lleva BOM UTF-8 y `;` como separador: así Excel en castellano lo abre
    en columnas y con las tildes bien (y sigue escapando las fórmulas).
    """
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    user, date_from, date_to = _filtros_del_registro(main, data)
    formato = (main.sanitize_event_text(data.get("formato"), 10) or "json").lower()

    entries = await run_in_threadpool(
        lambda: main.match_log_list_timeline(
            user=user,
            date_from=date_from,
            date_to=date_to,
            limit=20000,
            only_suspicions=bool(data.get("solo_sospechas")),
            only_offline=bool(data.get("solo_sin_cobertura")),
            by_occurrence=True,
        )
    )

    nombre_jugador = user or "todos"
    nombre_fichero = f"registro-de-partida-{nombre_jugador}"

    # El nombre de un jugador puede llevar tildes o comillas: en una cabecera
    # `filename="..."` a pelo eso daba un 500 (latin-1) o rompía la cabecera.
    if formato == "csv":
        cuerpo = main.match_log_to_csv(entries)
        return Response(
            content=cuerpo,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": _descargas.contenido_adjunto(nombre_fichero, "csv", "registro-de-partida")},
        )

    return JSONResponse(
        {"status": "ok", "entries": entries, "count": len(entries)},
        headers={"Content-Disposition": _descargas.contenido_adjunto(nombre_fichero, "json", "registro-de-partida")},
    )


@router.post("/api/admin/player/restore-node")
async def admin_restore_node(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    user_target = main.sanitize_event_text(data.get("user"), 120)
    if not user_target:
        raise HTTPException(status_code=400, detail="user is required")
    if not _perfil_conocido(main, user_target):
        raise HTTPException(status_code=404, detail="unknown profile")

    def _restaurar():
        profile = main.get_player_profile(user_target)
        profile_id = profile.get("id") or user_target

        current_level = main.get_player_progress_level(profile_id)
        if current_level > 0:
            new_level = current_level - 1
            main.set_player_progress_level(profile_id, new_level, desde_admin=True)
            main.clear_player_stage_time(profile_id, new_level)
            # Bajó el nivel: el móvil tiene que enterarse (ver profile-action).
            marca = main.bump_reset_marker(profile_id)
            return {"status": "ok", "new_level": new_level, "restored_node_index": new_level, "reset_at": marca}

        return {"status": "fail", "reason": "already_at_start"}

    resultado = await run_in_threadpool(_bajo_el_candado_del_jugador, main, user_target, _restaurar)
    _auditar(
        request,
        "jugador:restore_node",
        user_target,
        {"nivel_despues": resultado.get("new_level")},
        resultado=resultado.get("status") or "",
    )
    return resultado


CONFIRMACION_BORRADO = "BORRAR"


def _contar_datos_personales():
    """Qué hay guardado de personas ahora mismo.

    Se cuenta antes de borrar para que el panel pueda decir exactamente qué se
    va a perder. Un borrado que no dice lo que se lleva no se usa nunca, o se
    usa una vez y da un susto. Ver runtime/purga_datos.py.
    """
    return _purga.contar()


@router.post("/api/admin/field-proofs/delete")
async def admin_borrar_prueba(request: Request):
    """El panel borra UNA prueba concreta (foto, miniatura, coordenadas y nota). Fase 3 de la auditoría del 15/10."""
    import main
    from backend.app.routers import field_proofs

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="Admin auth required")
    # Borra una foto sin vuelta atrás: con la contraseña de arranque puesta, no (caza A15; revisión 23/10).
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    prueba = _as_str(data.get("id")).strip()
    if not prueba or not await run_in_threadpool(field_proofs.borrar_prueba, prueba):
        raise HTTPException(status_code=404, detail="proof not found")
    _auditar(request, "borrar_prueba", objetivo=prueba)
    return {"status": "ok", "id": prueba}


@router.post("/api/admin/player-pins")
async def admin_player_pins(request: Request):
    """PIN por jugador (fase 2, auditoría 15/10/2026).

    `accion`: "estado" (quién tiene PIN), "generar" (a los que no lo tienen; con `todos: true`, a todos: tira sus
    sesiones; con `ids: [...]`, sólo a esos, aunque ya tengan: móvil perdido o PIN olvidado, y sólo caen SUS sesiones),
    "quitar" (vuelve la entrada por nombre). Los PIN en claro salen SÓLO en la respuesta de "generar".
    """
    import main
    from backend.app.runtime import pines_jugador

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="Admin auth required")
    # Revisión 23/10: los PIN se ven UNA vez; con la contraseña de arranque puesta, nada del panel (caza A15).
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    accion = _as_str(data.get("accion")).strip()
    nuevos = {}
    if accion == "generar":
        ids = [_as_str(p.get("id")).strip() for p in main.get_player_profiles(main.load_config())]
        pedidos = data.get("ids")
        if isinstance(pedidos, list):
            # 4/12: el PIN de UNO (móvil perdido, PIN olvidado) sin tirar las sesiones de los otros catorce.
            elegidos = {_as_str(i).strip() for i in pedidos}
            ids = [i for i in ids if i in elegidos]
            if not ids:
                return _error(404, "unknown player", "Ese jugador no está en la ficha.")
            nuevos = await run_in_threadpool(pines_jugador.generar, ids, False)
        else:
            # Quién tiene ya PIN lo decide `generar`, bajo su candado (dos pulsaciones seguidas se pisaban).
            nuevos = await run_in_threadpool(pines_jugador.generar, ids, not data.get("todos"))
    elif accion == "quitar":
        pines_jugador.quitar()
    elif accion != "estado":
        raise HTTPException(status_code=400, detail="accion: estado | generar | quitar")
    if accion != "estado":
        _auditar(request, "pines_jugador", detalle={"accion": accion, "jugadores": len(nuevos)})
    return {"status": "ok", **_estado_de_los_pines(main), "nuevos": nuevos}


def _estado_de_los_pines(main):
    """Quién tiene PIN y quién NO, entre los jugadores que hay ahora (revisión 24/10).

    `con_pin` contaba también a los jugadores ya borrados (su PIN se queda guardado) y el panel decía «Activo: 12
    jugadores con PIN» con 10 en la lista. Y nadie avisaba de lo contrario: un jugador añadido con los PIN puestos
    no tiene el suyo, en la portada sólo ve «PIN incorrecto» y no entra. `sin_pin` es esa lista.
    """
    from backend.app.runtime import pines_jugador

    ids = [main.normalize_player_session_user(_as_str(p.get("id")).strip()) for p in main.get_player_profiles(main.load_config())]
    ids = [i for i in ids if i]
    guardados = set(pines_jugador.con_pin())
    return {
        "activos": bool(guardados),
        "con_pin": [i for i in ids if i in guardados],
        "sin_pin": [i for i in ids if i not in guardados] if guardados else [],
    }


@router.post("/api/admin/rastros-caducidad")
async def admin_rastros_caducidad(request: Request):
    """Qué borraría la caducidad de los rastros GPS con el plazo de ahora. SOLO cuenta, no borra nunca.

    Para enseñarle el número al organizador antes de encenderla (ver runtime/caducidad_de_rastros.py).
    """
    import main
    from backend.app.runtime import caducidad_de_rastros

    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    cfg = main.load_config()
    dias = main.dias_de_retencion(cfg)
    se_borraria = await run_in_threadpool(lambda: caducidad_de_rastros.contar(dias))
    return {
        "status": "ok",
        "activa": caducidad_de_rastros.activa(cfg),
        "dias": dias,
        "se_borraria": se_borraria,
    }


@router.post("/api/admin/coherencia")
async def admin_coherencia(request: Request):
    """Revisa la coherencia de la partida (nivel contra nodos, jugadores sin perfil, `superados`).

    13/11 (auditoría de integridad). `{"corregir": true}` arregla sólo lo seguro (un nivel por encima del número de
    nodos baja al número de nodos); por defecto SOLO informa. Lo mismo corre solo al arrancar el servidor.
    """
    import main
    from backend.app.runtime import integridad

    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    corregir = _as_bool(data.get("corregir"))

    def revisar():
        perfiles = [_as_str(p.get("id")) for p in main.get_player_profiles() if isinstance(p, dict)]
        return integridad.comprobar_coherencia(
            main.resolve_game_state_db_path(main.GAME_DB),
            [_as_str(s.get("id")) for s in main.get_runtime_stages()],
            perfiles,
            corregir=corregir,
        )

    resultado = await run_in_threadpool(revisar)
    if corregir and resultado["corregidos"]:
        _auditar(request, "coherencia_corregida", detalle={"corregidos": len(resultado["corregidos"])})
    return {"status": "ok", "corregir": corregir, **resultado}


@router.post("/api/admin/datos-personales")
async def admin_datos_personales(request: Request):
    """Ver y borrar lo que SAGA guarda de personas.

    SAGA guarda nombres, fotos hechas por los jugadores y rastros GPS: la
    posición de cada latido y las coordenadas exactas de cada foto con su hora
    y su nodo. Todo eso se quedaba para siempre y no había forma de limpiarlo.

    Contra los datos de personas, lo que protege de verdad no es el permiso
    firmado —que cubre hacer la foto, no guardarla dos años— sino no tener lo
    que no hace falta. Esto es lo que permite pasar una ruta con menores y
    dejarlo limpio al acabar.

    NO toca la misión: los nodos, la configuración y las fichas de jugador se
    quedan (sin la foto del retrato). Tampoco los tiempos ni el progreso, que son
    el resultado del juego y no llevan nada que no sea el nombre; para eso está
    el reseteo de siempre.

    Borra de verdad, y lo cuenta: fotos y sus miniaturas (en cualquier
    subcarpeta), retratos de las fichas, rastros GPS, el Registro de partida, el
    rastro de posiciones de los eventos, las coordenadas de las sospechas del
    antitrampas y, al final, compacta las bases SQLite para que los bytes borrados
    no queden dentro del fichero. Ver runtime/purga_datos.py.

    Sin `confirmacion` sólo cuenta, no borra.
    """
    import main

    data = await _entradas.leer_cuerpo_json(request)

    if not await _autorizado(main, request, data):
        raise HTTPException(status_code=403, detail="forbidden")

    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    antes = await run_in_threadpool(_contar_datos_personales)

    if _as_str(data.get("confirmacion")).strip() != CONFIRMACION_BORRADO:
        return {
            "status": "ok",
            "accion": "contar",
            "datos": antes,
            "para_borrar": (
                "Repite la llamada con confirmacion='%s'. Se borran las fotos y "
                "las posiciones GPS. La misión y los tiempos se quedan."
                % CONFIRMACION_BORRADO
            ),
        }

    borrar_fotos = _as_bool(data.get("fotos", True))
    borrar_posiciones = _as_bool(data.get("posiciones", True))

    # En un hilo: borrar ficheros y compactar SQLite (VACUUM) no puede parar a
    # los jugadores más de lo imprescindible.
    borrado = await run_in_threadpool(
        lambda: _purga.ejecutar(borrar_fotos=borrar_fotos, borrar_posiciones=borrar_posiciones)
    )
    queda = await run_in_threadpool(_contar_datos_personales)
    # Después de borrar, a propósito: la purga se lleva la auditoría anterior (lleva
    # nombres) y queda constancia de que hubo purga, sin datos de nadie.
    _auditar(request, "purga_datos_personales", detalle={"fotos": borrar_fotos, "posiciones": borrar_posiciones})

    return {
        "status": "ok",
        "accion": "borrar",
        "antes": antes,
        "borrado": borrado,
        "queda": queda,
    }


@router.post("/api/admin/simulation/run")
async def run_simulation_endpoint(request: Request):
    """El banco de pruebas del panel: N jugadores simulados recorriendo la
    misión real -no una de mentira-. Ver backend/app/runtime/simulation_bench.py
    para el cómo y el porqué."""
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error"})
    if main.admin_password_change_required():
        return JSONResponse(status_code=403, content={"status": "error", "detail": "password change required"})

    stages = main.get_runtime_stages()
    if not stages:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "no hay nodos guardados: no hay ruta que simular"},
        )

    forzar = _as_bool(data.get("force"))
    if not forzar:
        en_marcha = main.simulation_bench_jugadores_reales_en_marcha()
        if en_marcha:
            return JSONResponse(
                status_code=409,
                content={
                    "status": "error",
                    "detail": "hay jugadores de verdad con la ruta empezada",
                    "players_in_progress": en_marcha,
                },
            )

    jugadores = _entradas.entero_seguro(data.get("player_count"), 3)
    dispositivo = _as_str(data.get("device") or "mixed").strip().lower()
    red = _as_str(data.get("network") or "mala").strip().lower()

    informe = await main.run_simulation_bench(jugadores, dispositivo, red)
    _auditar(request, "simulacion", detalle={"jugadores": jugadores, "red": red, "forzado": forzar})
    return {"status": "ok", "report": informe}


@router.post("/api/admin/simulation/long-session")
async def run_long_session_pause_endpoint(request: Request):
    """"¿Se guarda bien todo?": un jugador de mentira juega hasta la mitad
    de la ruta, cierra esa sesión, y retoma con un token nuevo desde donde
    dice el SERVIDOR que se quedó. Ver
    backend/app/runtime/simulation_bench.py::simular_partida_larga_con_pausa."""
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error"})
    if main.admin_password_change_required():
        return JSONResponse(status_code=403, content={"status": "error", "detail": "password change required"})

    stages = main.get_runtime_stages()
    if not stages:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "no hay nodos guardados: no hay ruta que simular"},
        )

    forzar = _as_bool(data.get("force"))
    if not forzar:
        en_marcha = main.simulation_bench_jugadores_reales_en_marcha()
        if en_marcha:
            return JSONResponse(
                status_code=409,
                content={
                    "status": "error",
                    "detail": "hay jugadores de verdad con la ruta empezada",
                    "players_in_progress": en_marcha,
                },
            )

    dispositivo = _as_str(data.get("device") or "mixed").strip().lower()
    punto_de_pausa = data.get("pause_at", 0.5)
    try:
        punto_de_pausa = max(0.1, min(0.9, float(punto_de_pausa)))
    except (TypeError, ValueError):
        punto_de_pausa = 0.5

    informe = await main.run_long_session_pause_bench(dispositivo, punto_de_pausa)
    return {"status": "ok", "report": informe}


@router.post("/api/admin/simulation/cleanup")
async def cleanup_simulation_endpoint(request: Request):
    """Borra el rastro (SIM_*) que deja el banco de pruebas: nivel, cronómetros
    y posición en vivo. Nunca toca jugadores de verdad -sólo mira el prefijo-."""
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error"})
    if main.admin_password_change_required():
        return JSONResponse(status_code=403, content={"status": "error", "detail": "password change required"})

    borrados = main.limpiar_rastro_de_simulacion()
    _auditar(request, "limpiar_simulacion")
    return {"status": "ok", "cleaned": borrados}


@router.post("/api/admin/simulation/browser-session/start")
async def start_browser_simulation_session_endpoint(request: Request):
    """Abre la puerta para un navegador DE VERDAD -Playwright u otra
    herramienta externa, no el banco httpx-en-proceso-: registra N SIM_XX
    como perfiles conocidos y devuelve un token de sesión de jugador ya
    firmado para cada uno, listo para meter como cookie `saga_player_session`
    en un contexto de navegador real. A diferencia de .../run, aquí no se
    ejecuta ni se mueve nada -solo se entregan las llaves-. Ver
    `main.registrar_jugadores_de_simulacion`. Hay que llamar a .../stop al
    terminar, o los SIM_XX se quedan como perfiles conocidos."""
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error"})
    if main.admin_password_change_required():
        return JSONResponse(status_code=403, content={"status": "error", "detail": "password change required"})

    jugadores = _entradas.entero_seguro(data.get("player_count"), 1)

    nombres = main.registrar_jugadores_de_simulacion(jugadores)
    tokens = main.mint_simulation_player_tokens(nombres)
    return {
        "status": "ok",
        "cookie_name": main.PLAYER_SESSION_COOKIE,
        "players": [{"name": nombre, "token": tokens[nombre]} for nombre in nombres],
    }


@router.post("/api/admin/simulation/browser-session/stop")
async def stop_browser_simulation_session_endpoint(request: Request):
    """Cierra lo que abrió .../start: quita los SIM_XX de la lista de
    perfiles conocidos. No borra progreso ni posición -para eso sigue
    haciendo falta /api/admin/simulation/cleanup-."""
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error"})
    if main.admin_password_change_required():
        return JSONResponse(status_code=403, content={"status": "error", "detail": "password change required"})

    main.quitar_jugadores_de_simulacion()
    return {"status": "ok"}


async def _cuerpo_o_vacio(request: Request) -> dict:
    try:
        datos = await _entradas.leer_cuerpo_json(request)
    except HTTPException:
        return {}
    return datos if isinstance(datos, dict) else {}


@router.post("/api/admin/road-graph/status")
async def road_graph_status(request: Request):
    """¿Hay red de caminos preparada? De cuándo, cuánto pesa, cuántos tramos."""
    import main
    from backend.app.runtime import road_graph

    data = await _cuerpo_o_vacio(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    return {"status": "ok", **road_graph.estado(main.DATA_DIR)}


@router.post("/api/admin/road-graph/build")
async def road_graph_build(request: Request):
    """
    Descarga de OpenStreetMap la red de caminos alrededor de la ruta y la
    guarda como grafo para el paquete offline.

    Tarda entre medio minuto y dos: Overpass es un servicio público y
    compartido. Se hace desde el panel, una vez por ruta (y otra si la ruta
    cambia de zona), nunca desde el móvil del jugador.
    """
    import main
    from backend.app.runtime import road_graph

    data = await _cuerpo_o_vacio(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    if main._httpx is None:
        return JSONResponse(status_code=500, content={"status": "error", "detail": "httpx not available"})

    puntos = []
    for stage in main.get_runtime_stages():
        lat, lon = stage.get("lat"), stage.get("lon")
        if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
            puntos.append((float(lat), float(lon)))
        for p in stage.get("route_track") or []:
            if isinstance(p, (list, tuple)) and len(p) >= 2:
                try:
                    puntos.append((float(p[0]), float(p[1])))
                except (TypeError, ValueError):
                    pass
            elif isinstance(p, dict):
                try:
                    puntos.append((float(p.get("lat")), float(p.get("lon", p.get("lng")))))
                except (TypeError, ValueError):
                    pass
    if not puntos:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "la ruta no tiene nodos con posición"})

    try:
        margen = float((data or {}).get("margen_km") or 12)
    except (TypeError, ValueError):
        margen = 12.0
    # Hasta 45 km: la red tiene que cubrir desde donde la gente LLEGA a la
    # ruta (el pueblo de al lado, el aparcamiento), no sólo la ruta. Con 12
    # km, quien probaba a decenas de km veía la guía recta y creía que
    # no funcionaba. A 40 km el grafo ronda los 15-20 MB en el paquete.
    margen = max(3.0, min(45.0, margen))

    # En segundo plano. Con 40 km son unas 25 baldosas con pausas entre
    # ellas: cinco o seis minutos. Una petición HTTP tan larga caduca por el
    # camino (proxy, navegador); el panel arranca la construcción y va
    # preguntando por ella con /road-graph/status.
    if road_graph.construccion.get("en_curso"):
        return {"status": "ok", "arrancada": False, **road_graph.estado(main.DATA_DIR)}

    import asyncio

    async def _construir():
        try:
            await road_graph.descargar_y_construir(main._httpx, puntos, margen, main.DATA_DIR)
        except Exception:
            pass  # el error queda en road_graph.construccion["error"]

    asyncio.create_task(_construir())
    road_graph.construccion.update({"en_curso": True, "hechas": 0, "total": 0, "error": "", "margen_km": margen})
    return {"status": "ok", "arrancada": True, **road_graph.estado(main.DATA_DIR)}


#: El proceso que prepara el mapa 3D (relieve del IGN + edificios del Catastro).
#: Va en un proceso aparte, no en un hilo: son minutos de cálculo en Python puro
#: que, en el mismo proceso, frenarían a todos los jugadores (GIL).
_PROCESO_MAPA3D: dict = {"p": None}


def _mapa3d_en_curso() -> bool:
    proceso = _PROCESO_MAPA3D["p"]
    return proceso is not None and proceso.poll() is None


@router.post("/api/admin/mapa3d/status")
async def mapa3d_status(request: Request):
    """¿Está preparado el mapa 3D de la zona? Y, si se está preparando, por dónde va."""
    import main
    from backend.app.runtime import mapa3d

    data = await _cuerpo_o_vacio(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    return {"status": "ok", **mapa3d.estado(main.DATA_DIR, en_curso=_mapa3d_en_curso())}


@router.post("/api/admin/mapa3d/build")
async def mapa3d_build(request: Request):
    """
    Prepara el relieve del IGN (MDT05/MDT25 → teselas z11-z15) y los edificios del
    Catastro de la caja de la misión. Tarda unos minutos (el WCS del IGN tarda
    ~25 s por petición): arranca y se pregunta por el progreso con /status.
    """
    import os
    import subprocess
    import sys
    from pathlib import Path

    import main
    from backend.app.runtime import mapa3d

    data = await _cuerpo_o_vacio(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    if _mapa3d_en_curso():
        return {"status": "ok", "arrancada": False, **mapa3d.estado(main.DATA_DIR, en_curso=True)}
    caja = await run_in_threadpool(_teselas.caja_de_la_mision)
    if caja is None:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "la ruta no tiene nodos con posición"})
    solo = (data or {}).get("solo")
    raiz = Path(__file__).resolve().parents[3]
    orden = [sys.executable, "-m", "backend.app.runtime.mapa3d",
             "--caja", ",".join("%.6f" % v for v in caja), "--data-dir", str(main.DATA_DIR)]
    if solo in ("relieve", "edificios", "satelite"):
        orden += ["--solo", solo]
    mapa3d.escribir_json(Path(main.DATA_DIR) / mapa3d.FICHERO_PROGRESO,
                         {"fase": "arrancando", "hechas": 0, "total": 0, "error": "", "avisos": []})
    _PROCESO_MAPA3D["p"] = subprocess.Popen(
        orden, cwd=str(raiz), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=dict(os.environ)
    )
    return {"status": "ok", "arrancada": True, **mapa3d.estado(main.DATA_DIR, en_curso=True)}


#: 22/11: «Precalentar mapa para la partida» no arranca entre las 17:30 y las 18:35 (hora de Madrid): otras tareas
#: programadas del servidor comparten esa franja y la misma subida.
VEDA_PRECALENTAR_MIN = (17 * 60 + 30, 18 * 60 + 35)
#: Con menos libre en el disco de datos, el panel avisa antes de precalentar (el relieve WebP se guarda en dem_webp).
PRECALENTAR_LIBRE_MINIMO_MB = 500


def _ahora_en_madrid():
    from datetime import datetime

    from backend.app.runtime.mission_schedule import _zona_de_la_mision

    return datetime.now(_zona_de_la_mision())


def _en_veda_de_precalentar(ahora) -> bool:
    return VEDA_PRECALENTAR_MIN[0] <= ahora.hour * 60 + ahora.minute < VEDA_PRECALENTAR_MIN[1]


def _bytes_de_carpeta(raiz) -> int:
    total = 0
    for carpeta, _, nombres in os.walk(raiz):
        for nombre in nombres:
            try:
                total += os.stat(os.path.join(carpeta, nombre)).st_size
            except OSError:
                pass
    return total


@router.get("/api/admin/mapa/precalentado")
async def mapa_precalentado(request: Request):
    """Cómo va el precalentado AUTOMÁTICO del mapa (runtime/precalentado.py): lotes hechos, HIT/MISS de Cloudflare, errores."""
    import main
    from backend.app.runtime import precalentado

    if not await _autorizado(main, request, {}):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "forbidden"})
    estado = await run_in_threadpool(precalentado.estado_actual, main.DATA_DIR)
    estado = {k: v for k, v in estado.items() if k not in ("clave",)}
    estado["activo"] = bool((os.getenv("SAGA_PRECALENTADO_URL") or "").strip().startswith("https://")) and (os.getenv("SAGA_PRECALENTADO") or "1").strip() != "0"
    return {"status": "ok", **estado}


@router.post("/api/admin/mapa/precalentado")
async def mapa_precalentado_reiniciar(request: Request):
    """Vuelve a lanzar el precalentado automático desde el primer lote (si no está ya corriendo)."""
    import main
    from backend.app.runtime import precalentado

    data = await _cuerpo_o_vacio(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    lanzado = await run_in_threadpool(precalentado.arrancar, True)
    return {"status": "ok", "lanzado": lanzado}


@router.post("/api/admin/mapa/precalentar")
async def mapa_precalentar(request: Request):
    """Lo que necesita el panel para precalentar Cloudflare con los lotes del mapa offline.

    El panel pide los MISMOS lotes GET que un móvil sin nada guardado (`urlsDeLotesDelPlan` en mapTileCache.ts), por
    el dominio público, de 2 en 2. Aquí sólo: la hora (fuera de 17:30-18:35), el disco libre, lo que ocupa dem_webp, la
    versión del mapa 3D y los nodos con la geometría que ve un jugador en el nivel 0 (un «mapa mudo» sin completar
    sale con su círculo y sin trazado, como en /api/game). Nada de cron ni de procesos: lo lanza el organizador.
    """
    import shutil
    from pathlib import Path

    import main
    from backend.app.runtime import mapa3d

    data = await _cuerpo_o_vacio(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    ahora = _ahora_en_madrid()
    if _en_veda_de_precalentar(ahora):
        return JSONResponse(
            status_code=409,
            content={"status": "error", "bloqueado": True, "hora": ahora.strftime("%H:%M"),
                     "detail": "entre las 17:30 y las 18:35 no se precalienta (otras tareas programadas del servidor)"},
        )
    try:
        libre_mb = int(shutil.disk_usage(main.DATA_DIR).free // 1048576)
    except OSError:
        libre_mb = None
    dem_webp = await run_in_threadpool(_bytes_de_carpeta, Path(main.DATA_DIR) / _teselas.CARPETA_RELIEVE_WEBP)
    from backend.app.routers import public as _public_router
    from backend.app.runtime import mision as _mision

    proyectados = _mision.recortar_tras_mapa_mudo(
        [main.project_stage_for_player(crudo, completed=False) for crudo in main.get_runtime_stages()]
    )
    nodos = [{k: nodo[k] for k in ("lat", "lon", "route_track") if k in nodo} for nodo in proyectados]
    return {
        "status": "ok",
        "hora": ahora.strftime("%H:%M"),
        "libre_mb": libre_mb,
        "libre_minimo_mb": PRECALENTAR_LIBRE_MINIMO_MB,
        "poco_disco": libre_mb is not None and libre_mb < PRECALENTAR_LIBRE_MINIMO_MB,
        "dem_webp_mb": round(dem_webp / 1048576, 1),
        "dem_webp_tope_mb": round(_teselas.limite_cache_relieve() / 1048576),
        "mapa3d_version": mapa3d.version(main.DATA_DIR),
        # 22/11: las mismas que /api/config: con ellas las URL de los lotes del panel son las de un móvil, byte a byte.
        "relieve_version": _public_router._version_del_relieve(main.DATA_DIR),
        "teselas_version": _public_router.version_de_teselas(),
        "stages": nodos,
    }
