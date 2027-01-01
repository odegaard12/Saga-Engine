"""Lo que el móvil pide sin haber entrado todavía: versión, configuración,
fotos de jugador, teselas del mapa y el service worker.

Segunda tajada de sacar las rutas de `main.py`. Estas ya no son sólo ficheros
—leen la configuración de la misión y las fichas de jugador— pero siguen sin
tocar la partida de nadie: ninguna cambia el estado del juego.
"""
import asyncio
import logging
import os
import re
import struct
import time

from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse

from backend.app.runtime import mapa3d as _mapa3d
from backend.app.runtime.mission_schedule import con_zona as _con_zona
from backend.app.runtime import teselas as _teselas
from backend.app.runtime import entradas as _entradas
from backend.app.runtime.textos_por_defecto import TEXTOS_POR_DEFECTO
from backend.app.runtime.textos_por_defecto import TEXTOS_VIEJOS_EN_INGLES as _TEXTOS_VIEJOS_EN_INGLES
from backend.app.runtime.textos_por_defecto import texto_o_defecto as _texto_o_defecto
from backend.app.security import client_ip as _client_ip
from backend.app.security import peticiones as _peticiones

router = APIRouter()


def _texto_escrito(cfg: dict, clave: str) -> str:
    """Lo que el organizador ha escrito de verdad: vacío si falta, es un «PUT …», un valor viejo en inglés o el por defecto."""
    v = str(cfg.get(clave) or "").strip()
    if not v or v.upper().startswith("PUT ") or v.lower() in _TEXTOS_VIEJOS_EN_INGLES or v == TEXTOS_POR_DEFECTO.get(clave):
        return ""
    return v


@router.get("/api/version")
async def get_version(request: Request):
    """La versión exacta, sólo a quien es de la misión (auditoría 15/10, fase 4).

    Anónimos desde internet ven `status: ok` y nada más (los monitores sólo miran eso). La ven: quien tiene la
    cookie de la clave (el móvil la compara para actualizarse), el panel, y lo que llega directo sin pasar por
    Cloudflare (el propio servidor y la LAN: los scripts de despliegue la comprueban así).
    """
    import main

    directa = not (request.headers.get("cf-connecting-ip") or request.headers.get("x-forwarded-for"))
    if directa or main.mission_unlocked(request) or main.admin_request_authorized(request):
        return main.get_runtime_version_payload()
    return {"status": "ok"}


async def _cuerpo_de_entrada(request: Request) -> dict:
    """El cuerpo de una puerta de entrada (clave, PIN), acotado a 4 KB.

    Eran `request.json()`: sin tope, un cuerpo `chunked` (sin `Content-Length`) se leía entero a memoria, y esto se
    llama sin sesión (revisión 22/10). Un cuerpo roto sigue valiendo «sin datos» (la clave o el PIN no cuadrarán);
    uno demasiado grande es un 413.
    """
    try:
        data = await _entradas.leer_cuerpo_json(request, max_bytes=_peticiones.MAX_CUERPO_ENTRADA)
    except HTTPException as error:
        if error.status_code == 413:
            raise
        data = {}
    return data if isinstance(data, dict) else {}


@router.post("/api/acceso")
@router.post("/api/mission/unlock")
async def mission_unlock(request: Request):
    """Valida la contraseña de misión y deja la cookie que abre la entrada.

    Apagado mientras MISSION_PASS esté vacía: responde ok sin pedir nada.
    """
    import main

    if not main.mission_gate_enabled():
        return {"status": "ok", "required": False}

    # Revisión 22/10: el bloqueo progresivo (5 fallos, de 10 min a 24 h) cuenta por DISPOSITIVO, con una marca
    # aleatoria en cookie; antes contaba por IP y con una compartida (CGNAT del móvil, la wifi del grupo) cuatro
    # despistados dejaban fuera a todos, también al que traía la clave buena. Como la marca la controla quien
    # pregunta (un bot la tira y pide otra), por IP queda un techo alto sin escalado: eso es lo que frena al bot.
    # La IP cuenta por /64 en IPv6: quien ataca desde IPv6 cambia de dirección dentro de su /64 cuando quiere.
    ip = _client_ip.lockout_key(main.get_client_ip(request))
    marca, marca_nueva = main.marca_de_dispositivo(request)
    dispositivo = main.clave_de_intentos_del_dispositivo(ip, marca)

    def _con_marca(response):
        # Un móvil sin marca (la primera vez) cuenta ya con la nueva, así que se la lleva en cualquier respuesta.
        if marca_nueva:
            main.poner_marca_de_dispositivo(response, request, marca)
        return response

    remaining = max(
        main.mission_unlock_lock_remaining_seconds(dispositivo),
        main.mission_unlock_ip_remaining_seconds(ip),
    )
    if remaining > 0:
        return _con_marca(
            JSONResponse(status_code=429, content={"detail": "too many attempts; retry in %ds" % remaining})
        )

    data = await _cuerpo_de_entrada(request)

    # PBKDF2 con 200 000 vueltas son décimas de segundo de CPU (más en el
    # servidor): en un hilo, no en el bucle que atiende a todos los jugadores.
    valida = await run_in_threadpool(main.check_mission_password, data.get("password"))
    if not valida:
        main.register_mission_unlock_failure(dispositivo)
        main.register_mission_unlock_ip_failure(ip)
        return _con_marca(JSONResponse(status_code=403, content={"detail": "wrong mission password"}))

    # Acertar limpia el dispositivo, no la IP: si no, quien comparte red con un bot le reabriría el techo.
    main.clear_mission_unlock_state(dispositivo)
    response = JSONResponse({"status": "ok", "required": True})
    main.set_mission_cookie(response, request)
    return _con_marca(response)


@router.post("/api/jugador/entrar")
async def jugador_entrar(request: Request):
    """Entrada con PIN de jugador (fase 2, auditoría 15/10). Detrás de la clave de misión, como todo /api.

    Sin PINs puestos responde ok y da la sesión como antes la daba /player/{nombre}.
    """
    import main
    from backend.app.runtime import pines_jugador

    data = await _cuerpo_de_entrada(request)
    perfil = main.resolve_known_player_profile(data.get("user"))
    if not perfil:
        raise HTTPException(status_code=403, detail="wrong player or pin")
    jugador = perfil.get("id") or data.get("user")
    activos = pines_jugador.activos()
    if activos:
        clave = "%s|%s" % (_client_ip.lockout_key(main.get_client_ip(request)), jugador)
        restante = pines_jugador.espera_restante(clave)
        if restante > 0:
            raise HTTPException(status_code=429, detail="too many attempts; retry in %ds" % restante)
        # 13/11: un jugador añadido DESPUÉS de generar los PINs no tiene ninguno: antes salía «PIN incorrecto», gastaba
        # intentos y acababa bloqueado sin remedio. Ahora se dice la verdad, sin contar el intento (no es una
        # contraseña mal puesta). Sólo la organización puede darle un PIN (ver el panel).
        if not pines_jugador.tiene_pin(jugador):
            raise HTTPException(status_code=403, detail="player has no pin")
        if not await run_in_threadpool(pines_jugador.comprobar, jugador, data.get("pin")):
            pines_jugador.anotar_fallo(clave)
            raise HTTPException(status_code=403, detail="wrong player or pin")
        pines_jugador.limpiar(clave)
    response = JSONResponse({"status": "ok", "user": jugador, "pin_required": activos})
    main.set_player_session_cookie(response, request, jugador)
    return response


@router.get("/api/jugador/sesion")
def jugador_sesion(request: Request, user: str = ""):
    """¿Este móvil tiene sesión válida como `user`? (14/11: abrir la PWA instalada entra directo en tu perfil.)

    Sólo mira la cookie firmada del jugador (y, con PINs puestos, que venga del PIN): no crea nada ni da sesión. Va
    detrás de la clave de misión como todo /api. Un nombre que ya no existe, o sin sesión, da 403: el móvil enseña
    entonces la lista de jugadores de siempre.
    """
    import main

    perfil = main.resolve_known_player_profile(user)
    if not perfil:
        raise HTTPException(status_code=403, detail="unknown player")
    jugador = perfil.get("id") or user
    if not main.verify_player_session(request, jugador):
        raise HTTPException(status_code=403, detail="player session required")
    return JSONResponse({"status": "ok", "user": jugador}, headers={"Cache-Control": "no-store"})


