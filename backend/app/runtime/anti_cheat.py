"""Motor antitrampas SAGA Engine: sospechas de trampa que se anotan, no se bloquean.

Antes de esto no había ninguna comprobación en el servidor -sólo en el
cliente, y sólo para "saliste de la aplicación en mitad de un reto" (ver
useAntiTrampas.ts / tests/test_anti_trampas.py)-. El GPS de entrada y la
progresión de nodos no comprobaban nada más allá de lo que hacía falta para
que el juego avanzara, así que un jugador podía "teletransportarse" entre dos
puntos sin que quedara ningún rastro.

Política, y es la parte que importa: FLAG, no bloqueo. Un GPS ruidoso -de
serie en el monte- o un jugador que jugó entero sin cobertura y sincronizó
todo de golpe al final NO puede acabar penalizado por algo que no hizo. Por
eso cada umbral es deliberadamente generoso, y ninguna de estas funciones
impide nada: sólo dejan constancia en `anti_cheat.json` para que el
organizador lo revise a mano desde el panel (ver
backend/app/routers/admin.py, `/api/admin/anti-cheat-flags`) y decida, caso
por caso, si afecta a la clasificación.

Revisión de la evidencia (v5.41): el móvil sigue validando en local, pero al
completar manda CÓMO ganó el nodo (respuestas, rondas, GPS, QR leído) y el
servidor lo vuelve a comprobar contra la configuración real -ver
runtime/evidencia.py y `main.anti_cheat_review_evidence`-. Lo que no cuadra
sale aquí como sospecha con nombre propio (`evidence_*`); el jugador avanza
igual, siempre.

⚠️ NO existe (y se quitó a propósito) una comprobación de "nodo completado
lejos de su sitio" para los nodos normales. El GPS en el monte falla con frecuencia -árboles, valles,
mala cobertura- y esa comprobación acusaba a jugadores honestos casi tan a
menudo como a quien hacía trampa. La única excepción es "mapa mudo": el móvil
no conoce su punto, así que ahí el servidor sí mira las muestras de GPS de la
evidencia -y sólo marca cuando NINGUNA está cerca, con la precisión de cada una
y 40 m de tolerancia sumados-; sin muestras, sólo una nota neutra.

Este módulo es el único sitio con umbrales del motor antitrampas -no hay un
segundo juego de constantes en otro fichero-. API pública, todo lo demás es
detalle interno:

- `check_travel_speed`     -> velocidad imposible entre nodos (ignora GPS manual/debug).
- `check_completion_time`  -> minijuego superado más rápido de lo físicamente
                               posible. Umbral MUY conservador (ver
                               `MIN_PLAUSIBLE_STAGE_MS` y
                               `MINIGAME_HARD_FLOOR_MS_BY_GAME`), con una red de
                               seguridad basada en la mediana real de la misión
                               en curso (ver `_umbral_ms_para`).
- `check_future_timestamp` -> evento offline sincronizado con fecha futura.
- `note_manual_position`   -> deja constancia NEUTRA (no es sospecha) de que
                               el jugador usó GPS manual/debug.
- `record_suspicion`       -> anota una sospecha (severidad "suspicion").
- `list_suspicions` / `count_suspicions` -> lo que ve el panel de admin.
"""
from __future__ import annotations

import contextlib
import math
import logging
import threading
import time
from typing import Any, Dict, Optional

from backend.app.storage.json_store import load_json, update_json
from backend.app.runtime.game_registry import hard_floor_by_game
from backend.app.runtime.mision import kind_del_nodo

#: Severidad de una entrada: "suspicion" (algo a revisar) o "info" (neutro,
#: no acusa a nadie -p.ej. "usó posición manual"-). El panel las separa.
SEVERITY_SUSPICION = "suspicion"
SEVERITY_INFO = "info"

#: Valor de `source` que marca un latido con posición puesta a mano (modo
#: prueba/debug), nunca GPS real. Debe coincidir con lo que manda el cliente
#: (ver frontend/src/player/PlayerApp.tsx, heartbeatSourceRef) y con
#: VALID_HEARTBEAT_SOURCES en backend/app/runtime/live_positions.py.
MANUAL_POSITION_SOURCE = "manual"

#: Puente opcional hacia el Registro de partida (ver
#: backend/app/runtime/match_log.py). `main.py` lo configura una vez al
#: arrancar con `configure_match_log_sink`: cada sospecha o nota "info" que
#: se anota aquí se refleja también en la línea de tiempo del jugador, sin
#: que este módulo tenga que conocer rutas de fichero ni el estado de la
#: misión -eso lo decide quien configura el sink-.
_match_log_sink = None


def configure_match_log_sink(sink):
    """Registra `sink(user, reason, evidence, severity)` para cada sospecha/nota."""
    global _match_log_sink
    _match_log_sink = sink

# ---------------------------------------------------------------------------
# Umbrales. Cada uno documenta el motivo del número, no sólo el número.
# ---------------------------------------------------------------------------

#: Un corredor no sostiene más de esto muchos metros; de sobra por encima de
#: caminar rápido o trotar cargado con el móvil.
MAX_PLAUSIBLE_SPEED_KMH = 40.0

#: Si el latido no manda `accuracy` (móviles viejos, o el propio latido sin
#: GPS), se asume esta precisión -mala a propósito- en vez de tratarlo como
#: un GPS perfecto: mejor no flaguear que flaguear a ciegas.
DEFAULT_GPS_ACCURACY_M = 50.0

#: Ningún fix es "0 m de error" en la calle: se perdona esto aunque el GPS
#: diga que acertó de pleno.
MIN_ACCURACY_MARGIN_M = 15.0

#: Tope al margen que se resta por precisión, para que dos fixes muy malos no
#: perdonen un salto de varios kilómetros.
MAX_ACCURACY_MARGIN_M = 300.0

#: Con menos tiempo que esto entre dos posiciones, el error de reloj del
#: móvil pesa más que el movimiento real: no se calcula velocidad.
MIN_INTERVAL_S = 3.0

#: Una lectura de GPS sola que "salta" no es sospechosa: el propio GPS lo hace
#: constantemente en el monte, sin que nadie se haya movido. Sólo cuenta si la
#: velocidad implausible se sostiene en esta cantidad de tramos consecutivos
#: -cada tramo ya descuenta su propio margen de precisión-, que es lo que un
#: salto de un solo fix no puede fingir.
MIN_CONSECUTIVE_SPEED_VIOLATIONS = 2

#: 5/11: un SALTO único también cuenta si es grande y las dos posiciones dicen ser precisas. Quien falsea el GPS se
#: teletransporta de un nodo a otro de una vez y luego anda normal: con la racha sola no se le veía nunca. Un fix de
#: antena (sin GPS) que salta kilómetros viene con precisión de cientos de metros y no entra.
SALTO_IMPOSIBLE_M = 1000.0
PRECISION_FIABLE_M = 100.0

