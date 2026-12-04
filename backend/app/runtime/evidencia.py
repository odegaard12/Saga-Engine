"""Evidencia de partida: lo que el móvil aporta al completar un nodo, y cómo
lo revisa el servidor.

Hasta ahora el servidor aceptaba un nodo con la palabra «OK» y nada más: el
móvil decidía si el jugador había ganado el minijuego y el servidor se fiaba.
No se puede quitar esa comprobación del móvil -sin cobertura es la única que
hay-, así que se hace doble: el móvil sigue validando en local y, al
completar, manda la EVIDENCIA de lo que pasó (respuestas dadas, rondas con su
opción y su tiempo, muestras de GPS, texto del QR leído). El servidor -en el
momento si hay red, al sincronizar si no- lo vuelve a comprobar contra la
configuración real del nodo.

Política, igual que en anti_cheat.py: FLAG, no bloqueo. Lo que no cuadra
queda anotado como sospecha en el motor antitrampas y en el Registro de
partida, con un nombre en español en el panel; el progreso se conserva y la
clasificación no se toca. Y el modo prueba (posición manual) jamás se
restringe: sólo se deja nota.

Todo lo de aquí son funciones puras: reciben el nodo, el jugador y la
evidencia, y devuelven hallazgos. Quién los anota lo decide main.py.
"""
from __future__ import annotations

import math
import re
from typing import Any

from backend.app.runtime import logica_servidor, patrones_servidor
from backend.app.runtime.minigames import (
    WORD_TRAP_MAX_EXTRA_ROUNDS,
    WORD_TRAP_PENALTY_MS,
    _clamp_int,
    cuenta_senales_accepted_values,
    cuenta_senales_rondas_aceptadas,
    normalize_minigame_config,
    project_seeds_for_player,
    semilla_de_jugador,
    word_trap_server_rounds,
)
from backend.app.runtime.mision import (
    MAPA_MUDO_RADIO_MINIMO_M,
    kind_del_nodo,
    stage_qr_payloads,
)

#: Versión del formato que manda el móvil. Un móvil viejo -sin evidencia- no
#: manda `v`: se le anota una nota neutra. Uno que manda `v` pero ningún
#: cuerpo para un juego que sí lo necesita está modificado: sospecha.
EVIDENCE_VERSION = 1

SEVERITY_SUSPICION = "suspicion"
SEVERITY_INFO = "info"

# Topes del saneado: la evidencia viene de un cliente que puede ser hostil.
_MAX_DEPTH = 4
_MAX_LIST = 60
_MAX_KEYS = 24
_MAX_TEXT = 200

#: Rango máximo de un tiempo por ronda que se da por bueno (1 h). Fuera de
#: esto es basura, no un dato.
_MAX_ROUND_MS = 3_600_000

#: Ni leyendo la pregunta y las cuatro opciones se contesta antes de esto.
MIN_HUMAN_ANSWER_MS = 250

#: Cuánto se perdona sobre el radio real en "mapa mudo" al mirar las muestras
#: de GPS: además de la precisión de cada muestra. Deliberadamente generoso
#: -ver la cabecera de anti_cheat.py sobre GPS de monte-.
MAPA_MUDO_TOLERANCIA_M = 40.0
_PRECISION_POR_DEFECTO_M = 50.0
_PRECISION_MAXIMA_M = 100.0
_PRECISION_MINIMA_M = 15.0

_RADIO_TIERRA_M = 6371000.0


# ---------------------------------------------------------------------------
# Saneado
# ---------------------------------------------------------------------------

