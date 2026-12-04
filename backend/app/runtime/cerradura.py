"""Cerradura de tres llaves: el juego de grupo del cofre (30/11).

Cómo se juega (ver docs/juego-y-minijuegos.md#cerradura-de-tres-llaves):

1. Cada miembro del grupo (su equipo, o toda la misión si no hay equipos) tiene una cerradura: ◆, ● o ▲, por turnos en
   el orden de las fichas (con 5 jugadores, dos comparten ◆ y dos ●). Gana su llave, un número del 0 al 9, con un reto
   corto que ya existe (Chispas por defecto).
2. Las llaves se dicen en voz alta. Cada uno teclea las tres en SU móvil y su cofre se abre allí, sin red.
3. «Jugar su llave»: si un compañero no llega, juegas tú su reto y su llave cuesta +1 min. Una cerradura sin dueño
   (grupo de 1 o 2) se juega sin penalización.

La llave sale de una semilla del servidor (HMAC con la clave del servidor) que el móvil se baja con la misión: sin red
el móvil la saca igual, y el servidor la rehace para comprobar. El tiempo del nodo empieza al TECLEAR, no al llegar:
esperar al grupo no cuesta nada (si costase, compensaría dejar atrás al compañero y jugar su llave).

El servidor valida al sincronizar y lo dudoso se ANOTA, no se bloquea (`informe`):
* combinación que no es la del grupo;
* una llave de un compañero tecleada ANTES de que él la ganase (no pudo oírla: la sacó del móvil o probó a ciegas);
* una llave ganada lejos del cofre (GPS);
* muchos intentos fallidos.
El premio (estrellas) sólo cuenta con la apertura confirmada o pendiente de los datos de un compañero; si es dudosa se
quita sola. Nunca cambia el nodo superado ni el tiempo.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import sqlite3
import threading
from contextlib import contextmanager
from typing import Any

from backend.app.runtime import equipos as _equipos

GAME_ID = "cerradura_tres_llaves"
SIMBOLOS = ("rombo", "circulo", "triangulo")
#: Los colores de las tres cerraduras del boceto (◆ magenta, ● azul, ▲ verde): no dependen del tema.
COLORES = ("#d946ef", "#38bdf8", "#10b981")
PENALIZACION_PRESTADA_MS = 60 * 1000
#: Margen para relojes de móvil mal corregidos al comparar «abrió» con «su compañero ganó la llave».
TOLERANCIA_RELOJ_MS = 90 * 1000
#: Una llave ganada a más de radio + esto del cofre es dudosa (más la precisión del fix, hasta 60 m).
MARGEN_GPS_M = 40
FALLOS_DUDOSOS = 6
RETOS = ("spark_radar", "mastermind")
RETO_POR_DEFECTO = {
    "spark_radar": {"game_id": "spark_radar", "target_hits": 12, "time_limit_s": 30, "echo_ratio": 0.2},
    "mastermind": {"game_id": "mastermind", "code_length": 3, "symbols": 4, "max_attempts": 8, "rounds": 1,
                   "repeats": False, "penalty_s": 15},
}


def _entero(valor, defecto=0, minimo=None, maximo=None):
    try:
        n = int(valor)
    except (TypeError, ValueError, OverflowError):
        n = defecto
    if minimo is not None:
        n = max(minimo, n)
    if maximo is not None:
        n = min(maximo, n)
    return n


def normalizar_config(raw: Any) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    reto = str(raw.get("reto") or "spark_radar").strip()
    return {
        "objective": "cerradura",
        "game_id": GAME_ID,
        "completion_method": "team",
        "reto": reto if reto in RETOS else "spark_radar",
        "premio_estrellas": _entero(raw.get("premio_estrellas"), 2, 0, 5),
        "premio_equipo": _entero(raw.get("premio_equipo"), 1, 0, 3),
    }


def es_cerradura(node: Any) -> bool:
    from backend.app.runtime.evidencia import _game_id

    return isinstance(node, dict) and _game_id(node) == GAME_ID


# ---------------------------------------------------------------------------
# Llaves
# ---------------------------------------------------------------------------


def semilla(secreto: str, node_id: Any, equipo: str, simbolo: int) -> str:
    texto = f"cofre:{node_id}:{equipo or '*'}:{SIMBOLOS[simbolo]}"
    return hmac.new(str(secreto).encode("utf-8"), texto.encode("utf-8"), hashlib.sha256).hexdigest()[:16]


def llave(sem: str) -> int:
    """La llave (0-9) de una semilla. El móvil hace lo mismo (cerradura.ts: `llaveDeSemilla`)."""
    return int(hashlib.sha256(f"{sem}:llave".encode("utf-8")).hexdigest()[:8], 16) % 10


def cerraduras(miembros: list[str]) -> list[list[str]]:
    """Quién tiene cada cerradura: por turnos en el orden de las fichas."""
    return [miembros[i::3] for i in range(3)]


def _secreto(main) -> str:
    return main.get_session_signing_secret()


def _grupo(main, cfg, pid):
    eq = _equipos.de_la_config(cfg)
    perfiles = _equipos.ids_de_perfiles(main, cfg)
    return _equipos.grupo_de(eq, perfiles, pid)


def proyectar(config: dict, node_id: Any, player_id: Any) -> dict:
    """Lo que el móvil necesita para jugar el cofre sin red: su cerradura, los dueños de cada una y sus semillas."""
    import main

    cfg = main.load_config()
    pid = str(player_id or "")
    equipo, miembros = _grupo(main, cfg, pid)
    nombres = {str(p.get("id")): p.get("display_name") or p.get("id") for p in main.get_player_profiles(cfg)}
    duenos = cerraduras(miembros)
    mio = next((i for i, d in enumerate(duenos) if pid in d), 0)
    secreto = _secreto(main)
    base = normalizar_config(config)
    return {
        **base,
        "reto_config": dict(RETO_POR_DEFECTO[base["reto"]]),
        "equipo": equipo,
        "mio": mio,
        "penalizacion_prestada_s": PENALIZACION_PRESTADA_MS // 1000,
        "cerraduras": [
            {
                "simbolo": SIMBOLOS[i],
                "color": COLORES[i],
                "duenos": [{"id": d, "nombre": nombres.get(d, d)} for d in duenos[i]],
                "libre": not duenos[i],
                "semilla": semilla(secreto, node_id, equipo, i),
            }
            for i in range(3)
        ],
    }


def combinacion_esperada(main, node_id, pid) -> list[int]:
    equipo, _ = _grupo(main, main.load_config(), pid)
    secreto = _secreto(main)
    return [llave(semilla(secreto, node_id, equipo, i)) for i in range(3)]


def _cofre(evidencia) -> dict:
    return evidencia.get("cofre") if isinstance(evidencia, dict) and isinstance(evidencia.get("cofre"), dict) else {}


def _prestadas(cofre: dict) -> list[int]:
    salida = []
    for s in cofre.get("prestadas") or []:
        i = _entero(s, -1)
        if 0 <= i < 3 and i not in salida:
            salida.append(i)
    return salida[:2]


def penalizacion_minima(evidencia) -> int:
    """+1 min por cada llave de un compañero jugada por ti (como mucho dos). `max`, no suma: el móvil ya la incluye."""
    return PENALIZACION_PRESTADA_MS * len(_prestadas(_cofre(evidencia)))


# ---------------------------------------------------------------------------
# Lo que llega del móvil (SQLite, junto a los eventos)
# ---------------------------------------------------------------------------

_CERROJO = threading.Lock()
_LISTOS: set = set()


def _ruta() -> str:
    from backend.app.runtime import desbloqueos_glue

    return desbloqueos_glue.db_path()


@contextmanager
def _conexion():
    ruta = _ruta()
    os.makedirs(os.path.dirname(os.path.abspath(ruta)) or ".", exist_ok=True)
    conn = sqlite3.connect(ruta, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 5000")
    try:
        clave = os.path.abspath(ruta)
        if clave not in _LISTOS:
            with _CERROJO:
                conn.execute(
                    """CREATE TABLE IF NOT EXISTS cofres (
                        nodo TEXT NOT NULL,
                        jugador TEXT NOT NULL,
                        equipo TEXT NOT NULL DEFAULT '',
                        simbolo INTEGER NOT NULL DEFAULT 0,
                        llave_ms INTEGER,
                        llave_lejos INTEGER NOT NULL DEFAULT 0,
                        abierto_ms INTEGER,
                        combinacion_ok INTEGER NOT NULL DEFAULT 0,
                        prestadas TEXT NOT NULL DEFAULT '[]',
                        fallos INTEGER NOT NULL DEFAULT 0,
                        PRIMARY KEY (nodo, jugador)
                    )"""
                )
                _LISTOS.add(clave)
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _distancia_m(lat1, lon1, lat2, lon2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * 6371000 * math.asin(min(1.0, math.sqrt(a)))


def _lejos(node: dict, evidencia) -> bool:
    """¿La muestra de GPS real más cercana queda fuera del radio + margen? Sin GPS real, no se sabe: no es dudosa."""
    from backend.app.runtime.evidencia import muestras_gps

    loc = node.get("location") if isinstance(node.get("location"), dict) else {}
    try:
        lat, lon, radio = float(loc.get("lat")), float(loc.get("lon")), float(loc.get("radius_m") or 30)
    except (TypeError, ValueError):
        return False
    reales = [m for m in muestras_gps(evidencia) if m.get("src") == "real"]
    if not reales:
        return False
    return min(
        _distancia_m(lat, lon, m["lat"], m["lon"]) - min(60.0, float(m.get("acc") or 0)) for m in reales
    ) > radio + MARGEN_GPS_M


def anotar_llave(main, pid: str, node_id: str, simbolo: Any, ganada_ms: int, evidencia=None) -> None:
    """Un `llave_ganada` de la cola: su llave (no las que juega por otro) y si la ganó junto al cofre."""
    node = next((s for s in main.get_runtime_stages() if str(s.get("id")) == str(node_id)), None)
    if not es_cerradura(node) or not ganada_ms:
        return
    equipo, miembros = _grupo(main, main.load_config(), pid)
    duenos = cerraduras(miembros)
    i = _entero(simbolo, -1)
    if not (0 <= i < 3) or pid not in duenos[i]:
        return
    lejos = 1 if _lejos(node, evidencia) else 0
    with _conexion() as conn:
        conn.execute(
            """INSERT INTO cofres (nodo, jugador, equipo, simbolo, llave_ms, llave_lejos) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(nodo, jugador) DO UPDATE SET
                 equipo = excluded.equipo, simbolo = excluded.simbolo, llave_lejos = excluded.llave_lejos,
                 llave_ms = CASE WHEN cofres.llave_ms IS NULL OR excluded.llave_ms < cofres.llave_ms
                                 THEN excluded.llave_ms ELSE cofres.llave_ms END""",
            (str(node_id), pid, equipo, i, int(ganada_ms), lejos),
        )


def anotar_apertura(main, pid: str, node: dict, evidencia, abierto_ms: int) -> list[dict]:
    """El cofre abierto (el avance ya aceptado). Devuelve los hallazgos que se saben YA (los del grupo, en `informe`)."""
    cofre = _cofre(evidencia)
    node_id = str(node.get("id"))
    equipo, miembros = _grupo(main, main.load_config(), pid)
    duenos = cerraduras(miembros)
    mio = next((i for i, d in enumerate(duenos) if pid in d), 0)
    tecleada = [_entero(x, -1) for x in (cofre.get("combinacion") or [])][:3]
    ok = tecleada == combinacion_esperada(main, node_id, pid)
    fallos = _entero(cofre.get("fallos"), 0, 0, 999)
    propia_ms = _entero((cofre.get("llaves_ms") or {}).get(str(mio)) if isinstance(cofre.get("llaves_ms"), dict) else 0)
    with _conexion() as conn:
        conn.execute(
            """INSERT INTO cofres (nodo, jugador, equipo, simbolo, llave_ms, abierto_ms, combinacion_ok, prestadas, fallos)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(nodo, jugador) DO UPDATE SET
                 equipo = excluded.equipo, simbolo = excluded.simbolo, abierto_ms = excluded.abierto_ms,
                 combinacion_ok = excluded.combinacion_ok, prestadas = excluded.prestadas, fallos = excluded.fallos,
                 llave_ms = COALESCE(cofres.llave_ms, excluded.llave_ms)""",
            (node_id, pid, equipo, mio, propia_ms or None, int(abierto_ms), int(ok), json.dumps(_prestadas(cofre)), fallos),
        )
    hallazgos = []
    if not ok:
        hallazgos.append({"reason": "cofre_combinacion_incorrecta", "severity": "suspicion", "evidence": {"node_id": node_id}})
    if fallos >= FALLOS_DUDOSOS:
        hallazgos.append({"reason": "cofre_muchos_intentos", "severity": "info", "evidence": {"fallos": fallos}})
    return hallazgos


# ---------------------------------------------------------------------------
# Revisión del grupo y premio
# ---------------------------------------------------------------------------


def revisar(filas: list[dict], miembros: list[str], pasados: Any = ()) -> dict:
    """Estado de cada apertura de UN cofre y UN grupo (pura).

    `filas`: [{jugador, simbolo, llave_ms, llave_lejos, abierto_ms, combinacion_ok, prestadas: [i]}].
    `pasados`: los miembros que ya dejaron atrás este cofre (lo abrieron o van por un nodo posterior).
    Devuelve {jugador: {estado: confirmado|pendiente|dudoso, motivos: [...]}, "completo": bool}.
    """
    duenos = cerraduras(miembros)
    por_jugador = {f["jugador"]: f for f in filas}
    salida: dict[str, Any] = {}
    for f in filas:
        if not f.get("abierto_ms"):
            continue
        motivos, pendiente = [], False
        if not f.get("combinacion_ok"):
            motivos.append("combinacion")
        if f.get("llave_lejos"):
            motivos.append("llave_lejos")
        prestadas = set(f.get("prestadas") or [])
        for i in range(3):
            if i == f.get("simbolo") or i in prestadas or not duenos[i]:
                continue
            ganadas = [por_jugador[d] for d in duenos[i] if d in por_jugador and por_jugador[d].get("llave_ms")]
            if not ganadas:
                # 4/12: si TODOS sus dueños ya pasaron el cofre sin ganarla, esa llave no la oyó de nadie: la jugó él sin
                # marcarla como prestada (sin el +1 min). Antes quedaba «pendiente» para siempre, con premio.
                if all(d in pasados for d in duenos[i]):
                    motivos.append("llave_sin_ganar")
                else:
                    pendiente = True  # aún no han llegado los datos del compañero
                continue
            primera = min(ganadas, key=lambda g: g["llave_ms"])
            if primera["llave_ms"] > f["abierto_ms"] + TOLERANCIA_RELOJ_MS:
                motivos.append("antes_de_tiempo")
            elif primera.get("llave_lejos") and all(g.get("llave_lejos") for g in ganadas):
                motivos.append("llave_lejos")
        estado = "dudoso" if motivos else ("pendiente" if pendiente else "confirmado")
        salida[f["jugador"]] = {"estado": estado, "motivos": sorted(set(motivos))}
    # Cofre de grupo completo: todos lo abrieron y ninguna apertura es dudosa.
    salida["completo"] = bool(miembros) and all(m in salida and salida[m]["estado"] != "dudoso" for m in miembros)
    return salida


def _filas(conn, reinicios: dict) -> list[dict]:
    salida = []
    for r in conn.execute("SELECT * FROM cofres"):
        f = dict(r)
        try:
            f["prestadas"] = [int(x) for x in json.loads(f.get("prestadas") or "[]")]
        except (TypeError, ValueError):
            f["prestadas"] = []
        corte = reinicios.get(f["jugador"]) or 0
        if corte and (f.get("abierto_ms") or f.get("llave_ms") or 0) < corte:
            continue  # de una partida anterior al reinicio de ese jugador
        salida.append(f)
    return salida


def informe(main, cfg=None) -> list[dict]:
    """Cada cofre de la misión, por grupo: quién lo abrió y con qué estado (lo enseña el panel y da el premio)."""
    cfg = cfg if isinstance(cfg, dict) else main.load_config()
    from backend.app.runtime.evidencia import _config_del_nodo

    nodos = {str(s.get("id")): s for s in main.get_runtime_stages() if es_cerradura(s)}
    if not nodos:
        return []
    perfiles = _equipos.ids_de_perfiles(main, cfg)
    eq = _equipos.de_la_config(cfg)
    inventario = main.load_inventory_state()
    indices = {str(s.get("id")): i for i, s in enumerate(main.get_runtime_stages())}
    niveles = {p: _entero(main.get_player_progress_level(p, 0), 0) for p in perfiles}
    try:
        with _conexion() as conn:
            filas = _filas(conn, {p: main._marca_de(inventario.get(p), "progress_reset_at") for p in perfiles})
    except sqlite3.Error:
        return []
    salida = []
    for node_id, node in nodos.items():
        config = normalizar_config(_config_del_nodo(node))
        grupos: dict[str, list[str]] = {}
        for p in perfiles:
            e, miembros = _equipos.grupo_de(eq, perfiles, p)
            grupos.setdefault(e, miembros)
        for equipo, miembros in grupos.items():
            del_grupo = [f for f in filas if f["nodo"] == node_id and f["jugador"] in miembros]
            pasados = {f["jugador"] for f in del_grupo if f.get("abierto_ms")} | {
                p for p in miembros if niveles.get(p, 0) > indices.get(node_id, 10**9)
            }
            estado = revisar(del_grupo, miembros, pasados)
            salida.append({
                "nodo": node_id, "titulo": (node.get("presentation") or {}).get("title") or node.get("title") or "",
                "equipo": equipo, "miembros": miembros, "completo": estado.pop("completo"),
                "aperturas": estado, "premio_estrellas": config["premio_estrellas"], "premio_equipo": config["premio_equipo"],
            })
    return salida


def estrellas_de_cofres(main, pid: str, cfg=None) -> int:
    """Estrellas ganadas en cofres: apertura confirmada o pendiente (+ el premio de cofre completo del grupo)."""
    total = 0
    for c in informe(main, cfg):
        a = c["aperturas"].get(str(pid))
        if a and a["estado"] != "dudoso":
            total += c["premio_estrellas"] + (c["premio_equipo"] if c["completo"] else 0)
    return total