#: Nadie completa un reto en menos que esto, ni el más rápido: es el tiempo
#: de leer la pantalla una vez y tocar. Se aplica sólo a minijuegos -ver
#: check_completion_time-, no a checkpoints, QR ni coleccionables. Es el
#: SUELO absoluto y es también lo que se usa si el `game_id` no tiene un
#: mínimo físico propio (ver `MINIGAME_HARD_FLOOR_MS_BY_GAME`).
#:
#: v5.34.0 tenía una tabla que derivaba este umbral de la duración "típica"
#: anunciada al organizador (p.ej. team_relay "5-8 min" -> ~66 s mínimo). Eso
#: estaba MAL: la duración del catálogo es una expectativa de diseño, no una
#: medida de lo que un jugador real tarda. Con datos reales, circuitos
#: (logic_circuit) se completaban en ~17 s y otros minijuegos en ~1 s -muy
#: por debajo de lo que la tabla exigía-, así que estaba flagueando a
#: jugadores honestos por jugar bien. Se sustituye por un suelo único,
#: deliberadamente bajo y anclado a un límite físico real (leer+tocar no
#: baja de esto), más la red de seguridad de `_umbral_ms_para` de abajo.
MIN_PLAUSIBLE_STAGE_MS = 2000

#: Tiempo humano mínimo para ver un paso de una secuencia y tocar el que
#: corresponde (p.ej. Simón Dice / sequence_code): ni la reacción más rápida
#: baja de esto por repetición. No es una duración "típica", es un límite
#: fisiológico (tiempo de reacción visual-motor simple ronda 150-250 ms; se
#: dobla para cubrir también el tiempo de "ver" el paso, no sólo reaccionar).
MIN_MS_POR_PASO_DE_SECUENCIA = 350

#: Número de pasos que se asume si el nodo no trae su propia secuencia
#: configurada (no debería pasar, pero mejor un suelo bajo que reventar).
_PASOS_SECUENCIA_POR_DEFECTO = 3


def _config_del_nodo(node: dict) -> dict:
    """Config efectiva de `node`, con la misma resolución que `kind_del_nodo`."""
    if not isinstance(node, dict):
        return {}
    interaccion = node.get("interaction") if isinstance(node.get("interaction"), dict) else {}
    config = interaccion.get("config") if isinstance(interaccion.get("config"), dict) else {}
    if not config and isinstance(node.get("config"), dict):
        config = node["config"]
    return config or {}


def _suelo_sequence_code(node: dict) -> int:
    """Mínimo físico de `sequence_code`: N pasos, cada uno con su mínimo.

    A diferencia de la tabla vieja, esto no es un número fijo "típico": sale
    de contar los pasos REALES configurados en este nodo (`config.sequence`),
    así que un Simón Dice de 3 pasos y uno de 8 no comparten umbral.
    """
    config = _config_del_nodo(node)
    secuencia = config.get("sequence")
    rondas = config.get("levels")
    if isinstance(secuencia, list) and secuencia:
        n_pasos = len(secuencia)
    elif isinstance(rondas, int) and rondas > 0:
        # Eco rítmico (30/10): la ronda r son r + 2 golpes y hay que darlos todos. 15/11: con tope de 6 golpes por ronda
        # (EcoRitmicoRuntimeScreen.TOPE_GOLPES): sin él el suelo salía más alto que lo que un jugador puede dar.
        n_pasos = sum(min(6, r + 2) for r in range(1, min(rondas, 8) + 1))
    else:
        n_pasos = _PASOS_SECUENCIA_POR_DEFECTO
    return max(MIN_PLAUSIBLE_STAGE_MS, n_pasos * MIN_MS_POR_PASO_DE_SECUENCIA)


def _suelo_rumbo_doble(node: dict) -> int:
    """Mínimo físico de `rumbo_doble`: N objetivos, cada uno exige su propio
    `hold_ms` de verdad, uno detrás de otro -no se puede mantener dos rumbos
    a la vez-. Igual que `_suelo_sequence_code`, sale de lo que el propio
    nodo tiene configurado (`config.targets` / `config.hold_ms`), no de una
    tabla adivinada: exactamente el bug que se corrigió en v5.34.0 (ver
    MIN_PLAUSIBLE_STAGE_MS). A propósito NO se suma tiempo estimado de giro
    entre objetivos -eso sí sería adivinar-, sólo la suma de los holds que
    el runtime exige de verdad (RuntimeScreen.tsx).
    """
    config = _config_del_nodo(node)
    # 27/11: desde el 30/10 `rumbo_doble` se juega como Faros (FarosRuntimeScreen.tsx): `faros` (3-6, 6 por defecto)
    # sujetos `hold_ms` cada uno (300-8000, 3000 por defecto), con los mismos topes que el móvil. Con `targets` (2) y
    # 1200 ms el suelo se quedaba en 2,4 s cuando el mínimo real ronda los 18 s.
    try:
        n_faros = int(config.get("faros") or 6)
    except (TypeError, ValueError):
        n_faros = 6
    n_faros = max(3, min(6, n_faros))

    try:
        hold_ms = int(config.get("hold_ms") or 3000)
    except (TypeError, ValueError):
        hold_ms = 3000
    hold_ms = max(300, min(8000, hold_ms))

    return max(MIN_PLAUSIBLE_STAGE_MS, n_faros * hold_ms)


def _suelo_dinamo(node: dict) -> int:
    """28/11: mínimo físico de Dinamo (`shake_charge`): cada fase sólo se llena con `dinamo_segundos` DENTRO de la zona
    (pasoDinamo en dinamo.ts, con botones también), así que no baja de fases × segundos. Con un 10 % de margen por los
    pasos del reloj del móvil. Los mismos topes que el móvil (1-6 fases, 5-90 s)."""
    config = _config_del_nodo(node)
    try:
        fases = int(config.get("dinamo_fases") or 3)
    except (TypeError, ValueError):
        fases = 3
    try:
        segundos = int(config.get("dinamo_segundos") or 12)
    except (TypeError, ValueError):
        segundos = 12
    fases = max(1, min(6, fases))
    segundos = max(5, min(90, segundos))
    return max(MIN_PLAUSIBLE_STAGE_MS, int(fases * segundos * 1000 * 0.9))


def _numero_spark(config: dict, clave: str, defecto: float) -> float:
    """`readNumber` de sparkRadar/RuntimeScreen.tsx: un número > 0, o el defecto."""
    try:
        valor = float(config.get(clave))
    except (TypeError, ValueError):
        return defecto
    return valor if valor > 0 and valor == valor and valor != float("inf") else defecto


def _suelo_chispas(node: dict) -> int:
    """28/11 (tercera pasada): mínimo físico de Chispas (`spark_radar`). Hay que tocar `target_hits` chispas buenas y
    salen de una en una: la primera a los `spawn_interval_ms` y las siguientes cada `max(220, spawn × (1 − ramp × k/N))`
    (el radar se acelera con los aciertos). Aunque todas fueran buenas y se tocaran al nacer, no se baja de esa suma.
    Con un 10 % de margen."""
    config = _config_del_nodo(node)
    objetivo = max(1, int(round(_numero_spark(config, "target_hits", 20))))
    salida = round(_numero_spark(config, "spawn_interval_ms", 700))
    rampa = min(0.8, max(0.0, _numero_spark(config, "speed_ramp", 0.25)))
    total = salida + sum(max(220, salida * (1 - rampa * k / objetivo)) for k in range(1, objetivo))
    return max(MIN_PLAUSIBLE_STAGE_MS, int(total * 0.9))


