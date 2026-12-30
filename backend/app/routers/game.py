import threading
import time
from fastapi import APIRouter, Request, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from backend.app.runtime import avance as _avance
from backend.app.runtime import cambios_del_jugador as _cambios
from backend.app.runtime import entradas as _entradas
from backend.app.runtime import equipos as _equipos
from backend.app.runtime import equipo_delta as _equipo_delta
from backend.app.runtime import listos as _listos
from backend.app.runtime import live_positions as _live_positions
from backend.app.runtime import mision as _mision
from backend.app.runtime import motivos_de_rechazo as _motivos
from backend.app.runtime import registro_analisis as _registro_analisis
from backend.app.runtime import reloj_del_movil as _reloj
from backend.app.runtime.core_engine import _as_str, _as_bool

router = APIRouter()


def _avance_rechazado_en_linea(main, profile_id, profile, error, nivel, node_id=None, extra=None):
    """Un /api/advance que NO avanzó, en el Registro de partida (como los de la cola).

    Antes sólo constaban los rechazos que llegaban por la cola offline: un código
    mal tecleado diez veces con cobertura no dejaba rastro al revisar la partida.
    """
    main.match_log_record(
        "advance_rejected",
        profile_id,
        payload={
            "node_id": node_id,
            "server_level": nivel,
            "error": error,
            "via": "online",
            "offline": False,
            **(extra or {}),
        },
        profile=profile,
    )

#: Eventos que acepta una sola llamada de sincronización.
MAX_EVENTS_PER_SYNC = 200


# Un candado por jugador para avanzar y sincronizar.
#
# /api/advance y /api/events/sync eran `async def` con toda la E/S de SQLite y
# JSON dentro: cada avance paraba el bucle de eventos y, con él, a los otros
# catorce jugadores (caza de fallos S1). Ahora el cuerpo va a un hilo. Pero al
# ser `async def` sin ningún `await` entre leer el nivel y escribirlo, dos
# avances del mismo jugador no se podían cruzar; en hilos sí (los dos leerían el
# nivel 3 y los dos escribirían el 4, o se saltaría un nodo). El candado
# devuelve esa garantía sólo dentro de cada jugador: los demás no esperan.
_CANDADOS_DE_JUGADOR: dict = {}
_CANDADO_DE_CANDADOS = threading.Lock()


def candado_del_jugador(user) -> threading.Lock:
    clave = _as_str(user).strip().casefold()
    with _CANDADO_DE_CANDADOS:
        candado = _CANDADOS_DE_JUGADOR.get(clave)
        if candado is None:
            candado = _CANDADOS_DE_JUGADOR[clave] = threading.Lock()
        return candado


def ordenar_avances_de_la_tanda(events, ids=None):
    """Los `node_completed` de una tanda, por el nivel desde el que se hicieron.

    El móvil ya sube la cola en el orden en que ocurrió, pero el orden LO ES
    TODO: el servidor valida cada avance contra el nodo en el que está el
    jugador en ese momento. Con el reloj del móvil corregido a mitad de un
    tramo sin cobertura, o con una cola mezclada por un reintento, un avance
    del nodo 3 podía llegar antes que el del 2, ser rechazado como código
    inválido y darse por cerrado en el móvil: el jugador perdía un nodo que sí
    había hecho.

    Con `ids` (los de la misión actual, en orden) y TODOS los avances con
    `node_id`, se ordenan por la posición de su nodo en la misión de AHORA, con
    `level_before` de segundo criterio: `level_before` es un índice y se queda
    viejo si se editó la misión con el móvil sin cobertura. Un id que ya no
    existe (nodo borrado, será un eco) va el primero. Sin eso, el orden es el
    de siempre, por `level_before`.

    Sólo se reordenan entre sí los avances (en los huecos que ya ocupaban); el
    resto de eventos no se mueve. Un avance sin `level_before` legible conserva
    su sitio relativo.
    """
    posiciones = []
    for indice, evento in enumerate(events):
        if isinstance(evento, dict) and evento.get("type") == "node_completed":
            payload = evento.get("payload") if isinstance(evento.get("payload"), dict) else {}
            nivel = _entradas.entero_seguro(payload.get("level_before"), None)
            id_nodo = _as_str(evento.get("node_id") or payload.get("node_id")).strip()
            posiciones.append((indice, nivel, id_nodo))

    if len(posiciones) < 2:
        return list(events)

    if ids is not None and all(id_nodo for _, _, id_nodo in posiciones):
        lugar = {}
        for posicion, id_nodo in enumerate(ids):
            lugar.setdefault(str(id_nodo), posicion)
        clave = lambda p: (lugar.get(p[2], -1), p[1] if p[1] is not None else 0, p[0])  # noqa: E731
    elif any(nivel is None for _, nivel, _ in posiciones):
        return list(events)
    else:
        clave = lambda p: (p[1], p[0])  # noqa: E731

    huecos = [indice for indice, _, _ in posiciones]
    ordenados = sorted(posiciones, key=clave)
    resultado = list(events)
    for hueco, (origen, _, _) in zip(huecos, ordenados):
        resultado[hueco] = events[origen]
    return resultado

@router.get("/api/state/{user}")
def get_state(user: str, request: Request):
    # `def`, no `async def`: FastAPI lo ejecuta en un hilo y la E/S de SQLite no
    # bloquea el bucle de eventos (caza de fallos S1).
    import main
    main.require_player_session(request, user)
    total_nodos = main.count_runtime_stages()
    profile = main.get_player_profile(user)
    profile_id = profile.get("id") or _as_str(user).strip() or "PLAYER 1"
    lvl = main.get_player_progress_level(profile_id, main.get_player_progress_level(user, 0))
    return {"user": profile_id, "level": lvl, "finished": lvl >= total_nodos}