@router.get("/api/config")
def get_config(request: Request):
    """La configuración pública de la misión.

    Sin las fotos de los jugadores dentro. Iban incrustadas en base64 y eran
    134 KB de los 135 KB de esta respuesta, que el móvil pedía cada 30 segundos:
    16 MB por hora y por móvil mandando una y otra vez las mismas caras. Y este
    endpoint es público, así que ahí estaban los retratos de los catorce al
    alcance de cualquiera. Ahora va la URL de /api/player-avatar, que se cachea.

    La lista de jugadores (`players` / `player_profiles`) sólo viaja si la
    misión está abierta: con MISSION_PASS puesta hay que desbloquear antes con
    /api/mission/unlock. Sin ella, todo sigue como estaba.
    """
    import main
    import time
    from backend.app.runtime import codigo_de_salida as _codigo_de_salida

    # 04/12: con fecha de salida, la huella del código de salida va con la configuración (ver codigo_de_salida.py).
    _codigo_de_salida.asegurar(main)
    cfg = main.load_config()
    mission_open = main.mission_unlocked(request)

    payload = {
        "site_name": _texto_o_defecto(cfg, "site_name"),
        # La hora del SERVIDOR, no la del móvil: para la cuenta atrás de
        # mission_launch_at hace falta un reloj que no se cambie en dos
        # toques de ajustes. Ver runtime/mission_schedule.py.
        "server_time_ms": int(time.time() * 1000),
        # Para que la pantalla de carga sepa si la red de caminos guardada es la
        # de ahora (ver version_red_de_caminos).
        "road_graph_version": version_red_de_caminos(),
        # Versión del relieve y los edificios preparados en el panel: va en la URL
        # de /dem-tiles y /api/edificios (`?v=`) y en la firma del mapa guardado.
        "mapa3d_version": _mapa3d.version(main.DATA_DIR),
        # 22/11: la del RELIEVE va aparte. Con Terrarium (RELIEVE_IGN_EN_EL_MAPA apagado) el relieve no cambia nunca
        # para un z/x/y: rehacer «Preparar mapa 3D» (edificios) cambiaba `?v=` y cada móvil volvía a bajar ~440 teselas.
        "relieve_version": _version_del_relieve(main.DATA_DIR),
        # 22/11: huella de lo que cambia los BYTES de las teselas (orígenes, PNOA, WebP…): va en la versión de los lotes.
        "teselas_version": version_de_teselas(),
        "mission_launch_at": _con_zona(cfg.get("mission_launch_at")),
        # 27/11: «Listo para el día X» en la cortina de antes de la salida (apagado por defecto; se enciende en config.json).
        "aviso_listo_para_el_dia": cfg.get("aviso_listo_para_el_dia") is True,
        # 04/12: sal y huella del código de salida que dicta el organizador (nunca el código): abre la cortina sin red.
        "salida_clave": _codigo_de_salida.publica(cfg),
        "admin_title": _texto_o_defecto(cfg, "admin_title"),
        "admin_subtitle": _texto_o_defecto(cfg, "admin_subtitle"),
        # 14/11: lo que el organizador escribe en «Pantalla de inicio de sesión» (antes no salía de aquí y no llegaba a nadie).
        "login_title": _texto_escrito(cfg, "login_title"),
        "login_subtitle": _texto_escrito(cfg, "login_subtitle"),
        "login_instructions": _texto_escrito(cfg, "login_instructions"),
        "ui_lang": main.normalize_ui_lang(cfg.get("ui_lang", "es")),
        "player_theme": main.normalize_player_theme(cfg.get("player_theme", "ria")),
        # El jugador sólo tiene MapLibre; la clave sigue en la API por compatibilidad.
        "map_engine": "maplibre",
        "story_title": cfg.get("story_title", ""),
        "story_text": cfg.get("story_text", ""),
        "prologue_title": cfg.get("prologue_title", "PUT PROLOGUE TITLE HERE"),
        "prologue_subtitle": cfg.get("prologue_subtitle", ""),
        "prologue_body": cfg.get("prologue_body", ""),
        "map_center": _centro_del_mapa(cfg),
        "map_zoom": cfg.get("map_zoom", 13),
        "mapbox_style": cfg.get("mapbox_style", ""),
        "mission_pass_required": main.mission_gate_enabled(),
        # false = hay clave y este móvil no la ha tecleado: el cliente enseña la pantalla del código.
        "mission_unlocked": bool(mission_open),
        # true = cada jugador entra con su PIN (POST /api/jugador/entrar), no basta con tocar su nombre.
        "player_pins_required": _pines_activos(),
        # Huella de TODO lo que el móvil se baja de la misión (nodos con sus
        # coordenadas, fotos, mapa, red de caminos): cambia cuando algo de eso
        # cambia. La pantalla de carga la compara con la que guardó (ver
        # runtime/revisiones.py).
        "mission_revision": main.mission_revision(cfg),
    }

    if mission_open:
        payload["players"] = cfg.get("players", ["PLAYER 1", "PLAYER 2"])
        personajes, defectos = main.personajes_de_la_mision(cfg)
        payload["player_profiles"] = [
            main.con_personaje(main.aligerar_avatar(perfil), personajes, defectos)
            for perfil in main.get_player_profiles(cfg)
        ]
    else:
        payload["players"] = []
        payload["player_profiles"] = []

    return payload


def _version_del_relieve(data_dir) -> str:
    """`?v=` del relieve: la del mapa 3D sólo si se sirve el relieve propio del IGN; con Terrarium, "" (no cambia)."""
    return _mapa3d.version(data_dir) if _teselas.RELIEVE_IGN_EN_EL_MAPA else ""


#: 22/11: súbelo a mano si cambia lo que sale en las teselas sin que cambie nada de lo que entra en `version_de_teselas`.
VERSION_DATOS_TESELAS = "1"


def version_de_teselas() -> str:
    """Huella corta de todo lo que cambia los bytes de una tesela para la misma ruta.

    Va en `/api/config` y el móvil la mete en la versión de los lotes (URL del GET cacheable): si cambia, los lotes
    tienen URL nueva y Cloudflare no sirve los de antes.
    """
    import hashlib
    import json

    datos = [
        VERSION_DATOS_TESELAS,
        _teselas.PNOA_EN_EL_MAPA,
        _teselas.ZOOM_MINIMO_PNOA,
        _teselas.RELIEVE_IGN_EN_EL_MAPA,
        _teselas.URL_PNOA,
        _teselas.URL_ESRI,
        _teselas.ZOOM_COMPUESTO,
        _teselas.CALIDAD_COMPUESTA,
        _teselas.ZOOM_MAXIMO_2X,
        _teselas.PNOA_VACIA_BYTES,
        _BASE_RELIEVE,
        _teselas.PARAMETROS_WEBP_RELIEVE,
        _teselas.CARPETA_RELIEVE_WEBP,
        _teselas.PARAMETROS_AVIF_FOTO,
    ]
    return hashlib.sha1(json.dumps(datos, sort_keys=True).encode("utf-8")).hexdigest()[:10]


CENTRO_POR_DEFECTO = [40.4168, -3.7038]  # Madrid: el valor de fábrica, no el de ninguna misión


def _centro_del_mapa(cfg) -> list:
    """El centro guardado, o, si sigue el de fábrica (Madrid), el de la caja de los nodos (auditoría 15/10, fase 4)."""
    centro = cfg.get("map_center") or CENTRO_POR_DEFECTO
    if list(centro) != CENTRO_POR_DEFECTO:
        return centro
    caja = _teselas.caja_de_la_mision()
    if not caja:
        return centro
    return [round((caja[0] + caja[1]) / 2, 5), round((caja[2] + caja[3]) / 2, 5)]


def _pines_activos() -> bool:
    from backend.app.runtime import pines_jugador

    return pines_jugador.activos()


def _puede_ver_retratos(main, request: Request) -> bool:
    """¿Quien pide una foto de jugador es de la misión?

    Es la MISMA puerta que la lista de jugadores de `/api/config`: sin
    MISSION_PASS la lista es pública y las fotos también (la pantalla de login las
    enseña antes de que nadie tenga pase); con MISSION_PASS hace falta la cookie
    de misión. Además vale el pase de cualquier jugador y la sesión del panel.
    `SAGA_AVATARS_REQUIRE_SESSION=1` exige siempre sesión de jugador o de panel.
    """
    if main.hay_sesion_de_algun_jugador(request):
        return True
    if main.verify_admin_session_token(request.cookies.get(main.ADMIN_SESSION_COOKIE)):
        return True
    if (os.getenv("SAGA_AVATARS_REQUIRE_SESSION") or "0").strip() == "1":
        return False
    return main.mission_unlocked(request)


@router.api_route("/api/player-avatar/{profile_id}", methods=["GET", "HEAD"])
def player_avatar(profile_id: str, request: Request):
    """La foto de un jugador, como imagen y cacheable.

    Va aparte de la tabla de equipo a propósito: esa se pide cada 5 segundos y
    llevaba las fotos dentro, repitiéndolas enteras cada vez. Aquí se descargan
    una vez y el navegador —y el service worker— se las quedan. La URL trae el
    hash de la imagen, así que cambiar una foto en administración invalida la
    caché sola.

    Tiene puerta (ver `_puede_ver_retratos`): antes bastaba conocer el id de un
    jugador -un nombre- para bajarse su retrato (caza de fallos S9).
    """
    import main

    if not _puede_ver_retratos(main, request):
        raise HTTPException(status_code=403, detail="player session required")

    foto = main.buscar_avatar_de(profile_id)
    if not foto:
        raise HTTPException(status_code=404, detail="sin foto")

    # El tipo sale del contenido (firma + Pillow), no de la cabecera del `data:`:
    # una «foto» que sea SVG o HTML no se sirve desde este origen.
    from backend.app.security import imagenes as _imagenes

    leida = _imagenes.decodificar_data_url_de_imagen(foto)
    if leida is None:
        raise HTTPException(status_code=404, detail="foto ilegible")
    tipo, binario = leida

    etag = '"%s"' % main._hash_corto(foto)
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})

    return Response(
        content=binario,
        media_type=tipo,
        headers={
            # Inmutable: la URL cambia si cambia la foto, así que el móvil puede
            # quedarse ésta para siempre. `private`, no `public`: es la foto de una
            # persona detrás de una puerta, y un caché compartido (Cloudflare) no
            # puede guardarla y servírsela a quien no pasó por ella.
            "Cache-Control": "private, max-age=31536000, immutable",
            "ETag": etag,
        },
    )