# Pulso de hierro y Trampa de palabras NO tienen suelo propio: el que tenían
# multiplicaba por la ventana MÁXIMA que da el juego (ms por toque, segundos
# por pregunta), no por un mínimo físico, así que cualquier jugador honesto
# y rápido salía como "más rápido de lo posible" -el mismo error que v5.34.0-.
# Quedan en el suelo genérico + la red de la mediana, y las pruebas de
# `evidencia.py` (p.ej. `evidence_too_fast`) cazan al bot que responde en ms.


#: Mínimo físico por FAMILIA de minijuego, sólo para los que tienen un límite
#: físico real y calculable (no una "duración típica"). A propósito NO hay
#: entrada para spark_radar ni team_relay: son prototipos sin cablear en la
#: ruta real (no los resuelve frontend/src/player/minigames/core/resolver.ts
#: en producción), así que no hay ninguna partida real con la que fijar un
#: umbral, y uno "razonable" adivinado es exactamente el error que causó
#: v5.34.0. Cualquier game_id que no esté aquí -incluidos los que ya no
#: existen o quedaron fuera de esta tabla a propósito- cae en el suelo
#: genérico `MIN_PLAUSIBLE_STAGE_MS`, nunca sin comprobación, nunca más
#: estricto que ese suelo.
#: Qué suelo lleva cada juego lo declara el registro (`hard_floor` de
#: shared/game_registry.json): un NOMBRE de estrategia de esta tabla o un
#: número de ms. Añadir un juego con suelo propio = una estrategia aquí + su
#: entrada en el registro. Un nombre desconocido falla al importar, no en
#: mitad de una misión.
_ESTRATEGIAS_DE_SUELO: Dict[str, Any] = {
    "sequence_steps": _suelo_sequence_code,  # depende del nodo: nº de pasos real.
    "bearing_targets": _suelo_rumbo_doble,  # depende del nodo: nº de objetivos x hold_ms real.
    "motion_phases": _suelo_dinamo,  # depende del nodo: fases x segundos dentro de la zona.
    "spark_spawns": _suelo_chispas,  # depende del nodo: chispas que hay que tocar x ritmo de salida.
}
MINIGAME_HARD_FLOOR_MS_BY_GAME: Dict[str, Any] = {
    game_id: (_ESTRATEGIAS_DE_SUELO[estrategia] if isinstance(estrategia, str) else estrategia)
    for game_id, estrategia in hard_floor_by_game().items()
}


#: Red de seguridad: aunque el tiempo caiga por debajo del suelo de arriba,
#: no se flaguea si ya hay bastantes partidas reales de ESTE minijuego en
#: esta misión y el tiempo no está muy lejos de ellas. Evita que un récord
#: legítimo -un jugador rápido de verdad, cerca de otros tiempos ya vistos-
#: quede marcado sólo porque es más rápido que el suelo teórico.
#: Con menos muestras que esto no hay base para "lo normal en esta misión":
#: se juzga sólo por el suelo físico de arriba.
MIN_MUESTRAS_PARA_MEDIANA = 5

#: Fracción de la mediana observada por debajo de la cual SÍ se flaguea aun
#: teniendo bastantes muestras. 20 % es deliberadamente bajo: un jugador que
#: tarda la mitad que los demás sigue sin ser sospechoso solo por eso.
_UMBRAL_FRACCION_DE_LA_MEDIANA = 0.20

#: Cuántos tiempos "limpios" (no flagueados) se guardan por minijuego para
#: calcular la mediana. No crece sin límite por el mismo motivo que
#: record_suspicion recorta su lista.
_MAX_MUESTRAS_POR_JUEGO = 500

#: Margen de reloj entre el móvil y el servidor. Los relojes de los móviles
#: no siempre van en hora -sobre todo sin red-, y eso no es lo que se
#: quiere cazar aquí.
FUTURE_TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000

_EARTH_RADIUS_M = 6371000.0


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Distancia en metros entre dos puntos, sobre una tierra esférica."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return 2 * _EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def _accuracy_margin(*accuracies: Optional[float]) -> float:
    """Margen a restar por precisión de GPS: la suma de las conocidas.

    Sin ninguna precisión conocida se asume la peor de serie -no una
    perfecta-, porque el objetivo es no flaguear a quien tiene un GPS ruidoso,
    no dar barra libre a quien no manda nada.
    """
    total = 0.0
    for value in accuracies:
        try:
            v = float(value) if value is not None else DEFAULT_GPS_ACCURACY_M
        except (TypeError, ValueError):
            v = DEFAULT_GPS_ACCURACY_M
        total += max(0.0, v)
    return min(MAX_ACCURACY_MARGIN_M, max(MIN_ACCURACY_MARGIN_M, total))


# ---------------------------------------------------------------------------
# Almacén: un JSON por jugador, con la lista de sospechas.
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Escritura en lote y sin tumbar nada (07/12, 15 móviles sincronizando a la vez)
# ---------------------------------------------------------------------------
#
# `anti_cheat.json` es UN fichero global que se reescribía entero por cada sospecha, bajo un cerrojo de 5 s: con quince
# móviles subiendo la cola a la vez la espera pasaba de 5 s y /api/events/sync respondía 503 por un registro de
# diagnóstico. Ahora cada sospecha entra en una lista en memoria y se vuelca de una vez (`volcar_pendientes`): al salir
# de un `lote_de_sospechas` (una sync entera = una escritura) o enseguida si no hay lote. Si el fichero no se puede
# escribir (cerrojo, disco), NO sube el error: las sospechas se quedan en la lista y se vuelcan en la siguiente
# oportunidad (otra sospecha, otra sync o una lectura del panel). Sólo se pierden si el proceso muere antes.
# ponytail: la lista vive en memoria; si hiciera falta sobrevivir a un reinicio con el fichero bloqueado, un append-only.

_pendientes: Dict[str, list] = {}
_cerrojo_buffer = threading.Lock()
_cerrojo_vuelco = threading.Lock()
_en_lote = threading.local()


@contextlib.contextmanager
def lote_de_sospechas():
    """Las sospechas de dentro se anotan juntas, con una sola escritura al salir. Se puede anidar."""
    _en_lote.profundidad = getattr(_en_lote, "profundidad", 0) + 1
    try:
        yield
    finally:
        _en_lote.profundidad -= 1
        if not _en_lote.profundidad:
            volcar_pendientes()