@router.get("/api/game/{user}")
def get_game_payload(user: str, request: Request, offline_pack: bool = False, fotos_por_url: bool = False):
    import main
    # Punto de entrada del jugador: aquí es donde se emite la cookie de sesión.
    # Con la contraseña de misión puesta, sin desbloquear antes no se pasa.
    main.require_mission_unlocked(request)
    from backend.app.runtime import pines_jugador
    con_pines = pines_jugador.activos()
    if con_pines:
        # Fase 2 (auditoría 15/10): con PINs, el paquete sólo para quien entró con el suyo.
        main.require_player_session(request, user)
    # 13/11: un jugador que ya no existe no recibe el paquete (antes se le fabricaba un perfil con su nombre).
    if main.EXIGIR_PERFIL_CONOCIDO and not main.resolve_known_player_profile(user):
        raise HTTPException(status_code=403, detail="unknown player")
    runtime_stages = main.get_runtime_stages()
    profile = main.get_player_profile(user)
    profile_id = profile.get("id") or user
    live_positions = main.load_live_positions()

    lvl = main.get_player_progress_level(profile_id, main.get_player_progress_level(user, 0))
    finished = lvl >= len(runtime_stages)

    current_stage = None
    if not finished and 0 <= lvl < len(runtime_stages):
        current_stage = main.project_stage_for_player(
            runtime_stages[lvl], include_runtime=True, fotos_por_url=fotos_por_url, player_id=profile_id
        )
        # "Pista de calor" de mapa mudo: sólo una palabra (frío/templado/
        # caliente), nunca la distancia. Se calcula aquí -no dentro de
        # project_stage_for_player- porque hace falta la última posición
        # conocida del jugador, y esa función no la tiene.
        if isinstance(current_stage, dict) and current_stage.get("kind") == "mapa_mudo":
            config_activa = current_stage.get("config") if isinstance(current_stage.get("config"), dict) else {}
            if config_activa.get("hot_cold_hint"):
                posicion = live_positions.get(profile_id) if isinstance(live_positions, dict) else None
                if isinstance(posicion, dict) and posicion.get("lat") is not None and posicion.get("lon") is not None:
                    real = runtime_stages[lvl].get("location") if isinstance(runtime_stages[lvl], dict) else None
                    real = real or {}
                    distancia_m = main.haversine_m(
                        float(posicion["lat"]), float(posicion["lon"]),
                        float(real.get("lat", 0.0)), float(real.get("lon", 0.0)),
                    )
                    banda = main.hot_cold_band_es(distancia_m, config_activa.get("search_radius_m"))
                    if isinstance(current_stage.get("minigame"), dict) and isinstance(current_stage["minigame"].get("config"), dict):
                        current_stage["minigame"]["config"]["hot_cold"] = banda
                    current_stage["config"] = {**config_activa, "hot_cold": banda}

    # 25/10 (ahorro de datos): sin paquete, el nodo en curso viajaba DOS veces con la foto del mosaico dentro
    # (`current_stage` y su sitio en `stages`, ~80 KB cada una). El móvil juega con `current_stage`
    # (getCurrentStage); en la lista basta la URL. El paquete offline sigue llevándola dentro.
    precios_de_respaldo = main.penalizaciones_de_respaldo()

    def _con_precio(nodo, bruto):
        # 26/10: cuánto cuesta el código de respaldo en este nodo (lo enseña «Validar (+1m)» y lo cobra el servidor).
        if isinstance(nodo, dict) and isinstance(bruto, dict):
            nodo["penalizacion_respaldo_ms"] = int(
                precios_de_respaldo.get(_as_str(bruto.get("id")).strip(), main.PENALIZACION_CODIGO_A_MANO_MS)
            )
        return nodo

    stages = [
        _con_precio(main.project_stage_for_player(
            stage,
            include_runtime=(offline_pack or (i == lvl and not finished)),
            fotos_por_url=fotos_por_url or (not offline_pack and i == lvl and current_stage is not None),
            completed=(i < lvl),
            player_id=profile_id,
        ), stage)
        for i, stage in enumerate(runtime_stages)
    ]
    _mision.recortar_tras_mapa_mudo(stages)
    if isinstance(current_stage, dict) and 0 <= lvl < len(runtime_stages):
        _con_precio(current_stage, runtime_stages[lvl])

    # Huella del contenido de la misión. El móvil la guarda con su paquete
    # offline y así sabe si lo que tiene sigue valiendo: mientras no cambie, se
    # ahorra bajar 200 KB de nodos, fotos incluidas, cada treinta segundos.
    # 13/11 (auditoría de rendimiento): la huella cacheada (la misma que usan el latido y /api/config, con clave en la
    # firma de los nodos guardados). Calcularla aquí era serializar ~200 KB y hacer su sha1 en cada apertura de partida,
    # y con los quince móviles arrancando a la vez en el punto de encuentro eso es CPU del servidor.
    stages_rev = main._huella_de_nodos_cacheada()

    # La copia del móvil completada con lo que dicen los eventos de recogida:
    # con la caché del navegador borrada, lo recogido vuelve desde aquí.
    inventory_snapshot = main.inventory_snapshot_for_player(profile_id)

    # Registro de partida: apertura de sesión, con su propio tope (una nota
    # cada 5 minutos como mucho) para no repetirla en cada recarga de la app.
    # Con el resumen del dispositivo («iOS 17 · Safari»), nunca el agente entero.
    main.match_log_record_session_open(
        profile_id,
        profile=profile,
        payload={"dispositivo": _registro_analisis.resumir_agente(request.headers.get("user-agent"))},
    )

    payload = {
        "user": profile_id,
        "display_name": profile.get("display_name", profile_id),
        "session_mode": profile.get("mode", "solo"),
        "profile": main.con_personaje(main.aligerar_avatar(profile)),
        "live_status": main.aligerar_avatar(
            main.project_live_profile_status(profile, live_positions.get(profile_id))
        ),
        "level": lvl,
        "finished": finished,
        "stages": stages,
        "stages_rev": stages_rev,
        # Huella de TODO lo que el móvil se baja de la misión (nodos con sus
        # coordenadas, versión de la proyección por jugador, fotos, mapa y red
        # de caminos). La pantalla de carga la compara con la que guardó para
        # decidir «misión cambiada» (ver runtime/revisiones.py).
        "mission_revision": main.mission_revision(stages_rev=stages_rev),
        "offline_pack": bool(offline_pack),
        "current_stage": current_stage,
        "inventory_snapshot": inventory_snapshot,
        # Vestuario (reglas, lo ganado, lo bloqueado): va en el paquete de la
        # misión que se guarda en la pantalla de carga, para la tienda sin
        # cobertura. Mismo contenido que GET /api/desbloqueos/{user}.
        "desbloqueos": main._desbloqueos_glue.estado_para_jugador(profile_id, runtime_stages),
    }
    # 30/11: los equipos (nombre, color, el suyo): van en el paquete para verlos sin red.
    cfg_de_equipos = main.load_config()
    equipos_del_movil = _equipos.para_el_movil(main, cfg_de_equipos, _as_str(profile_id))
    if equipos_del_movil:
        payload["equipos"] = equipos_del_movil
    # 4/12: el organizador cerró la clasificación (individual y equipos): la pantalla final pasa a definitiva.
    if _equipos.cierre(cfg_de_equipos)["cerrada"]:
        payload["clasificacion_cerrada"] = True
    # 25/10 (auditoría): el GPS de depuración del móvil (`?debug=1`, debugGeolocationShim.ts) sólo se activa si esto
    # viene a true, y sólo viene con la sesión del panel en el mismo navegador. Antes cualquier jugador se plantaba
    # en el nodo desde casa y el servidor lo tomaba por GPS real.
    if main.verify_admin_session_token(request.cookies.get(main.ADMIN_SESSION_COOKIE)):
        payload["gps_de_prueba"] = True
    response = JSONResponse(payload)
    if not con_pines and main.resolve_known_player_profile(profile_id):
        main.set_player_session_cookie(response, request, profile_id)
    return response


def terminado(profile_id):
    import main

    total = main.count_runtime_stages()
    return total > 0 and main.get_player_progress_level(profile_id, 0) >= total


def olvidar_posicion(profile_id):
    """Al terminar, fuera dónde estaba (fase 3, auditoría 15/10)."""
    import main

    posicion = main.get_live_position(profile_id)
    if isinstance(posicion, dict) and any(k in posicion for k in ("lat", "lon", "accuracy")):
        for clave in ("lat", "lon", "accuracy"):
            posicion.pop(clave, None)
        main.upsert_live_position_for_user(profile_id, posicion)