# ---------------------------------------------------------------------------
# Teselas del mapa
# ---------------------------------------------------------------------------
#: Satélite: PNOA del IGN en España (z11+), Esri de respaldo a zoom bajo, fuera
#: de España o si el IGN falla. Ver `teselas.origen_satelite`.
_CABECERAS_TESELAS = {"User-Agent": "SAGA-Engine/2.x tile-proxy"}

#: Un cliente HTTP para todas las teselas, en vez de uno por tesela. Abrir un
#: `AsyncClient` por petición era una conexión TLS nueva con Esri/AWS por cada
#: tesela que no estaba en el disco (auditoría M5): al desampliar el mapa, decenas
#: de apretones de manos seguidos desde el servidor. Va atado a su bucle de
#: eventos: si el bucle cambia (las pruebas abren uno por cliente), se crea otro.
_cliente_teselas = {"bucle": None, "cliente": None}


def _plazo(main, segundos: float):
    """El plazo de UNA petición al origen, sin límite para esperar turno de conexión.

    26/12 (el mapa clavado al 34 % para todos hasta reiniciar): si una petición caduca en la cola justo cuando httpcore
    le asigna una conexión nueva, esa conexión se queda «conectando» para siempre y ocupa plaza; con las 16 así, el
    servidor no vuelve a traer nada. La cola avanza sola: cada petición en marcha sí tiene su plazo.
    """
    return main._httpx.Timeout(segundos, pool=None)


def _cliente_de_teselas(main):
    bucle = asyncio.get_running_loop()
    cliente = _cliente_teselas["cliente"]
    if (
        cliente is None
        or _cliente_teselas["bucle"] is not bucle
        or getattr(cliente, "is_closed", False)
        # Otra clase de cliente (las pruebas lo sustituyen por uno falso).
        or not isinstance(cliente, main._httpx.AsyncClient)
    ):
        cliente = main._httpx.AsyncClient(
            # Esperar turno de conexión NO cuenta como fallo: con 16 conexiones y
            # varios lotes en frío (IGN ~3,7 s por tesela) la espera pasaba de 12 s,
            # saltaba PoolTimeout y la tesela volvía vacía: el móvil la repetía suelta.
            timeout=_plazo(main, 12.0),
            follow_redirects=True,
            limits=main._httpx.Limits(max_connections=16, max_keepalive_connections=8),
        )
        _cliente_teselas["bucle"] = bucle
        _cliente_teselas["cliente"] = cliente
    return cliente


# 25/11 (ensayo general): las teselas en su propio cupo de hilos. Leer, guardar y pasar a WebP iba por el cupo
# compartido de Starlette (40 hilos): con cuatro móviles bajando el mapa a la vez, cada lote ponía cientos de
# lecturas en cola y el latido y el AVANCE (que también usan hilos) esperaban detrás: latido de 30 ms en reposo a
# 1,3 s de mediana y 3,9 s de pico en un PC, y el móvil da el avance por perdido a los 8 s y lo guarda «sin red».
# Con su cupo, el mapa sigue bajando al mismo ritmo y lo de jugar no hace cola detrás de él.
_HILOS_DE_TESELAS = None


async def _en_hilo_de_teselas(funcion, *args):
    global _HILOS_DE_TESELAS
    import functools

    import anyio

    if _HILOS_DE_TESELAS is None:
        _HILOS_DE_TESELAS = anyio.CapacityLimiter(int(os.getenv("SAGA_HILOS_DE_TESELAS", "4") or 4))
    return await anyio.to_thread.run_sync(functools.partial(funcion, *args), limiter=_HILOS_DE_TESELAS)


async def _leer_varias_de_cache(pares):
    """`_leer_de_cache` de una lista de (binario, tipo, tipo_defecto), de ocho en ocho: un salto de hilo por grupo, no por tesela."""
    grupos = [pares[i : i + 8] for i in range(0, len(pares), 8)]
    leidas = await asyncio.gather(*(_en_hilo_de_teselas(_teselas.leer_varias_de_cache, g) for g in grupos))
    return [t for grupo in leidas for t in grupo]


async def _leer_de_cache(ruta_binario, ruta_tipo, tipo_defecto):
    """La tesela del disco del servidor, leída en un hilo y no en el bucle (auditoría M5)."""
    return await _en_hilo_de_teselas(_teselas.leer_de_cache, ruta_binario, ruta_tipo, tipo_defecto)


def _tile_cache_paths(z: int, x: int, y: int, origen: str | None = None) -> tuple[Path, Path]:
    import main

    origen = origen or _teselas.origen_satelite(z, x, y)
    carpeta = Path(main.DATA_DIR) / _teselas.carpeta_satelite(origen) / str(z) / str(x)
    return carpeta / f"{y}.bin", carpeta / f"{y}.ct"


async def _tesela_satelite(main, cliente, z: int, x: int, y: int, origen_forzado: str | None = None):
    """(bytes, tipo) de la tesela de satélite: disco del servidor primero, después el origen.

    PNOA primero (dentro de España, z11+); si el IGN no la da -caída, error, algo
    que no es una imagen-, Esri. Cada origen guarda en su carpeta. Devuelve None si
    no hay cliente y no estaba en disco; lanza `RequestError` si no hay red, o
    `HTTPException` con el estado del último origen si ninguno la tiene.
    """
    origen = origen_forzado or _teselas.origen_satelite(z, x, y)
    if origen == "esri" and z == _teselas.ZOOM_COMPUESTO:
        compuesta = await _tesela_compuesta(main, cliente, z, x, y)
        if compuesta:
            return compuesta
    origenes = ("pnoa", "esri") if origen == "pnoa" else ("esri",)
    fallo_de_red = None
    for indice, actual in enumerate(origenes):
        ultimo = indice == len(origenes) - 1
        ruta_binario, ruta_tipo = _tile_cache_paths(z, x, y, actual)
        en_cache = await _leer_de_cache(ruta_binario, ruta_tipo, "image/jpeg")
        if en_cache:
            if actual == "pnoa" and not ultimo and _teselas.pnoa_sin_datos(en_cache[0]):
                continue  # mar abierto: la PNOA no tiene foto, Esri sí
            return en_cache
        if cliente is None:
            continue
        try:
            resp = await cliente.get(
                _teselas.url_satelite(actual, z, x, y), headers=_CABECERAS_TESELAS, timeout=_plazo(main, 8.0)
            )
        except main._httpx.RequestError as exc:
            fallo_de_red = exc
            continue
        if resp.status_code != 200:
            if ultimo:
                raise HTTPException(status_code=resp.status_code, detail="Tile not found upstream")
            continue
        tipo_respuesta = resp.headers.get("Content-Type", "image/jpeg")
        # Guardar en disco es un extra: si falla -disco lleno, permisos- la
        # tesela se sirve igual, solo que no queda cacheada para la próxima vez.
        if _es_imagen(resp):
            await _en_hilo_de_teselas(
                _teselas.guardar_en_cache,
                ruta_binario,
                ruta_tipo,
                resp.content,
                tipo_respuesta,
                _teselas.limite_cache_mapa(),
            )
        elif not ultimo:
            continue  # una página de error del IGN con un 200: se prueba Esri
        if actual == "pnoa" and not ultimo and _teselas.pnoa_sin_datos(resp.content):
            continue  # guardada igual: la próxima vez se salta sin preguntar al IGN
        return resp.content, tipo_respuesta
    if fallo_de_red is not None:
        raise fallo_de_red
    return None


async def _tesela_compuesta(main, cliente, z: int, x: int, y: int):
    """(bytes, tipo) de la tesela de Esri hecha con sus cuatro hijas (ver `teselas.componer_de_hijas`), o None.

    None si falta alguna hija (sin red, o Esri no tiene foto a ese zoom): entonces se sirve la de Esri de este zoom.
    Las hijas quedan en la caché de siempre (el móvil las pide igual al acercarse más) y la compuesta en la suya.
    """
    import asyncio

    ruta_binario, ruta_tipo = _tile_cache_paths(z, x, y, "compuesta")
    en_cache = await _leer_de_cache(ruta_binario, ruta_tipo, "image/jpeg")
    if en_cache:
        return en_cache
    hijas = await asyncio.gather(
        *(_tesela_satelite(main, cliente, z + 1, 2 * x + dx, 2 * y + dy, "esri") for dy in (0, 1) for dx in (0, 1)),
        return_exceptions=True,
    )
    if not all(isinstance(hija, tuple) for hija in hijas):
        return None
    datos = await _en_hilo_de_teselas(_teselas.componer_de_hijas, [hija[0] for hija in hijas])
    if not datos:
        return None
    await _en_hilo_de_teselas(
        _teselas.guardar_en_cache, ruta_binario, ruta_tipo, datos, "image/jpeg", _teselas.limite_cache_mapa()
    )
    return datos, "image/jpeg"