def volcar_pendientes(db_path: Optional[str] = None) -> bool:
    """Escribe lo pendiente (de `db_path` o de todos los ficheros). Nunca lanza. Devuelve si no queda nada pendiente."""
    if not _cerrojo_vuelco.acquire(blocking=False):
        return False  # otro hilo está volcando: lo que llegó después sale en el siguiente
    try:
        with _cerrojo_buffer:
            rutas = [db_path] if db_path else list(_pendientes)
            tomadas = {ruta: list(_pendientes.get(ruta) or []) for ruta in rutas}
        limpio = True
        for ruta, lista in tomadas.items():
            if not lista:
                continue

            def _actualizar(actual, lista=lista):
                actual = actual if isinstance(actual, dict) else {}
                for user_key, entrada in lista:
                    anteriores = actual.get(user_key)
                    anteriores = list(anteriores) if isinstance(anteriores, list) else []
                    anteriores.append(entrada)
                    # No crece sin límite: con cientos de sospechas el panel deja de ser
                    # legible y el fichero deja de ser pequeño. Se queda con las últimas.
                    actual[user_key] = anteriores[-200:]
                return actual

            try:
                update_json(ruta, {}, _actualizar)
            except Exception:  # noqa: BLE001 - un registro de diagnóstico no puede tumbar una sync ni un avance
                logging.getLogger("saga.antitrampas").warning(
                    "no se pudo escribir %d sospechas: quedan en memoria para el próximo intento", len(lista), exc_info=True
                )
                limpio = False
                continue
            with _cerrojo_buffer:
                del _pendientes[ruta][: len(lista)]
        return limpio
    finally:
        _cerrojo_vuelco.release()


def record_suspicion(
    db_path: str,
    user: str,
    reason: str,
    evidence: Optional[dict] = None,
    severity: str = SEVERITY_SUSPICION,
) -> dict:
    """Anota una entrada para `user`. No hace nada más: no bloquea, no penaliza.

    `severity` distingue una sospecha real ("suspicion", el valor por
    defecto -y lo único que existía antes de esto-) de una nota neutra
    ("info", p.ej. "usó posición manual") que el panel muestra aparte, sin
    acusar a nadie.
    """
    user_key = str(user or "").strip()
    entrada = {
        "reason": str(reason or "").strip() or "unknown",
        "at": int(time.time() * 1000),
        "evidence": evidence if isinstance(evidence, dict) else {},
        "severity": severity if severity == SEVERITY_INFO else SEVERITY_SUSPICION,
    }
    if not user_key:
        return entrada

    with _cerrojo_buffer:
        _pendientes.setdefault(db_path, []).append((user_key, entrada))
    # Dentro de un `lote_de_sospechas` se escribe UNA vez al final; fuera, ya.
    if not getattr(_en_lote, "profundidad", 0):
        volcar_pendientes(db_path)

    if _match_log_sink is not None and user_key:
        try:
            _match_log_sink(user_key, entrada["reason"], entrada["evidence"], entrada["severity"])
        except Exception:
            # No tumba el avance, pero ya no se pierde sin rastro (antes: pass).
            logging.getLogger("saga.antitrampas").warning(
                "no se pudo volcar al registro de partida: %s de %s", entrada["reason"], user_key, exc_info=True
            )

    if entrada["severity"] == SEVERITY_SUSPICION:
        # Sin evidencia (lleva coordenadas): sólo quién y por qué. Sobrevive a los despliegues.
        logging.getLogger("saga.antitrampas").warning("sospecha de %s: %s", user_key, entrada["reason"])

    return entrada


#: Claves de la evidencia de una sospecha que llevan COORDENADAS de una persona
#: (p. ej. el par `from`/`to` de «velocidad imposible»).
CLAVES_CON_COORDENADAS = ("from", "to", "lat", "lon", "samples", "position", "origin")


def count_entries_with_coordinates(db_path: str) -> int:
    """Cuántas sospechas guardadas llevan coordenadas en su evidencia."""
    volcar_pendientes(db_path)
    datos = load_json(db_path, {})
    if not isinstance(datos, dict):
        return 0
    total = 0
    for lista in datos.values():
        if not isinstance(lista, list):
            continue
        for entrada in lista:
            evidencia = entrada.get("evidence") if isinstance(entrada, dict) else None
            if isinstance(evidencia, dict) and any(clave in evidencia for clave in CLAVES_CON_COORDENADAS):
                total += 1
    return total


def scrub_coordinates(db_path: str) -> int:
    """Quita las coordenadas de la evidencia de todas las sospechas.

    Es parte de la purga de datos personales: `anti_cheat.json` guardaba de
    dónde a dónde iba un jugador (lat/lon exactos) sin que nada lo borrase
    (caza de fallos S3). Las sospechas se conservan -motivo, hora, distancia,
    velocidad- pero sin sitio. Devuelve cuántas entradas se limpiaron.
    """
    limpiadas = {"n": 0}

    def _limpiar(actual):
        if not isinstance(actual, dict):
            return {}
        for lista in actual.values():
            if not isinstance(lista, list):
                continue
            for entrada in lista:
                evidencia = entrada.get("evidence") if isinstance(entrada, dict) else None
                if not isinstance(evidencia, dict):
                    continue
                quitadas = [clave for clave in CLAVES_CON_COORDENADAS if clave in evidencia]
                if quitadas:
                    for clave in quitadas:
                        evidencia.pop(clave, None)
                    limpiadas["n"] += 1
        return actual

    update_json(db_path, {}, _limpiar)
    return limpiadas["n"]


def list_suspicions(db_path: str, user: Optional[str] = None) -> dict:
    """Todas las sospechas, o sólo las de `user` si se pide."""
    volcar_pendientes(db_path)
    data = load_json(db_path, {})
    if not isinstance(data, dict):
        return {}
    if user is None:
        return data
    user_key = str(user or "").strip()
    lista = data.get(user_key)
    return {user_key: lista if isinstance(lista, list) else []}


#: Cómo se cerró un aviso desde el panel (24/11): mirado y sin más, o con tiempo sumado.
COMO_SE_REVISO = ("revisado", "penalizado")


def mark_reviewed(db_path: str, user: str, at: int, reason: str, como: str = "revisado") -> Optional[dict]:
    """Marca como revisada UNA anotación (la de `user` con esa hora y ese motivo). Devuelve la entrada o None si no está.

    Idempotente: si ya estaba revisada se queda como estaba (la primera vez manda; un reintento de la cola sin red no
    cambia la hora ni convierte un «penalizado» en «revisado»). No borra nada: la anotación y su prueba se conservan.
    """
    user_key = str(user or "").strip()
    como = como if como in COMO_SE_REVISO else "revisado"
    hallada = {"entrada": None}

    def _marcar(actual):
        actual = actual if isinstance(actual, dict) else {}
        for entrada in actual.get(user_key) or []:
            if isinstance(entrada, dict) and entrada.get("at") == at and entrada.get("reason") == reason:
                if not entrada.get("revisada_en"):
                    entrada["revisada_en"] = int(time.time() * 1000)
                    entrada["revisada_como"] = como
                hallada["entrada"] = dict(entrada)
                break
        return actual

    if user_key:
        volcar_pendientes(db_path)
        update_json(db_path, {}, _marcar)
    return hallada["entrada"]