def construir_tabla_de_equipo(user, cfg=None, timers=None, progress=None, diferencias=None):
    """La tabla de equipo: dónde va cada jugador y cuánto lleva.

    Vive aparte del endpoint porque el latido la devuelve también. El jugador
    pedía las dos cosas cada 5 segundos —«aquí estoy yo» y «dónde están los
    demás»— y son la misma conversación: 1 440 peticiones por hora y por móvil,
    el 75 % de todo lo que recibía el servidor.
    """
    import main

    # Revisión 19/10: el latido ya trae leídos la configuración, los tiempos y el
    # progreso; releerlos aquí era decodificar la config entera (con las fotos)
    # dos veces por latido y por móvil.
    cfg = cfg if isinstance(cfg, dict) else main.load_config()
    current_profile = main.get_player_profile(user, cfg)
    current_profile_id = current_profile.get("id") or _as_str(user).strip() or "PLAYER 1"
    live_positions = main.load_live_positions()
    now = int(time.time())

    total_nodes = main.count_runtime_stages()
    # Una sola lectura de cada fichero para toda la tabla, no una por jugador.
    timers = timers if isinstance(timers, dict) else main.load_player_timers()
    progress = progress if isinstance(progress, dict) else main.load_player_progress()

    profiles = []
    # Una sola lectura de los personajes elegidos para toda la tabla.
    personajes, defectos = main.personajes_de_la_mision(cfg)
    # 30/11: el equipo de cada uno (la etiqueta de la clasificación individual). Sin equipos no viaja nada.
    asignacion = _equipos.de_la_config(cfg)["asignacion"]
    for profile in main.get_player_profiles(cfg):
        projected = main.project_live_profile_status(
            profile,
            live_positions.get(profile.get("id")),
            now,
            total_nodes=total_nodes,
            timers=timers,
            progress=progress,
        )
        projected["is_self"] = _as_str(profile.get("id")).strip() == _as_str(current_profile_id).strip()
        if asignacion.get(_as_str(profile.get("id"))):
            projected["equipo"] = asignacion[_as_str(profile.get("id"))]
        # Las fotos van por su propio endpoint cacheable: aquí sólo la referencia.
        # Esta respuesta se pide cada 5 segundos y era 87% foto repetida.
        profiles.append(main.con_personaje(main.aligerar_avatar(projected), personajes, defectos))

    tabla = {
        "status": "ok",
        "user": current_profile_id,
        "total_nodes": total_nodes,
        # Aquí iba `finished_count`. La pantalla final lo cuenta ella misma a
        # partir de esta misma lista de perfiles, así que era un duplicado que
        # sólo podía desviarse: dos formas de contar lo mismo acaban dando
        # números distintos el día que una de las dos cambia.
        "profiles": profiles
    }
    # 25/10 (ahorro de datos): el móvil que sabe fusionar (manda `equipo_epoca`) recibe sólo lo que cambió desde su
    # última revisión; los perfiles van sin `is_self` (lo recompone él). Ver runtime/equipo_delta.py.
    if diferencias is not None:
        tabla.update(_equipo_delta.a_diferencias(profiles, *diferencias))
    return tabla


@router.post("/api/personaje")
async def elegir_personaje(request: Request):
    """El jugador elige con qué muñeco se ve en el mapa.

    Con la sesión firmada de ESE jugador, como el latido: sin ella cualquiera
    podría cambiarle el personaje a otro. Sólo se admiten los de la lista.
    """
    import main
    data = await _entradas.leer_cuerpo_json(request)
    user = _as_str(data.get("user")).strip()
    personaje = _as_str(data.get("character")).strip()
    if not user:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "user required"})
    main.require_player_session(request, user)
    profile = main.resolve_known_player_profile(user)
    if not profile:
        return JSONResponse(status_code=404, content={"status": "error", "detail": "unknown profile"})
    # `avatar` (objeto, para cuando haya más partes) o `character` (el nombre a secas).
    pedido = data.get("avatar") if isinstance(data.get("avatar"), dict) else personaje
    avatar = main._personajes.normalizar_avatar(pedido)
    if avatar is None:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "unknown character"})
    profile_id = _as_str(profile.get("id") or user)
    # Vestuario: con los desbloqueables activos no se guarda una pieza
    # bloqueada que el jugador no haya ganado (probarla en la tienda sí se
    # puede; guardarla no). Ver runtime/desbloqueos.py.
    no_permitidas = await run_in_threadpool(main._desbloqueos_glue.piezas_no_permitidas, profile_id, avatar)
    if no_permitidas:
        return JSONResponse(
            status_code=409,
            content={
                "status": "error",
                "detail": "bloqueado",
                "error": "bloqueado",
                "claves": no_permitidas,
                "message": "Llevas algo que aún no has ganado. Quítalo para guardar.",
            },
        )
    try:
        await run_in_threadpool(main._personajes.guardar_elegido, main.PERSONAJES_DB, profile_id, avatar)
    except main._personajes.AvatarOcupado:
        return JSONResponse(
            status_code=409,
            content={
                "status": "error",
                "detail": "avatar taken",
                "message": "Ese personaje ya lo tiene otro jugador. Elige otro.",
            },
        )
    return {
        "status": "ok",
        "user": profile_id,
        "character": avatar["character"],
        "avatar": avatar,
        "character_chosen": True,
    }


@router.get("/api/personaje/{user}")
async def estado_del_personaje(user: str, request: Request):
    """Lo que necesita el selector: lo mío y qué configuraciones ya tienen los demás.

    Sólo se devuelven las configuraciones (nada de nombres): quien está en el
    mapa ya ve el muñeco de todos. Con la sesión firmada de ese jugador.
    """
    import main
    main.require_player_session(request, user)
    profile = main.resolve_known_player_profile(user)
    if not profile:
        return JSONResponse(status_code=404, content={"status": "error", "detail": "unknown profile"})
    profile_id = _as_str(profile.get("id") or user)
    configs = await run_in_threadpool(main.load_personajes_configs)
    mio = configs.get(profile_id)
    return {
        "status": "ok",
        "character_chosen": mio is not None,
        "avatar": mio,
        "taken": main._personajes.ocupados_por_otros(configs, profile_id),
        # Cuántos de los demás llevan cada personaje (sólo el número, sin ids): informativo.
        "en_uso": main._personajes.cuenta_por_personaje(configs, profile_id),
    }


@router.get("/api/team/{user}")
def get_team_payload(user: str, request: Request):
    import main
    # La tabla lleva la posición viva de todos: sólo para quien está jugando.
    main.exigir_ser_del_grupo(request)
    # `is_self` sale de la SESIÓN, no de la URL (caza de fallos T2): con la URL
    # cualquiera del grupo podía pedir la tabla «como» otro y verla marcada
    # como suya. Sin sesión de jugador (el panel) no hay «yo»: se usa la URL.
    propio = main.jugador_de_la_sesion(request)
    return construir_tabla_de_equipo(propio or user)


@router.get("/api/equipos/clasificacion")
def clasificacion_de_equipos(request: Request):
    """La clasificación por equipos (30/11): se pide al abrir la pestaña «Equipos», no en cada latido."""
    import main

    main.exigir_ser_del_grupo(request)
    return _equipos.clasificacion(main)


@router.get("/media/nodo/{stage_id}/{huella}.{extension}")
def stage_image(stage_id: str, huella: str, extension: str):
    """La foto de un nodo, por su propia URL y cacheable para siempre.

    Medido el 2026-08-20: el paquete del jugador eran 203 KB y 160 de ellos una
    sola foto -el mosaico del nodo final-, metida como base64 dentro del JSON.
    Ahi dentro no la puede cachear nadie: ni el navegador ni Cloudflare, porque
    va en una respuesta distinta para cada jugador.

    Lo que cambia sacarla: quince moviles abriendo a la vez en el aparcadoiro
    dejan de tirar quince veces de la subida del servidor -que es el cuello,
    medido: el servidor esta al 0,18 % de CPU- y la piden al borde de Cloudflare, que
    la sirve una vez y la reparte.

    La huella va EN LA URL a proposito. Asi la respuesta puede declararse
    inmutable y cachearse un anio: si la foto cambia, cambia la URL. Una URL
    fija con la foto cambiante obligaria a revalidar cada vez, que es la mitad
    del viaje que queriamos ahorrar.

    Y va en /media/ con extension, NO en /api/. Medido el 2026-08-20: sirviendola
    en /api/stage-image/... Cloudflare contestaba CF-Cache-Status: DYNAMIC aunque
    la respuesta pidiera cache de un anio. Trata /api/ como dinamico por defecto
    y la cabecera sola no le hace cambiar de idea. Con una ruta que parece lo que
    es -un fichero de imagen- si entra en su cache, que era todo el objetivo.

    Efecto secundario bueno: el service worker se salta /api/ (`shouldBypass`),
    asi que desde /media/ SI puede precachearla para jugar sin cobertura.
    """
    import main
    from backend.app.security import imagenes as _imagenes

    for stage in main.get_runtime_stages():
        if _as_str(stage.get("id")) != _as_str(stage_id):
            continue

        # `get_runtime_stages` da el nodo NORMALIZADO, no la proyeccion que
        # recibe el jugador: aqui la configuracion vive en `interaction`.
        interaccion = stage.get("interaction") if isinstance(stage.get("interaction"), dict) else {}
        config = interaccion.get("config") if isinstance(interaccion.get("config"), dict) else {}
        dato = _as_str(config.get("image_data_url"))
        if not dato.startswith("data:"):
            break

        # El tipo sale del CONTENIDO (firma + Pillow), no de la cabecera del
        # `data:`: un SVG o un HTML guardado como foto de nodo se servía desde
        # este mismo origen con el tipo que dijera (ver security/imagenes.py).
        leida = _imagenes.decodificar_data_url_de_imagen(dato)
        if leida is None:
            break
        tipo, crudo = leida

        if huella != main.huella_de_imagen(dato):
            # La foto cambio y esta URL es de la anterior. No se sirve la nueva
            # con la direccion vieja: el que la tenga cacheada se quedaria con
            # ella para siempre.
            return JSONResponse(status_code=404, content={"status": "error", "detail": "stale image"})

        return Response(
            content=crudo,
            media_type=tipo,
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )

    return JSONResponse(status_code=404, content={"status": "error", "detail": "not found"})