async def _tesela_doble(main, cliente, z: int, x: int, y: int):
    """(bytes, tipo) de la tesela DOBLE: 512 px con sus cuatro hijas de z+1 tal cual (ver `teselas.ZOOM_MAXIMO_2X`).

    Si falta alguna hija (mar abierto, sin red), la normal de este zoom: MapLibre la estira a su sitio igual.
    """
    import asyncio

    ruta_binario, ruta_tipo = _tile_cache_paths(z, x, y, "2x")
    en_cache = await _leer_de_cache(ruta_binario, ruta_tipo, "image/jpeg")
    if en_cache:
        return en_cache
    hijas = await asyncio.gather(
        *(_tesela_satelite(main, cliente, z + 1, 2 * x + dx, 2 * y + dy) for dy in (0, 1) for dx in (0, 1)),
        return_exceptions=True,
    )
    datos = None
    if all(isinstance(hija, tuple) for hija in hijas):
        datos = await _en_hilo_de_teselas(_teselas.componer_de_hijas, [hija[0] for hija in hijas], 512)
    if not datos:
        return await _tesela_satelite(main, cliente, z, x, y)
    await _en_hilo_de_teselas(
        _teselas.guardar_en_cache, ruta_binario, ruta_tipo, datos, "image/jpeg", _teselas.limite_cache_mapa()
    )
    return datos, "image/jpeg"


class _Tesela:
    """(bytes, tipo) con la forma de una respuesta, para pasarla por `_es_imagen`."""

    def __init__(self, content: bytes, tipo: str):
        self.content = content
        self.headers = {"Content-Type": tipo}


def _es_imagen(respuesta) -> bool:
    """Sólo se guarda en la caché lo que de verdad es una imagen y no está vacío.

    Una página de error de Esri con un 200 no puede quedarse en disco como
    «tesela» y servirse durante un día a todos los jugadores.
    """
    tipo = str(respuesta.headers.get("Content-Type", "") or "").lower()
    # `octet-stream` también: algunos orígenes de teselas no declaran el tipo.
    return bool(getattr(respuesta, "content", b"")) and tipo.startswith(("image/", "application/octet-stream"))


@router.get("/map-tiles/{z}/{x}/{y}.png", include_in_schema=False)
async def map_tile_proxy(z: int, x: int, y: int, request: Request):
    """Sirve las teselas desde el mismo origen que la página.

    Sin esto, Safari en iOS bloquea la mezcla de contenidos cuando la página va
    por HTTP y la tesela por HTTPS. Además, al ser del mismo origen, el service
    worker puede cachearlas para el monte.

    ⚠️ Antes de la caché en disco, CADA tesela era un viaje Esri de verdad,
    para CADA jugador, cada vez -aunque otro ya hubiera pisado la misma zona
    un minuto antes-. Al desampliar el mapa se piden muchas teselas nuevas de
    golpe, así que ese viaje se notaba como parpadeo/hueco en blanco: no era
    CSS ni la animación, era la red servidor→Esri. Con la caché en disco, la
    primera petición de cada tesela paga ese viaje; las siguientes -de ese
    jugador o de cualquier otro- se sirven del disco del servidor, que es local.

    Sólo se sirve la zona de la misión (más el margen del paquete offline) y la
    caché tiene tope de disco: ver runtime/teselas.py. Con clave de misión puesta,
    además, sólo a quien la trae (ver `_sin_clave`).
    """
    return await _servir_satelite(z, x, y, request)


@router.get("/map-tiles/2x/{z}/{x}/{y}.png", include_in_schema=False)
async def map_tile_doble(z: int, x: int, y: int, request: Request):
    """La tesela doble del mapa del jugador (512 px, ver `_tesela_doble`): misma zona, tope y caché que la normal."""
    return await _servir_satelite(z, x, y, request, doble=True)


@router.get("/map-tiles/esri/{z}/{x}/{y}.png", include_in_schema=False)
async def map_tile_esri(z: int, x: int, y: int, request: Request):
    """Siempre Esri, también donde toca PNOA: el conmutador de diagnóstico `?mapa=esri`.

    Una ruta aparte y no `?origen=esri` en la de siempre: el service worker busca
    las teselas sin mirar la query, así que una Esri guardada con query se serviría
    después como la tesela normal (y la PNOA guardada saldría en lugar de la Esri).
    Misma zona, mismo tope y la misma carpeta de Esri que el respaldo de siempre.
    """
    return await _servir_satelite(z, x, y, request, "esri")


async def _servir_satelite(z: int, x: int, y: int, request: Request, origen: str | None = None, doble: bool = False):
    import main

    _ritmo_de_teselas(main, request)
    if await _sin_clave(request):
        return _respuesta_sin_clave()

    if z < 0 or z > (_teselas.ZOOM_MAXIMO_2X if doble else _teselas.ZOOM_MAXIMO_SATELITE):
        raise HTTPException(status_code=400, detail="Invalid zoom")

    if not await _en_zona(request, z, x, y):
        return _respuesta_en_blanco(relieve=False)

    cliente = _cliente_de_teselas(main) if main._HTTPX_AVAILABLE else None
    try:
        if doble:
            tesela = await _tesela_doble(main, cliente, z, x, y)
            if request.query_params.get("f") == "avif":  # la vuelta de una en una del móvil con poca cobertura
                tesela = await _foto_en_avif(z, x, y, tesela[0]) or tesela
        else:
            tesela = await _tesela_satelite(main, cliente, z, x, y, origen)
    except main._httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail="Tile proxy error: %s" % exc)
    if tesela is None:
        raise HTTPException(status_code=500, detail="httpx not available for proxying")
    contenido, tipo_respuesta = tesela

    return Response(
        content=contenido,
        media_type=tipo_respuesta,
        headers={
            "Cache-Control": "public, max-age=86400",
            # 5.56.2: Cloudflare NO guardaba teselas. Guardó las de la PNOA (24 h) y el relieve del IGN (7 días) y las
            # siguió sirviendo a los móviles cuando el servidor ya daba Esri y Terrarium: el mapa salía borroso.
            # 04/12: ahora sí, pero poco rato (`SAGA_TESELAS_EN_BORDE_S`, 6 h; 0 = como antes) y SÓLO una tesela de verdad:
            # sin clave ya no hay tesela vacía con un 200 que se pueda guardar por error (ver `_respuesta_sin_clave`).
            # Tras cambiar el origen de las teselas, el organizador purga la caché de Cloudflare.
            "CDN-Cache-Control": _cdn_de_teselas(),
        },
    )


async def _sin_clave(request: Request) -> bool:
    """¿Hay clave de misión puesta y quien pide no la trae (ni es el panel)?

    23/11 (auditoría de seguridad, M1): /map-tiles y /dem-tiles contestaban imagen de verdad dentro de la zona de la
    misión y un PNG vacío fuera, a cualquiera: pidiendo teselas se sacaba la caja de la ruta sin tener la clave. Ahora,
    con clave puesta, quien no trae su cookie (o la sesión del panel) recibe la MISMA tesela vacía en todas partes,
    decidida ANTES de mirar la zona. Es el mismo veredicto que usa `main.saga_clave_de_mision` para /api; sin clave
    puesta no cambia nada. El mapa y las descargas del móvil piden al mismo origen, así que la cookie viaja sola.
    """
    import main

    return await run_in_threadpool(main._veredicto_de_clave_de_mision, request) is False


#: IP -> [minuto, peticiones en ese minuto]. Ventana fija y un contador por IP (no una lista de marcas de tiempo como
#: `enforce_player_rate_limit`): son miles de teselas por minuto y esto corre en cada una, dentro del bucle de eventos.
_RITMO_TESELAS: dict[str, list] = {}