def count_suspicions(db_path: str) -> dict:
    """Cuántas entradas (sospechas + info) tiene cada jugador. Resumen del panel."""
    volcar_pendientes(db_path)
    data = load_json(db_path, {})
    if not isinstance(data, dict):
        return {}
    return {
        user: len(lista)
        for user, lista in data.items()
        if isinstance(lista, list) and lista
    }


def _es_sospecha(entrada: Any) -> bool:
    """True si `entrada` es una sospecha real, no una nota "info" neutra.

    Una entrada SIN `severity` es de antes de que existiera este campo:
    todo lo que había entonces era sospecha, así que se trata igual
    -compatibilidad con `anti_cheat.json` ya escrito-.
    """
    if not isinstance(entrada, dict):
        return False
    return entrada.get("severity") != SEVERITY_INFO


#: Notas neutras que, repetidas al mismo jugador, sí hay que mirar (desde la tercera). Lo mismo en campo.ts.
NOTAS_QUE_SUMAN = {"organizer_advance": 3}


def grupos_sin_revisar(datos: Any) -> int:
    """Tarjetas por revisar del panel: una por jugador y motivo (24/11, panel 2). Antes el botón contaba anotaciones
    sueltas: cuatro rescates del mismo jugador eran «4» en el botón y cuatro tarjetas iguales en la lista."""
    if not isinstance(datos, dict):
        return 0
    total = 0
    for lista in datos.values():
        if not isinstance(lista, list):
            continue
        grupos: Dict[str, list] = {}
        for e in lista:
            if isinstance(e, dict):
                grupos.setdefault(str(e.get("reason") or ""), []).append(e)
        for motivo, entradas in grupos.items():
            if not any(not e.get("revisada_en") for e in entradas):
                continue
            if any(_es_sospecha(e) for e in entradas) or len(entradas) >= NOTAS_QUE_SUMAN.get(motivo, 10 ** 9):
                total += 1
    return total


def count_by_severity(lista: list) -> dict:
    """Desglose sospechas/info de la lista de un jugador. Para el panel."""
    sospechas = sum(1 for entrada in lista if _es_sospecha(entrada))
    info = len(lista) - sospechas
    return {"suspicion_count": sospechas, "info_count": info}


# ---------------------------------------------------------------------------
# Comprobaciones. Cada una devuelve la sospecha registrada, o None si no hay.
# ---------------------------------------------------------------------------

def _reset_speed_streak(streak_db_path: str, user: str) -> None:
    """El tramo actual no es sospechoso: se olvida cualquier racha anterior."""
    user_key = str(user or "").strip()
    if not user_key:
        return

    # Lo normal es que no haya racha que olvidar: se mira SIN cerrojo ni
    # escritura. Esto corre en cada latido de cada móvil (caza de fallos S1).
    visto = load_json(streak_db_path, {})
    if not isinstance(visto, dict) or user_key not in visto:
        return

    def _actualizar(actual):
        actual = actual if isinstance(actual, dict) else {}
        if user_key in actual:
            actual = dict(actual)
            actual.pop(user_key, None)
        return actual

    update_json(streak_db_path, {}, _actualizar)


def _bump_speed_streak(streak_db_path: str, user: str) -> int:
    """Un tramo más de velocidad implausible: suma uno a la racha y la devuelve."""
    user_key = str(user or "").strip()
    if not user_key:
        return 1

    resultado = {"n": 1}

    def _actualizar(actual):
        actual = dict(actual) if isinstance(actual, dict) else {}
        n = int(actual.get(user_key) or 0) + 1
        actual[user_key] = n
        resultado["n"] = n
        return actual

    try:
        update_json(streak_db_path, {}, _actualizar)
    except Exception:  # noqa: BLE001 - la racha es diagnóstico: sin poder escribirla, cuenta como un tramo
        logging.getLogger("saga.antitrampas").warning("no se pudo guardar la racha de velocidad", exc_info=True)
    return resultado["n"]


def _precisas(*accuracies: Optional[float]) -> bool:
    """¿Todas las precisiones son conocidas y buenas (≤ PRECISION_FIABLE_M)? Sin dato, no."""
    try:
        return all(a is not None and 0 <= float(a) <= PRECISION_FIABLE_M for a in accuracies)
    except (TypeError, ValueError):
        return False


def check_travel_speed(
    db_path: str,
    streak_db_path: str,
    user: str,
    prev_lat: Optional[float],
    prev_lon: Optional[float],
    prev_at_s: Optional[float],
    prev_accuracy: Optional[float],
    new_lat: float,
    new_lon: float,
    new_at_s: float,
    new_accuracy: Optional[float],
    level: Optional[int] = None,
    total_stages: Optional[int] = None,
    prev_source: Optional[str] = None,
    new_source: Optional[str] = None,
) -> Optional[dict]:
    """Velocidad implausible ENTRE NODOS, sostenida en más de un tramo.

    Dos motivos para no mirar esto en cualquier momento de la partida:

    - **Antes de completar el primer nodo** un jugador puede llegar en coche
      -de casa al punto de partida- a una velocidad que sería imposible a pie
      entre dos nodos de la ruta. No es trampa, es cómo se llega al inicio.
    - **Con la misión ya terminada** no hay "entre nodos" que vigilar.

    Por eso sólo se evalúa con `0 < level < total_stages`: ha completado ya el
    primero y todavía no ha acabado. Sin ese dato (`level`/`total_stages` no
    informados) no se comprueba nada -mejor no flaguear que flaguear a
    ciegas-.

    Un tercer motivo, y es a propósito: si CUALQUIERA de los dos puntos del
    tramo viene de posición MANUAL/debug (`prev_source` o `new_source` ==
    MANUAL_POSITION_SOURCE), el salto es esperado -es justo para eso existe
    el modo prueba, ver PlayerApp.tsx handleDebugSetPosition- y no cuenta
    como velocidad implausible. Se resetea también la racha, así que un
    tramo real->manual->real no arrastra nada de un lado a otro.

    Y un único salto de GPS -por ruidoso que sea el fix- nunca basta: sólo
    cuenta si la velocidad implausible se repite en
    `MIN_CONSECUTIVE_SPEED_VIOLATIONS` tramos consecutivos del mismo jugador.
    Un salto aislado se olvida en el siguiente latido bueno.
    """
    if level is None or total_stages is None or level <= 0 or level >= total_stages:
        _reset_speed_streak(streak_db_path, user)
        return None

    if prev_source == MANUAL_POSITION_SOURCE or new_source == MANUAL_POSITION_SOURCE:
        _reset_speed_streak(streak_db_path, user)
        return None

    if prev_lat is None or prev_lon is None or not prev_at_s:
        return None

    delta_s = float(new_at_s) - float(prev_at_s)
    if delta_s < MIN_INTERVAL_S:
        return None

    distancia_m = haversine_m(prev_lat, prev_lon, new_lat, new_lon)
    margen_m = _accuracy_margin(prev_accuracy, new_accuracy)
    distancia_neta_m = max(0.0, distancia_m - margen_m)
    if distancia_neta_m <= 0:
        _reset_speed_streak(streak_db_path, user)
        return None

    velocidad_kmh = (distancia_neta_m / delta_s) * 3.6
    if velocidad_kmh <= MAX_PLAUSIBLE_SPEED_KMH:
        _reset_speed_streak(streak_db_path, user)
        return None

    racha = _bump_speed_streak(streak_db_path, user)
    salto = distancia_neta_m >= SALTO_IMPOSIBLE_M and _precisas(prev_accuracy, new_accuracy)
    if racha < MIN_CONSECUTIVE_SPEED_VIOLATIONS and not salto:
        return None

    return record_suspicion(
        db_path,
        user,
        "impossible_travel_speed",
        {
            "speed_kmh": round(velocidad_kmh, 1),
            "distance_m": round(distancia_m, 1),
            "elapsed_s": round(delta_s, 1),
            "accuracy_margin_m": round(margen_m, 1),
            "consecutive_segments": racha,
            "salto_unico": bool(salto and racha < MIN_CONSECUTIVE_SPEED_VIOLATIONS),
            "from": {"lat": prev_lat, "lon": prev_lon},
            "to": {"lat": new_lat, "lon": new_lon},
        },
    )