def sanitize_evidence(value: Any, _depth: int = 0) -> Any:
    """Copia acotada de la evidencia: sólo JSON simple, con topes de tamaño.

    No es una lista blanca de claves -cada juego manda las suyas-, sino un
    recorte: profundidad, nº de elementos y longitud de texto.
    """
    if _depth > _MAX_DEPTH:
        return None
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, str):
        return value.strip()[:_MAX_TEXT]
    if isinstance(value, list):
        return [sanitize_evidence(item, _depth + 1) for item in value[:_MAX_LIST]]
    if isinstance(value, dict):
        limpio = {}
        for indice, (clave, valor) in enumerate(value.items()):
            if indice >= _MAX_KEYS:
                break
            texto = str(clave).strip()[:64]
            if texto:
                limpio[texto] = sanitize_evidence(valor, _depth + 1)
        return limpio
    return None


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def _haversine_m(lat1, lon1, lat2, lon2) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return 2 * _RADIO_TIERRA_M * math.asin(min(1.0, math.sqrt(a)))


def _num(valor, defecto=None):
    if isinstance(valor, bool):
        return defecto
    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return defecto
    return numero if math.isfinite(numero) else defecto


def _config_del_nodo(node: dict) -> dict:
    if not isinstance(node, dict):
        return {}
    interaccion = node.get("interaction") if isinstance(node.get("interaction"), dict) else {}
    config = interaccion.get("config") if isinstance(interaccion.get("config"), dict) else {}
    if not config and isinstance(node.get("config"), dict):
        config = node["config"]
    return config or {}


def _game_id(node: dict) -> str:
    game_id = str(_config_del_nodo(node).get("game_id") or "").strip().lower()
    # 15/11: «Pulso de hierro» se fusionó con Simón (ver minigames.alias_de_juego): un nodo guardado con el id viejo
    # se revisa como Eco rítmico.
    return "sequence_code" if game_id == "pulso_hierro" else game_id


def _hallazgo(reason: str, evidence: dict, severity: str = SEVERITY_SUSPICION) -> dict:
    return {"reason": reason, "severity": severity, "evidence": evidence}


def muestras_gps(evidence: Any) -> list[dict]:
    """Las muestras de GPS válidas de la evidencia: {lat, lon, acc, src, t}."""
    if not isinstance(evidence, dict) or not isinstance(evidence.get("gps"), list):
        return []
    salida = []
    for bruta in evidence["gps"]:
        if not isinstance(bruta, dict):
            continue
        lat, lon = _num(bruta.get("lat")), _num(bruta.get("lon"))
        if lat is None or lon is None or not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
            continue
        salida.append(
            {
                "lat": lat,
                "lon": lon,
                "acc": _num(bruta.get("acc")),
                "src": "manual" if str(bruta.get("src") or "").lower() == "manual" else "real",
                "t": _num(bruta.get("t")),
            }
        )
    return salida


def _distancia_minima_m(node: dict, muestras: list[dict]):
    ubicacion = node.get("location") if isinstance(node.get("location"), dict) else {}
    lat, lon = _num(ubicacion.get("lat")), _num(ubicacion.get("lon"))
    if lat is None or lon is None or not muestras:
        return None
    return min(_haversine_m(lat, lon, m["lat"], m["lon"]) for m in muestras)


# ---------------------------------------------------------------------------
# Comprobaciones por juego
# ---------------------------------------------------------------------------

def _revisar_cuenta_senales(node, player_id, evidence):
    # 5/11: con varias preguntas por jugador el móvil manda las respuestas de cada una (`respuestas_por_pregunta`):
    # la última de cada pregunta tiene que ser buena. Sin ese campo (móvil viejo, o una sola), como siempre.
    por_pregunta = evidence.get("respuestas_por_pregunta")
    if isinstance(por_pregunta, list) and por_pregunta:
        aceptadas = cuenta_senales_rondas_aceptadas(_config_del_nodo(node), node.get("id"), player_id)
        for indice, lista in enumerate(aceptadas):
            dadas = [int(_num(n)) for n in (por_pregunta[indice] if indice < len(por_pregunta) and isinstance(por_pregunta[indice], list) else []) if _num(n) is not None]
            if not dadas or dadas[-1] not in lista:
                return [
                    _hallazgo(
                        "evidence_answer_mismatch",
                        {"game_id": "cuenta_senales", "pregunta": indice + 1, "answers": dadas[:10], "accepted": [lista[0], lista[-1]]},
                    )
                ]
        return []

    respuestas = evidence.get("answers")
    if not isinstance(respuestas, list) or not respuestas:
        return [_hallazgo("evidence_missing", {"game_id": "cuenta_senales", "motivo": "sin respuestas"})]

    validas = []
    for bruta in respuestas:
        numero = _num(bruta)
        if numero is not None:
            validas.append(int(numero))

    aceptadas = cuenta_senales_accepted_values(_config_del_nodo(node), node.get("id"), player_id)
    ultima = validas[-1] if validas else None
    if ultima is None or ultima not in aceptadas:
        return [
            _hallazgo(
                "evidence_answer_mismatch",
                {
                    "game_id": "cuenta_senales",
                    "answers": validas[:10],
                    "accepted": [aceptadas[0], aceptadas[-1]] if aceptadas else [],
                },
            )
        ]
    return []