def _ritmo_de_teselas(main, request: Request) -> None:
    """23/11 (B2): 429 si esta IP pasa del tope de teselas sueltas por minuto (main.TESELAS_SUELTAS_RATE_LIMIT_MAX)."""
    ahora = time.time()
    minuto = int(ahora // 60)
    ip = str(main.get_client_ip(request))
    cuenta = _RITMO_TESELAS.get(ip)
    if cuenta is None or cuenta[0] != minuto:
        if len(_RITMO_TESELAS) > 4096:
            # Sólo quedan las del minuto en curso: las demás ya no cuentan.
            for vieja in [k for k, v in _RITMO_TESELAS.items() if v[0] != minuto]:
                _RITMO_TESELAS.pop(vieja, None)
        _RITMO_TESELAS[ip] = [minuto, 1]
        return
    cuenta[1] += 1
    if cuenta[1] > int(main.TESELAS_SUELTAS_RATE_LIMIT_MAX):
        raise HTTPException(
            status_code=429, detail="rate limit exceeded", headers={"Retry-After": str(60 - int(ahora % 60))}
        )


async def _en_zona(request: Request, z: int, x: int, y: int) -> bool:
    """¿La tesela cae en la zona de la misión (más su margen), o la pide el panel?"""
    # En línea, sin saltar a un hilo por cada tesela: es aritmética sobre una caja
    # que está en memoria (sólo se relee, unos milisegundos, cada 30 s).
    if _teselas.tesela_permitida(z, x, y):
        return True

    import main

    # El panel puede mirar cualquier sitio: también es quien diseña una misión
    # nueva antes de guardar los nodos que definirían su zona.
    return bool(
        await run_in_threadpool(
            main.verify_admin_session_token, request.cookies.get(main.ADMIN_SESSION_COOKIE)
        )
    )


_EN_BLANCO: dict[str, bytes] = {}


def _tesela_en_blanco(relieve: bool) -> bytes:
    """Una tesela de 256 px vacía: transparente para la foto, cota 0 (Terrarium) para el relieve.

    5.56.3: fuera de la zona se contestaba 404 y, con el relieve activo, MapLibre degradaba
    TODA la capa de foto a zoom bajo (issue maplibre #4692): quien abría el mapa lejos de la
    ruta veía el fondo borroso. Un 200 vacío no dispara ese comportamiento.
    """
    clave = "dem" if relieve else "img"
    if clave not in _EN_BLANCO:
        import io

        from PIL import Image

        imagen = Image.new("RGB", (256, 256), (128, 0, 0)) if relieve else Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        salida = io.BytesIO()
        imagen.save(salida, format="PNG", optimize=True)
        _EN_BLANCO[clave] = salida.getvalue()
    return _EN_BLANCO[clave]


def _cdn_de_teselas() -> str:
    """`CDN-Cache-Control` de una tesela de verdad (ver `_servir_satelite`): `SAGA_TESELAS_EN_BORDE_S` s, 0 = no guardar."""
    try:
        segundos = int(os.getenv("SAGA_TESELAS_EN_BORDE_S") or 21600)
    except ValueError:
        segundos = 21600
    return "public, max-age=%d" % segundos if segundos > 0 else "no-store"


def _respuesta_sin_clave() -> Response:
    """401 para quien no trae la clave de misión: lo MISMO dentro y fuera de la zona, y nunca guardable.

    23/11 (M1): antes era una tesela vacía con un 200 igual en todas partes. Eso impedía poner una regla de caché de
    Cloudflare a /map-tiles y /dem-tiles: un 200 vacío guardado por error se serviría a todos los móviles. Con un 401
    `no-store` (Cloudflare no guarda un 401 y aquí además se lo prohibimos) el mapa en vivo puede salir del borde sin
    envenenarlo. El móvil y el panel siempre traen su cookie; el service worker no guarda lo que no es un 200.
    """
    return Response(
        status_code=401,
        headers={"Cache-Control": "no-store", "CDN-Cache-Control": "no-store", "X-Saga-Tesela": "sin-clave"},
    )


def _respuesta_en_blanco(relieve: bool, sin_clave: bool = False) -> Response:
    """La tesela vacía. `sin_clave`: la que recibe quien no trae la clave de misión, igual en todas partes.

    Lleva la misma marca `X-Saga-Tesela` que la de fuera de zona -el móvil y el service worker no la guardan nunca-,
    pero `no-store`: si se quedase una hora en la caché del navegador, quien teclea la clave después seguiría viendo
    el mapa vacío.
    """
    return Response(
        content=_tesela_en_blanco(relieve),
        media_type="image/png",
        headers={
            "Cache-Control": "no-store" if sin_clave else "public, max-age=3600",
            "CDN-Cache-Control": "no-store",
            "X-Saga-Tesela": "fuera-de-zona",
        },
    )


# ---------------------------------------------------------------------------
# Teselas de elevación (relieve del mapa 3D)
# ---------------------------------------------------------------------------
#
# Terrarium, de AWS Open Data: elevación abierta, sin clave ni registro. Es
# el origen que usa media comunidad de MapLibre para relieve.
#
# Va por el mismo camino que las teselas normales -proxy propio con caché en
# disco- y no directo desde el móvil, por tres motivos que ya costaron caro
# con el satélite: mismo origen (sin CORS), una sola descarga por zona para
# TODOS los jugadores en vez de una por móvil, y sobre todo que el service
# worker pueda guardarlas para el monte. Un origen externo directo no se
# puede cachear para jugar sin cobertura, que es innegociable aquí.
_BASE_RELIEVE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"


def _dem_cache_paths(z: int, x: int, y: int) -> tuple[Path, Path]:
    import main

    carpeta = Path(main.DATA_DIR) / "dem_cache" / str(z) / str(x)
    return carpeta / f"{y}.bin", carpeta / f"{y}.ct"


def _ruta_relieve_propio(z: int, x: int, y: int) -> Path:
    """La tesela terrain-RGB pregenerada del IGN (ver runtime/mapa3d.py)."""
    import main

    return Path(main.DATA_DIR) / "dem_ign" / str(z) / str(x) / f"{y}.png"


@router.get("/dem-tiles/{z}/{x}/{y}.png", include_in_schema=False)
async def dem_tile_proxy(z: int, x: int, y: int, request: Request):
    """Elevación del terreno para el relieve del mapa 3D."""
    # Terrarium no pasa de 15: pedir más alto devuelve 404 y MapLibre deja
    # de dibujar relieve en esa zona. Se recorta aquí.
    import main

    _ritmo_de_teselas(main, request)
    if await _sin_clave(request):
        return _respuesta_sin_clave()

    if z < 0 or z > 15:
        raise HTTPException(status_code=404, detail="Zoom fuera del rango de elevación")

    if not await _en_zona(request, z, x, y):
        return _respuesta_en_blanco(relieve=True)

    respuesta = await _relieve_suelto(z, x, y)
    # 23/11: `f=webp` = la vuelta de una en una del móvil con poca cobertura (como el lote: WebP sin pérdida, un tercio
    # menos). El móvil la guarda él mismo bajo la dirección `.png`: aquí `no-store` como los lotes, sin copia doble.
    if request.query_params.get("f") == "webp" and respuesta.status_code == 200 and "png" in str(respuesta.media_type):
        webp = await _relieve_en_webp(z, x, y, respuesta.body)
        if webp:
            return Response(
                content=webp[0], media_type=webp[1],
                headers={"Cache-Control": "no-store", "CDN-Cache-Control": "no-store"},
            )
    return respuesta


async def _relieve_suelto(z: int, x: int, y: int) -> Response:
    import main

    # Primero el relieve del IGN (MDT05/MDT25) preparado desde el panel; si esa
    # tesela no está -fuera de la zona preparada o sin preparar-, Terrarium.
    propia = await _en_hilo_de_teselas(_teselas.leer_relieve_propio, _ruta_relieve_propio(z, x, y))
    if propia is not None:
        return Response(
            content=propia,
            media_type="image/png",
            headers={"Cache-Control": "public, max-age=604800", "CDN-Cache-Control": _cdn_de_teselas()},
        )

    ruta_binario, ruta_tipo = _dem_cache_paths(z, x, y)

    en_cache = await _leer_de_cache(ruta_binario, ruta_tipo, "image/png")
    if en_cache:
        contenido, tipo = en_cache
        return Response(
            content=contenido,
            media_type=tipo,
            headers={
                "Cache-Control": "public, max-age=604800", "CDN-Cache-Control": _cdn_de_teselas(),
            },
        )

    if not main._HTTPX_AVAILABLE:
        raise HTTPException(status_code=500, detail="httpx not available for proxying")

    url = "%s/%s/%s/%s.png" % (_BASE_RELIEVE, z, x, y)

    try:
        resp = await _cliente_de_teselas(main).get(url, headers=_CABECERAS_TESELAS, timeout=_plazo(main, 12.0))
    except main._httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail="DEM proxy error: %s" % exc)

    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail="DEM tile not found upstream")

    tipo_respuesta = resp.headers.get("Content-Type", "image/png")

    if _es_imagen(resp):
        await _en_hilo_de_teselas(
            _teselas.guardar_en_cache,
            ruta_binario,
            ruta_tipo,
            resp.content,
            tipo_respuesta,
            _teselas.limite_cache_relieve(),
        )

    return Response(
        content=resp.content,
        media_type=tipo_respuesta,
        headers={
            "Cache-Control": "public, max-age=604800", "CDN-Cache-Control": _cdn_de_teselas(),
        },
    )


# ---------------------------------------------------------------------------
# Teselas en lote: el paquete offline de una vez, no tesela a tesela
# ---------------------------------------------------------------------------
# El relieve puede llevar la versión del mapa 3D (`?v=`, ver mapa3d.version): la
# ruta vuelve tal cual, con su `?v=`, para que el móvil la guarde con esa clave.
_RE_TESELA_LOTE = re.compile(r"^/(map-tiles/2x|map-tiles|dem-tiles)/(\d{1,2})/(\d{1,7})/(\d{1,7})\.png(?:\?v=[A-Za-z0-9_-]{1,40})?$")
_MAX_TESELAS_LOTE = 200