def _game_id_del_nodo(node: dict) -> str:
    """`game_id` de un nodo, con la misma resolución que `kind_del_nodo`.

    No se reexporta desde mision.py porque aquí sólo interesa el id para
    mirar la tabla de duraciones -no hace falta el resto de esa función-.
    """
    if not isinstance(node, dict):
        return ""
    interaccion = node.get("interaction") if isinstance(node.get("interaction"), dict) else {}
    config = interaccion.get("config") if isinstance(interaccion.get("config"), dict) else {}
    if not config and isinstance(node.get("config"), dict):
        config = node["config"]
    return str((config or {}).get("game_id") or "").strip().lower()


def _umbral_fisico_ms(game_id: str, node: dict) -> int:
    """Suelo físico para `game_id`: el propio si tiene uno, si no el genérico."""
    entrada = MINIGAME_HARD_FLOOR_MS_BY_GAME.get(game_id)
    if entrada is None:
        return MIN_PLAUSIBLE_STAGE_MS
    if callable(entrada):
        try:
            return int(entrada(node))
        except (TypeError, ValueError):
            return MIN_PLAUSIBLE_STAGE_MS
    try:
        return max(MIN_PLAUSIBLE_STAGE_MS, int(entrada))
    except (TypeError, ValueError):
        return MIN_PLAUSIBLE_STAGE_MS


def _muestras_de(samples_db_path: str, game_id: str) -> list:
    data = load_json(samples_db_path, {})
    if not isinstance(data, dict):
        return []
    lista = data.get(game_id)
    return [v for v in lista if isinstance(v, (int, float))] if isinstance(lista, list) else []


def _mediana(valores: list) -> float:
    ordenados = sorted(valores)
    n = len(ordenados)
    mitad = n // 2
    if n % 2 == 1:
        return float(ordenados[mitad])
    return (ordenados[mitad - 1] + ordenados[mitad]) / 2.0


def _registrar_muestra(samples_db_path: str, game_id: str, ms: int) -> None:
    """Guarda `ms` como una partida más de `game_id`, en esta misión.

    Se guarda SIEMPRE, esté o no flagueada -es lo que pide la tarea: "ese
    minijuego en la misión actual", no sólo los tiempos que ya se dieron por
    buenos-. No es tan arriesgado como parece: la MEDIANA es robusta a unos
    pocos valores extremos (un par de tramposos entre 50 jugadores apenas la
    mueve), y esto es sólo una ayuda para decidir si SE FLAGUEA, nunca un
    bloqueo -el organizador sigue viendo cada sospecha en el panel-. Lo que
    de verdad protege de que alguien "lave" el umbral a fuerza de repetir
    tiempos absurdos es que cada flag queda anotada y visible: una mediana
    que de pronto se desploma con la misión en marcha es en sí misma la señal
    que el organizador necesita revisar.
    """
    if not game_id:
        return

    def _actualizar(actual):
        actual = dict(actual) if isinstance(actual, dict) else {}
        lista = actual.get(game_id)
        lista = list(lista) if isinstance(lista, list) else []
        lista.append(ms)
        actual[game_id] = lista[-_MAX_MUESTRAS_POR_JUEGO:]
        return actual

    try:
        update_json(samples_db_path, {}, _actualizar)
    except Exception:  # noqa: BLE001 - una muestra de ayuda no puede tumbar un avance (cerrojo del fichero)
        logging.getLogger("saga.antitrampas").warning("no se pudo guardar una muestra de tiempos", exc_info=True)


def check_completion_time(
    db_path: str,
    user: str,
    node: dict,
    time_spent_ms: Optional[int],
    samples_db_path: Optional[str] = None,
) -> Optional[dict]:
    """Un minijuego superado más rápido de lo físicamente posible.

    Sólo aplica a MINIJUEGOS (ver `kind_del_nodo`). Un checkpoint o un QR se
    "superan" con un solo toque o un escaneo -no hay partida que jugar-, y un
    coleccionable es un pickup: tocar y listo. Medirles un tiempo mínimo de
    partida los flaguearía por hacer exactamente lo que se espera de ellos.

    Umbral en dos pasos, deliberadamente conservador (ver el porqué en los
    comentarios de MIN_PLAUSIBLE_STAGE_MS -la tabla "por duración típica" de
    v5.34.0 era el propio bug-):

    1. Suelo FÍSICO (`_umbral_fisico_ms`): el genérico de 2 s, o el propio de
       la familia si hay un límite calculable de verdad (p.ej. sequence_code,
       N pasos reales del nodo). Por debajo de esto es candidato a sospecha.
    2. Red de seguridad (`samples_db_path`): si ya hay
       `MIN_MUESTRAS_PARA_MEDIANA` o más partidas registradas de este
       `game_id` en esta misión, sólo se flaguea si además el tiempo está muy
       por debajo (`_UMBRAL_FRACCION_DE_LA_MEDIANA`) de la mediana real
       observada -calculada ANTES de sumar esta partida-. Así un récord
       legítimo -rápido, pero cerca de otros tiempos ya vistos- no queda
       marcado sólo por ser más rápido que el suelo teórico. Sin bastantes
       muestras todavía (misión nueva, minijuego poco jugado) se juzga sólo
       por el suelo físico: mejor no flaguear que flaguear a ciegas con una
       base de un solo dato.

    Cada partida evaluada se guarda en `samples_db_path` -flagueada o no-,
    para que la mediana de la próxima vez sea de verdad "lo que se ve en esta
    misión" (ver `_registrar_muestra`).
    """
    kind = kind_del_nodo(node) if isinstance(node, dict) else None
    if kind != "minijuego":
        return None

    if time_spent_ms is None:
        return None
    try:
        ms = int(time_spent_ms)
    except (TypeError, ValueError):
        return None

    game_id = _game_id_del_nodo(node)
    umbral_ms = _umbral_fisico_ms(game_id, node)

    candidato = 0 <= ms < umbral_ms
    resultado = None

    if candidato:
        flaguear = True
        if samples_db_path:
            muestras = _muestras_de(samples_db_path, game_id)
            if len(muestras) >= MIN_MUESTRAS_PARA_MEDIANA:
                mediana_ms = _mediana(muestras)
                if ms >= mediana_ms * _UMBRAL_FRACCION_DE_LA_MEDIANA:
                    flaguear = False
        if flaguear:
            resultado = record_suspicion(
                db_path,
                user,
                "completion_faster_than_possible",
                {
                    "node_id": node.get("id") if isinstance(node, dict) else None,
                    "game_id": game_id or None,
                    "time_spent_ms": ms,
                    "min_plausible_ms": umbral_ms,
                },
            )

    if ms >= 0 and samples_db_path:
        _registrar_muestra(samples_db_path, game_id, ms)

    return resultado


