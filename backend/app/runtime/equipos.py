"""Equipos (2 a 4) y su clasificación, calculada a partir de la individual.

El `team_id` de los eventos sigue siendo el propio jugador (no se toca). El equipo vive aparte, en la configuración:

    cfg["equipos"] = {
        "lista": [{"id", "nombre", "color"}, ...],   # 0 o de 2 a 4 equipos (4/12: 4, para 15 jugadores en equipos de 3-4)
        "modo": "media" | "peor",                    # cómo se junta el tiempo del equipo
        "asignacion": {profile_id: equipo_id},
        "cerrada": bool, "cerrada_ms": int,           # «Cerrar clasificación» del organizador
    }

No va dentro de cada ficha de `player_profiles`: el guardado de jugadores del panel reescribe las fichas enteras y se
llevaría el campo por delante.

Reglas (revisión de diseño del 30/11, ver docs/juego-y-minijuegos.md#equipos):

* **media** (por defecto): tiempo del equipo = media de los totales de sus jugadores. Justo con equipos de distinto
  tamaño; todos cuentan.
* **peor**: por cada nodo cuenta el más lento del equipo. Exigente; con equipos de distinto tamaño castiga al grande.
* Mientras se juega, lo que a alguien le falta se estima con la **mediana** de quienes ya lo hicieron (de todos los
  equipos): así se comparan equipos con distinto avance sin premiar al que va por detrás.
* Al cerrar, quien no acabó paga en cada nodo que le falta `max(mediana + 2 min, el más lento + 1 min)`: no acabar
  nunca sale mejor que ir lento, ni siquiera que el más lento de todos.
* Definitiva cuando todos han acabado (su último nodo ya está en el servidor), o cuando el organizador la cierra.
"""
from __future__ import annotations

import random
import re
import unicodedata
from typing import Any, Iterable

#: Los colores de los bocetos (azul, ámbar, magenta) y los nombres de ejemplo.
COLORES = ("#38bdf8", "#f59e0b", "#d946ef", "#f43f5e")
NOMBRES = ("Faro", "Castro", "Ría", "Muíño")
#: 4/12: de 2 a 4 equipos.
MAX_EQUIPOS = 4
MODOS = ("media", "peor")
#: Quien no acaba: mediana + 2 min, y nunca menos que el más lento de ese nodo + 1 min.
EXTRA_NO_ACABA_MS = 2 * 60 * 1000
SOBRE_EL_MAS_LENTO_MS = 60 * 1000

_ID = re.compile(r"[^a-z0-9_-]+")
_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def _texto(valor: Any, tope: int) -> str:
    return str(valor if valor is not None else "").strip()[:tope]


def _slug(valor: Any) -> str:
    sin_tildes = "".join(c for c in unicodedata.normalize("NFKD", _texto(valor, 40).lower()) if not unicodedata.combining(c))
    return _ID.sub("-", sin_tildes).strip("-")[:24]


def normalizar(raw: Any, ids_de_jugadores: Iterable[str] | None = None) -> dict:
    """La config de equipos saneada. Con menos de 2 equipos no hay equipos (`lista` vacía)."""
    raw = raw if isinstance(raw, dict) else {}
    lista, vistos = [], set()
    for i, bruto in enumerate((raw.get("lista") or [])[:MAX_EQUIPOS] if isinstance(raw.get("lista"), list) else []):
        bruto = bruto if isinstance(bruto, dict) else {}
        nombre = _texto(bruto.get("nombre"), 24) or NOMBRES[i]
        ident = _slug(bruto.get("id")) or _slug(nombre) or f"e{i + 1}"
        while ident in vistos:
            ident = f"{ident}-{i + 1}"[:24]
        vistos.add(ident)
        color = _texto(bruto.get("color"), 7)
        lista.append({"id": ident, "nombre": nombre, "color": color if _COLOR.match(color) else COLORES[i]})
    if len(lista) < 2:
        lista = []
    validos = {e["id"] for e in lista}
    jugadores = set(ids_de_jugadores) if ids_de_jugadores is not None else None
    asignacion = {}
    for pid, eid in (raw.get("asignacion") or {}).items() if isinstance(raw.get("asignacion"), dict) else []:
        pid, eid = _texto(pid, 120), _texto(eid, 24)
        if eid in validos and (jugadores is None or pid in jugadores):
            asignacion[pid] = eid
    modo = raw.get("modo") if raw.get("modo") in MODOS else "media"
    cerrada = bool(raw.get("cerrada")) and bool(lista)
    return {
        "lista": lista,
        "modo": modo,
        "asignacion": asignacion,
        "cerrada": cerrada,
        "cerrada_ms": int(raw.get("cerrada_ms") or 0) if cerrada else 0,
    }


