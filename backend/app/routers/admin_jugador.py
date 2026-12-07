"""Acciones del panel sobre UN jugador que no son de nivel o mochila: sumar o restar tiempo, y la foto por URL.

Pensado para cobertura mala (14/11): cada acción lleva un `op_id` (ver runtime/operaciones_admin.py), así que un
reintento tras una respuesta perdida no la repite, y la respuesta ya trae cómo ha quedado el jugador para que el
panel no tenga que volver a pedir la vista general entera.
"""
import base64
import hashlib
import os
import threading

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from backend.app.routers.admin import (
    _auditar,
    _autorizado,
    _bajo_el_candado_del_jugador,
    _clave_por_cambiar,
    _congelada,
    _error,
    _FOTO_RASTER,
    _PREFIJO_FOTO,
    MAX_AVATAR_CHARS,
    foto_por_url,
    foto_sin_metadatos,
    estado_del_jugador,
)
from backend.app.runtime import cambios_del_jugador as _cambios_del_jugador
from backend.app.runtime import entradas as _entradas
from backend.app.runtime import operaciones_admin as _operaciones
from backend.app.runtime.core_engine import _as_str
from backend.app.security import imagenes as _imagenes

router = APIRouter()

#: Lo máximo que se suma o resta de una vez desde el panel (6 h, en segundos).
SEGUNDOS_MAXIMOS = 6 * 3600


def _aplicar_ajuste_una_vez(main, profile_id, segundos, motivo, op_id):
    previa = _operaciones.buscar(main.ADMIN_OPS_DB, op_id, profile_id, "ajuste_de_tiempo") if op_id else None
    if previa is not None:
        return {**previa, "repetida": True}
    r = main._player_timers.ajustar_tiempo_admin(main.TIMERS_DB, profile_id, segundos * 1000, op_id=op_id, motivo=motivo)
    resultado = {
        "status": "ok",
        "profile_id": profile_id,
        "action": "ajuste_de_tiempo",
        "pedido_ms": segundos * 1000,
        "aplicado_ms": r["aplicado_ms"],
        "ajuste_admin_ms": r["ajuste_admin_ms"],
        "total_time_ms": r["total_time_ms"],
    }
    if op_id:
        _operaciones.anotar(main.ADMIN_OPS_DB, op_id, profile_id, "ajuste_de_tiempo", resultado)
    return resultado


@router.post("/api/admin/jugador/tiempo")
async def admin_jugador_tiempo(request: Request):
    """Suma (`segundos` > 0) o resta (`segundos` < 0) tiempo al total de un jugador, a mano.

    `{profile_id, segundos, motivo?, op_id?}`. No toca su nivel: sigue donde iba, y el nuevo total llega al móvil y a la
    clasificación en el siguiente latido. El total nunca baja de 0. Con el mismo `op_id` repite el resultado sin sumar.
    """
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo

    profile_id = _as_str(data.get("profile_id")).strip()
    ids = {_as_str((p or {}).get("id")).strip() for p in main.get_player_profiles(main.load_config())}
    if not profile_id or profile_id not in ids:
        return _error(404, "unknown profile", "Ese jugador no existe.")

    segundos = _entradas.entero_seguro(data.get("segundos"), 0, minimo=-SEGUNDOS_MAXIMOS, maximo=SEGUNDOS_MAXIMOS)
    if not segundos:
        return _error(400, "segundos required", "Indica cuánto tiempo sumar o restar (por ejemplo 60, o -30 para restar).")
    motivo = _entradas.texto_seguro(data.get("motivo"), 120).strip()
    op_id = _operaciones.id_valido(data.get("op_id"))

    try:
        resultado = await run_in_threadpool(
            _bajo_el_candado_del_jugador, main, profile_id, _aplicar_ajuste_una_vez, main, profile_id, segundos, motivo, op_id
        )
    except _operaciones.OperacionReutilizada:
        return _error(409, "op_id reused", "Esa operación ya se había enviado con otros datos. Comprueba el tiempo del jugador antes de repetirla.")
    if not resultado.get("repetida"):
        _auditar(
            request,
            "jugador:ajuste_de_tiempo",
            profile_id,
            {"segundos": segundos, "aplicado_ms": resultado.get("aplicado_ms"), **({"motivo": motivo} if motivo else {})},
        )
        perfil = main.resolve_known_player_profile(profile_id)
        main.match_log_record(
            "ajuste_de_tiempo",
            profile_id,
            payload={"segundos": segundos, "aplicado_ms": resultado.get("aplicado_ms"), "motivo": motivo},
            profile=perfil,
        )
    return {**resultado, **(await run_in_threadpool(estado_del_jugador, main, profile_id))}


def _bytes_de_foto(avatar: str):
    """(tipo, bytes) de una foto raster en data URI, o None."""
    texto = _as_str(avatar)
    if not texto.startswith("data:image/") or ";base64," not in texto:
        return None
    cabecera, _, cuerpo = texto.partition(";base64,")
    tipo = cabecera[len("data:"):].lower()
    if tipo == "image/jpg":
        tipo = "image/jpeg"
    if tipo not in ("image/jpeg", "image/png", "image/webp"):
        return None
    try:
        return tipo, base64.b64decode(cuerpo, validate=False)
    except (ValueError, TypeError):
        return None