def check_future_timestamp(
    db_path: str,
    user: str,
    local_created_ms: Optional[int],
    server_now_ms: Optional[int] = None,
    node_id: Optional[str] = None,
) -> Optional[dict]:
    """Un evento sincronizado desde la cola offline con fecha futura.

    Pasa cuando el reloj del móvil está mal puesto -sin red no hay NTP que lo
    corrija- o cuando alguien edita a mano el evento guardado para fingir que
    pasó antes o después de lo real. El margen de cinco minutos absorbe el
    primer caso; lo que quede por encima es lo segundo.
    """
    if not local_created_ms:
        return None
    now_ms = server_now_ms if server_now_ms is not None else int(time.time() * 1000)
    adelanto_ms = int(local_created_ms) - int(now_ms)
    if adelanto_ms <= FUTURE_TIMESTAMP_TOLERANCE_MS:
        return None

    return record_suspicion(
        db_path,
        user,
        "offline_event_timestamp_in_future",
        {
            "node_id": node_id,
            "local_created_at_ms": int(local_created_ms),
            "server_now_ms": now_ms,
            "ahead_ms": adelanto_ms,
        },
    )


#: Holgura al comparar el tiempo que declara el móvil con el que el servidor vio
#: pasar entre dos avances: el reloj del móvil y el tiempo de red no son
#: exactos, y un avance subido desde la cola llega con su hora corregida a ojo.
DECLARED_TIME_TOLERANCE_MS = 60_000
DECLARED_TIME_TOLERANCE_FRACTION = 0.25


def check_declared_time_vs_observed(
    db_path: str,
    user: str,
    node: dict,
    declared_ms: Optional[int],
    observed_ms: Optional[int],
) -> Optional[dict]:
    """El tiempo declarado en un nodo no cabe entre los dos avances que vio el servidor.

    El tiempo por nodo (`time_spent_ms`) y el total de la clasificación los
    declara el móvil; el servidor sólo ve CUÁNDO llega cada avance. Un nodo no
    puede haber durado más que el intervalo entre el avance anterior y éste
    (`observed_ms`): si el móvil declara más, el dato está manipulado o el reloj
    del móvil miente. Sólo FLAG: no cambia el avance ni la clasificación.

    Sin `observed_ms` (primer avance, o un evento de la cola sin hora fiable) no
    se compara nada: mejor no marcar que marcar a ciegas.
    """
    try:
        declarado = int(declared_ms)
        observado = int(observed_ms)
    except (TypeError, ValueError, OverflowError):
        return None

    if declarado <= 0 or observado <= 0:
        return None

    holgura = max(DECLARED_TIME_TOLERANCE_MS, int(observado * DECLARED_TIME_TOLERANCE_FRACTION))
    if declarado <= observado + holgura:
        return None

    return record_suspicion(
        db_path,
        user,
        "declared_time_exceeds_observed",
        {
            "node_id": node.get("id") if isinstance(node, dict) else None,
            "declared_ms": declarado,
            "observed_ms": observado,
            "tolerance_ms": holgura,
        },
    )


# ---------------------------------------------------------------------------
# 24/11 (panel 2): reglas que miran los AVANCES (los dos caminos: en directo y la cola sin red pasan por
# `avance._comprobar_tiempo_declarado`), no los latidos. Así valen también sin GPS en directo.
# ---------------------------------------------------------------------------

#: Velocidad media entre dos nodos (en línea recta, la distancia MÍNIMA que hay que recorrer) a partir de la cual la
#: confianza pasa de 0,5. Referencias: andar ~6 km/h, correr ~13, bici ~32. Por debajo de 12 km/h, nada; a 25, casi
#: seguro. Es una curva (logística), no un sí/no: la confianza va en la prueba y el panel ordena por ella.
VELOCIDAD_ENTRE_NODOS_MEDIA_KMH = 18.5
VELOCIDAD_ENTRE_NODOS_ANCHO_KMH = 2.2
#: Margen fijo, además del radio de los dos nodos: se puede completar desde el borde del círculo de cada uno.
MARGEN_ENTRE_NODOS_M = 40.0
#: Holgura de reloj para decir que un avance «va hacia atrás» (o antes del inicio de la partida).
RELOJ_ATRAS_TOLERANCIA_MS = 5 * 60 * 1000


def confianza_por_velocidad(kmh: float) -> float:
    """0..1: lo seguro que es que nadie hace esto a pie (logística centrada en 18,5 km/h)."""
    try:
        x = (float(kmh) - VELOCIDAD_ENTRE_NODOS_MEDIA_KMH) / VELOCIDAD_ENTRE_NODOS_ANCHO_KMH
    except (TypeError, ValueError):
        return 0.0
    if x > 50:
        return 1.0
    if x < -50:
        return 0.0
    return 1.0 / (1.0 + math.exp(-x))


def _sitio(node: Any):
    """(lat, lon, radio) de un nodo con sitio en el mapa, o None. Admite `location{}` y el formato plano."""
    if not isinstance(node, dict):
        return None
    ubic = node.get("location") if isinstance(node.get("location"), dict) else node
    try:
        lat, lon = float(ubic.get("lat")), float(ubic.get("lon"))
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return None
    try:
        radio = float(ubic.get("radius_m", ubic.get("radius")) or 0)
    except (TypeError, ValueError):
        radio = 0.0
    return lat, lon, max(0.0, radio)


def check_node_to_node_speed(
    db_path: str,
    user: str,
    prev_node: Any,
    node: Any,
    prev_ms: Optional[int],
    now_ms: Optional[int],
) -> Optional[dict]:
    """Dos nodos completados demasiado seguidos para la distancia que los separa.

    La recta entre los dos nodos (menos sus radios y un margen) es lo MÍNIMO que hay que andar: el camino real siempre
    es más largo, así que esto no acusa a quien va por un sendero que da vueltas. Sólo se anota con confianza ≥ 0,5
    (~18,5 km/h de media). Sin el nodo anterior (un salto del organizador, un reinicio) o sin sitio, no se mira.
    """
    a, b = _sitio(prev_node), _sitio(node)
    if a is None or b is None or not prev_ms or not now_ms:
        return None
    transcurrido_s = (int(now_ms) - int(prev_ms)) / 1000.0
    if transcurrido_s <= 0:
        return None
    recta_m = haversine_m(a[0], a[1], b[0], b[1])
    neta_m = recta_m - a[2] - b[2] - MARGEN_ENTRE_NODOS_M
    if neta_m <= 0:
        return None
    kmh = neta_m / transcurrido_s * 3.6
    confianza = confianza_por_velocidad(kmh)
    if confianza < 0.5:
        return None
    return record_suspicion(
        db_path,
        user,
        "node_to_node_too_fast",
        {
            "node_id": node.get("id") if isinstance(node, dict) else None,
            "prev_node_id": prev_node.get("id") if isinstance(prev_node, dict) else None,
            "distance_m": round(neta_m),
            "elapsed_s": round(transcurrido_s, 1),
            "speed_kmh": round(kmh, 1),
            "confianza": round(confianza, 2),
        },
    )


