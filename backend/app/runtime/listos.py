"""Panel «¿Listo para salir?» (30/11): el parte de preparación de cada móvil y lo que ve el organizador.

El móvil manda un PARTE pequeño (unos 200 bytes) por la cola de eventos de siempre (`type: "preparacion"`): cuánto
tiene descargado, versión de la app, plan del mapa, personajes, sesión, permisos y almacenamiento persistente, medido
a una hora del móvil (la del evento, ya corregida con su desfase) y con la versión de la misión que tenía. Aquí se
guarda el último de cada jugador y se sirve al panel por DIFERENCIAS:

- `since` (la `s` de la respuesta anterior, hora del servidor en ms): sólo vuelven las filas que cambiaron después y
  los «último contacto» que se renovaron. Sin cambios, la respuesta es `{"s": …}`.
- `h` (huella de la lista de jugadores) y `mr` (misión que ya tiene el panel): sólo se repiten si cambian.

Idempotente: un parte se guarda sólo si es MÁS NUEVO (hora medida) que el que hay, así que un reenvío (respuesta
perdida, la cola que repite) o un parte viejo que llega tarde no pisan nada. Sin datos personales: sólo cifras.

«Último contacto» = lo más reciente de: el latido (`positions.last_seen`, ya guardado), la cola o la caja negra
(`tocar`, en memoria) y la llegada del propio parte.
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from typing import Any

DOCUMENTO = "preparacion"
#: Lo que se acepta del parte: clave -> (tipo, tope). Lo demás se tira.
_CLAVES: dict[str, tuple[type, int]] = {
    "v": (str, 24),  # versión de la app
    "mr": (str, 16),  # versión de la misión con la que se midió
    "a": (int, 100),  # % de la app
    "m": (int, 100),  # % de la misión
    "t": (int, 100),  # % del mapa
    "z": (int, 22),  # zoom máximo del plan del mapa guardado
    "mc": (int, 1),  # plan del mapa completo
    "pj": (int, 999),  # personajes que faltan por bajar
    "s": (int, 1),  # PIN o sesión válida
    "pu": (int, 1),  # permiso de ubicación (1 sí, 0 no, null sin saber)
    "pc": (int, 1),  # cámara
    "pm": (int, 1),  # movimiento (brújula)
    "ps": (int, 1),  # almacenamiento persistente
    "ab": (str, 24),  # segundos en abrirse la última vez: «comprobado/mapa listo/dentro»
}
_CANDADO = threading.Lock()
#: Última señal de la cola o de la caja negra por jugador (s del servidor).
#: ponytail: en memoria y por proceso; tras reiniciar quedan el latido y el parte, que sí se guardan.
_CONTACTO: dict[str, int] = {}


def _ahora_ms() -> int:
    return int(time.time() * 1000)


def _ruta(main) -> str:
    return os.path.join(main.DATA_DIR, "preparacion.json")


def _leer(main) -> dict[str, Any]:
    doc = main.load_document(_ruta(main), DOCUMENTO, {})
    return doc if isinstance(doc, dict) else {}


def parte_limpio(payload: Any) -> dict[str, Any]:
    payload = payload if isinstance(payload, dict) else {}
    limpio: dict[str, Any] = {}
    for clave, (tipo, tope) in _CLAVES.items():
        if clave not in payload:
            continue
        valor = payload.get(clave)
        if valor is None:
            limpio[clave] = None
        elif tipo is str:
            limpio[clave] = str(valor).strip()[:tope]
        else:
            try:
                limpio[clave] = max(0, min(tope, int(float(valor))))
            except (TypeError, ValueError, OverflowError):
                pass
    return limpio


def tocar(profile_id: str) -> None:
    """Llegó algo de este móvil (cola o caja negra): cuenta como contacto."""
    if profile_id:
        _CONTACTO[str(profile_id)] = int(time.time())


def guardar_parte(main, profile_id: str, payload: Any, medido_ms: int | None) -> bool:
    """Guarda el parte si es más nuevo que el que hay. Devuelve si cambió algo."""
    profile_id = str(profile_id or "").strip()
    if not profile_id:
        return False
    with _CANDADO:
        ahora = _ahora_ms()
        # Un reloj adelantado no puede dejar un parte «del futuro» que tape a los siguientes.
        medido = min(int(medido_ms or ahora), ahora)
        doc = _leer(main)
        jugadores = doc.setdefault("j", {})
        previo = jugadores.get(profile_id) if isinstance(jugadores.get(profile_id), dict) else {}
        if int(previo.get("t") or 0) >= medido:
            return False
        jugadores[profile_id] = {
            **{k: previo[k] for k in ("vi", "vo") if k in previo},
            "d": parte_limpio(payload),
            "t": medido,
            "r": ahora,
            "c": ahora,
        }
        main.save_document(_ruta(main), DOCUMENTO, doc)
    return True


def marcar_visto(main, profile_id: str, hora_ms: Any, op_id: str) -> dict[str, Any]:
    """«Lo he visto en su móvil»: la comprobación a mano, con la hora del organizador. Idempotente por `op_id`."""
    with _CANDADO:
        ahora = _ahora_ms()
        try:
            hora = int(hora_ms)
        except (TypeError, ValueError, OverflowError):
            hora = ahora
        hora = max(0, min(hora, ahora + 60_000))
        doc = _leer(main)
        jugadores = doc.setdefault("j", {})
        previo = jugadores.get(profile_id) if isinstance(jugadores.get(profile_id), dict) else {}
        if op_id and previo.get("vo") == op_id:
            return {"status": "ok", "repetida": True, "vi": previo.get("vi")}
        visto = max(int(previo.get("vi") or 0), hora)
        jugadores[profile_id] = {**previo, "vi": visto, "vo": op_id, "c": ahora}
        main.save_document(_ruta(main), DOCUMENTO, doc)
    return {"status": "ok", "repetida": False, "vi": visto}


def _huella(valor: Any) -> str:
    crudo = json.dumps(valor, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha1(crudo.encode("utf-8")).hexdigest()[:10]


def puerta(main, cfg) -> str:
    """03/12: la entrada y la salida en una cadena corta: `<k>|<salida>|<código de salida>`. k = 0 sin clave, 1 con clave,
    2 con clave fijada por el entorno (vuelve al reiniciar el servidor). Así el panel sabe qué ofrecer sin bajar la vista
    general. 04/12: el código de salida (6 cifras, ver codigo_de_salida.py) sólo lo ve el panel."""
    from backend.app.runtime import codigo_de_salida as _codigo_de_salida

    k = (2 if getattr(main, "CLAVE_TEMPORAL", "") else 1) if main.mission_gate_enabled() else 0
    codigo = (_codigo_de_salida.asegurar(main) or {}).get("codigo", "")
    return f"{k}|{str(cfg.get('mission_launch_at') or '').strip()[:40]}|{codigo}"


def panel(main, since: Any = 0, huella: Any = "", mr: Any = "", version: str = "", pk: Any = "") -> dict[str, Any]:
    """Lo que cambió desde `since` (ver arriba). Índices en vez de ids: `jug` da la lista y su orden. `pk` = la puerta que
    ya tiene el panel: sólo se repite si cambió."""
    try:
        desde = max(0, int(since or 0))
    except (TypeError, ValueError, OverflowError):
        desde = 0
    cfg = main.load_config()
    revision = str(main.mission_revision(cfg) or "")[:16]
    with _CANDADO:
        ahora = _ahora_ms()
        doc = _leer(main)
        mision = doc.get("m") if isinstance(doc.get("m"), dict) else {}
        if mision.get("rev") != revision:
            # «Misión cambiada a las…»: la primera vez que se ve la nueva (sin una anterior no hay cambio que contar).
            doc["m"] = {"rev": revision, "desde": ahora // 1000 if mision.get("rev") else 0}
            main.save_document(_ruta(main), DOCUMENTO, doc)
            mision = doc["m"]
    jugadores = doc.get("j") if isinstance(doc.get("j"), dict) else {}

    lista = [[str(p.get("id")), str(p.get("display_name") or p.get("id"))]
             for p in main.get_player_profiles(cfg) if p.get("id")]
    indice = {pid: i for i, (pid, _) in enumerate(lista)}
    salida: dict[str, Any] = {"s": ahora}
    estado_puerta = puerta(main, cfg)
    if estado_puerta != pk:
        salida["pk"] = estado_puerta
    h = _huella(lista)
    if h != huella:
        salida["h"] = h
        salida["jug"] = lista
        desde = 0  # lista nueva: todo de nuevo (los índices cambian)
    if revision != mr or desde == 0:
        salida["mr"] = revision
        salida["mc"] = int(mision.get("desde") or 0)
        salida["v"] = version

    from backend.app.runtime import grupo as _grupo

    de_equipos = _grupo.avisos(main, cfg)
    if de_equipos:
        salida["ge"] = de_equipos  # 01/01: juegos de grupo con los equipos sin hacer

    filas = []
    for pid, e in jugadores.items():
        if pid in indice and isinstance(e, dict) and int(e.get("c") or 0) >= desde:
            filas.append({"i": indice[pid], **{k: e[k] for k in ("t", "d", "vi") if e.get(k) is not None}})
    if filas:
        salida["f"] = filas

    posiciones = main.load_live_positions()
    ahora_s = ahora // 1000
    contactos = []
    for pid, i in indice.items():
        e = jugadores.get(pid) if isinstance(jugadores.get(pid), dict) else {}
        pos = posiciones.get(pid) if isinstance(posiciones.get(pid), dict) else {}
        ultimo = max(int(pos.get("last_seen") or 0), _CONTACTO.get(pid, 0), int(e.get("r") or 0) // 1000)
        # 2 s de solape: un latido que se escribe justo mientras se lee no se pierde (repetirlo no cuesta nada).
        if ultimo and ultimo * 1000 >= desde - 2000:
            contactos.append([i, max(0, ahora_s - ultimo)])
    if contactos:
        salida["c"] = contactos
    return salida