@router.post("/api/events/sync")
async def sync_player_events(request: Request):
    # Un cuerpo que no es un objeto, o con `Infinity`/`NaN`, no puede dar un 500
    # que deje la cola del jugador atascada para siempre (caza de fallos S6/S16).
    data = await _entradas.leer_cuerpo_json(request)
    # Toda la E/S (SQLite, JSON) en un hilo: ver `candado_del_jugador`.
    return await run_in_threadpool(_procesar_sync, request, data)


def _procesar_sync(request: Request, data: dict):
    import main

    user = _entradas.texto_seguro(data.get("user"), 200)
    main.require_player_session(request, user)
    main.enforce_player_rate_limit("events_sync", request, user, main.EVENT_SYNC_RATE_LIMIT_MAX)

    profile = main.resolve_known_player_profile(user)
    if not profile:
        raise HTTPException(status_code=403, detail="unknown player")
    _listos.tocar(profile.get("id") or user)  # «último contacto» del panel ¿Listo para salir?

    # 07/12: las sospechas de TODA la tanda se escriben juntas, una vez (y si el fichero no se deja, no tumban la sync).
    with main._anti_cheat.lote_de_sospechas(), candado_del_jugador(profile.get("id") or user):
        return _sync_con_candado(main, data, user, profile)


def _sync_con_candado(main, data: dict, user: str, profile: dict):
    events = data.get("events")
    if not isinstance(events, list):
        raise HTTPException(status_code=400, detail="events must be a list")

    # El móvil sube en tandas de 50, pero un tramo largo sin cobertura puede
    # dejar cientos de eventos en cola (posiciones, mochila, minijuegos...) y
    # un cliente viejo los mandaba todos juntos: con el tope de 100 esa cola se
    # atascaba para siempre con un 400 en cada intento.
    if len(events) > MAX_EVENTS_PER_SYNC:
        raise HTTPException(status_code=400, detail="too many events")

    # El reloj del móvil no es de fiar (ver runtime/reloj_del_movil.py). Si manda
    # `client_sent_at_ms`, las horas de la tanda se corrigen con el desfase
    # respecto al reloj del servidor ANTES de compararlas con el último
    # reinicio, ordenarlas en el Registro o mirar si están en el futuro. Sin el
    # campo no se toca nada.
    ahora_ms = int(time.time() * 1000)
    desfase_ms = _reloj.calcular_desfase_ms(data.get("client_sent_at_ms"), ahora_ms)
    # Por evento (6.11.2): el sello `clock_offset_at_creation_ms` del móvil manda sobre el desfase de la tanda.
    events = [_reloj.corregir_evento(evento, _reloj.desfase_del_evento(evento, desfase_ms), ahora_ms) for evento in events]

    inventory_snapshot = data.get("inventory_snapshot")
    if isinstance(inventory_snapshot, dict):
        # Su `updated_at` también es hora del móvil: sin corregirla, un móvil atrasado tras un reinicio de partida
        # subía una mochila «anterior al reinicio» y el servidor la tiraba una y otra vez (revisión 19/10).
        if desfase_ms and inventory_snapshot.get("updated_at"):
            inventory_snapshot = {
                **inventory_snapshot,
                "updated_at": _reloj.corregir_iso(inventory_snapshot.get("updated_at"), desfase_ms, ahora_ms),
            }
        main.save_player_inventory(user, inventory_snapshot)

    # ¿Está escribiendo el Registro de partida? Se mira UNA vez para toda la
    # tanda, no una por cada muestra de posición (caza de fallos S2).
    registro_activo = main.match_log_is_active()

    stored = []
    seen_client_events = {}
    # Los ids de la misión de ahora, sólo si hay avances que ordenar.
    ids_mision = None
    if sum(1 for e in events if isinstance(e, dict) and e.get("type") == "node_completed") > 1:
        ids_mision = [_as_str(stage.get("id")) for stage in main.get_runtime_stages()]
    for raw_event in ordenar_avances_de_la_tanda(events, ids_mision):
        try:
            normalized = main.normalize_player_event(raw_event, user, profile)
        except HTTPException:
            # Un tipo que este servidor no conoce (un móvil más nuevo, un evento roto) se rechaza SOLO, para siempre:
            # antes daba 400 a la tanda entera y la cola del móvil se quedaba atascada detrás (revisión 19/10).
            crudo = raw_event if isinstance(raw_event, dict) else {}
            stored.append({
                "client_event_id": _as_str(crudo.get("client_event_id"))[:160],
                "type": _as_str(crudo.get("type"))[:80],
                "status": "failed",
                "error": "unsupported_event_type",
            })
            continue
        client_event_id = _as_str(normalized.get("client_event_id")).strip()

        if client_event_id:
            payload = normalized.get("payload") if isinstance(normalized.get("payload"), dict) else {}
            normalized["payload"] = {
                **payload,
                "client_event_id": client_event_id,
            }

            existing = seen_client_events.get(client_event_id) or main.find_existing_player_client_event(user, client_event_id)
            if existing:
                duplicate = {
                    **existing,
                    "status": existing.get("status") or "synced",
                    "duplicate": True,
                }
                stored.append(duplicate)
                seen_client_events[client_event_id] = duplicate
                continue

        stored_event = main.apply_synced_player_event(normalized, user, profile, active=registro_activo)
        stored.append(stored_event)

        if client_event_id:
            seen_client_events[client_event_id] = stored_event

    main.append_event(
        main.EVENT_LOG_DB,
        {
            "type": "offline_sync_received",
            "status": "synced",
            "source": "server",
            "user": user,
            "team_id": _as_str(profile.get("id")),
            "payload": {
                "event_count": len(stored),
            },
        },
    )

    # Registro de partida: una fila por TANDA sincronizada, con cuántos
    # eventos traía y el retraso entre el más viejo de la cola y el momento
    # en que por fin llegó al servidor -la señal de "cuánto tiempo estuvo
    # este jugador sin cobertura"-.
    delay_ms = main.match_log_offline_sync_delay_ms(events)
    lote = {"event_count": len(stored), "delay_ms": delay_ms}
    if desfase_ms:
        lote["clock_offset_ms"] = desfase_ms
    main.match_log_record(
        "offline_sync_batch",
        profile.get("id") or user,
        payload=lote,
        profile=profile,
        active=registro_activo,
    )

    if any(e.get("type") == "node_completed" for e in stored if isinstance(e, dict)):
        main.asegurar_durabilidad_de_la_partida()  # ver `_avance_con_candado`

    return {
        "status": "ok",
        "accepted": len(stored),
        # La hora del servidor y el desfase que se aplicó a la tanda (0 si el
        # móvil no mandó `client_sent_at_ms` o su reloj estaba en hora).
        "server_time_ms": ahora_ms,
        "clock_offset_ms": desfase_ms,
        "events": [
            {
                "id": event.get("id"),
                "type": event.get("type"),
                "status": event.get("status"),
                "client_event_id": event.get("client_event_id") or (
                    event.get("payload", {}).get("client_event_id")
                    if isinstance(event.get("payload"), dict)
                    else None
                ),
                "node_id": event.get("node_id"),
                # El mismo nodo, con el nombre que usa el resto de la app.
                "stage_id": event.get("node_id"),
                "error": event.get("error"),
                # 24/11: con «behind», el nivel en que está el servidor. Tras una conmutación por fallo (copia
                # de hasta 5 min) le faltan avances que el móvil YA dio por buenos: con este número el móvil sabe
                # desde dónde reponerlos (ver `reponerRecibos` en missionPack.ts).
                "server_level": (
                    event.get("payload", {}).get("server_level") if isinstance(event.get("payload"), dict) else None
                ),
                # Una frase corta en castellano si el evento NO se aplicó (null si
                # se aceptó): lo que el móvil puede enseñar al jugador.
                "motivo": _motivos.motivo_de(event),
                "duplicate": bool(event.get("duplicate")),
                # Vestuario ganado con este evento (claves `item:…`, `ropa:N`…);
                # lista vacía si nada. Ver runtime/desbloqueos.py.
                "desbloqueos": list(
                    (event.get("payload") or {}).get("desbloqueos") or []
                    if isinstance(event.get("payload"), dict)
                    else []
                ),
            }
            for event in stored
        ],
    }