def _ruta_de_lote_en_disco(tipo: str, z: int, x: int, y: int, relieve_webp: bool, foto_avif: bool = False):
    """(binario, None, tipo) donde el lote mira PRIMERO en el disco, o None si ese tipo no tiene atajo.

    Las dobles: su carpeta (`tile_cache_2x`), como `_tesela_doble`. El relieve en WebP: `dem_webp`, como
    `_convertir_relieve_a_webp`, sólo con el relieve de Terrarium (el del IGN se rehace con el mismo nombre: se
    convierte cada vez, ver allí).
    """
    if tipo == "map-tiles/2x" and 0 <= z <= _teselas.ZOOM_MAXIMO_2X:
        if foto_avif:
            return _tile_cache_paths(z, x, y, "2x-avif")[0], None, "image/avif"  # sólo AVIF (ver `_convertir_foto_a_avif`)
        binario, _ = _tile_cache_paths(z, x, y, "2x")
        return binario, None, "image/jpeg"  # `tile_cache_2x` sólo guarda JPEG (ver `_tesela_doble`)
    if tipo == "dem-tiles" and relieve_webp and not _teselas.RELIEVE_IGN_EN_EL_MAPA and 0 <= z <= 15:
        binario, _ = _ruta_relieve_webp(z, x, y)
        return binario, None, "image/webp"  # `dem_webp` sólo guarda WebP (ver `_convertir_relieve_a_webp`)
    return None


async def _tesela_para_lote(cliente, tipo: str, z: int, x: int, y: int):
    """(bytes, tipo) de la caché en disco del servidor o del origen; None si no hay."""
    if tipo == "map-tiles/2x":
        if z < 0 or z > _teselas.ZOOM_MAXIMO_2X:
            return None
        import main

        try:
            return await _tesela_doble(main, cliente, z, x, y)
        except HTTPException:
            return None
    if tipo == "map-tiles":
        if z < 0 or z > _teselas.ZOOM_MAXIMO_SATELITE:
            return None
        import main

        try:
            return await _tesela_satelite(main, cliente, z, x, y)
        except HTTPException:
            return None

    if z < 0 or z > 15:
        return None
    propia = await _en_hilo_de_teselas(_teselas.leer_relieve_propio, _ruta_relieve_propio(z, x, y))
    if propia is not None:
        return propia, "image/png"
    ruta_binario, ruta_tipo = _dem_cache_paths(z, x, y)
    url = "%s/%s/%s/%s.png" % (_BASE_RELIEVE, z, x, y)
    tipo_defecto = "image/png"
    limite = _teselas.limite_cache_relieve()

    en_cache = await _leer_de_cache(ruta_binario, ruta_tipo, tipo_defecto)
    if en_cache:
        return en_cache

    if cliente is None:
        return None
    resp = await cliente.get(url, headers=_CABECERAS_TESELAS, follow_redirects=True)
    if resp.status_code != 200:
        return None
    tipo_respuesta = resp.headers.get("Content-Type", tipo_defecto)
    if not _es_imagen(resp):
        return None  # 22/11: una página de error con 200 no es relieve (el lote queda incompleto)
    await _en_hilo_de_teselas(
        _teselas.guardar_en_cache, ruta_binario, ruta_tipo, resp.content, tipo_respuesta, limite
    )
    return resp.content, tipo_respuesta


@router.post("/api/teselas/lote", include_in_schema=False)
async def teselas_en_lote(request: Request):
    """Hasta 200 teselas (imagen o relieve) en UNA respuesta.

    El paquete offline son unas 3.000 teselas y cada una, pedida suelta por
    el proxy de Cloudflare, tarda ~0,7 s en ir y volver: medido en
    producción, más de 20 minutos la primera vez en un móvil nuevo, aunque el
    servidor las sirve de su disco en 60 ms. En lotes de 30, unas 100 peticiones.

    Formato binario, little-endian: b"SAGT", u32 número de teselas, y por
    cada una: u16 + ruta, u16 + tipo, u32 + datos (0 bytes si no hay).

    Sólo se sirven las teselas de la zona de la misión (ver runtime/teselas.py):
    las de fuera llegan vacías, como las que no existen.
    """
    import main

    # Fase 2 (auditoría 15/10) y 25/10: un paquete son ~100 lotes de 30; el tope por IP (1000/min) deja bajar varios móviles a la vez.
    main.enforce_player_rate_limit("teselas_lote", request, "", main.TESELAS_LOTE_RATE_LIMIT_MAX)
    datos = await _entradas.leer_cuerpo_json(request, obligatorio_dict=False)
    lista = datos.get("teselas") if isinstance(datos, dict) else None
    contenido, _completo = await _lote_de_teselas(request, lista)
    return Response(content=contenido, media_type="application/octet-stream", headers={"Cache-Control": "no-store"})


_RE_VERSION_LOTE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
#: 22/11: cabeceras de un lote COMPLETO. Lo guarda Cloudflare 30 días y el navegador NO:
#: - Cloudflare, con la regla de caché «respetar el origen», mira primero `Cloudflare-CDN-Cache-Control` (sólo para él,
#:   no la reenvía), después `CDN-Cache-Control` y sólo si no hay ninguna, `Cache-Control`. Las dos de CDN dicen 30 días.
#: - El navegador ignora las de CDN y sólo lee `Cache-Control`: `no-store`. El móvil ya guarda cada tesela del lote en
#:   CacheStorage (ver mapTileCache.ts `leerLote`): una copia más del lote entero en la caché HTTP eran ~70 MB repetidos.
#: - 30 días y no «immutable» un año: la versión de la URL ya cambia con el plan, la ruta y los datos de las teselas
#:   (`teselas_version`); el tope acota lo que se quedase guardado de un error que nadie vio.
#: El lote no lleva nunca `Set-Cookie` (main.saga_clave_de_mision pide la clave en esta ruta desde el 23/11, pero no
#: renueva la cookie en ella): con ella Cloudflare no guarda la respuesta.
#: `X-Saga-Lote`: completo o no, dicho sin adivinarlo por el Cache-Control (lo lee «Precalentar mapa» del panel).
CABECERAS_LOTE_COMPLETO = {
    "Cloudflare-CDN-Cache-Control": "public, max-age=2592000",
    "CDN-Cache-Control": "public, max-age=2592000",
    "Cache-Control": "no-store",
    "X-Saga-Lote": "completo",
}
#: Con un hueco (o sin zona conocida) no lo guarda nadie: se vuelve a pedir.
CABECERAS_LOTE_INCOMPLETO = {
    "Cloudflare-CDN-Cache-Control": "no-store",
    "CDN-Cache-Control": "no-store",
    "Cache-Control": "no-store",
    "X-Saga-Lote": "incompleto",
}


@router.get("/api/teselas/lote/{version}", include_in_schema=False)
async def teselas_en_lote_cacheable(request: Request, version: str):
    """El mismo lote, por GET y con la versión en la ruta (6/11, punto de encuentro).

    Por POST nada lo puede guardar Cloudflare, y en el punto de encuentro cada móvil se bajaba los ~90 MB de teselas
    del servidor: con 15 a la vez se satura la subida del servidor. Todos los móviles de una misión piden los mismos lotes en el
    mismo orden, así que con `?t=` (las rutas, separadas por comas) y la versión del plan en la URL, la respuesta es
    siempre la misma: completa, va inmutable y la sirve Cloudflare a partir del segundo móvil. Con algún hueco, sin
    caché (se vuelve a pedir).
    """
    import main

    main.enforce_player_rate_limit("teselas_lote", request, "", main.TESELAS_LOTE_RATE_LIMIT_MAX)
    if not _RE_VERSION_LOTE.match(version):
        raise HTTPException(status_code=400, detail="versión no válida")
    lista = [r for r in str(request.query_params.get("t") or "").split(",") if r]
    # 22/11: `f=webp` = el móvil quiere el relieve en WebP sin pérdida (ver `_relieve_en_webp`). Va en la URL, así que
    # Cloudflare guarda aparte el lote en PNG (móviles de antes) y el lote en WebP.
    # 23/11 (M1): aquí el panel NO se salta la zona. «Precalentar mapa» pide ya con su sesión de admin (la ruta exige
    # la clave de misión o esa sesión) y su lote tiene que salir igual que el de un móvil: completo y con el mismo
    # filtro de zona, que es lo que Cloudflare guarda por esta URL.
    # 22/12: `f=avif` = eso y además la foto aérea en AVIF (la mitad de bytes, ver `teselas.foto_a_avif`): lo pide el
    # móvil que sabe leerlo. Los demás siguen con `f=webp`.
    formato = request.query_params.get("f")
    contenido, completo = await _lote_una_vez(request, lista, formato in ("webp", "avif"), formato == "avif")
    cabeceras = CABECERAS_LOTE_COMPLETO if completo else CABECERAS_LOTE_INCOMPLETO
    return Response(content=contenido, media_type="application/octet-stream", headers=dict(cabeceras))