def equipos_iguales(eq: dict) -> bool:
    """¿Todos los equipos tienen el mismo número de jugadores (y alguno)? «Peor por nodo» sólo vale así: con equipos
    desiguales castiga al grande (con 5 es más fácil tener a alguien lento que con 4)."""
    cuenta = [list(eq.get("asignacion", {}).values()).count(e["id"]) for e in eq.get("lista") or []]
    return bool(cuenta) and min(cuenta) > 0 and len(set(cuenta)) == 1


def cierre(cfg: dict) -> dict:
    """4/12: «Cerrar clasificación» es UNO para la individual y la de equipos: `cfg["clasificacion_cerrada"]`. Una
    configuración de antes lo tenía dentro de los equipos (`equipos.cerrada`): también cuenta."""
    cfg = cfg if isinstance(cfg, dict) else {}
    comun = cfg.get("clasificacion_cerrada") if isinstance(cfg.get("clasificacion_cerrada"), dict) else {}
    viejo = cfg.get("equipos") if isinstance(cfg.get("equipos"), dict) else {}
    origen = comun if comun.get("cerrada") else viejo
    cerrada = bool(origen.get("cerrada"))
    return {"cerrada": cerrada, "cerrada_ms": int(origen.get("cerrada_ms") or 0) if cerrada else 0}


def poner_cierre(cfg: dict, cerrar: bool, ahora_ms: int) -> dict:
    """La config con el cierre común puesto o quitado (y el de dentro de los equipos, viejo, siempre fuera)."""
    cfg = dict(cfg or {})
    cfg["clasificacion_cerrada"] = {"cerrada": bool(cerrar), "cerrada_ms": int(ahora_ms) if cerrar else 0}
    if isinstance(cfg.get("equipos"), dict):
        cfg["equipos"] = {**cfg["equipos"], "cerrada": False, "cerrada_ms": 0}
    return cfg


def de_la_config(cfg: dict) -> dict:
    return normalizar((cfg or {}).get("equipos"))


def hay_equipos(eq: dict) -> bool:
    return len(eq.get("lista") or []) >= 2


def repartir(ids: list[str], equipos: list[str], semilla: Any = None) -> dict:
    """Reparto al azar y equilibrado (5/5/4): se barajan los jugadores y se reparten por turnos."""
    orden = list(ids)
    random.Random(semilla).shuffle(orden)
    return {pid: equipos[i % len(equipos)] for i, pid in enumerate(orden)} if equipos else {}


def grupo_de(eq: dict, perfiles: list[str], pid: str) -> tuple[str, list[str]]:
    """(equipo, miembros en el orden de las fichas). Sin equipos el grupo es toda la misión.

    4/12: con equipos, quien se quedó SIN equipo (dado de alta después de repartir) juega solo (`solo:<id>`). Antes su
    grupo era toda la misión: su cofre contaba a los de los equipos y sus estrellas de cofre salían dos veces."""
    if hay_equipos(eq):
        mio = eq["asignacion"].get(pid, "")
        if mio:
            return mio, [p for p in perfiles if eq["asignacion"].get(p) == mio]
        return f"solo:{pid}", [pid]
    return "", list(perfiles)


# ---------------------------------------------------------------------------
# Clasificación por equipos (pura: se prueba sin servidor)
# ---------------------------------------------------------------------------


def _mediana(valores: list[int]) -> int:
    v = sorted(valores)
    n = len(v)
    if not n:
        return 0
    return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) // 2


def estimaciones(jugadores: list[dict], total_nodos: int) -> dict:
    """Por nodo: (mediana, el más lento) de quienes ya lo superaron, de todos los equipos.

    Un nodo que nadie ha hecho aún se estima con la mediana de las medianas conocidas (un nodo «típico» de esta
    ruta): igual para todos los equipos, así que no ordena a nadie por delante de nadie.
    """
    por_nodo: dict[int, list[int]] = {}
    for j in jugadores:
        for i in range(min(int(j.get("nivel") or 0), total_nodos)):
            ms = (j.get("tiempos") or {}).get(i)
            if isinstance(ms, int) and ms > 0:
                por_nodo.setdefault(i, []).append(ms)
    medianas = {i: _mediana(v) for i, v in por_nodo.items()}
    tipico = _mediana(list(medianas.values()))
    return {i: (medianas.get(i, tipico), max(por_nodo[i]) if i in por_nodo else tipico) for i in range(total_nodos)}


