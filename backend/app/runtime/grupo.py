"""Juegos de grupo ligeros (4/12 y 6/12): la «carta secreta», el Semáforo de brazos, Contrabando ¡dudo!, Código partido,
Rumbo compartido y Cadena de códigos.

Son nodos de grupo como la Cerradura (cubo normal con la chapa de multijugador, premio en estrellas, nunca bloquean) y
comparten una pieza: la **carta secreta**. 6/12 (el organizador): el nodo cuenta un TIEMPO FIJO para todos
(`tiempo_fijo_s`, ver `tiempo_fijo_ms`), así que nadie corre ni se le castiga por esperar a su grupo. Los cinco
funcionan igual con 2 que con 5: quien falta (o se queda sin móvil) se marca y su parte desaparece, y quien se queda solo
sigue la ruta sin estrellas.

La carta secreta
----------------
* Cada jugador recibe al bajarse la misión UNA clave propia (`clave_de`: un hash con la clave del servidor, el nodo, el
  equipo y él). Sólo la suya: las de los demás no viajan al móvil. De ella salen sus dados, o el mensaje que le toca
  señalar. Sin red el móvil lo saca igual (TypeScript: `families/grupo/grupo.ts`, mismas fórmulas, probadas contra este
  módulo en tests/js/grupo.cjs).
* Lo secreto se ve manteniendo pulsado y se esconde al soltar o al salir de la pantalla.
* Lo que sube a la cola al acabar es un informe de unas decenas de bytes por jugador (`evidencia.grupo`). El servidor,
  que sí tiene todas las claves, REHACE la partida desde las semillas y comprueba lo que el móvil dice: lo dudoso se
  anota (`informe`, en el panel de equipos) y no bloquea nada. Un jugador sin informe se queda «pendiente».
* El premio (estrellas) cuenta con el informe confirmado o pendiente; si es dudoso se quita solo. Nunca cambia el nodo
  superado: aquí no se juega por minutos.

Por qué cuesta hacer trampa (ver también docs/juego-y-minijuegos.md#juegos-de-grupo-ligeros)
* Semáforo: el mensaje sólo lo ve quien señala; los demás sólo ven gestos a 20-30 m. El último comprueba contra una huella
  (con sal, 3 intentos) y el servidor rehace el mensaje, mira que el resultado cuadre, que no se haya hecho
  imposiblemente rápido y que la cadena sea coherente: si el último acierta el mensaje entero y quien se lo señalaba
  tenía otro, vio el móvil del primero.
* Contrabando: los dados de cada uno salen de SU clave. Mentir en la apuesta es el juego; mentir al contar o al decir
  quién pierde no, porque el servidor tiene todos los dados y rehace cada duda. 6/12: un móvil apunta la duda entera y
  los demás sólo confirman quién perdió; el servidor junta los registros de la mesa ronda a ronda.
* Código partido: cada uno ve SU trozo del código (8 s en total por ronda) y se lo dicta a quien teclea. Si quien teclea
  acierta el trozo de alguien que dice no haberlo mirado nunca, se lo ha sacado de otro sitio («atajo»).
* Rumbo compartido: cada móvil tiene UN tramo (rumbo y metros) del camino al sitio escondido; sólo sumándolos se llega.
  El servidor mira el GPS del avance contra el destino.
* Cadena de códigos: cada tramo es un reto corto que acaba en un código de 4 cifras; el siguiente lo teclea para
  empezar el suyo. El servidor rehace todos los códigos.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import sqlite3
import threading
from contextlib import contextmanager
from typing import Any

from backend.app.runtime import equipos as _equipos
from backend.app.runtime.anti_cheat import _suelo_chispas

SEMAFORO = "semaforo_brazos"
DUDO = "dudo_contrabando"
CODIGO = "codigo_partido"
RUMBO = "rumbo_compartido"
RELEVO = "relevo_encadenado"
JUEGOS = (SEMAFORO, DUDO, CODIGO, RUMBO, RELEVO)

#: 6/12: lo que cuenta el nodo para todos (la clasificación no premia correr en un juego de grupo).
TIEMPO_FIJO_S = 180
#: Grupo de juego de los tres nuevos: hasta 5 (un equipo de 6 juega en dos grupos de 3).
TOPE_GRUPO = 5

# --- Semáforo de brazos ---
RONDAS = 3
TOPE_CADENA = 4
GESTOS = 8
INTENTOS = 3
#: Lo que se tarda en MARCAR cada gesto. 01/01: antes eran 1,5 s por gesto y por salto de la fila, pero el reloj del último
#: empieza cuando él pulsa «¡Listos!»: si lo hacía con los gestos ya llegándole, perdía las estrellas sin hacer nada malo.
MS_MINIMO_POR_GESTO = 500

# --- Contrabando ---
TOPE_MESA = 5
RONDAS_MAX = 10
CARAS = 6

# --- Código partido ---
#: Cifras del trozo de cada uno según el tamaño del grupo: el código entero va de 6 (con 2) a 12 (con 5).
LARGO_CODIGO = {2: 6, 3: 4, 4: 3, 5: 3}
INTENTOS_CODIGO = 3
#: Lo que se puede mirar el trozo propio en cada ronda, en total (luego, de memoria).
VISTA_MS = 8000
#: Lo que se tarda en teclear cada cifra (se la pueden haber dictado antes de abrir la ronda).
MS_MINIMO_POR_CIFRA = 150

# --- Cadena de códigos ---
#: El reto de cada tramo: Chispas corto, como el de la Cerradura.
RETO_RELEVO = {"game_id": "spark_radar", "target_hits": 12, "time_limit_s": 30, "echo_ratio": 0.2}
#: Lo que tardan en SALIR esas chispas. 01/01: eran 8 s a ojo, y sin fallar ninguna se gana en 7,5.
MS_MINIMO_TRAMO = _suelo_chispas({"config": RETO_RELEVO})


def h(texto: str) -> str:
    """El hash de todo: SHA-256 en hexadecimal (el móvil usa el mismo: utils/sha256.ts)."""
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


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


def es_grupo(node: Any) -> bool:
    return juego_de(node) in JUEGOS


def juego_de(node: Any) -> str:
    from backend.app.runtime.evidencia import _game_id

    return _game_id(node) if isinstance(node, dict) else ""


def _coordenada(valor, tope: float):
    if valor is None or isinstance(valor, bool):
        return None
    try:
        x = float(valor)
    except (TypeError, ValueError, OverflowError):
        return None
    return x if math.isfinite(x) and abs(x) <= tope else None


def normalizar_config(game_id: str, raw: Any) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    base = {
        "objective": "grupo",
        "game_id": game_id,
        "completion_method": "team",
        "premio_estrellas": _entero(raw.get("premio_estrellas"), 2, 0, 5),
        "tiempo_fijo_s": _entero(raw.get("tiempo_fijo_s"), TIEMPO_FIJO_S, 30, 900),
    }
    if game_id == DUDO:
        base["premio_ganador"] = _entero(raw.get("premio_ganador"), 1, 0, 3)
        base["rondas_max"] = _entero(raw.get("rondas_max"), RONDAS_MAX, 3, 20)
    if game_id == RUMBO:
        # El sitio escondido lo elige el organizador (a 60-200 m del nodo, donde se pueda llegar andando).
        base["destino_lat"] = _coordenada(raw.get("destino_lat"), 90)
        base["destino_lon"] = _coordenada(raw.get("destino_lon"), 180)
        base["radio_m"] = _entero(raw.get("radio_m"), 20, 10, 60)
    return base


def tiempo_fijo_ms(node: Any) -> int | None:
    """6/12: el tiempo que cuenta un nodo de juego de grupo (el mismo para todos); None si no es de grupo."""
    juego = juego_de(node)
    if juego not in JUEGOS:
        return None
    from backend.app.runtime.evidencia import _config_del_nodo

    return normalizar_config(juego, _config_del_nodo(node))["tiempo_fijo_s"] * 1000


# ---------------------------------------------------------------------------
# La carta secreta: claves y reparto (puro)
# ---------------------------------------------------------------------------


def clave_de(secreto: str, node_id: Any, equipo: str, pid: str) -> str:
    return h(f"{secreto}:grupo:{node_id}:{equipo or '*'}:{pid}")[:20]


def partir(miembros: list[str], tope: int) -> list[list[str]]:
    """Trozos seguidos y parejos de como mucho `tope` (5 → 3+2, 6 → 3+3, 9 → 3+3+3); los de 1 no juegan."""
    n = len(miembros)
    if n == 0:
        return []
    k = math.ceil(n / tope)
    base, extra = divmod(n, k)
    salida, i = [], 0
    for j in range(k):
        t = base + (1 if j < extra else 0)
        salida.append(miembros[i:i + t])
        i += t
    return salida


def _grupo(main, cfg, pid):
    eq = _equipos.de_la_config(cfg)
    perfiles = _equipos.ids_de_perfiles(main, cfg)
    return _equipos.grupo_de(eq, perfiles, pid)


def _secreto(main) -> str:
    return main.get_session_signing_secret()


# --- Semáforo: cadenas, rotación, mensaje y huella ---


def orden_de_ronda(cadena: list[str], r: int) -> list[str]:
    """Quién señala (el primero), quién retransmite y quién comprueba (el último) en la ronda `r`: la cadena gira."""
    k = r % len(cadena) if cadena else 0
    return cadena[k:] + cadena[:k]


def presentes(orden: list[str], ausentes) -> list[str]:
    aus = {str(a) for a in (ausentes or [])}
    return [p for p in orden if p not in aus]


def mensaje(clave: str, r: int) -> list[int]:
    """El mensaje de la ronda `r` de quien señala: 3 + r gestos de 8. El móvil hace lo mismo (grupo.ts: `mensajeDe`)."""
    return [int(h(f"{clave}:m:{r}:{k}")[:8], 16) % GESTOS for k in range(3 + r)]


def orden_jugado(grupo: list[str], r: int, filas_r: dict[str, list], aus, papel: str) -> list[str]:
    """Quién jugó la ronda `r`, tal y como la cerró quien la comprobó (`papel`: «v» en el Semáforo, «t» en Código partido).

    01/01: cada fila lleva quién faltaba AL CERRAR ESA ronda (séptima casilla, máscara de puestos). Con la lista de
    ausentes del final para todas, si alguien se iba a mitad se rehacían sin él también las rondas que sí jugó: quien
    había comprobado bien salía «resultado_falso» y perdía todas las estrellas. Sin la casilla (móvil sin actualizar),
    como antes."""
    orden = orden_de_ronda(grupo, r)
    for p, e in filas_r.items():
        if e[1] == papel and len(e) > 6:
            suyo = presentes(orden, [m for i, m in enumerate(grupo) if e[6] >> i & 1])
            if suyo and suyo[-1] == p:
                return suyo
    return presentes(orden, aus)


def _rondas_de(fila: dict, clave: str) -> set[int]:
    """Las rondas en las que ese jugador estuvo: quien siguió la ruta sin jugar no cobra las de los demás."""
    return {e[0] for e in fila.get(clave, []) if e[1] != "-"}


def sal_de(secreto: str, node_id: Any, equipo: str, cadena: int, r: int) -> str:
    return h(f"{secreto}:sal:{node_id}:{equipo or '*'}:{cadena}:{r}")[:10]


def sal_mensaje(secreto: str, node_id: Any, equipo: str, pid: str, r: int) -> str:
    return h(f"{secreto}:salm:{node_id}:{equipo or '*'}:{pid}:{r}")[:10]


def huella(sal: str, msg: list[int]) -> str:
    return h(f"{sal}:{''.join(str(g) for g in msg)}")[:10]


# --- Contrabando: dados ---


def dados_iniciales(tam_mesa: int) -> int:
    """3 dados en una mesa de 2 y 2 desde 3: la partida dura lo mismo (3-5 min) con 2 que con 5."""
    return 3 if tam_mesa <= 2 else 2


def tope_de_rondas(tam_mesa: int) -> int:
    """Dudas como mucho: con 4-5 en la mesa un último en pie tardaría más de 5 min y los eliminados se aburrirían; al
    llegar al tope gana quien conserve más dados (empate = sin ganador)."""
    return 6 if tam_mesa <= 3 else 5


# Duración estimada (minutos) por tamaño de equipo: constantes medidas con las simulaciones de tests/test_juegos_grupo_escala.py.
SEG_INTRO = 30
SEG_RONDA_SEMAFORO = 30   # colocarse, «listos» y declarar el resultado
SEG_GESTO = 3             # cada gesto se mantiene unos 3 s
SEG_SALTO = 6             # girarse y apuntar lo que se ve


def minutos_semaforo(tam_equipo: int) -> float:
    """El mayor de las filas del equipo (se juegan a la vez): sus saltos van uno tras otro."""
    fila = max((len(c) for c in partir(["x"] * tam_equipo, TOPE_CADENA)), default=0)
    if fila < 2:
        return 0.0
    seg = SEG_INTRO
    for r in range(RONDAS):
        seg += SEG_RONDA_SEMAFORO + (fila - 1) * ((3 + r) * SEG_GESTO + SEG_SALTO)
    return round(seg / 60, 1)


def minutos_dudo(tam_mesa: int, rondas: float) -> float:
    """`rondas`: dudas que dura una partida (media simulada). Cada una: apostar, dudar, enseñar, contar y apuntar."""
    return round((40 + (25 + 5 * tam_mesa) * rondas) / 60, 1)


def dados(clave: str, r: int, cuantos: int) -> list[int]:
    """Los dados del jugador en la ronda `r`: siempre los primeros `cuantos` (perder un dado quita el último)."""
    return [int(h(f"{clave}:d:{r}:{k}")[:8], 16) % CARAS + 1 for k in range(cuantos)]


def cuenta(dados_por_jugador: list[list[int]], cara: int) -> int:
    """Cuántos dados valen `cara`; los 1 valen por cualquiera (salvo que se apueste a 1)."""
    total = 0
    for ds in dados_por_jugador:
        total += sum(1 for d in ds if d == cara or (cara != 1 and d == 1))
    return total


def juzgar_duda(claves: dict[str, str], mesa: list[str], vivos: list[int], r: int, e) -> str | None:
    """Una duda entera [cantidad, cara, apostó, dudó, perdió] contra los dados de verdad; None si cuadra."""
    cant, cara, apostador, retador, perdio = (int(x) for x in e[:5])
    n = len(mesa)
    if not (0 <= apostador < n and 0 <= retador < n and 0 <= perdio < n) or not (1 <= cara <= CARAS) or cant < 1:
        return "ronda_ilegible"
    if apostador == retador or vivos[apostador] <= 0 or vivos[retador] <= 0:
        return "jugador_eliminado"
    manos = [dados(claves[mesa[i]], r, vivos[i]) if vivos[i] > 0 else [] for i in range(n)]
    pierde = retador if cuenta(manos, cara) >= cant else apostador
    return None if perdio == pierde else "resultado_falso"


def repetir_dudo(claves: dict[str, str], mesa: list[str], aus, log: list[list[int]], ini: int, max_rondas: int) -> dict:
    """Rehace una partida de Contrabando desde su registro. `log`: [[cantidad, cara, apostó, dudó, perdió, faltan], ...]
    (índices de la mesa). Devuelve {rondas, vivos (dados por posición), ganador (o -1), fallos: [{ronda, motivo}],
    antes: los dados de cada puesto al empezar cada ronda}.

    6/12: una entrada «corta» ([-1, -1, -1, -1, perdió]) es la de un móvil que sólo confirmó quién perdió: sigue la
    partida sin juzgarse. `faltan` (opcional) es la máscara de puestos que dejan la mesa desde esa ronda."""
    vivos = [0 if mesa[i] in {str(a) for a in (aus or [])} else ini for i in range(len(mesa))]
    fallos: list[dict] = []
    antes: list[list[int]] = []
    jugadas = 0
    n = len(mesa)
    for r, e in enumerate(log[:max_rondas]):
        try:
            valores = [int(x) for x in e[:6]]
        except (TypeError, ValueError):
            valores = []
        if len(valores) < 5:
            antes.append(list(vivos))
            fallos.append({"ronda": r, "motivo": "ronda_ilegible"})
            continue
        faltan = valores[5] if len(valores) > 5 else 0
        for i in range(n):
            if faltan >> i & 1:
                vivos[i] = 0
        antes.append(list(vivos))
        if sum(1 for v in vivos if v > 0) <= 1:
            fallos.append({"ronda": r, "motivo": "ronda_tras_el_final"})
            break
        perdio = valores[4]
        if valores[0] >= 1:
            motivo = juzgar_duda(claves, mesa, vivos, r, valores)
            if motivo:
                fallos.append({"ronda": r, "motivo": motivo})
            if motivo == "ronda_ilegible":
                continue
        elif not 0 <= perdio < n:
            fallos.append({"ronda": r, "motivo": "ronda_ilegible"})
            continue
        # La partida sigue como la vieron los móviles (lo que dijeron), para juzgar bien las rondas siguientes.
        if vivos[perdio] > 0:
            vivos[perdio] -= 1
        jugadas += 1
    mejor = max(vivos) if vivos else 0
    ganadores = [i for i, v in enumerate(vivos) if v == mejor and mejor > 0]
    return {"rondas": jugadas, "vivos": vivos, "ganador": ganadores[0] if len(ganadores) == 1 else -1,
            "ganadores": ganadores, "fallos": fallos, "antes": antes}


def fundir_registros(registros: dict[str, list]) -> tuple[list[list[int]], list[str | None]]:
    """6/12: los registros de Contrabando de toda la mesa, juntos ronda a ronda: la duda entera de quien la apuntó (o,
    si nadie la apuntó entera, quién perdió según el primero que confirmó) y quién dejó la mesa según cualquiera.
    Devuelve (registro, autor de cada ronda o None)."""
    largo = max((len(l) for l in registros.values()), default=0)
    fundido, autores = [], []
    for r in range(largo):
        entradas = [(p, l[r]) for p, l in registros.items() if len(l) > r and len(l[r]) >= 5]
        if not entradas:
            break
        faltan = 0
        for _, e in entradas:
            faltan |= int(e[5]) if len(e) > 5 else 0
        entera = next(((p, e) for p, e in entradas if int(e[0]) >= 1), None)
        if entera:
            fundido.append([int(x) for x in entera[1][:5]] + [faltan])
            autores.append(entera[0])
        else:
            fundido.append([-1, -1, -1, -1, int(entradas[0][1][4]), faltan])
            autores.append(None)
    return fundido, autores


# --- Código partido ---


def largo_codigo(tam_grupo: int) -> int:
    return LARGO_CODIGO[max(2, min(TOPE_GRUPO, tam_grupo))]


def fragmento(clave: str, r: int, largo: int) -> list[int]:
    """El trozo del código de un jugador en la ronda `r` (cifras). El móvil hace lo mismo (grupo.ts: `fragmentoDe`)."""
    return [int(h(f"{clave}:c:{r}:{k}")[:8], 16) % 10 for k in range(largo)]


def sal_codigo(secreto: str, node_id: Any, equipo: str, pid: str, r: int) -> str:
    return h(f"{secreto}:salc:{node_id}:{equipo or '*'}:{pid}:{r}")[:10]


# --- Rumbo compartido ---


def tramos_de_rumbo(origen, destino, n: int, semilla: str) -> list[dict]:
    """El camino del nodo al sitio escondido partido en `n` tramos ({rumbo, metros}), uno por jugador.

    Cada tramo es 1/n del camino desviado a un lado u otro (desvíos que se anulan entre todos): solo, nadie llega; con
    todos sumados, sí. Sin origen o destino, ninguno (el juego se salta sin estrellas)."""
    if not origen or not destino or n < 1 or None in (*origen, *destino):
        return []
    lat0 = math.radians(origen[0])
    este = (destino[1] - origen[1]) * 111320.0 * math.cos(lat0)
    norte = (destino[0] - origen[0]) * 110540.0
    dist = math.hypot(este, norte)
    if dist < 1:
        return []
    pesos = [int(h(f"{semilla}:{i}")[:4], 16) / 65535 * 2 - 1 for i in range(n)]
    media = sum(pesos) / n
    tramos = []
    for p in pesos:
        d = (p - media) * dist / n * 0.6
        x = este / n - norte / dist * d
        y = norte / n + este / dist * d
        tramos.append({"rumbo": round(math.degrees(math.atan2(x, y))) % 360, "metros": max(1, round(math.hypot(x, y)))})
    return tramos


def _distancia_m(a_lat, a_lon, b_lat, b_lon) -> float:
    lat0 = math.radians((a_lat + b_lat) / 2)
    return math.hypot((b_lon - a_lon) * 111320.0 * math.cos(lat0), (b_lat - a_lat) * 110540.0)


# --- Cadena de códigos ---


def tramos_relevo(tam_grupo: int) -> int:
    """4 tramos con 2, 3 o 4 (con 2 cada uno corre dos), 5 con 5: todos corren al menos uno."""
    return max(4, min(TOPE_GRUPO, tam_grupo))


def codigo_tramo(clave: str, t: int) -> list[int]:
    """El código de 4 cifras que gana quien corre el tramo `t` (grupo.ts: `codigoDeTramo`)."""
    return [int(h(f"{clave}:t:{t}:{k}")[:8], 16) % 10 for k in range(4)]


def sal_relevo(secreto: str, node_id: Any, equipo: str, pid: str, t: int) -> str:
    return h(f"{secreto}:salr:{node_id}:{equipo or '*'}:{pid}:{t}")[:10]


# ---------------------------------------------------------------------------
# Proyección: lo que el móvil se baja (sólo lo suyo)
# ---------------------------------------------------------------------------


def proyectar(config: dict, node_id: Any, player_id: Any, node: dict | None = None) -> dict:
    import main

    cfg = main.load_config()
    pid = str(player_id or "")
    game_id = str(config.get("game_id") or "")
    equipo, miembros = _grupo(main, cfg, pid)
    nombres = {str(p.get("id")): p.get("display_name") or p.get("id") for p in main.get_player_profiles(cfg)}
    secreto = _secreto(main)
    base = {**normalizar_config(game_id, config), "equipo": equipo}
    if game_id == SEMAFORO:
        cadenas = partir(miembros, TOPE_CADENA)
        ci = next((i for i, c in enumerate(cadenas) if pid in c), 0)
        cadena = cadenas[ci] if cadenas else [pid]
        huellas, de_cada_uno = {}, {}
        if len(cadena) >= 2:
            for r in range(RONDAS):
                # 01/01: las huellas de los mensajes de los DEMÁS (como en Código partido): si falta alguien cambian quien
                # señala y quien comprueba, y su móvil también tiene que poder decir si llegó entero.
                de_cada_uno[str(r)] = {}
                for m in cadena:
                    if m != pid:
                        sal = sal_mensaje(secreto, node_id, equipo, m, r)
                        de_cada_uno[str(r)][m] = {"sal": sal, "h": huella(sal, mensaje(clave_de(secreto, node_id, equipo, m), r))}
                orden = orden_de_ronda(cadena, r)
                if orden[-1] == pid:
                    msg = mensaje(clave_de(secreto, node_id, equipo, orden[0]), r)
                    sal = sal_de(secreto, node_id, equipo, ci, r)
                    huellas[str(r)] = {"sal": sal, "h": huella(sal, msg)}
        return {**base, "rondas": RONDAS, "intentos": INTENTOS, "gestos": GESTOS,
                "clave": clave_de(secreto, node_id, equipo, pid), "huellas": huellas, "huellas_de": de_cada_uno,
                "solo": len(cadena) < 2,
                "cadena": [{"id": p, "nombre": nombres.get(p, p)} for p in cadena]}
    if game_id in (CODIGO, RUMBO, RELEVO):
        grupos = partir(miembros, TOPE_GRUPO)
        grupo = next((g for g in grupos if pid in g), [pid])
        comun = {**base, "clave": clave_de(secreto, node_id, equipo, pid), "solo": len(grupo) < 2,
                 "grupo": [{"id": p, "nombre": nombres.get(p, p)} for p in grupo]}
        claves = {m: clave_de(secreto, node_id, equipo, m) for m in grupo}
        if game_id == CODIGO:
            largo = largo_codigo(len(grupo))
            # Las huellas de los trozos de los DEMÁS: teclee quien teclee (si falta alguien, cambia), su móvil comprueba.
            huellas = {}
            for r in range(RONDAS):
                huellas[str(r)] = {}
                for m in grupo:
                    if m != pid:
                        sal = sal_codigo(secreto, node_id, equipo, m, r)
                        huellas[str(r)][m] = {"sal": sal, "h": huella(sal, fragmento(claves[m], r, largo))}
            return {**comun, "rondas": RONDAS, "intentos": INTENTOS_CODIGO, "largo": largo, "vista_ms": VISTA_MS,
                    "huellas": huellas}
        if game_id == RUMBO:
            ubicacion = (node or {}).get("location")
            ubicacion = ubicacion if isinstance(ubicacion, dict) else {}
            origen = (_coordenada(ubicacion.get("lat"), 90), _coordenada(ubicacion.get("lon"), 180))
            destino = (base.get("destino_lat"), base.get("destino_lon"))
            tramos = tramos_de_rumbo(origen, destino, len(grupo), h(f"{secreto}:rumbo:{node_id}:{equipo or '*'}"))
            return {**comun, "tramos": tramos, "sin_destino": not tramos}
        n = tramos_relevo(len(grupo))
        huellas_t = {}
        for t in range(n):
            huellas_t[str(t)] = []
            for m in grupo:
                sal = sal_relevo(secreto, node_id, equipo, m, t)
                huellas_t[str(t)].append({"sal": sal, "h": huella(sal, codigo_tramo(claves[m], t))})
        return {**comun, "tramos": n, "huellas": huellas_t, "reto_config": dict(RETO_RELEVO)}
    mesas = partir(miembros, TOPE_MESA)
    mesa = next((m for m in mesas if pid in m), [pid])
    base["rondas_max"] = min(base.get("rondas_max", RONDAS_MAX), tope_de_rondas(len(mesa)))
    return {**base, "dados": dados_iniciales(len(mesa)), "solo": len(mesa) < 2,
            "clave": clave_de(secreto, node_id, equipo, pid),
            "mesa": [{"id": p, "nombre": nombres.get(p, p)} for p in mesa]}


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
                    """CREATE TABLE IF NOT EXISTS juegos_grupo (
                        nodo TEXT NOT NULL,
                        jugador TEXT NOT NULL,
                        juego TEXT NOT NULL,
                        equipo TEXT NOT NULL DEFAULT '',
                        datos TEXT NOT NULL DEFAULT '{}',
                        fin_ms INTEGER,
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


def _datos_limpios(evidencia) -> dict:
    """El informe del móvil, saneado y acotado (nunca se fía de su forma)."""
    g = evidencia.get("grupo") if isinstance(evidencia, dict) and isinstance(evidencia.get("grupo"), dict) else {}
    aus = [str(a)[:60] for a in (g.get("aus") or []) if isinstance(a, (str, int))][:15] if isinstance(g.get("aus"), list) else []
    salida: dict = {"aus": aus, "ms": _entero(g.get("ms"), 0, 0, 3_600_000)}
    if isinstance(g.get("r"), list):
        filas = []
        for e in g["r"][:RONDAS * 2]:
            if isinstance(e, (list, tuple)) and len(e) >= 6:
                filas.append([_entero(e[0], 0, 0, 20), str(e[1])[:1], "".join(c for c in str(e[2]) if c.isdigit())[:8],
                              _entero(e[3], 0, 0, 99), _entero(e[4], 0, 0, 3_600_000), _entero(e[5], 0, 0, 1),
                              *[_entero(x, 0, 0, 31) for x in e[6:7]]])  # 01/01: quién faltaba en esa ronda
        salida["r"] = filas
    if isinstance(g.get("l"), list):
        filas = []
        for e in g["l"][:30]:
            if isinstance(e, (list, tuple)) and len(e) >= 5:
                # 6/12: la sexta casilla es quién deja la mesa desde esa ronda (máscara de puestos).
                filas.append([_entero(x, -1, -1, 99) for x in e[:5]] + [_entero(e[5] if len(e) > 5 else 0, 0, 0, 31)])
        salida["l"] = filas
        salida["g"] = _entero(g.get("g"), -1, -1, 20)
    if isinstance(g.get("c"), list):  # Código partido: [ronda, papel, tecleado («123.456»), intentos, ms, entero]
        filas = []
        for e in g["c"][:RONDAS * 2]:
            if isinstance(e, (list, tuple)) and len(e) >= 6:
                tecleado = "".join(c for c in str(e[2]) if c.isdigit() or c == ".")[:40]
                filas.append([_entero(e[0], 0, 0, 20), str(e[1])[:1], tecleado,
                              _entero(e[3], 0, 0, 99), _entero(e[4], 0, 0, 3_600_000), _entero(e[5], 0, 0, 1),
                              *[_entero(x, 0, 0, 31) for x in e[6:7]]])
        salida["c"] = filas
    if "llego" in g:  # Rumbo compartido
        salida["llego"] = _entero(g.get("llego"), 0, 0, 1)
    if isinstance(g.get("t"), list) or isinstance(g.get("k"), list):  # Relevo: tramos corridos y códigos tecleados
        salida["t"] = [[_entero(e[0], 0, 0, 20), _entero(e[1], 0, 0, 3_600_000)] for e in (g.get("t") or [])[:10]
                       if isinstance(e, (list, tuple)) and len(e) >= 2]
        salida["k"] = [[_entero(e[0], 0, 0, 20), "".join(c for c in str(e[1]) if c.isdigit())[:4]]
                       for e in (g.get("k") or [])[:12] if isinstance(e, (list, tuple)) and len(e) >= 2]
        salida["fin"] = _entero(g.get("fin"), 0, 0, 1)
    return salida


def _distancia_minima(node: dict, evidencia) -> int | None:
    """Rumbo compartido: lo más cerca del destino que dice el GPS del avance (descontando su precisión, hasta 50 m)."""
    from backend.app.runtime.evidencia import _config_del_nodo, muestras_gps

    config = normalizar_config(RUMBO, _config_del_nodo(node))
    if config["destino_lat"] is None or config["destino_lon"] is None:
        return None
    mejor = None
    for m in muestras_gps(evidencia):
        d = _distancia_m(m["lat"], m["lon"], config["destino_lat"], config["destino_lon"]) - min(m["acc"] or 0, 50)
        mejor = d if mejor is None else min(mejor, d)
    return None if mejor is None else max(0, int(round(mejor)))


def anotar(main, pid: str, node: dict, evidencia, fin_ms: int) -> list[dict]:
    """El avance ya aceptado de un nodo de grupo: guarda el informe y devuelve lo que ya se sabe dudoso (en `informe`)."""
    juego = juego_de(node)
    if juego not in JUEGOS or not isinstance(evidencia, dict) or not isinstance(evidencia.get("grupo"), dict):
        return []
    node_id = str(node.get("id"))
    equipo, _ = _grupo(main, main.load_config(), pid)
    datos = _datos_limpios(evidencia)
    if juego == RUMBO:
        dm = _distancia_minima(node, evidencia)
        if dm is not None:
            datos["dm"] = dm
    with _conexion() as conn:
        conn.execute(
            """INSERT INTO juegos_grupo (nodo, jugador, juego, equipo, datos, fin_ms) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(nodo, jugador) DO UPDATE SET juego = excluded.juego, equipo = excluded.equipo,
                 datos = excluded.datos, fin_ms = excluded.fin_ms""",
            (node_id, pid, juego, equipo, json.dumps(datos, separators=(",", ":")), int(fin_ms)),
        )
    estado = _revisar_grupo(main, main.load_config(), node, equipo)
    mio = estado.get(pid) or {}
    if mio.get("estado") == "dudoso":
        return [{"reason": f"grupo_{m}", "severity": "suspicion", "evidence": {"node_id": node_id, "juego": juego}}
                for m in mio.get("motivos", [])]
    return []


# ---------------------------------------------------------------------------
# Revisión (pura sobre filas)
# ---------------------------------------------------------------------------


def revisar_semaforo(filas: dict[str, dict], cadenas: list[list[str]], claves: dict[str, str]) -> dict:
    """`filas`: {jugador: datos}. Devuelve {jugador: {estado, motivos, rondas_ok}} (pura).

    Por cada cadena y ronda: quién señala y quién comprueba (con ausentes), el mensaje rehecho desde la clave de quien
    señaló, si lo que el último tecleó lo acierta, si lo declarado cuadra, si fue imposiblemente rápido y si la cadena
    es coherente (el último no acierta lo que el anterior no señaló)."""
    salida: dict[str, dict] = {}
    for cadena in cadenas:
        if len(cadena) < 2:
            continue
        motivos = {p: set() for p in cadena}
        ok_por_ronda: dict[int, bool | None] = {}
        for r in range(RONDAS):
            filas_r = {}
            for p in cadena:
                for e in (filas.get(p) or {}).get("r", []):
                    if e[0] == r:
                        filas_r[p] = e
            if not filas_r:
                ok_por_ronda[r] = None
                continue
            aus = set()
            for p in cadena:
                aus |= {str(a) for a in (filas.get(p) or {}).get("aus", [])}
            orden = orden_jugado(cadena, r, filas_r, aus, "v")
            if len(orden) < 2:
                ok_por_ronda[r] = None
                continue
            msg = mensaje(claves[orden[0]], r)
            esperado = "".join(str(g) for g in msg)
            ver = filas_r.get(orden[-1])
            if ver is not None and ver[1] == "v":
                verdad = ver[2] == esperado
                ok_por_ronda[r] = verdad
                if ver[3] > INTENTOS:
                    motivos[orden[-1]].add("intentos_de_mas")
                if verdad and ver[5] == 0:
                    pass  # acertó y dijo que no: no es trampa
                if (not verdad) and ver[5] == 1:
                    motivos[orden[-1]].add("resultado_falso")
                minimo = len(msg) * MS_MINIMO_POR_GESTO
                if ver[4] and ver[4] < minimo:
                    motivos[orden[-1]].add("demasiado_rapido")
                # Cadena coherente: si acierta el mensaje entero, quien se lo señalaba (el anterior) debía tener
                # el mismo; si el anterior tecleó otra cosa, el último no pudo verlo de sus brazos.
                if verdad and len(orden) >= 3:
                    previo = filas_r.get(orden[-2])
                    if previo is not None and previo[2] and previo[2] != esperado:
                        motivos[orden[-1]].add("atajo")
            else:
                ok_por_ronda[r] = None
        for p in cadena:
            fila = filas.get(p)
            if fila is None:
                continue
            seguros = [v for v in ok_por_ronda.values() if v is not None]
            declarados = sum(1 for e in fila.get("r", []) if e[5] == 1)
            suyas = _rondas_de(fila, "r")
            ok = sum(1 for r, v in ok_por_ronda.items() if v and r in suyas) if seguros else declarados
            ms = sorted(motivos[p])
            salida[p] = {"estado": "dudoso" if ms else ("confirmado" if seguros else "pendiente"),
                         "motivos": ms, "rondas_ok": 0 if ms else min(RONDAS, ok)}
    return salida


def revisar_dudo(filas: dict[str, dict], mesas: list[list[str]], claves: dict[str, str], aus_base, max_rondas: int,
                 config: dict) -> dict:
    """6/12: la mesa se juzga junta (ver `fundir_registros`): cada duda entera se juzga contra los dados y la culpa de un
    fallo es de quien la apuntó; quien sólo confirmó no responde de lo que apuntó otro."""
    salida: dict[str, dict] = {}
    for mesa in mesas:
        if len(mesa) < 2:
            continue
        ini = dados_iniciales(len(mesa))
        tope = min(max_rondas, tope_de_rondas(len(mesa)))
        jugadores = {p: filas[p] for p in mesa if p in filas}
        if not jugadores:
            continue
        aus = set(aus_base)
        for fila in jugadores.values():
            aus |= {str(a) for a in fila.get("aus", [])}
        fundido, autores = fundir_registros({p: f.get("l", []) for p, f in jugadores.items()})
        res = repetir_dudo(claves, mesa, aus, fundido, ini, tope)
        for p, fila in jugadores.items():
            mio = fila.get("l", [])
            motivos = {f["motivo"] for f in res["fallos"] if f["ronda"] < len(autores) and autores[f["ronda"]] == p}
            # Las otras dudas enteras que apuntó él (si dos móviles apuntaron la misma ronda), también se juzgan.
            for r, e in enumerate(mio[:min(len(res["antes"]), tope)]):
                if len(e) >= 5 and int(e[0]) >= 1 and autores[r] != p:
                    motivo = juzgar_duda(claves, mesa, res["antes"][r], r, e)
                    if motivo:
                        motivos.add(motivo)
            if any(f["motivo"] == "ronda_tras_el_final" for f in res["fallos"]) and len(mio) > res["rondas"]:
                motivos.add("ronda_tras_el_final")
            declarado = fila.get("g", -1)
            # Un móvil al que le faltan rondas (no confirmó alguna) ve otro final: sin culpa. Sin jugar (se quedó solo y
            # siguió la ruta) no hay final que juzgar.
            if mio and len(mio) >= len(fundido) and declarado != res["ganador"] and declarado not in res["ganadores"]:
                motivos.add("ganador_falso")
            motivos = sorted(motivos)
            yo = mesa.index(p)
            gana = yo in res["ganadores"] and len(res["ganadores"]) == 1 and res["rondas"] > 0
            jugadas = res["rondas"]
            estrellas = 0
            # 01/01: quien no apuntó ninguna ronda siguió la ruta sin jugar: cobraba la partida de los demás.
            if mio and not motivos and jugadas >= 3:
                estrellas = config["premio_estrellas"] + (config.get("premio_ganador", 0) if gana else 0)
            salida[p] = {"estado": "dudoso" if motivos else "confirmado", "motivos": motivos, "rondas": jugadas,
                         "gana": bool(gana), "estrellas": estrellas}
    return salida


def _resumen_por_rondas(grupo, filas, motivos, ok_por_ronda, clave_filas) -> dict[str, dict]:
    salida = {}
    seguros = [v for v in ok_por_ronda.values() if v is not None]
    for p in grupo:
        fila = filas.get(p)
        if fila is None:
            continue
        declarados = sum(1 for e in fila.get(clave_filas, []) if e[5] == 1)
        suyas = _rondas_de(fila, clave_filas)
        ok = sum(1 for r, v in ok_por_ronda.items() if v and r in suyas) if seguros else declarados
        ms = sorted(motivos[p])
        salida[p] = {"estado": "dudoso" if ms else ("confirmado" if seguros else "pendiente"),
                     "motivos": ms, "rondas_ok": 0 if ms else min(RONDAS, ok)}
    return salida


def revisar_codigo(filas: dict[str, dict], grupos: list[list[str]], claves: dict[str, str]) -> dict:
    """Código partido (pura). Por grupo y ronda: quién teclea (el último presente de la ronda; la fila gira), el código
    rehecho con los trozos de los demás presentes, si lo tecleado lo acierta y si lo declarado cuadra."""
    salida: dict[str, dict] = {}
    for grupo in grupos:
        if len(grupo) < 2:
            continue
        largo = largo_codigo(len(grupo))
        motivos = {p: set() for p in grupo}
        ok_por_ronda: dict[int, bool | None] = {}
        aus = set()
        for p in grupo:
            aus |= {str(a) for a in (filas.get(p) or {}).get("aus", [])}
        for r in range(RONDAS):
            filas_r = {p: e for p in grupo for e in (filas.get(p) or {}).get("c", []) if e[0] == r}
            orden = orden_jugado(grupo, r, filas_r, aus, "t")
            teclea = filas_r.get(orden[-1]) if len(orden) >= 2 else None
            if teclea is None or teclea[1] != "t":
                ok_por_ronda[r] = None
                continue
            trozos = {m: "".join(str(d) for d in fragmento(claves[m], r, largo)) for m in orden[:-1]}
            verdad = teclea[2] == ".".join(trozos[m] for m in orden[:-1])
            ok_por_ronda[r] = verdad
            if teclea[3] > INTENTOS_CODIGO:
                motivos[orden[-1]].add("intentos_de_mas")
            if not verdad and teclea[5] == 1:
                motivos[orden[-1]].add("resultado_falso")
            if teclea[4] and teclea[4] < MS_MINIMO_POR_CIFRA * largo * len(trozos):
                motivos[orden[-1]].add("demasiado_rapido")
            for m in orden[:-1]:
                suyo = filas_r.get(m)
                if suyo is None:
                    continue
                if verdad and suyo[4] == 0:
                    motivos[orden[-1]].add("atajo")  # acertó el trozo de quien dice que nunca lo miró
                if suyo[4] > VISTA_MS + 1500:
                    motivos[m].add("mira_de_mas")
        salida.update(_resumen_por_rondas(grupo, filas, motivos, ok_por_ronda, "c"))
    return salida


def revisar_rumbo(filas: dict[str, dict], grupos: list[list[str]], config: dict) -> dict:
    """Rumbo compartido (pura): quien dice haber llegado, ¿lo dice también su GPS? Sin GPS en el avance, pendiente."""
    salida: dict[str, dict] = {}
    for grupo in grupos:
        for p in grupo:
            fila = filas.get(p)
            if fila is None:
                continue
            llego = fila.get("llego") == 1
            dm = fila.get("dm")
            motivos = ["llegada_falsa"] if llego and dm is not None and dm > config["radio_m"] + 25 else []
            estado = "dudoso" if motivos else ("pendiente" if llego and dm is None else "confirmado")
            salida[p] = {"estado": estado, "motivos": motivos, "llego": llego,
                         "estrellas": config["premio_estrellas"] if llego and not motivos else 0}
    return salida


def revisar_relevo(filas: dict[str, dict], grupos: list[list[str]], claves: dict[str, str], config: dict) -> dict:
    """Cadena de códigos (pura): cada código tecleado es de verdad el de ese tramo, cada tramo corrido llegó con el
    código del anterior y no se ganó imposiblemente rápido, y quien dice haber acabado tiene el código del último."""
    salida: dict[str, dict] = {}
    for grupo in grupos:
        if len(grupo) < 2:
            continue
        n = tramos_relevo(len(grupo))
        validos = {t: {"".join(str(d) for d in codigo_tramo(claves[m], t)) for m in grupo} for t in range(n)}
        for p in grupo:
            fila = filas.get(p)
            if fila is None:
                continue
            motivos = set()
            tecleados = {t: c for t, c in fila.get("k", [])}
            corridos = [t for t, _ in fila.get("t", [])]
            for t, c in tecleados.items():
                if c not in validos.get(t, set()):
                    motivos.add("codigo_falso")
            for t, ms in fila.get("t", []):
                if ms and ms < MS_MINIMO_TRAMO:
                    motivos.add("demasiado_rapido")
                if t > 0 and (t - 1) not in tecleados and (t - 1) not in corridos:
                    motivos.add("atajo")  # corrió un tramo sin el código del anterior (ni haberlo corrido él)
            acabo = (n - 1) in tecleados or (n - 1) in corridos
            if fila.get("fin") == 1 and not acabo:
                motivos.add("final_falso")
            ms_ = sorted(motivos)
            salida[p] = {"estado": "dudoso" if ms_ else "confirmado", "motivos": ms_, "acabo": acabo,
                         "estrellas": config["premio_estrellas"] if acabo and fila.get("fin") == 1 and not ms_ else 0}
    return salida


def _claves(main, node_id, equipo_de: dict[str, str]) -> dict[str, str]:
    secreto = _secreto(main)
    return {p: clave_de(secreto, node_id, e, p) for p, e in equipo_de.items()}


def _filas_de(conn, node_id: str, reinicios: dict | None = None) -> dict[str, dict]:
    salida = {}
    for r in conn.execute("SELECT jugador, datos, fin_ms FROM juegos_grupo WHERE nodo = ?", (str(node_id),)):
        # 6/12: como en la Cerradura: el informe de antes de reiniciar a ese jugador (el ensayo) no cuenta en la ruta de
        # verdad (daba estrellas sin jugar y su lista de ausentes cambiaba los turnos de los demás).
        corte = (reinicios or {}).get(r["jugador"]) or 0
        if corte and int(r["fin_ms"] or 0) < corte:
            continue
        try:
            salida[r["jugador"]] = json.loads(r["datos"] or "{}")
        except ValueError:
            continue
    return salida


def _grupos(main, cfg) -> dict[str, list[str]]:
    eq = _equipos.de_la_config(cfg)
    perfiles = _equipos.ids_de_perfiles(main, cfg)
    grupos: dict[str, list[str]] = {}
    for p in perfiles:
        e, miembros = _equipos.grupo_de(eq, perfiles, p)
        grupos.setdefault(e, miembros)
    return grupos


def _revisar_grupo(main, cfg, node: dict, equipo: str) -> dict:
    """La revisión de UN nodo y UN grupo: {jugador: {estado, motivos, ...}}."""
    from backend.app.runtime.evidencia import _config_del_nodo

    grupos = _grupos(main, cfg)
    miembros = grupos.get(equipo, [])
    node_id = str(node.get("id"))
    juego = juego_de(node)
    config = normalizar_config(juego, _config_del_nodo(node))
    inventario = main.load_inventory_state()
    reinicios = {p: main._marca_de(inventario.get(p), "progress_reset_at") for p in miembros}
    try:
        with _conexion() as conn:
            filas = _filas_de(conn, node_id, reinicios)
    except sqlite3.Error:
        return {}
    claves = _claves(main, node_id, {p: equipo for p in miembros})
    if juego == SEMAFORO:
        return revisar_semaforo(filas, partir(miembros, TOPE_CADENA), claves)
    if juego == CODIGO:
        return revisar_codigo(filas, partir(miembros, TOPE_GRUPO), claves)
    if juego == RUMBO:
        return revisar_rumbo(filas, partir(miembros, TOPE_GRUPO), config)
    if juego == RELEVO:
        return revisar_relevo(filas, partir(miembros, TOPE_GRUPO), claves, config)
    return revisar_dudo(filas, partir(miembros, TOPE_MESA), claves, [], config["rondas_max"], config)


def informe(main, cfg=None) -> list[dict]:
    """Cada nodo de juego de grupo y cada grupo: quién jugó y con qué estado (lo enseña el panel y da el premio)."""
    cfg = cfg if isinstance(cfg, dict) else main.load_config()
    nodos = {str(s.get("id")): s for s in main.get_runtime_stages() if es_grupo(s)}
    if not nodos:
        return []
    from backend.app.runtime.evidencia import _config_del_nodo

    salida = []
    for node_id, node in nodos.items():
        juego = juego_de(node)
        config = normalizar_config(juego, _config_del_nodo(node))
        for equipo, miembros in _grupos(main, cfg).items():
            estado = _revisar_grupo(main, cfg, node, equipo)
            jugadores = {}
            for p in miembros:
                e = estado.get(p)
                jugadores[p] = e if e else {"estado": "sin_datos", "motivos": []}
            salida.append({
                "nodo": node_id, "juego": juego,
                "titulo": (node.get("presentation") or {}).get("title") or node.get("title") or "",
                "equipo": equipo, "miembros": miembros, "jugadores": jugadores,
                "premio_estrellas": config["premio_estrellas"],
            })
    return salida


def avisos_de_equipos(juegos: int, equipos: dict[str, list[str]], sin_equipo: list[str]) -> list[str]:
    """01/01: lo que hay que arreglar en los equipos ANTES de la ruta si la misión tiene juegos de grupo (pura, nombres).

    Los grupos viajan al móvil con la misión: sin equipos salían por el orden de las fichas, y a quien se quedaba sin
    equipo (o solo en el suyo) el juego le decía en pleno monte que no podía jugar. Nadie lo avisaba."""
    if not juegos:
        return []
    cuantos = "un juego de grupo" if juegos == 1 else f"{juegos} juegos de grupo"
    if not equipos:
        return [f"La misión tiene {cuantos} y no hay equipos: los grupos saldrán por el orden de las fichas. Haz los equipos antes de que descarguen."]
    avisos = [f"{nombre}: {'no tiene a nadie' if not gente else gente[0] + ' va en solitario'}. No podrá jugar {cuantos}."
              for nombre, gente in equipos.items() if len(gente) < 2]
    if sin_equipo:
        avisos.append(f"Sin equipo: {', '.join(sin_equipo)}. No podrá{'n' if len(sin_equipo) > 1 else ''} jugar {cuantos}.")
    return avisos


def avisos(main, cfg=None) -> list[str]:
    # La Cerradura no cuenta: a solas se juegan las tres llaves.
    cfg = cfg if isinstance(cfg, dict) else main.load_config()
    juegos = sum(1 for s in main.get_runtime_stages() if es_grupo(s))
    if not juegos:
        return []
    eq = _equipos.de_la_config(cfg)
    gente = [(str(p.get("id")), str(p.get("display_name") or p.get("id"))) for p in main.get_player_profiles(cfg) if p.get("id")]
    equipos = {e["nombre"]: [n for i, n in gente if eq["asignacion"].get(i) == e["id"]] for e in eq["lista"]}
    return avisos_de_equipos(juegos, equipos, [n for i, n in gente if not eq["asignacion"].get(i)])


def estrellas_de(main, pid: str, cfg=None) -> int:
    """Estrellas de los juegos de grupo: informe confirmado o pendiente (si es dudoso, se quita solo)."""
    cfg = cfg if isinstance(cfg, dict) else main.load_config()
    from backend.app.runtime.evidencia import _config_del_nodo

    total = 0
    equipo, _ = _grupo(main, cfg, str(pid))
    for node in main.get_runtime_stages():
        if not es_grupo(node):
            continue
        e = _revisar_grupo(main, cfg, node, equipo).get(str(pid))
        if not e or e["estado"] == "dudoso":
            continue
        config = normalizar_config(juego_de(node), _config_del_nodo(node))
        if juego_de(node) in (SEMAFORO, CODIGO):
            total += config["premio_estrellas"] * e.get("rondas_ok", 0) // RONDAS
        else:
            total += e.get("estrellas", 0)
    return total