#: 02/12 (descarga): lotes del GET cacheable que se están armando ahora mismo, por (rutas, relieve en WebP, foto en AVIF).
#: Quince móviles que salen a la vez piden los MISMOS lotes en el mismo orden: antes de que Cloudflare tenga el primero (o con
#: la regla de caché sin poner) cada uno lo armaba por su cuenta (quince lecturas de las mismas treinta teselas). Quien llega
#: mientras otro lo arma espera ese. No guarda nada: en cuanto acaba, se olvida (lo que se repite después lo guarda Cloudflare).
_LOTES_EN_CURSO: dict = {}


async def _lote_una_vez(request: Request, lista, relieve_webp: bool, foto_avif: bool = False) -> tuple[bytes, bool]:
    """`_lote_de_teselas` del GET cacheable, una sola vez a la vez por lote (ver `_LOTES_EN_CURSO`).

    Sólo vale para este GET: su resultado no depende de quién pide (el panel no se salta la zona, ver más arriba), así
    que lo que sale es idéntico para todos y se puede compartir sin mirar la cookie.
    """
    clave = (tuple(lista), relieve_webp, foto_avif)
    tarea = _LOTES_EN_CURSO.get(clave)
    if tarea is None or tarea.get_loop() is not asyncio.get_running_loop():
        tarea = asyncio.ensure_future(
            _lote_de_teselas(
                request, lista, relieve_webp=relieve_webp, el_panel_sale_de_la_zona=False, **({"foto_avif": True} if foto_avif else {})
            )
        )
        _LOTES_EN_CURSO[clave] = tarea
        tarea.add_done_callback(lambda t: _LOTES_EN_CURSO.pop(clave, None) if _LOTES_EN_CURSO.get(clave) is t else None)
    # `shield`: si el móvil que lo pidió primero se va, los demás siguen esperando el mismo lote.
    return await asyncio.shield(tarea)


def _ruta_relieve_webp(z: int, x: int, y: int) -> tuple[Path, Path]:
    import main

    carpeta = Path(main.DATA_DIR) / _teselas.CARPETA_RELIEVE_WEBP / str(z) / str(x)
    return carpeta / f"{y}.bin", carpeta / f"{y}.ct"


#: 22/11: conversiones de formato en marcha por (tipo, z, x, y). En el punto de encuentro 15 móviles piden el mismo lote a la vez
#: (antes de que Cloudflare lo tenga): sin esto, 15 conversiones de la misma tesela en paralelo.
_WEBP_EN_CURSO: dict = {}
#: 22/11 (auditoría): el fallo de la conversión se apunta una vez, no en cada tesela de cada lote.
_WEBP_FALLO_AVISADO = False


async def _relieve_en_webp(z: int, x: int, y: int, png: bytes):
    """El relieve en WebP (ver `_convertir_relieve_a_webp` y `_convertir_una_vez`)."""
    return await _convertir_una_vez(_convertir_relieve_a_webp, "relieve", z, x, y, png)


async def _foto_en_avif(z: int, x: int, y: int, jpeg: bytes):
    """La tesela doble en AVIF (ver `_convertir_foto_a_avif` y `_convertir_una_vez`)."""
    return await _convertir_una_vez(_convertir_foto_a_avif, "foto", z, x, y, jpeg)


async def _convertir_una_vez(convertir, clase: str, z: int, x: int, y: int, original: bytes):
    """`convertir`, una sola vez a la vez por tesela: quien llega mientras otro convierte, espera ese.

    22/11 (auditoría): cualquier fallo al convertir o guardar (disco lleno, error de Pillow) da None y el lote lleva el
    original; antes subía hasta `una()` y la tesela quedaba como hueco (lote incompleto).
    """
    global _WEBP_FALLO_AVISADO
    clave = (clase, z, x, y)
    tarea = _WEBP_EN_CURSO.get(clave)
    if tarea is None or tarea.get_loop() is not asyncio.get_running_loop():
        tarea = asyncio.ensure_future(convertir(z, x, y, original))
        _WEBP_EN_CURSO[clave] = tarea
        tarea.add_done_callback(lambda t: _WEBP_EN_CURSO.pop(clave, None) if _WEBP_EN_CURSO.get(clave) is t else None)
    try:
        return await asyncio.shield(tarea)
    except asyncio.CancelledError:
        raise
    except Exception:
        if not _WEBP_FALLO_AVISADO:
            _WEBP_FALLO_AVISADO = True
            logging.getLogger("saga.teselas").exception("%s: falló al cambiar de formato, se sirve el original", clase)
        return None


async def _convertir_relieve_a_webp(z: int, x: int, y: int, png: bytes):
    """(bytes, tipo) del relieve en WebP sin pérdida, guardado en disco la primera vez; None = se sirve el PNG.

    Sólo se guarda el de Terrarium, que no cambia nunca para un z/x/y. El del IGN (`dem_ign`) se rehace desde el panel
    con el mismo nombre: se convierte cada vez para no servir uno viejo.
    ponytail: con RELIEVE_IGN_EN_EL_MAPA encendido se recodifica en cada lote; guardarlo con la huella del PNG si pesa.
    """
    guardar = not _teselas.RELIEVE_IGN_EN_EL_MAPA
    ruta_binario, ruta_tipo = _ruta_relieve_webp(z, x, y)
    if guardar:
        en_cache = await _leer_de_cache(ruta_binario, ruta_tipo, "image/webp")
        if en_cache:
            return en_cache
    webp = await _en_hilo_de_teselas(_teselas.relieve_a_webp, png, z)
    if webp is None:
        return None
    if guardar:
        await _en_hilo_de_teselas(
            _teselas.guardar_en_cache, ruta_binario, ruta_tipo, webp, "image/webp", _teselas.limite_cache_relieve()
        )
    return webp, "image/webp"


async def _convertir_foto_a_avif(z: int, x: int, y: int, jpeg: bytes):
    """(bytes, tipo) de la tesela doble en AVIF, guardada en disco la primera vez; None = se sirve el JPEG."""
    ruta_binario, ruta_tipo = _tile_cache_paths(z, x, y, "2x-avif")
    en_cache = await _leer_de_cache(ruta_binario, ruta_tipo, "image/avif")
    if en_cache:
        return en_cache
    avif = await _en_hilo_de_teselas(_teselas.foto_a_avif, jpeg)
    if avif is None:
        return None
    await _en_hilo_de_teselas(
        _teselas.guardar_en_cache, ruta_binario, ruta_tipo, avif, "image/avif", _teselas.limite_cache_mapa()
    )
    return avif, "image/avif"