@router.get(_PREFIJO_FOTO + "{perfil_id:path}")
async def admin_foto_de_jugador(perfil_id: str, request: Request):
    """La foto de un jugador como imagen cacheable. Solo con sesión de administrador (las caras no son públicas)."""
    import main

    if not await _autorizado(main, request, None):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "forbidden"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    pid = perfil_id.strip()  # FastAPI ya lo ha decodificado
    perfil = next(
        (p for p in main.get_player_profiles(main.load_config()) if _as_str((p or {}).get("id")).strip() == pid), None
    )
    foto = _bytes_de_foto((perfil or {}).get("avatar_url"))
    if not foto:
        return JSONResponse(status_code=404, content={"status": "error", "detail": "no photo"})
    tipo, cuerpo = foto
    etag = '"' + hashlib.sha1(cuerpo).hexdigest()[:16] + '"'
    cabeceras = {
        "ETag": etag,
        # La URL lleva la huella de la foto (`?v=`): si cambia la foto, cambia la URL. Privada: solo el navegador del admin.
        "Cache-Control": "private, max-age=31536000, immutable",
        "CDN-Cache-Control": "no-store",  # Cloudflare no guarda caras
        "X-Content-Type-Options": "nosniff",
    }
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=cabeceras)
    return Response(content=cuerpo, media_type=tipo, headers=cabeceras)


_CERROJO_FOTO = threading.Lock()


def _poner_foto(main, profile_id, foto):
    """Cambia SOLO la foto de una ficha y guarda. `foto` ya validada y limpia; '' = quitarla. None si no hay ficha."""
    with _CERROJO_FOTO:
        cfg = main.load_config()
        fichas = cfg.get("player_profiles") or []
        ficha = next((p for p in fichas if isinstance(p, dict) and _as_str(p.get("id")).strip() == profile_id), None)
        if ficha is None:
            return None
        ficha["avatar_url"] = foto
        if foto:
            ficha["avatar_initials"] = ""  # con foto no se pintan las iniciales (como al subirla desde las fichas)
        token = os.getenv("VITE_MAPBOX_TOKEN") or os.getenv("MAPBOX_TOKEN")
        if token and cfg.get("mapbox_token") == token:
            cfg.pop("mapbox_token", None)  # un secreto del entorno no se escribe en el config.json
        main.save_config(cfg)
        _cambios_del_jugador.marcar(profile_id)
        return ficha


@router.post("/api/admin/jugador/foto")
async def admin_jugador_foto(request: Request):
    """Cambia (`foto`: imagen JPEG/PNG/WebP en data URL) o quita (`foto` vacía) la foto de perfil de UN jugador.

    `{profile_id, foto}`. Solo el organizador con sesión. La foto se valida como en «Guardar jugadores» (tipo real,
    tope de tamaño, sin EXIF/GPS). Es la misma que ve el jugador en el login y en la partida. Es reversible: el panel
    guarda la anterior (la pide a `/api/admin/foto/<id>`) y «Deshacer» vuelve a mandarla por aquí.
    """
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    if (bloqueo := _congelada(main)):
        return bloqueo

    profile_id = _as_str(data.get("profile_id")).strip()
    foto = _as_str(data.get("foto")).strip()
    if foto:
        if not _FOTO_RASTER.match(foto) or _imagenes.decodificar_data_url_de_imagen(foto) is None:
            return _error(400, "bad photo", "Eso no es una foto válida (JPEG, PNG o WebP).")
        foto = _as_str(foto_sin_metadatos(foto))
        if not foto or len(foto) > MAX_AVATAR_CHARS:
            return _error(413, "photo too large", "La foto pesa demasiado. Prueba con otra más pequeña.")
    ficha = await run_in_threadpool(_poner_foto, main, profile_id, foto)
    if ficha is None:
        return _error(404, "unknown profile", "Ese jugador no existe.")
    _auditar(request, "jugador:foto", profile_id, {"accion": "poner" if foto else "quitar"})
    return {"status": "ok", "profile_id": profile_id, "avatar_url": foto_por_url(profile_id, foto), "tiene_foto": bool(foto)}


@router.post("/api/admin/verificacion")
async def admin_verificacion(request: Request):
    """Sólo lectura: quién está marcado como verificado antes de entregar el premio (runtime/verificacion.py)."""
    import main
    from backend.app.runtime import verificacion as _verificacion

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    return {"status": "ok", "jugadores": await run_in_threadpool(_verificacion.estado, main)}


@router.post("/api/admin/verificacion/marcar")
async def admin_verificacion_marcar(request: Request):
    """«Marcar como verificado» (o `verificado: false` para deshacer): `{profile_id, verificado, nota?, op_id?}`. Queda en
    la auditoría del panel y en el historial del jugador."""
    import main
    from backend.app.runtime import verificacion as _verificacion

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return JSONResponse(status_code=403, content={"status": "error", "detail": "bad password"})
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    profile_id = _as_str(data.get("profile_id")).strip()
    ids = {_as_str((p or {}).get("id")).strip() for p in main.get_player_profiles(main.load_config())}
    if not profile_id or profile_id not in ids:
        return _error(404, "unknown profile", "Ese jugador no existe.")
    verificado = data.get("verificado") is not False
    nota = _entradas.texto_seguro(data.get("nota"), _verificacion.MAX_NOTA).strip()
    op_id = _operaciones.id_valido(data.get("op_id")) or ""
    r = await run_in_threadpool(_verificacion.marcar, main, profile_id, verificado, nota, op_id)
    if not r.get("repetida"):
        _auditar(request, "jugador:verificado" if verificado else "jugador:verificacion_deshecha", profile_id,
                 {"nota": nota} if nota else None)
    return {"status": "ok", "profile_id": profile_id, **{k: r[k] for k in ("verificado", "nota", "en", "historial")}}