#: Jugadores ya anotados por mandar posición a mano sin la sesión del panel (ver `_procesar_latido`).
_MANUAL_SIN_PANEL: set = set()


@router.post("/api/heartbeat")
async def heartbeat(request: Request):
    import main
    data = await _entradas.leer_cuerpo_json(request)
    # Todo lo demás es E/S síncrona de SQLite y de JSON: en un hilo, para no
    # parar el bucle de eventos con cada latido de cada móvil (caza de fallos S1).
    return await run_in_threadpool(_procesar_latido, request, data)


def _procesar_latido(request: Request, data: dict):
    import main

    user = _as_str(data.get("user")).strip()
    if not user:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "user required"}
        )

    # Escribir posición exige la sesión firmada de ese jugador, igual que
    # /api/advance. Sin esto cualquiera con un nombre teletransporta el punto
    # de un menor en el mapa (o vuelca la tabla entera con ?equipo=1).
    main.require_player_session(request, user)

    cfg = main.load_config()
    profile = main.resolve_known_player_profile(user, cfg)
    if not profile:
        return JSONResponse(
            status_code=404,
            content={"status": "error", "detail": "unknown profile"}
        )

    profile_id = profile.get("id") or user

    now = time.time()
    ip = main.get_heartbeat_client_ip(request)
    rate_key = f"{ip}:{profile_id}"

    main.prune_heartbeat_rate_state(now)
    last_seen_for_key = float(main.HEARTBEAT_LAST_SEEN_BY_KEY.get(rate_key) or 0)
    # 22/12: con `now` por detrás de la marca (el reloj de la Pi se corrigió hacia atrás) no se rechaza: antes el jugador quedaba sin posición hasta alcanzarla.
    if last_seen_for_key and 0 <= (now - last_seen_for_key) < main.HEARTBEAT_MIN_INTERVAL_SECONDS:
        retry_after = max(1, int(main.HEARTBEAT_MIN_INTERVAL_SECONDS - (now - last_seen_for_key)))
        return JSONResponse(
            status_code=429,
            headers={"Retry-After": str(retry_after)},
            content={"status": "error", "detail": f"heartbeat too frequent; retry in {retry_after}s"}
        )

    lat_present = data.get("lat") is not None
    lon_present = data.get("lon") is not None

    if lat_present != lon_present:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "lat and lon must be sent together"}
        )

    lat = main._as_float(data.get("lat"))
    lon = main._as_float(data.get("lon"))

    if lat_present and (lat is None or lon is None):
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "invalid coordinates"}
        )

    if lat is not None and not (-90 <= lat <= 90):
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "lat out of range"}
        )

    if lon is not None and not (-180 <= lon <= 180):
        return JSONResponse(
            status_code=400,
            content={"status": "error", "detail": "lon out of range"}
        )

    current = main.get_live_position(profile_id)
    if not isinstance(current, dict):
        current = {}

    # Fase 3 (auditoría 15/10): quien ya terminó la ruta no deja rastro. Se sigue anotando que está conectado,
    # pero sin coordenadas (y fuera las que quedaran).
    # 27/11: tampoco antes de la salida: quien prepara el móvil días antes lo hace en casa.
    if terminado(profile_id) or main.mission_is_locked(cfg):
        lat = lon = None
        for clave in ("lat", "lon", "accuracy"):
            current.pop(clave, None)

    # Copia del punto ANTERIOR, antes de pisarlo: es el par consecutivo que
    # necesita la comprobación anti-trampas de velocidad (ver
    # anti_cheat_check_travel_speed). Después de este punto `current` ya es
    # el nuevo.
    posicion_anterior = dict(current)

    accuracy = main._as_float(data.get("accuracy"))
    if accuracy is not None and accuracy < 0:
        accuracy = None

    if lat is not None and lon is not None:
        current["lat"] = lat
        current["lon"] = lon
        current["accuracy"] = accuracy
        # Revisión 19/10: la hora de la POSICIÓN, aparte de `last_seen` (que
        # renueva cualquier latido, también sin coordenadas). La proximidad y el
        # anti-trampas la usaban como hora del punto: un latido sin GPS
        # «refrescaba» una posición vieja.
        current["pos_at"] = int(now)
        # Hacia dónde mira (lo pintan así los compañeros); sólo en memoria y sólo con posición.
        if data.get("heading") is not None:
            _live_positions.anotar_rumbo(profile_id, data.get("heading"), now)
        _live_positions.anotar_quieto(profile_id, data.get("quieto"))

    current["last_seen"] = int(now)
    # 15/11: cada cuánto late este móvil (el servidor marca «sin señal» a 2,5 latidos, no a 180 s fijos).
    _live_positions.anotar_intervalo(profile_id, data.get("intervalo_s"), now)
    # 06/12: cuántos avances tiene el móvil sin subir (el panel lo enseña: no cerrar la clasificación con alguno).
    _live_positions.anotar_por_subir(profile_id, data.get("por_subir"), now)
    current["gps_status"] = main.normalize_heartbeat_gps_status(
        data.get("gps_status") or current.get("gps_status") or "unknown"
    )
    current["source"] = main.normalize_heartbeat_source(
        data.get("source") or current.get("source") or "player"
    )
    # 4/12 (antitrampas): la posición a mano (modo prueba) sólo la da el móvil con la sesión del panel en el mismo
    # navegador (`gps_de_prueba` de /api/game) o un jugador simulado. Antes bastaba `source: "manual"` en un latido para
    # quedar en modo prueba: proximidad sin bloquear, «OK» sin entrada y sin la penalización de nodo sin GPS.
    if (
        current["source"] == "manual"
        and not profile_id.upper().startswith("SIM_")
        and not main.verify_admin_session_token(request.cookies.get(main.ADMIN_SESSION_COOKIE))
    ):
        current["source"] = "player"
        if _as_str(data.get("source")).strip().lower() == "manual" and profile_id not in _MANUAL_SIN_PANEL:
            _MANUAL_SIN_PANEL.add(profile_id)  # una nota por jugador y arranque, no una por latido
            main._anti_cheat.record_suspicion(
                main.ANTI_CHEAT_DB, profile_id, "manual_gps_outside_test_mode", {"origen": "latido"}, severity="suspicion"
            )

    # Public heartbeat must not be able to toggle debug state remotely.
    current["debug_enabled"] = False

    # Anti-trampas: sólo FLAG, nunca bloquea el latido ni se devuelve al
    # jugador. Sólo tiene sentido con dos posiciones reales -no con el primer
    # latido de la sesión, que no tiene "anterior"-. `current["source"]` ya
    # decide dentro si el tramo es manual/debug (ver
    # anti_cheat_check_travel_speed / check_travel_speed): un salto que
    # empiece o acabe en posición manual nunca cuenta como velocidad
    # implausible.
    if lat is not None and lon is not None:
        main.anti_cheat_check_travel_speed(
            profile_id, posicion_anterior, lat, lon, now, accuracy, new_source=current["source"]
        )

    # Nota neutra (no sospecha) de que este jugador está usando GPS
    # manual/debug: como mucho una por sesión de uso manual (ver
    # anti_cheat_note_manual_position).
    main.anti_cheat_note_manual_position(profile_id, current["source"])

    # Vestuario: metros andados con GPS real (nunca manual ni de depuración),
    # a paso de persona y con la misión en marcha. No hace nada con los
    # desbloqueables apagados. Ver runtime/desbloqueos_glue.py.
    if lat is not None and lon is not None:
        main._desbloqueos_glue.sumar_latido(profile_id, current, now)

    main.upsert_live_position_for_user(profile_id, current)
    main.HEARTBEAT_LAST_SEEN_BY_KEY[rate_key] = now
    if lat is not None and lon is not None:
        main.anotar_llegada_al_nodo(profile_id, current, now)

    # Registro de partida (ver backend/app/runtime/match_log.py): muestra de
    # posición, con su propio tope de una cada 25 s por jugador -aparte del
    # límite del propio heartbeat, que es otra regla con otro propósito-.
    if lat is not None and lon is not None:
        main.match_log_record_position(profile_id, current, now, profile=profile)

    # Revisión 19/10: una lectura de tiempos y progreso para el estado propio y la tabla.
    timers = main.load_player_timers()
    progress = main.load_player_progress()
    respuesta = {
        "status": "ok",
        "user": profile_id,
        # 24/10 (ahorro de datos): sin la foto. El estado propio llevaba la foto de perfil entera en base64 -unos 5 KB
        # que no comprime gzip- en cada latido, cada 30 s; era el 85 % de la respuesta. El móvil sólo lee de aquí
        # `level` y `finished`; la foto va por /api/player-avatar (`avatar_ref`), como en la tabla de equipo.
        "live_status": main.aligerar_avatar(
            main.project_live_profile_status(profile, current, timers=timers, progress=progress)
        ),
        # 16/10 (ahorro de datos): la huella de la misión, unas decenas de bytes. Con ella el móvil sólo pide
        # la partida entera (~200 KB) cuando algo cambió, no cada 90 s por si acaso.
        "mission_revision": main.mission_revision(cfg),
        # 24/11: la revisión de lo que el panel ha tocado de este jugador (ver runtime/cambios_del_jugador.py).
        "rev": _cambios.rev(profile_id),
    }
    # 4/12: sólo viaja cuando es cierto (unos bytes): la pantalla final deja de esperar y pasa a definitiva.
    if _equipos.cierre(cfg)["cerrada"]:
        respuesta["clasificacion_cerrada"] = True
    # 24/11 (clasificación ligera): el móvil que pide la tabla por campos sólo lee de su estado el nivel, si acabó y su
    # tiempo (useLatidoYCola.ts); el resto (nombre, muñeco, posición...) eran ~600 B en cada latido para nada.
    if _as_bool(data.get("equipo_campos")):
        respuesta["live_status"] = {k: respuesta["live_status"].get(k) for k in ("level", "finished", "total_time_ms")}
    # Y su escucha, si la tiene abierta, se renueva ahora que la radio del móvil está despierta.
    _cambios.soltar(profile_id)

    # La tabla de equipo viaja de vuelta en el mismo latido.
    #
    # El jugador mandaba «aquí estoy» y acto seguido preguntaba «¿dónde están
    # los demás?», los dos cada 5 segundos: 1 440 peticiones por hora y por
    # móvil, tres cuartas partes de todo lo que le llegaba al servidor, para
    # una conversación que es una sola. Al devolverla aquí, el móvil deja de
    # pedirla aparte.
    #
    # Se pide con ?equipo=1 para que un cliente viejo -o el panel- siga
    # recibiendo exactamente lo de antes.
    if _as_bool(data.get("equipo")) or request.query_params.get("equipo") == "1":
        respuesta["team"] = construir_tabla_de_equipo(
            profile_id,
            cfg=cfg,
            timers=timers,
            progress=progress,
            diferencias=(data.get("equipo_epoca"), data.get("equipo_rev"), _as_bool(data.get("equipo_campos")))
            if "equipo_epoca" in data
            else None,
        )

    return respuesta