def check_advance_order(
    db_path: str,
    user: str,
    node: Any,
    now_ms: Optional[int],
    prev_ms: Optional[int],
    inicio_ms: Optional[int] = None,
) -> Optional[dict]:
    """Un avance con la hora ANTERIOR al avance previo, o anterior al inicio de la partida.

    Pasa con un reloj del móvil atrasado a mano para que un nodo «dure menos», o con una cola editada. Cinco minutos
    de holgura (el mismo margen que la hora adelantada).
    """
    if not now_ms:
        return None
    nodo_id = node.get("id") if isinstance(node, dict) else None
    if prev_ms and int(now_ms) < int(prev_ms) - RELOJ_ATRAS_TOLERANCIA_MS:
        return record_suspicion(
            db_path, user, "advance_time_out_of_order",
            {"node_id": nodo_id, "atras_ms": int(prev_ms) - int(now_ms)},
        )
    if inicio_ms and int(now_ms) < int(inicio_ms) - RELOJ_ATRAS_TOLERANCIA_MS:
        return record_suspicion(
            db_path, user, "advance_before_game_start",
            {"node_id": nodo_id, "antes_ms": int(inicio_ms) - int(now_ms)},
        )
    return None


#: Una muestra «real» a menos de esto del centro exacto del nodo. Con GPS de verdad (error de metros) caer dos veces en
#: el mismo palmo es rarísimo; una posición inventada copiando las coordenadas del nodo lo hace siempre.
CLAVADO_EN_EL_NODO_M = 0.5
#: Muestras seguidas idénticas (misma lat, lon Y precisión) para decir «GPS congelado»: el GPS real tiembla aunque el
#: móvil esté quieto en una mesa. La precisión sola NO vale: el iPhone la da redondeada (5, 10, 65 m) y se repite.
MUESTRAS_CONGELADAS = 5


def check_gps_patterns(db_path: str, user: str, node: Any, muestras: Any) -> Optional[dict]:
    """Muestras de GPS de un avance que no parecen de un GPS: clavadas en el nodo o congeladas. Una sola anotación."""
    if not isinstance(muestras, list):
        return None
    reales = [m for m in muestras if isinstance(m, dict) and m.get("src", "real") == "real"
              and isinstance(m.get("lat"), (int, float)) and isinstance(m.get("lon"), (int, float))]
    if len(reales) < 2:
        return None
    nodo_id = node.get("id") if isinstance(node, dict) else None
    sitio = _sitio(node)
    if sitio is not None:
        # 26/12: puntos DISTINTOS. El móvil fija el punto de quien está quieto y repite el mismo: eso es una lectura, no varias.
        clavadas = len({(m["lat"], m["lon"]) for m in reales
                        if haversine_m(sitio[0], sitio[1], m["lat"], m["lon"]) < CLAVADO_EN_EL_NODO_M})
        if clavadas >= 2:
            return record_suspicion(db_path, user, "gps_exact_on_node", {"node_id": nodo_id, "muestras": clavadas})
    racha = mejor = 1
    for previa, m in zip(reales, reales[1:]):
        igual = previa["lat"] == m["lat"] and previa["lon"] == m["lon"] and previa.get("acc") == m.get("acc")
        racha = racha + 1 if igual else 1
        mejor = max(mejor, racha)
    if mejor >= MUESTRAS_CONGELADAS:
        # 26/12: nota y no sospecha. Desde el 22/11 el móvil fija el punto de quien está quieto (para que no baile en el
        # mapa) y manda la misma posición en cada latido: lo daba cualquiera parado cuatro minutos con un reto.
        return record_suspicion(db_path, user, "gps_frozen", {"node_id": nodo_id, "muestras": mejor}, severity="info")
    return None


def contar(db_path: str, user: str, reason: str) -> int:
    """Cuántas anotaciones con ese motivo lleva ya `user` (p. ej. rescates sin GPS)."""
    lista = list_suspicions(db_path, user).get(str(user or "").strip()) or []
    return sum(1 for e in lista if isinstance(e, dict) and e.get("reason") == reason)


# ---------------------------------------------------------------------------
# Posición manual/debug: nota NEUTRA, no sospecha (ver MANUAL_POSITION_SOURCE).
# ---------------------------------------------------------------------------

def _manual_notice_marked(notice_db_path: str, user_key: str) -> bool:
    data = load_json(notice_db_path, {})
    return bool(isinstance(data, dict) and data.get(user_key))


def _set_manual_notice(notice_db_path: str, user_key: str, marcado: bool) -> None:
    # Igual que la racha: casi siempre no hay nada que cambiar, y esto se
    # ejecuta en cada latido. Sin cerrojo ni escritura si ya está como se pide.
    visto = load_json(notice_db_path, {})
    visto = visto if isinstance(visto, dict) else {}
    if bool(visto.get(user_key)) == bool(marcado):
        return

    def _actualizar(actual):
        actual = dict(actual) if isinstance(actual, dict) else {}
        if marcado:
            actual[user_key] = True
        else:
            actual.pop(user_key, None)
        return actual

    update_json(notice_db_path, {}, _actualizar)


def note_manual_position(
    db_path: str,
    notice_db_path: str,
    user: str,
    source: Optional[str],
) -> Optional[dict]:
    """Deja constancia de que `user` usó GPS manual/debug -sin acusar de nada-.

    Como mucho una nota "info" por SESIÓN de uso manual: mientras el jugador
    siga mandando latidos con `source == MANUAL_POSITION_SOURCE` no se repite
    nada, y en cuanto vuelve a GPS real se olvida la marca -así que si más
    tarde activa el modo prueba otra vez, se anota de nuevo, porque es una
    sesión distinta-. El panel de administración la muestra separada de las
    sospechas, con un estilo neutro (ver ActivityPanel.tsx).
    """
    user_key = str(user or "").strip()
    if not user_key:
        return None

    if source != MANUAL_POSITION_SOURCE:
        _set_manual_notice(notice_db_path, user_key, False)
        return None

    if _manual_notice_marked(notice_db_path, user_key):
        return None

    _set_manual_notice(notice_db_path, user_key, True)
    return record_suspicion(
        db_path,
        user,
        "manual_position_used",
        {},
        severity=SEVERITY_INFO,
    )