def _vector(j: dict, total_nodos: int, est: dict, cerrada: bool) -> tuple[list[int], int]:
    """Tiempo de cada nodo (lo hecho y, lo que falta, estimado) y lo que no es de ningún nodo (penalizaciones…)."""
    nivel = min(int(j.get("nivel") or 0), total_nodos)
    tiempos = j.get("tiempos") or {}
    abandona = cerrada and not j.get("terminado")
    v = []
    for i in range(total_nodos):
        if i < nivel:
            ms = tiempos.get(i)
            v.append(ms if isinstance(ms, int) and ms > 0 else 0)
        else:
            mediana, lento = est.get(i, (0, 0))
            v.append(max(mediana + EXTRA_NO_ACABA_MS, lento + SOBRE_EL_MAS_LENTO_MS) if abandona else mediana)
    hecho = sum(v[:nivel])
    # Con signo: el tiempo devuelto por fallos de la app y el ajuste negativo del panel RESTAN. Con `max(0, …)` la
    # clasificación de equipos los ignoraba y no cuadraba con la individual (`total_ms` ya es >= 0).
    extra = int(j.get("total_ms") or 0) - hecho if j.get("total_ms") is not None else 0
    return v, extra


def clasificar(eq: dict, jugadores: list[dict], total_nodos: int, ahora_ms: int) -> dict:
    """La clasificación de equipos.

    `jugadores`: [{user, nombre, equipo, nivel, terminado, total_ms, tiempos: {indice: ms}, al_dia, visto_ms}].
    `total_ms` es el total individual de siempre (nodos + penalizaciones); lo que no es de ningún nodo se suma tal cual.
    """
    est = estimaciones(jugadores, total_nodos)
    cerrada = bool(eq.get("cerrada"))
    # «Peor por nodo» sólo con equipos iguales; si dejaron de serlo (alguien borrado), vale la media.
    cuenta = [sum(1 for j in jugadores if j.get("equipo") == e["id"]) for e in eq.get("lista") or []]
    modo = "peor" if eq.get("modo") == "peor" and cuenta and min(cuenta) > 0 and len(set(cuenta)) == 1 else "media"
    con_equipo = [j for j in jugadores if j.get("equipo")]
    # Quien acabó ya está al día: su último nodo llegó al servidor, y la cola sube en orden. Pedirle además el latido
    # «en línea» dejaba la clasificación provisional para siempre en cuanto un móvil se guardaba en el bolsillo.
    definitiva = cerrada or (bool(con_equipo) and all(j.get("terminado") for j in con_equipo))
    filas = []
    for e in eq.get("lista") or []:
        miembros = [j for j in jugadores if j.get("equipo") == e["id"]]
        fila = {
            "id": e["id"], "nombre": e["nombre"], "color": e["color"],
            "miembros": [j["user"] for j in miembros],
            "al_dia": sum(1 for j in miembros if j.get("terminado") or j.get("al_dia")),
            "terminados": sum(1 for j in miembros if j.get("terminado")),
            "faltan": [
                {"user": j["user"], "nombre": j.get("nombre") or j["user"], "visto_ms": int(j.get("visto_ms") or 0),
                 "nodo": min(int(j.get("nivel") or 0), total_nodos) + 1}
                for j in miembros if not (j.get("terminado") or j.get("al_dia"))
            ],
            "tiempo_ms": None,
        }
        if miembros:
            vectores = [_vector(j, total_nodos, est, cerrada) for j in miembros]
            if modo == "peor":
                por_nodo = sum(max(v[i] for v, _ in vectores) for i in range(total_nodos))
                fila["tiempo_ms"] = por_nodo + round(sum(x for _, x in vectores) / len(vectores))
            else:
                fila["tiempo_ms"] = round(sum(sum(v) + x for v, x in vectores) / len(vectores))
            fila["estimado"] = any(not j.get("terminado") for j in miembros)
        filas.append(fila)
    filas.sort(key=lambda f: (f["tiempo_ms"] is None, f["tiempo_ms"] or 0, f["nombre"].casefold()))
    mejor = next((f["tiempo_ms"] for f in filas if f["tiempo_ms"] is not None), None)
    for puesto, f in enumerate(filas, 1):
        f["puesto"] = puesto
        f["diferencia_ms"] = (f["tiempo_ms"] - mejor) if f["tiempo_ms"] is not None and mejor is not None else None
    # Sin la hora: con ella el cuerpo cambiaba en cada petición y el ETag nunca daba 304 (el móvil pone la suya al recibir).
    return {"activos": True, "modo": modo, "definitiva": definitiva, "cerrada": cerrada, "equipos": filas}