async def _lote_de_teselas(
    request: Request, lista, relieve_webp: bool = False, el_panel_sale_de_la_zona: bool = True, foto_avif: bool = False
) -> tuple[bytes, bool]:
    """Las teselas de `lista` en el formato del lote, y si salieron todas (ver arriba).

    `el_panel_sale_de_la_zona=False` (el GET cacheable): la sesión del panel no cambia nada, se filtra por zona siempre.
    """
    import main

    if not isinstance(lista, list) or len(lista) > _MAX_TESELAS_LOTE:
        raise HTTPException(status_code=400, detail="teselas: lista de hasta %d rutas" % _MAX_TESELAS_LOTE)

    es_panel = None if el_panel_sale_de_la_zona else False
    caja = await run_in_threadpool(_teselas.caja_de_la_mision)

    pedidas = []
    invalidas = 0
    for ruta in lista:
        trozos = _RE_TESELA_LOTE.match(str(ruta))
        if not trozos:
            invalidas += 1
            continue
        z, x, y = int(trozos.group(2)), int(trozos.group(3)), int(trozos.group(4))
        if not _teselas.tesela_permitida(z, x, y, caja):
            if es_panel is None:
                es_panel = bool(
                    await run_in_threadpool(
                        main.verify_admin_session_token, request.cookies.get(main.ADMIN_SESSION_COOKIE)
                    )
                )
            if not es_panel:
                pedidas.append((str(ruta), None, z, x, y))  # fuera de zona: vacía
                continue
        pedidas.append((str(ruta), trozos.group(1), z, x, y))

    # Atajo: lo que ya está en el disco del servidor (las teselas dobles y el relieve en WebP ya convertido) se lee en
    # bloque, con un salto de hilo por ocho teselas. Lo que no está sigue su camino de siempre (`una`, abajo): origen,
    # conversión y guardado. Sin el atajo el relieve leía ADEMÁS su PNG entero (más bytes que el propio WebP) sólo para
    # ver que el WebP ya existía.
    del_disco: dict[str, tuple] = {}
    candidatas = [(p, _ruta_de_lote_en_disco(p[1], p[2], p[3], p[4], relieve_webp, foto_avif)) for p in pedidas if p[1] is not None]
    candidatas = [(p, r) for p, r in candidatas if r is not None]
    if candidatas:
        leidas = await _leer_varias_de_cache([r for _, r in candidatas])
        for (p, _), tesela in zip(candidatas, leidas):
            if tesela and _es_imagen(_Tesela(*tesela)):
                del_disco[p[0]] = tesela

    # 16, no 8: con la caché del servidor fría el IGN tarda ~3,7 s por tesela y un lote
    # de 120 con 8 a la vez pasaba de 55 s; el móvil lo daba por fallido y repetía
    # cientos de teselas de una en una. «Preparar mapa 3D» calienta la caché antes
    # (fase satélite, ver mapa3d.py), así que esto sólo cuenta para lo que falte.
    semaforo = asyncio.Semaphore(16)

    async def una(cliente, pedida):
        if pedida[1] is None:
            return pedida[0], None
        if pedida[0] in del_disco:
            return pedida[0], del_disco[pedida[0]]
        async with semaforo:
            try:
                tesela = await _tesela_para_lote(cliente, *pedida[1:])
                # 22/11: lo que no es una imagen (la página de error de un origen con 200) es un hueco, no una tesela:
                # el lote queda incompleto y Cloudflare no se lo queda.
                if tesela and not _es_imagen(_Tesela(*tesela)):
                    tesela = None
                if relieve_webp and tesela and pedida[1] == "dem-tiles" and "png" in str(tesela[1]).lower():
                    tesela = await _relieve_en_webp(*pedida[2:], tesela[0]) or tesela
                if foto_avif and tesela and pedida[1] == "map-tiles/2x":
                    tesela = await _foto_en_avif(*pedida[2:], tesela[0]) or tesela
                return pedida[0], tesela
            except Exception:
                return pedida[0], None

    if main._HTTPX_AVAILABLE:
        cliente = _cliente_de_teselas(main)
        resultados = await asyncio.gather(*(una(cliente, pedida) for pedida in pedidas))
    else:
        resultados = await asyncio.gather(*(una(None, pedida) for pedida in pedidas))

    partes = [b"SAGT", struct.pack("<I", len(resultados))]
    for ruta, resultado in resultados:
        ruta_b = ruta.encode("utf-8")
        tipo_b = (resultado[1] if resultado else "").encode("utf-8")
        cuerpo = resultado[0] if resultado else b""
        partes += [struct.pack("<H", len(ruta_b)), ruta_b, struct.pack("<H", len(tipo_b)), tipo_b, struct.pack("<I", len(cuerpo)), cuerpo]
    # 06/11: ¿salieron TODAS las que tocaban? Un lote con huecos de verdad (fallo del origen) no se puede guardar en la
    # caché de Cloudflare: se quedaría así para todos. Las de fuera de la zona sí cuentan (vacías a propósito; la zona va
    # en la firma de la ruta, dentro de la versión del lote). Tampoco se guarda lo pedido desde el panel (sin zona).
    # 22/11: ni sin zona conocida (sin nodos ni centro): todo saldría vacío y se guardaría así 30 días.
    # 24/11 (pruebas de ataque, H5): un lote vacío, con basura o todo fuera de la zona salía «completo» y Cloudflare lo
    # guardaba 30 días por cualquier URL que se inventase alguien sin sesión. Ahora hace falta al menos UNA tesela de
    # verdad servida y ninguna ruta que no sea una tesela; las de fuera de zona junto a las de dentro siguen contando
    # (el móvil pide el borde de la zona y la zona va en la versión del lote).
    servidas = [r for (_ruta, r), pedida in zip(resultados, pedidas) if pedida[1] is not None]
    completo = (
        caja is not None
        and not es_panel
        and not invalidas
        and bool(servidas)
        and all(r is not None for r in servidas)
    )
    return b"".join(partes), completo


@router.api_route("/sw.js", methods=["GET", "HEAD"])
def player_service_worker(request: Request):
    """El service worker, tal cual está en el disco.

    Aquí se le reescribía el nombre de la caché para meterle la versión, de
    modo que cada despliegue estrenase caché. El efecto real era el contrario
    del buscado: al activarse, el service worker tiraba la caché anterior en el
    mismo instante en que estrenaba la nueva, vacía. Con red no se nota; sin
    red, el jugador que abría la aplicación después de un despliegue se quedaba
    sin nada.

    El nombre es fijo ahora, y los ficheros de la aplicación llevan su hash en
    la URL, así que dos versiones conviven en la misma caché sin pisarse. No
    hay nada que reescribir.

    05/12 (medido): cada apertura de la app lo pedía ENTERO tres veces (registro, `update()` y el aviso de versión),
    ~57 KB con una barra. Ahora va con su huella y `no-cache`: el navegador pregunta siempre (sigue sin poder quedarse
    con uno viejo) y, si es el mismo, el servidor contesta un 304 sin cuerpo. `private`: ninguna caché compartida.
    """
    return _service_worker(request, "sw.js", "/")


@router.api_route("/sw-panel.js", methods=["GET", "HEAD"])
def panel_service_worker(request: Request):
    """28/12: el del panel (abrir `/admin` sin cobertura). Sólo manda en `/admin`; el del jugador no se toca."""
    return _service_worker(request, "sw-panel.js", "/admin")


def _service_worker(request: Request, nombre: str, alcance: str):
    import main
    from backend.app.runtime.etag_de_api import coincide, huella

    for fichero in (main.REACT_DIST_DIR / nombre, Path("frontend/public") / nombre):
        if fichero.exists():
            cuerpo = fichero.read_bytes()
            etag = huella(cuerpo)
            cabeceras = {"Cache-Control": "private, no-cache", "Service-Worker-Allowed": alcance, "ETag": etag}
            if coincide(request.headers.get("if-none-match", ""), etag):
                return Response(status_code=304, headers=cabeceras)
            return Response(cuerpo, media_type="application/javascript", headers=cabeceras)

    return JSONResponse({"status": "missing_service_worker"}, status_code=404)


@router.get("/service-worker.js")
def player_service_worker_alias(request: Request):
    return player_service_worker(request)


def version_red_de_caminos():
    """Huella del fichero de la red de caminos ("" si no hay).

    Cambia cuando el panel la reconstruye aunque la ruta no se haya movido: el
    móvil la compara con la cabecera de su copia guardada para saber si debe
    bajarla otra vez en la pantalla de carga.
    """
    import hashlib
    import main
    from backend.app.runtime import road_graph

    fichero = road_graph.ruta_fichero(main.DATA_DIR)
    try:
        estado = fichero.stat()
    except OSError:
        return ""
    return hashlib.sha1(f"{estado.st_mtime_ns}:{estado.st_size}".encode()).hexdigest()[:12]


@router.get("/api/road-graph")
async def road_graph_publico():
    """
    La red de caminos de la zona, para el móvil.

    Público como las teselas: no lleva nada personal, es OpenStreetMap
    recortado. Un día de caché en el navegador; el service worker la sirve
    sin cobertura desde el paquete offline.
    """
    import main
    from backend.app.runtime import road_graph

    fichero = road_graph.ruta_fichero(main.DATA_DIR)
    if not fichero.exists():
        raise HTTPException(status_code=404, detail="no road graph")
    # Se manda en trozos desde el disco: `read_bytes()` metía 7-21 MB en memoria
    # y los leía dentro del bucle de eventos, con todos los jugadores esperando.
    return FileResponse(
        fichero,
        media_type="application/json",
        headers={"Cache-Control": "public, max-age=86400", "X-Road-Graph-Version": version_red_de_caminos()},
    )


@router.get("/api/edificios")
async def edificios_publico():
    """
    Los edificios del Catastro de la zona de la misión, para el mapa 3D.

    Públicos como las teselas (datos abiertos del Catastro, nada personal),
    recortados a la caja de la misión de AHORA y sin ninguna casa encima de un
    nodo. Van ya comprimidos con gzip (~170 KB para un pueblo); el móvil los
    guarda con el paquete offline. Sin preparar, una colección vacía: el mapa no
    tiene que distinguir nada.
    """
    import main
    from backend.app.runtime import mapa3d
    from backend.app.storage import runtime_store

    def _calcular():
        caja = _teselas.caja_de_la_mision()
        clave = (main.STAGES_DB, runtime_store.stages_signature(main.STAGES_DB), caja)
        nodos = []
        if (Path(main.DATA_DIR) / mapa3d.FICHERO_EDIFICIOS).exists():
            for nodo in runtime_store.load_stages(main.STAGES_DB):
                # 11/11 (auditoría): los nodos de «mapa mudo» no se pasan al filtro. Su sitio es justo lo que el
                # jugador tiene que encontrar, y el hueco sin casas alrededor lo delataba en el mapa 3D.
                if isinstance(nodo, dict) and main._mision.kind_del_nodo(nodo) != "mapa_mudo":
                    lat, lon = _teselas._numero(nodo.get("lat")), _teselas._numero(nodo.get("lon"))
                    if lat is not None and lon is not None:
                        nodos.append((lat, lon))
        return mapa3d.edificios_para_servir(main.DATA_DIR, clave, caja, nodos)

    cuerpo, version = await run_in_threadpool(_calcular)
    return Response(
        content=cuerpo,
        media_type="application/json",
        headers={
            "Content-Encoding": "gzip",
            "Cache-Control": "public, max-age=3600",
            "X-Edificios-Version": version,
        },
    )