def _quien_escucha(request: Request, user: str):
    """El id del jugador con sesión que abre la escucha, o la respuesta de error."""
    import main

    main.require_player_session(request, user)
    profile = main.resolve_known_player_profile(user, main.load_config())
    if not profile:
        return JSONResponse(status_code=404, content={"status": "error", "detail": "unknown profile"})
    return profile.get("id") or user


@router.get("/api/jugador/cambios")
async def cambios_del_jugador(request: Request, user: str = "", desde: str = ""):
    """Escucha larga (24/11): 200 `{rev}` en cuanto el panel toque a este jugador, 204 si no pasa nada en
    `ESPERA_MAXIMA_S` o llega su latido. Con la puerta de misión (middleware) y la sesión firmada del jugador, como el
    latido; una escucha a la vez por jugador y, como poco, `INTERVALO_MINIMO_S` entre dos de la misma IP."""
    import main

    user = _as_str(user).strip()[:120]
    if not user:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "user required"})
    quien = await run_in_threadpool(_quien_escucha, request, user)
    if isinstance(quien, JSONResponse):
        return quien
    espera = _cambios.ritmo(f"{main.get_heartbeat_client_ip(request)}:{_as_str(quien).casefold()}")
    if espera:
        return JSONResponse(
            status_code=429, headers={"Retry-After": str(espera)}, content={"status": "error", "detail": "too frequent"}
        )
    nueva = await _cambios.esperar(quien, _as_str(desde)[:40])
    if nueva is None:
        return Response(status_code=204)
    return {"rev": nueva}


@router.post("/api/reaccion")
async def reaccion(request: Request):
    """Un gesto y/o un mensaje rápido para que lo vean los demás (5.59).

    Sólo claves de catálogo (gestos `ge__*` y `MENSAJES_RAPIDOS`), nunca texto libre; con la sesión firmada del
    jugador, como el latido. Se guarda en memoria y viaja en la tabla del equipo de los latidos de los demás.
    """
    import main
    from backend.app.runtime.desbloqueables_catalogo import GESTOS

    data = await _entradas.leer_cuerpo_json(request)
    user = _as_str(data.get("user")).strip()
    if not user:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "user required"})
    main.require_player_session(request, user)
    profile = main.resolve_known_player_profile(user, main.load_config())
    if not profile:
        return JSONResponse(status_code=404, content={"status": "error", "detail": "unknown profile"})
    hecha = _live_positions.anotar_reaccion(
        profile.get("id") or user, data.get("gesto"), data.get("mensaje"), time.time(), GESTOS
    )
    if not hecha:
        return JSONResponse(status_code=400, content={"status": "error", "detail": "reaccion no valida o demasiado seguida"})
    return {"status": "ok", "id": hecha["id"]}