# ---------------------------------------------------------------------------
# Con el servidor
# ---------------------------------------------------------------------------


def ids_de_perfiles(main, cfg) -> list[str]:
    return [str(p.get("id") or "").strip() for p in main.get_player_profiles(cfg) if str(p.get("id") or "").strip()]


def bloqueados(main) -> bool:
    """Se congelan con la misión: en cuanto alguien ha superado un nodo, cambiar equipos pide `forzar`."""
    progreso = main.load_player_progress()
    # 4/12: sólo los jugadores de la ficha: el progreso de uno borrado dejaba los equipos congelados para siempre.
    ids = set(ids_de_perfiles(main, main.load_config()))
    return any(k in ids and isinstance(v, int) and v > 0 for k, v in (progreso or {}).items())


def reabrir_si_nadie_ha_empezado(main) -> bool:
    """Tras un reinicio: si ya nadie lleva ningún nodo, la clasificación cerrada era la de otra partida y se reabre.

    Sin esto, cerrar la clasificación en el ensayo y reiniciar a todos dejaba la ruta de verdad «cerrada»: definitiva
    desde el primer minuto y cobrando a cada uno, como abandono, los nodos que aún no había tenido tiempo de hacer.
    """
    cfg = main.load_config()
    if not cierre(cfg)["cerrada"] or bloqueados(main):
        return False
    main.save_config(poner_cierre(cfg, False, 0))
    return True


def jugadores_para_clasificar(main, cfg, eq) -> tuple[list[dict], int]:
    import time

    from backend.app.runtime import player_timers as _timers

    total = main.count_runtime_stages()
    timers = main.load_player_timers()
    progreso = main.load_player_progress()
    vivos = main.load_live_positions()
    ahora = int(time.time())
    salida = []
    for perfil in main.get_player_profiles(cfg):
        pid = str(perfil.get("id") or "")
        proyectado = main.project_live_profile_status(
            perfil, vivos.get(pid), ahora, total_nodes=total, timers=timers, progress=progreso
        )
        entrada = timers.get(pid) if isinstance(timers.get(pid), dict) else {}
        tiempos = {}
        for clave, ms in (entrada.get("stage_times_ms") or {}).items():
            try:
                tiempos[int(clave)] = int(ms or 0)
            except (TypeError, ValueError):
                continue
        salida.append({
            "user": pid,
            "nombre": perfil.get("display_name") or pid,
            "equipo": eq["asignacion"].get(pid, ""),
            "nivel": int(proyectado.get("level") or 0),
            "terminado": bool(proyectado.get("finished")),
            "total_ms": _timers.total_de_la_entrada(entrada) if entrada else 0,
            "tiempos": tiempos,
            "al_dia": proyectado.get("presence") == "live",
            "visto_ms": int(proyectado.get("pos_at") or proyectado.get("last_seen") or 0) * 1000,
        })
    return salida, total


def clasificacion(main, cfg=None) -> dict:
    import time

    cfg = cfg if isinstance(cfg, dict) else main.load_config()
    eq = normalizar(cfg.get("equipos"), ids_de_perfiles(main, cfg))
    if not hay_equipos(eq):
        return {"activos": False}
    eq.update(cierre(cfg))
    jugadores, total = jugadores_para_clasificar(main, cfg, eq)
    return clasificar(eq, jugadores, total, int(time.time() * 1000))


def para_el_movil(main, cfg, profile_id: str) -> dict | None:
    """Lo que el móvil se baja con la misión: los equipos (nombre y color), el suyo y sus compañeros."""
    eq = normalizar(cfg.get("equipos"), ids_de_perfiles(main, cfg))
    if not hay_equipos(eq):
        return None
    return {
        "lista": eq["lista"],
        "modo": eq["modo"],
        "mio": eq["asignacion"].get(profile_id, ""),
        "asignacion": eq["asignacion"],
    }