def _revisar_trampa_palabras(node, player_id, evidence, penalty_ms):
    rondas = evidence.get("rondas")
    if not isinstance(rondas, list) or not rondas:
        return [_hallazgo("evidence_missing", {"game_id": "trampa_palabras", "motivo": "sin rondas"})]

    config = _config_del_nodo(node)
    del_servidor = word_trap_server_rounds(config, node.get("id"), player_id)
    n_base = _clamp_int(config.get("n_rounds"), 8, 4, 12)
    hallazgos: list[dict] = []

    permitidas = n_base
    extras_usadas = 0
    fallos = 0
    demasiado_rapidas = 0
    orden_roto = None

    for posicion, ronda in enumerate(rondas):
        ronda = ronda if isinstance(ronda, dict) else {}
        indice = _num(ronda.get("r"))
        if indice is None or int(indice) != posicion or posicion >= len(del_servidor):
            orden_roto = {"posicion": posicion, "r": indice}
            break

        elegida = _num(ronda.get("c"))
        correcta = del_servidor[posicion]["correct_index"]
        acierto = elegida is not None and int(elegida) == correcta
        if not acierto:
            fallos += 1
            if extras_usadas < WORD_TRAP_MAX_EXTRA_ROUNDS:
                extras_usadas += 1
                permitidas += 1

        ms = _num(ronda.get("ms"))
        # 4/12: un tiempo negativo es imposible: cuenta como demasiado rápido (antes se libraba con `0 <=`).
        if ms is not None and ms < MIN_HUMAN_ANSWER_MS and elegida is not None:
            demasiado_rapidas += 1

    if orden_roto is not None:
        hallazgos.append(_hallazgo("evidence_rounds_mismatch", {"game_id": "trampa_palabras", **orden_roto}))
    elif len(rondas) != permitidas:
        hallazgos.append(
            _hallazgo(
                "evidence_rounds_mismatch",
                {
                    "game_id": "trampa_palabras",
                    "rondas_jugadas": len(rondas),
                    "rondas_esperadas": permitidas,
                    "fallos": fallos,
                },
            )
        )

    declarados = _num(evidence.get("fallos"))
    if declarados is not None and int(declarados) != fallos:
        hallazgos.append(
            _hallazgo(
                "evidence_rounds_mismatch",
                {"game_id": "trampa_palabras", "fallos_declarados": int(declarados), "fallos_reales": fallos},
            )
        )

    minimo_penalizacion = fallos * WORD_TRAP_PENALTY_MS
    if penalty_ms is not None and minimo_penalizacion > 0 and penalty_ms < minimo_penalizacion:
        hallazgos.append(
            _hallazgo(
                "evidence_penalty_short",
                {
                    "game_id": "trampa_palabras",
                    "penalty_ms": penalty_ms,
                    "penalty_minima_ms": minimo_penalizacion,
                    "fallos": fallos,
                },
            )
        )

    if demasiado_rapidas >= max(2, len(rondas) // 2):
        hallazgos.append(
            _hallazgo(
                "evidence_too_fast",
                {"game_id": "trampa_palabras", "rondas_bajo_250ms": demasiado_rapidas, "rondas": len(rondas)},
            )
        )

    return hallazgos


def _revisar_logica(node, evidence, game_id, penalty_ms, por_defecto=30):
    """Interrogatorio, Mastermind y Balanza (30/10): cada fallo cuesta `penalty_s`; que el móvil no se los ahorre, y
    que nadie los resuelva en un suspiro (ni pensar ni pulsar da para menos de 3 s). Sólo se anota, nunca bloquea."""
    hallazgos = []
    fallos = _num(evidence.get("fallos"), 0) or 0
    ms = _num(evidence.get("ms"))
    # 4/12: la config NORMALIZADA, la misma que usa el móvil (Eco: 10 s por defecto; tope 120 s). Con la cruda, un
    # jugador honesto quedaba marcado (20 s esperados en Eco, o un `penalty_s: 200` guardado frente a los 120 cobrados).
    por_fallo = _num(_config_normalizada(node, game_id).get("penalty_s"), por_defecto) or por_defecto
    if penalty_ms is not None and fallos > 0 and penalty_ms + 1000 < fallos * por_fallo * 1000:
        hallazgos.append(
            _hallazgo("evidence_penalty_mismatch", {"game_id": game_id, "fallos": int(fallos), "penalty_ms": int(penalty_ms)})
        )
    if ms is not None and ms < 3000:
        hallazgos.append(_hallazgo("evidence_too_fast", {"game_id": game_id, "ms": int(ms)}))
    return hallazgos


#: Lo más rápido que puede ir la bola del laberinto: `step_cooldown_ms` no baja de 90 (RuntimeScreen.tsx). Con
#: margen (×0,8): con botones o con el sensor, no se pasa de ahí.
MIN_MS_POR_PASO_LABERINTO = 90 * 0.8


def _config_normalizada(node, game_id, familia="circuit_matrix"):
    return normalize_minigame_config(familia, {**_config_del_nodo(node), "game_id": game_id})


def _revisar_circuito(node, player_id, evidence):
    """28/11: el camino de la Matriz, rehecho con la semilla del jugador y el intento (patrones_servidor.py)."""
    camino = evidence.get("camino")
    config = _config_normalizada(node, "logic_circuit")
    if not isinstance(camino, list) or "i" not in evidence:
        # 4/12: el móvil de ahora manda el camino en «uno nuevo cada partida»; sin él no hay nada que rehacer: dudoso.
        if str(config.get("pattern_mode") or "") == "random_each_game":
            return [_falta("logic_circuit", "camino")]
        return []
    if str(config.get("pattern_mode") or "") == "fixed":
        return []
    filas, cols, largo = patrones_servidor.medidas_del_circuito(config)
    semilla = f"{semilla_de_jugador(node.get('id'), player_id, 'logic_circuit')}:{int(_num(evidence.get('i'), 0) or 0)}"
    if camino != patrones_servidor.camino_del_circuito(filas, cols, largo, semilla):
        return [_hallazgo("evidence_rounds_mismatch", {"game_id": "logic_circuit", "motivo": "camino"})]
    return []


def _revisar_laberinto(node, player_id, evidence):
    """28/11: el laberinto rehecho: semilla de este jugador, llaves y meta que tocaban, y ni menos pasos que el camino
    más corto (sin agujeros) ni menos tiempo que esos pasos a la velocidad máxima de la bola."""
    semilla = evidence.get("semilla")
    if not isinstance(semilla, str) or not semilla:
        return [_falta("tilt_maze", "semilla")]
    config = _config_normalizada(node, "tilt_maze")
    if str(config.get("pattern_mode") or "").strip().lower() == "random_each_game":
        # 4/12: `<semilla de este jugador>-<n.º de partida>` (minigames.project_seeds_for_player). Antes valía cualquier
        # cosa que empezase por la semilla del organizador: el jugador elegía su laberinto.
        base = project_seeds_for_player(config, node.get("id"), player_id).get("maze_seed") or ""
        semilla_buena = bool(base) and re.fullmatch(re.escape(base) + r"-\d{1,4}", semilla) is not None
    else:
        semilla_buena = semilla == project_seeds_for_player(config, node.get("id"), player_id).get("maze_seed")
    if not semilla_buena:
        return [_hallazgo("evidence_rounds_mismatch", {"game_id": "tilt_maze", "motivo": "semilla"})]
    lab = patrones_servidor.laberinto_de_config(config, semilla)
    hallazgos = []
    if evidence.get("meta") != lab["meta"] or evidence.get("llaves") != lab["llaves"]:
        hallazgos.append(_hallazgo("evidence_rounds_mismatch", {"game_id": "tilt_maze", "motivo": "laberinto"}))
        return hallazgos
    minimo = patrones_servidor.pasos_minimos(lab)
    pasos = _num(evidence.get("pasos"))
    ms = _num(evidence.get("ms"))
    if minimo is not None and pasos is not None and pasos < minimo:
        hallazgos.append(_hallazgo("evidence_too_fast", {"game_id": "tilt_maze", "pasos": int(pasos), "minimo": minimo}))
    elif minimo is not None and ms is not None and ms < minimo * MIN_MS_POR_PASO_LABERINTO:
        hallazgos.append(_hallazgo("evidence_too_fast", {"game_id": "tilt_maze", "ms": int(ms), "pasos_minimos": minimo}))
    return hallazgos


def _revisar_mosaico(node, player_id, evidence):
    """28/11: el tablero del intento, rehecho; resolverlo en menos movimientos de los que hacen falta es imposible."""
    if "i" not in evidence or _num(evidence.get("moves")) is None:
        return [_falta("place_mosaic", "movimientos")]
    config = _config_normalizada(node, "place_mosaic")
    try:
        lado = int(float(config.get("grid_size") if config.get("grid_size") is not None else config.get("grid_cols", 3)))
    except (TypeError, ValueError):
        lado = 3
    lado = max(2, min(5, lado))
    n = lado * lado
    semilla = f"{semilla_de_jugador(node.get('id'), player_id, 'place_mosaic')}:{int(_num(evidence.get('i'), 0) or 0)}"
    orden = patrones_servidor.orden_del_mosaico(n, semilla)
    giros = patrones_servidor.giros_del_mosaico(n, config.get("rotate_pieces") is True, semilla)
    minimo = patrones_servidor.movimientos_minimos(orden, giros)
    movimientos = int(_num(evidence.get("moves"), 0) or 0)
    if movimientos < minimo:
        return [_hallazgo("evidence_too_fast", {"game_id": "place_mosaic", "movimientos": movimientos, "minimo": minimo})]
    return []


def _revisar_pruebas_de_logica(node, player_id, evidence, game_id):
    """28/11: la solución de cada ronda/caso resuelto, rehecha en el servidor (logica_servidor.py).

    El móvil manda `pruebas: [{r: ronda o caso, i: intento, s: solución}]`; el servidor saca la semilla de ESE jugador
    y nodo, rehace el caso y compara. Un móvil de antes (sin `pruebas`) no se revisa. Sólo se anota.
    """
    pruebas = evidence.get("pruebas")
    if not isinstance(pruebas, list) or not pruebas:
        return [_falta(game_id, "pruebas")]
    config = normalize_minigame_config("circuit_matrix", {**_config_del_nodo(node), "game_id": game_id})
    base = semilla_de_jugador(node.get("id"), player_id, game_id)
    malas = 0
    rondas = set()
    for prueba in pruebas:
        if not isinstance(prueba, dict):
            malas += 1
            continue
        ronda = int(_num(prueba.get("r"), 0) or 0)
        esperada = logica_servidor.solucion(game_id, config, base, ronda, prueba.get("i"))
        if esperada is None or prueba.get("s") != esperada:
            malas += 1
            continue
        rondas.add(ronda)
    hallazgos = []
    if malas:
        hallazgos.append(
            _hallazgo("evidence_rounds_mismatch", {"game_id": game_id, "motivo": "solucion", "malas": malas, "pruebas": len(pruebas)})
        )
    esperadas = logica_servidor.rondas_esperadas(game_id, config)
    if not malas and len(rondas) < esperadas:
        hallazgos.append(
            _hallazgo("evidence_rounds_mismatch", {"game_id": game_id, "motivo": "faltan_rondas", "resueltas": len(rondas), "esperadas": esperadas})
        )
    return hallazgos


def _falta(game_id, que):
    """4/12: el móvil de ahora manda este dato al ganar; sin él no se puede rehacer la partida. Dudoso, nunca rechazo."""
    return _hallazgo("evidence_missing", {"game_id": game_id, "motivo": f"sin {que}"})


def _entero_en(config, clave, defecto, minimo, maximo):
    numero = _num(config.get(clave))
    numero = int(numero) if numero is not None and numero > 0 else defecto
    return max(minimo, min(maximo, numero))


def _revisar_faros(node, evidence):
    """Faros (`rumbo_doble`, 30/10): hay que encender TODOS los faros del nodo (3-6, como FarosRuntimeScreen). Antes se
    comparaba con `targets` (el rumbo doble viejo, 2) y con un faro bastaba."""
    config = _config_normalizada(node, "rumbo_doble", "bearing_hunt")
    esperado = _entero_en(config, "faros", 6, 3, 6)
    conseguido = _num(evidence.get("objetivos_ok"))
    if conseguido is None:
        return [_falta("rumbo_doble", "objetivos_ok")]
    if int(conseguido) < esperado:
        return [_hallazgo("evidence_rounds_mismatch", {"game_id": "rumbo_doble", "objetivos_ok": int(conseguido), "esperado": esperado})]
    return []


def _revisar_dinamo(node, evidence):
    """Dinamo (`shake_charge`): todas las fases, y cada una llena sólo con `dinamo_segundos` DENTRO de la zona
    (dinamo.ts): el tiempo en zona no baja de fases × segundos (10 % de margen, como su suelo en anti_cheat.py)."""
    config = _config_normalizada(node, "shake_charge", "motion_challenge")
    fases = _entero_en(config, "dinamo_fases", 3, 1, 6)
    segundos = _entero_en(config, "dinamo_segundos", 12, 5, 90)
    dadas, en_zona = _num(evidence.get("fases")), _num(evidence.get("en_zona_ms"))
    if dadas is None or en_zona is None:
        return [_falta("shake_charge", "fases")]
    minimo = int(fases * segundos * 1000 * 0.9)
    if int(dadas) < fases:
        return [_hallazgo("evidence_rounds_mismatch", {"game_id": "shake_charge", "fases": int(dadas), "esperadas": fases})]
    if en_zona < minimo:
        return [_hallazgo("evidence_too_fast", {"game_id": "shake_charge", "en_zona_ms": int(en_zona), "minimo_ms": minimo})]
    return []


def _revisar_chispas(node, evidence):
    """Chispas (`spark_radar`, 4/12): los aciertos que pide el nodo, y no en menos tiempo del que tardan en salir esas
    chispas (el mismo mínimo que su suelo de anti_cheat.py)."""
    from backend.app.runtime.anti_cheat import _suelo_chispas

    config = _config_normalizada(node, "spark_radar")
    objetivo = max(1, int(round(_num(config.get("target_hits"), 20) or 20)))
    aciertos, ms = _num(evidence.get("aciertos")), _num(evidence.get("ms"))
    if aciertos is None or ms is None:
        return [_falta("spark_radar", "aciertos")]
    if int(aciertos) < objetivo:
        return [_hallazgo("evidence_rounds_mismatch", {"game_id": "spark_radar", "aciertos": int(aciertos), "esperados": objetivo})]
    minimo = _suelo_chispas({"config": {**_config_del_nodo(node), **config}})
    if ms < minimo:
        return [_hallazgo("evidence_too_fast", {"game_id": "spark_radar", "ms": int(ms), "minimo_ms": minimo})]
    return []


#: 4/12: juegos retirados del editor (`retired_for` en shared/game_registry.json). Un nodo que aún los tenga (misión
#: vieja, importada) se puede seguir completando, pero su avance queda dudoso para que el organizador lo mire.
JUEGOS_RETIRADOS = {"team_relay", "audio_challenge", "bearing_hunt"}


def _revisar_qr(node, evidence):
    qr = evidence.get("qr") if isinstance(evidence.get("qr"), dict) else {}
    leido = str(qr.get("raw") or "").strip().upper()
    if not leido:
        return []
    validos = {valor for valor in stage_qr_payloads(node) if valor}
    if validos and leido not in validos:
        return [_hallazgo("evidence_qr_mismatch", {"leido": leido[:60], "validos": len(validos)})]
    return []


def _revisar_mapa_mudo(node, evidence):
    muestras = muestras_gps(evidence)
    if not muestras:
        return [_hallazgo("evidence_gps_missing", {"game_id": "mapa_mudo"}, severity=SEVERITY_INFO)]

    ubicacion = node.get("location") if isinstance(node.get("location"), dict) else {}
    lat, lon = _num(ubicacion.get("lat")), _num(ubicacion.get("lon"))
    if lat is None or lon is None:
        return []
    radio = max(_num(ubicacion.get("radius_m"), 0.0) or 0.0, MAPA_MUDO_RADIO_MINIMO_M)

    mejor = None
    for muestra in muestras:
        precision = muestra["acc"] if muestra["acc"] is not None else _PRECISION_POR_DEFECTO_M
        margen = min(max(precision, _PRECISION_MINIMA_M), _PRECISION_MAXIMA_M)
        distancia = _haversine_m(lat, lon, muestra["lat"], muestra["lon"])
        exceso = distancia - (radio + margen + MAPA_MUDO_TOLERANCIA_M)
        if mejor is None or exceso < mejor["exceso"]:
            mejor = {"exceso": exceso, "distancia": distancia, "src": muestra["src"]}
        if exceso <= 0:
            return []

    return [
        _hallazgo(
            "evidence_gps_far_mapa_mudo",
            {
                "game_id": "mapa_mudo",
                "muestras": len(muestras),
                "distancia_minima_m": round(mejor["distancia"], 1),
                "radio_m": round(radio, 1),
                "origen": mejor["src"],
            },
        )
    ]


# ---------------------------------------------------------------------------
# API pública
# ---------------------------------------------------------------------------

def resumen_de_evidencia(node: dict, evidence: Any) -> dict:
    """Resumen corto para el Registro de partida: qué se aportó, sin la masa
    de datos. La evidencia completa vive en el evento; esto es lo que se lee
    de un vistazo al revisar la partida en casa."""
    if not isinstance(evidence, dict) or not evidence:
        return {"evidencia": "ninguna"}

    resumen: dict[str, Any] = {"evidencia": "v%s" % evidence.get("v", "?")}

    # `via` de la evidencia (cómo se ganó: juego, qr, código de respaldo) se
    # llama `gano_por` en el registro: `via` a secas es por dónde LLEGÓ el
    # evento al servidor (en línea, cola, segundo plano).
    if evidence.get("via") is not None:
        resumen["gano_por"] = evidence["via"]
    for clave in ("juego_ms", "fallos", "rondas_ok", "objetivos_ok"):
        if evidence.get(clave) is not None:
            resumen[clave] = evidence[clave]

    if isinstance(evidence.get("answers"), list):
        resumen["respuestas"] = evidence["answers"][:10]
    if isinstance(evidence.get("rondas"), list):
        resumen["rondas_n"] = len(evidence["rondas"])
    if isinstance(evidence.get("qr"), dict) and evidence["qr"].get("raw"):
        resumen["qr_leido"] = str(evidence["qr"]["raw"])[:60]

    muestras = muestras_gps(evidence)
    if muestras:
        resumen["gps_n"] = len(muestras)
        resumen["gps_manual_n"] = sum(1 for m in muestras if m["src"] == "manual")
        distancia = _distancia_minima_m(node, muestras)
        if distancia is not None:
            resumen["gps_distancia_minima_m"] = round(distancia, 1)

    return resumen


def verificar_evidencia(
    node: dict,
    player_id: str,
    evidence: Any,
    *,
    penalty_ms: int | None = None,
    manual: bool = False,
) -> list[dict]:
    """Los hallazgos de revisar la evidencia contra el nodo real. Lista vacía
    = todo cuadra (o no hay nada que revisar). Nunca lanza: una evidencia rota
    es, como mucho, un hallazgo."""
    try:
        return _verificar(node, player_id, evidence, penalty_ms=penalty_ms, manual=manual)
    except Exception as error:  # pragma: no cover - defensa: no debe tirar el avance
        return [_hallazgo("evidence_unreadable", {"error": type(error).__name__}, severity=SEVERITY_INFO)]


def _verificar(node, player_id, evidence, *, penalty_ms, manual):
    game_id = _game_id(node)
    kind = kind_del_nodo(node)
    interaccion = node.get("interaction") if isinstance(node.get("interaction"), dict) else {}
    tipo = str(interaccion.get("type") or node.get("type") or "").strip().lower()
    retirado = []
    if not manual and (game_id or tipo) in JUEGOS_RETIRADOS:
        retirado = [_hallazgo("juego_retirado", {"game_id": game_id or tipo})]

    necesita_cuerpo = game_id in (
        "cuenta_senales", "trampa_palabras", "rumbo_doble", "interrogatorio", "mastermind", "balanza",
        "sequence_code",
    )

    if not isinstance(evidence, dict) or not evidence:
        # Un código escrito a mano en la casilla de respaldo no es una partida
        # jugada: no trae evidencia de juego y no se le pide.
        if manual or not necesita_cuerpo:
            return retirado
        return retirado + [
            _hallazgo(
                "evidence_legacy_client",
                {"game_id": game_id},
                severity=SEVERITY_INFO,
            )
        ]

    hallazgos: list[dict] = list(retirado)

    if manual:
        # El código de respaldo salta el juego: no hay partida que revisar.
        return hallazgos

    if game_id == "cuenta_senales":
        hallazgos += _revisar_cuenta_senales(node, player_id, evidence)
    elif game_id == "trampa_palabras":
        hallazgos += _revisar_trampa_palabras(node, player_id, evidence, penalty_ms)
    elif game_id == "rumbo_doble":
        hallazgos += _revisar_faros(node, evidence)
    elif game_id == "shake_charge":
        hallazgos += _revisar_dinamo(node, evidence)
    elif game_id == "spark_radar":
        hallazgos += _revisar_chispas(node, evidence)
    elif game_id in ("interrogatorio", "mastermind", "balanza"):
        hallazgos += _revisar_logica(node, evidence, game_id, penalty_ms)
        hallazgos += _revisar_pruebas_de_logica(node, player_id, evidence, game_id)
    elif game_id == "logic_circuit":
        hallazgos += _revisar_circuito(node, player_id, evidence)
    elif game_id == "tilt_maze":
        hallazgos += _revisar_laberinto(node, player_id, evidence)
    elif game_id == "place_mosaic":
        hallazgos += _revisar_mosaico(node, player_id, evidence)
    elif game_id == "sequence_code" and evidence.get("game") != "pulso_hierro":
        # Eco rítmico (30/10): mismas reglas; lo que cuesta un fallo, de la config normalizada (10 s por defecto). La evidencia vieja de Pulso (cola sin conexión de antes
        # de la fusión) trae otras cuentas (rondas_ok, sus propios fallos): se acepta sin revisar.
        hallazgos += _revisar_logica(node, evidence, game_id, penalty_ms, por_defecto=10)

    if kind == "mapa_mudo":
        hallazgos += _revisar_mapa_mudo(node, evidence)

    hallazgos += _revisar_qr(node, evidence)

    return hallazgos