@router.post("/api/advance")
async def advance(request: Request):
    # Un cuerpo que no es un objeto, `penalty_ms: Infinity` o `code: 5` daban un
    # 500 ANTES de comprobar la sesión (caza de fallos S6): ahora un 400 limpio,
    # y los campos sueltos se leen sin que una entrada absurda pueda romper nada.
    data = await _entradas.leer_cuerpo_json(request)
    # Toda la E/S (SQLite, JSON) en un hilo: ver `candado_del_jugador`.
    return await run_in_threadpool(_procesar_avance, request, data)


def _procesar_avance(request: Request, data: dict):
    import main

    user = data.get("user")
    code = _entradas.texto_seguro(data.get("code"), 200).upper()
    time_spent_ms = data.get("time_spent_ms")
    # Lo marca el cliente cuando el código lo ha TECLEADO el jugador. El aviso
    # interno con el que los minijuegos dicen "superado" lo acepta cualquier
    # nodo, así que escrito a mano saltaba el que fuera sin jugar ni penalizar.
    codigo_a_mano = _as_bool(data.get("manual"))
    # Lo que el móvil aporta de cómo se ganó el nodo (respuestas, rondas, GPS,
    # QR leído). Se revisa contra la configuración real; ver runtime/evidencia.py.
    from backend.app.runtime.evidencia import sanitize_evidence
    evidencia = sanitize_evidence(data.get("evidence")) if isinstance(data.get("evidence"), dict) else None
    # Penalización que pide el cliente: código de respaldo, fallos en el reto...
    # Va aparte del tiempo del nodo porque se suma al total de la travesía.
    penalty_ms = _entradas.entero_seguro(data.get("penalty_ms"), 0, minimo=0, maximo=3_600_000)
    # Pero el mínimo lo pone el servidor: con `manual: true` y `penalty_ms: 0`
    # el código de respaldo salía gratis (ver main.penalizacion_minima).
    penalty_ms = main.penalizacion_minima(penalty_ms, manual=codigo_a_mano, evidencia=evidencia)

    main.require_player_session(request, user)
    main.enforce_player_rate_limit("advance", request, user, main.ADVANCE_RATE_LIMIT_MAX)

    # 13/11: un jugador borrado o renombrado (la cookie aún vale) no avanza: `get_player_profile` inventa un perfil
    # para cualquier nombre y se escribía nivel, relojes y registro de un id que ya no existe. Mismo 403 que
    # /api/events/sync: el móvil lo distingue del acceso caducado por el `detail`.
    if main.EXIGIR_PERFIL_CONOCIDO and not main.resolve_known_player_profile(user):
        raise HTTPException(status_code=403, detail="unknown player")

    profile = main.get_player_profile(user)
    profile_id = profile.get("id") or _as_str(user).strip() or "PLAYER 1"

    with candado_del_jugador(profile_id):
        return _avance_con_candado(
            main, data, user, profile, profile_id, code, time_spent_ms, codigo_a_mano, evidencia, penalty_ms
        )


