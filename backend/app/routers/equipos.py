"""Panel · Equipos (30/11): formar de 2 a 4 equipos, cómo se puntúan, congelarlos con la misión y cerrar la clasificación.

Una sola ruta con `accion` (como datos-personales): `ver`, `guardar` y `cerrar`. El servidor valida todo: equipos de 2 a
4, nombres y colores, jugadores que existen y, con la misión en marcha (alguien ya superó un nodo), no deja cambiar
quién va con quién sin `forzar` (cambiar a alguien de equipo a mitad de ruta le cambia las llaves de los cofres y la
media de dos equipos).
"""
from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool

from backend.app.routers.admin import _auditar, _autorizado, _clave_por_cambiar, _congelada, _error
from backend.app.runtime import cerradura as _cerradura
from backend.app.runtime import grupo as _grupo
from backend.app.runtime import entradas as _entradas
from backend.app.runtime import equipos as _equipos

router = APIRouter()


def _rev(eq: dict) -> str:
    """4/12: huella del reparto (equipos, nombres, colores, quién va en cuál y modo). El panel la devuelve al guardar."""
    import hashlib
    import json

    clave = {k: eq.get(k) for k in ("lista", "asignacion", "modo")}
    return hashlib.sha256(json.dumps(clave, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:16]


def _estado(main, cfg=None):
    cfg = cfg if isinstance(cfg, dict) else main.load_config()
    ids = _equipos.ids_de_perfiles(main, cfg)
    eq = _equipos.normalizar(cfg.get("equipos"), ids)
    return {
        "status": "ok",
        "equipos": eq,
        "rev": _rev(eq),
        "jugadores": [
            {"id": str(p.get("id")), "display_name": p.get("display_name") or p.get("id"),
             "color": p.get("color") or "", "avatar_initials": p.get("avatar_initials") or ""}
            for p in main.get_player_profiles(cfg)
        ],
        "bloqueados": _equipos.bloqueados(main),
        # 4/12: el cierre común (individual y equipos) y cuántos han acabado, para la confirmación del panel.
        "cierre": {**_equipos.cierre(cfg), **_acabados(main, cfg)},
        "clasificacion": _equipos.clasificacion(main, cfg),
        "cofres": _cerradura.informe(main, cfg),
        "juegos_grupo": _grupo.informe(main, cfg),
        "avisos": _grupo.avisos(main, cfg),
    }


def _acabados(main, cfg):
    total = main.count_runtime_stages()
    progreso = main.load_player_progress() or {}
    ids = _equipos.ids_de_perfiles(main, cfg)
    hechos = sum(1 for pid in ids if total > 0 and int(progreso.get(pid) or 0) >= total)
    # 06/12: quién dijo en su último latido que tiene avances sin subir (tras una caída). Cerrar con alguno lo deja
    # como «no terminado» hasta que suba: el panel lo avisa antes.
    por_subir = []
    for pid in ids:
        pendientes = main._live_positions.por_subir(pid)
        if pendientes:
            por_subir.append({"nombre": main.match_log_display_name(pid), "n": pendientes[0]})
    return {"acabados": hechos, "jugadores": len(ids), "por_subir": por_subir}


def _guardar(main, data):
    cfg = main.load_config()
    ids = _equipos.ids_de_perfiles(main, cfg)
    antes = _equipos.normalizar(cfg.get("equipos"), ids)
    pedido = data.get("equipos") if isinstance(data.get("equipos"), dict) else {}
    lista = pedido.get("lista") if isinstance(pedido.get("lista"), list) else []
    if len(lista) != 0 and not 2 <= len(lista) <= _equipos.MAX_EQUIPOS:
        return _error(400, "numero_de_equipos", "Elige sin equipos, o de 2 a 4.")
    nombres = [str((e or {}).get("nombre") or "").strip().casefold() for e in lista if isinstance(e, dict)]
    if len(nombres) != len(lista) or any(not n for n in nombres) or len(set(nombres)) != len(nombres):
        return _error(400, "nombres", "Cada equipo necesita un nombre, distinto de los demás.")
    desconocidos = sorted(set((pedido.get("asignacion") or {}).keys()) - set(ids)) if isinstance(pedido.get("asignacion"), dict) else []
    if desconocidos:
        return _error(400, "jugador_desconocido", "Hay jugadores que ya no existen: " + ", ".join(desconocidos[:5]))
    nuevo = _equipos.normalizar({**pedido, "cerrada": antes["cerrada"], "cerrada_ms": antes["cerrada_ms"]}, ids)
    if nuevo["modo"] == "peor" and not _equipos.equipos_iguales(nuevo):
        return _error(400, "peor_desigual", "«Peor por nodo» solo con equipos iguales: usa «Media» o iguala los equipos.")
    # 4/12: dos dispositivos del organizador a la vez. Cada uno guardaba el reparto ENTERO que cargó: el segundo borraba
    # sin aviso lo que había movido el primero. Con `rev` (lo que había al cargar) se avisa en vez de pisar. Un reintento
    # del mismo guardado que ya entró (poca cobertura) no es un conflicto: lo pedido ya es lo que hay.
    rev = data.get("rev")
    if isinstance(rev, str) and rev and rev != _rev(antes) and _rev(nuevo) != _rev(antes):
        return _error(
            409, "cambiado",
            "Otro dispositivo ha cambiado los equipos mientras tanto. Se cargan sus cambios: revisa y vuelve a guardar.",
        )
    cambia_reparto = (nuevo["lista"], nuevo["asignacion"]) != (antes["lista"], antes["asignacion"])
    if cambia_reparto and _equipos.bloqueados(main) and not data.get("forzar"):
        return _error(
            409, "bloqueados",
            "La misión ya está en marcha: los equipos están congelados. Cambiarlos ahora cambia las llaves de los "
            "cofres y la media de los equipos. Si de verdad hace falta, confirma el cambio.",
        )
    cfg["equipos"] = nuevo
    main.save_config(cfg)
    return _estado(main, cfg)


def _cerrar(main, data):
    """4/12: un solo cierre para la clasificación individual y la de equipos (haya equipos o no). Reversible."""
    import time

    cfg = _equipos.poner_cierre(main.load_config(), bool(data.get("cerrada", True)), int(time.time() * 1000))
    main.save_config(cfg)
    return _estado(main, cfg)


@router.post("/api/admin/equipos")
async def admin_equipos(request: Request):
    import main

    data = await _entradas.leer_cuerpo_json(request)
    if not await _autorizado(main, request, data):
        return _error(403, "bad password", "Vuelve a entrar en el panel.")
    if (bloqueo := _clave_por_cambiar(main)):
        return bloqueo
    accion = str(data.get("accion") or "ver")
    if accion == "ver":
        return await run_in_threadpool(_estado, main)
    # 4/12: cerrar la clasificación no edita la misión: vale también con la misión congelada (el día de la ruta).
    if accion != "cerrar" and (bloqueo := _congelada(main)):
        return bloqueo
    if accion == "guardar":
        respuesta = await run_in_threadpool(_guardar, main, data)
    elif accion == "cerrar":
        respuesta = await run_in_threadpool(_cerrar, main, data)
    else:
        return _error(400, "accion", "Acción desconocida.")
    ok = isinstance(respuesta, dict)
    _auditar(request, f"equipos_{accion}", "", {"forzar": bool(data.get("forzar"))}, "ok" if ok else "error")
    return respuesta