def _avance_con_candado(main, data, user, profile, profile_id, code, time_spent_ms, codigo_a_mano, evidencia, penalty_ms):
    stages = main.get_runtime_stages()
    lvl = main.get_player_progress_level(profile_id, main.get_player_progress_level(user, 0))

    # La misión puede tener fecha de inicio (ver runtime/mission_schedule.py):
    # se puede descargar y prepararse con días de antelación, pero no
    # completar nodos hasta esa hora. El código ni se comprueba -si vale o no
    # es indiferente antes de tiempo-, y el nivel no se toca.
    if main.mission_is_locked():
        _avance.anotar_antes_de_la_salida(profile_id, main._as_str(stages[lvl].get("id")) if 0 <= lvl < len(stages) else None)
        return {"status": "fail", "user": profile_id, "level": lvl, "reason": "mission_not_started_yet"}

    # ¿Desde qué nodo cree el jugador que está avanzando?
    #
    # Con cobertura mala una petición puede tardar más que el corte del móvil:
    # el móvil la da por perdida y la vuelve a mandar, pero la primera SÍ había
    # llegado. Sin esto la segunda avanzaba otro nodo, y el jugador se saltaba
    # uno entero sin enterarse —medido: mandando dos veces el nodo 1 se acababa
    # en el 3—.
    #
    # Los móviles viejos que no manden el número siguen funcionando igual que
    # antes: sin él no se puede distinguir nada y se procesa la petición.
    nivel_de_partida = _entradas.entero_seguro(data.get("level_before"), None)

    # Va por DETRÁS del servidor: es el eco de algo que ya llegó. Se contesta
    # que sí, con el nivel real, y no se toca nada.
    if nivel_de_partida is not None and nivel_de_partida < lvl:
        # 13/11: si el avance original se cortó después de subir el nivel (disco, `docker kill`), el premio y la hora
        # de fin quedaron sin dar: este reintento los completa (los dos son idempotentes).
        main.completar_avance_repetido(user, profile_id, nivel_de_partida)
        return {
            "status": "ok",
            "user": profile_id,
            "level": lvl,
            "duplicate": True,
        }

    # Va por DELANTE del servidor, que es un caso muy distinto: el móvil
    # completó nodos sin cobertura y esos avances siguen en su cola sin
    # sincronizar. Antes esto contestaba "ok" con el nivel del servidor: el
    # móvil lo daba por bueno —sólo mira `status`—, el nodo no quedaba anotado
    # en ninguna parte, y a la siguiente lectura el jugador aparecía varios
    # nodos atrás. Eso es el "lo completé y me mandó a repetirlo".
    #
    # Ahora se dice la verdad: no he avanzado, voy por aquí. El móvil vacía su
    # cola contra /api/events/sync y lo vuelve a intentar.
    if nivel_de_partida is not None and nivel_de_partida > lvl:
        _avance_rechazado_en_linea(
            main, profile_id, profile, "behind", lvl,
            node_id=_as_str(stages[lvl].get("id")) if lvl < len(stages) else None,
            extra={"level_before": nivel_de_partida},
        )
        return {
            "status": "behind",
            "user": profile_id,
            "level": lvl,
            "server_level": lvl,
            "level_before": nivel_de_partida,
        }

    if lvl < len(stages):
        current_node = stages[lvl]

        if main.stage_accepts_code(current_node, code, manual=codigo_a_mano):
            # 25/10 (auditoría): el código de respaldo paga aunque llegue con `manual: false`.
            if not codigo_a_mano and main._mision.es_codigo_de_respaldo(current_node, code):
                codigo_a_mano = True
            # 26/10: y paga lo que tardan los demás en ESTE nodo (1-3 min), no 2 min fijos.
            if codigo_a_mano:
                penalty_ms = main.penalizacion_minima(
                    penalty_ms, manual=True, evidencia=evidencia, node_id=current_node.get("id")
                )
            requirement_status = main.evaluate_stage_item_requirement(current_node, profile_id)

            if not requirement_status["ok"]:
                _avance_rechazado_en_linea(
                    main, profile_id, profile, "missing_required_item", lvl, node_id=_as_str(current_node.get("id"))
                )
                return {
                    "status": "fail",
                    "user": profile_id,
                    "level": lvl,
                    "reason": "missing_required_item",
                    "requirement": requirement_status,
                }

            # Proximidad al nodo, comprobada aquí (ver runtime/proximidad.py):
            # muestras de la evidencia + última posición en vivo. Por defecto
            # sólo anota; con «exigir proximidad» encendido rechaza un avance
            # con GPS real fiable y lejos. Modo prueba y rescate sin GPS pasan
            # siempre. Antes de gastar el objeto requerido, por si se rechaza.
            proximidad = main.comprobar_proximidad(profile_id, current_node, evidencia, en_linea=True)
            if proximidad.get("bloquea"):
                motivo = main._proximidad_motivo_rechazo()
                _avance_rechazado_en_linea(
                    main, profile_id, profile, motivo, lvl, node_id=_as_str(current_node.get("id")),
                    extra={"proximidad_distancia_m": proximidad.get("distancia_minima_m")},
                )
                return {
                    "status": "fail",
                    "user": profile_id,
                    "level": lvl,
                    "reason": motivo,
                    "distance_m": proximidad.get("distancia_minima_m"),
                    "tolerance_m": proximidad.get("tolerancia_m"),
                    "message": "Estás demasiado lejos del nodo según tu GPS. Acércate y vuelve a intentarlo.",
                }

            # 14/11: un punto de control sin GPS paga lo mismo que el código de respaldo (ver la función).
            penalty_ms = main.penalizacion_checkpoint_sin_gps(penalty_ms, current_node, proximidad)
            # 30/11: las llaves del cofre jugadas por un compañero cuestan +1 min cada una, lo diga o no el móvil.
            if isinstance(evidencia, dict) and isinstance(evidencia.get("cofre"), dict):
                penalty_ms = main.penalizacion_minima(penalty_ms, evidencia=evidencia, node_id=current_node.get("id"))

            # 11/11: el aviso «OK» de un nodo que ni abrió ni pisó no vale (ver main.aviso_sin_entrada).
            if main.aviso_sin_entrada(profile_id, current_node, code, codigo_a_mano, evidencia, proximidad):
                motivo = _motivos.SIN_ENTRADA
                _avance_rechazado_en_linea(
                    main, profile_id, profile, motivo, lvl, node_id=_as_str(current_node.get("id"))
                )
                sin_gps_exigido = proximidad.get("exigir") and proximidad.get("veredicto") == "sin_gps"
                return {
                    "status": "fail",
                    "user": profile_id,
                    "level": lvl,
                    "reason": motivo,
                    "message": _motivos.SIN_GPS_CON_PROXIMIDAD_EXIGIDA if sin_gps_exigido else _motivos.MOTIVOS[motivo],
                }

            if requirement_status["required"] and requirement_status["consume"]:
                main.append_inventory_item_used_event(user, profile_id, current_node, requirement_status)

            # Anti-trampas (ver backend/app/runtime/anti_cheat.py): sólo
            # anota, nunca impide el avance. El código ya es válido -eso lo
            # decidió stage_accepts_code arriba-, así que lo que se comprueba
            # aquí es plausibilidad, no permiso.
            sospecha_de_tiempo = main.anti_cheat_check_completion_time(profile_id, current_node, time_spent_ms)

            # Y la evidencia de la partida, contra la config real del nodo.
            # Igual: sólo anota, el avance sigue.
            hallazgos = main.anti_cheat_review_evidence(
                profile_id,
                current_node,
                evidencia,
                penalty_ms=penalty_ms,
                manual=codigo_a_mano,
            )
            # 30/11: el cofre abierto queda anotado para revisar al grupo (ver runtime/cerradura.py).
            hallazgos = list(hallazgos or []) + main.anotar_cofre_abierto(
                profile_id, current_node, evidencia, codigo_a_mano, main._now_ms()
            )

            # Sólo FLAG: ¿cabe el tiempo que declara el móvil entre el avance
            # anterior y éste? El servidor sólo observa cuándo llega cada avance.
            ahora_ms = main._now_ms()
            # 15/11 (M4): el móvil dice cuánto hace que ganó el reto (`ms_desde_la_victoria`): la hora de la victoria es
            # la de llegada de la petición menos eso, no la de llegada a secas (la espera por mala cobertura, la
            # subida de la cola y los reintentos engordaban el tiempo observado). Y con `client_sent_at_ms` se corrige
            # el reloj del móvil de la hora de entrada que lleva la evidencia (H1), igual que en la cola offline.
            desfase_ms = _reloj.calcular_desfase_ms(data.get("client_sent_at_ms"), ahora_ms)
            ahora_ms = main.hora_de_la_victoria(data.get("ms_desde_la_victoria"), ahora_ms)
            sospecha_declarado = main._comprobar_tiempo_declarado(profile_id, current_node, time_spent_ms, ahora_ms)

            # El tiempo del nodo lo decide el servidor: max(lo declarado, lo que
            # vio pasar desde que se abrió el nodo hasta ahora). Ver
            # runtime/tiempos_de_nodo.py. Un `time_spent_ms` que no es un número
            # (cola vieja, cliente roto) cuenta 0, no tira el avance con un 500.
            # 25/10: tiempo del nodo, inicio y penalización en una sola escritura de los relojes.
            with main.relojes_en_una_escritura(profile_id):
                main.anotar_tiempo_de_nodo(
                    profile_id,
                    lvl,
                    current_node,
                    time_spent_ms,
                    ahora_ms,
                    penalty_ms=penalty_ms,
                    manual=codigo_a_mano,
                    origen="online",
                    sospechas=[s for s in (sospecha_de_tiempo, sospecha_declarado) if s]
                    + list(hallazgos or [])
                    + ([proximidad["hallazgo"]] if proximidad.get("hallazgo") else []),
                    proximidad=proximidad,
                    evidencia=evidencia,
                    desfase_ms=desfase_ms,
                )

                # Las penalizaciones (las mínimas del servidor incluidas) van aparte
                # y se suman al total. Una vez por nodo (auditoría 23/10): si falla una
                # escritura de después y el móvil reintenta tras el 503, no se cobra dos veces.
                main.mark_player_started(profile_id)
                main.add_node_penalty(profile_id, lvl, _as_str(current_node.get("id")), penalty_ms)

            main.set_player_progress_level(profile_id, lvl + 1)

            if lvl + 1 >= len(stages):
                main.mark_player_finished(profile_id, ahora_ms)
                olvidar_posicion(profile_id)

            # El objeto de regalo del minijuego (`reward_item_*` del editor),
            # una sola vez aunque el avance se repita.
            premio = main.grant_stage_reward(user, profile_id, current_node)

            # Vestuario ganado con este avance (ver runtime/desbloqueos.py).
            nuevos_desbloqueos = main.desbloqueos_tras_evento(profile_id, f"advance:{lvl}")

            main.match_log_record(
                "advance",
                profile_id,
                payload=main.payload_de_avance_para_el_registro(
                    current_node,
                    lvl,
                    time_spent_ms=time_spent_ms,
                    penalty_ms=penalty_ms,
                    manual=codigo_a_mano,
                    evidencia=evidencia,
                    hallazgos=list(hallazgos or []) + main.sospecha_de_proximidad(proximidad),
                    via="online",
                    contexto={"offline": False},
                    proximidad=proximidad,
                ),
                profile=profile,
            )

            # 13/11: el «ok» que ve el móvil no puede deshacerse con un corte de luz: nivel, premio y compras
            # (SQLite en WAL) quedan en disco antes de contestar. Un fsync por avance.
            main.asegurar_durabilidad_de_la_partida()

            respuesta = {
                "status": "ok",
                "user": profile_id,
                "requirement": requirement_status,
                "level": lvl + 1,
                "finished": lvl + 1 >= len(stages),
            }
            if premio:
                respuesta["reward"] = {
                    clave: premio.get(clave) for clave in ("item_id", "label", "quantity", "message", "grant_id")
                }
            if nuevos_desbloqueos:
                respuesta["desbloqueos"] = nuevos_desbloqueos
            return respuesta

    # Rechazo en el Registro: el código no se guarda (sólo su largo y si se
    # tecleó a mano), basta para distinguir un dedo torpe de probar a ciegas.
    _avance_rechazado_en_linea(
        main, profile_id, profile,
        "invalid_completion_code" if lvl < len(stages) else "mission_already_complete", lvl,
        node_id=_as_str(stages[lvl].get("id")) if lvl < len(stages) else None,
        extra={"code_length": len(code), "manual": codigo_a_mano},
    )

    # El nivel va también en el fallo: el móvil lo necesita para saber si el
    # rechazo es "ese código no vale" o "estamos en nodos distintos".
    return {"status": "fail", "user": profile_id, "level": lvl}
