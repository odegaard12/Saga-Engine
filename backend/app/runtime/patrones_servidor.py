# -*- coding: utf-8 -*-
"""El servidor rehace los patrones de la Matriz, el Laberinto y el Mosaico (28/11/2026, tercera pasada).

Como logica_servidor.py para los juegos de lógica: el MISMO generador que el móvil, aquí en Python, para comprobar sin
red de por medio que lo que trae la evidencia del avance es la partida de ESE jugador en ESE nodo.

- Matriz (`circuitPath.ts`): el camino sale de `<semilla del jugador>:<intento>`; el móvil manda el intento y el camino.
- Laberinto (`shared/tiltMaze.ts`): con laberinto fijo la semilla la pone el servidor; el móvil manda las llaves, la
  meta y los pasos dados. Con ellas se mira también el mínimo: no se llega en menos pasos que el camino más corto
  (sin pisar agujeros) ni en menos tiempo que esos pasos a la velocidad máxima de la bola.
- Mosaico: el barajado sale de `<semilla del jugador>:<intento>` (antes Math.random). El móvil manda el intento y los
  movimientos; menos movimientos de los que hacen falta para ordenar ese tablero es imposible.

Todo sólo ANOTA (evidencia.py). Paridad con el móvil: tests/test_juegos3_28_11.py, con muchas semillas.
"""
from __future__ import annotations

import math
from collections import deque

from backend.app.runtime.logica_servidor import azar

M32 = 0xFFFFFFFF


def _fnv(texto: str) -> int:
    h = 2166136261
    datos = texto.encode("utf-16-le")
    for i in range(0, len(datos), 2):
        h ^= datos[i] | (datos[i + 1] << 8)
        h = (h * 16777619) & M32
    return h


def _mulberry(estado_inicial: int):
    estado = [estado_inicial & M32]

    def r() -> float:
        estado[0] = (estado[0] + 0x6D2B79F5) & M32
        t = estado[0]
        t = ((t ^ (t >> 15)) * (t | 1)) & M32
        t = (t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & M32)) & M32)) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return r


def _barajar(r, lista):
    copia = list(lista)
    for i in range(len(copia) - 1, 0, -1):
        j = math.floor(r() * (i + 1))
        copia[i], copia[j] = copia[j], copia[i]
    return copia


def js_round(x: float) -> int:
    return math.floor(x + 0.5)


def js_clamp(valor, defecto, minimo, maximo) -> int:
    """`clamp` de tiltMaze/RuntimeScreen: Number(valor), redondeado; sin número, el defecto."""
    if isinstance(valor, bool):
        numero = float(valor)
    elif valor is None:
        numero = math.nan
    else:
        try:
            numero = float(valor)
        except (TypeError, ValueError):
            numero = math.nan
    base = js_round(numero) if math.isfinite(numero) else defecto
    return max(minimo, min(maximo, base))


# ------------------------------------------------------------------------------------------------- Matriz de circuitos

PASOS_POR_INTENTO = 4000


def _vecinos(fila, col, filas, cols):
    out = []
    for df, dc in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
        f, c = fila + df, col + dc
        if 0 <= f < filas and 0 <= c < cols:
            out.append((f, c))
    return out


def _perimetro(filas, cols):
    puntos = []
    for c in range(cols):
        puntos.append((0, c))
        if filas > 1:
            puntos.append((filas - 1, c))
    for f in range(1, filas - 1):
        puntos.append((f, 0))
        if cols > 1:
            puntos.append((f, cols - 1))
    return puntos


def _buscar(actual, largo, filas, cols, camino, vistos, r, presupuesto):
    if len(camino) >= largo:
        return True
    presupuesto[0] -= 1
    if presupuesto[0] < 0:
        return False
    candidatos = _barajar(r, [v for v in _vecinos(actual[0], actual[1], filas, cols) if v not in vistos])
    for v in candidatos:
        vistos.add(v)
        camino.append(v)
        if _buscar(v, largo, filas, cols, camino, vistos, r, presupuesto):
            return True
        camino.pop()
        vistos.discard(v)
    return False


def camino_del_circuito(filas_crudas, cols_crudas, largo_crudo, semilla: str) -> list[str]:
    """`buildCircuitPath` de circuitPath.ts."""
    filas = max(4, min(7, js_round(filas_crudas)))
    cols = max(4, min(7, js_round(cols_crudas)))
    largo = max(4, min(filas * cols, js_round(largo_crudo)))
    borde = _perimetro(filas, cols)
    for intento in range(32):
        h = _fnv(f"{semilla}:{filas}:{cols}:{intento}")
        r = _mulberry(h or 0x6D2B79F5)
        inicio = borde[math.floor(r() * len(borde))]
        camino = [inicio]
        if _buscar(inicio, largo, filas, cols, camino, {inicio}, r, [PASOS_POR_INTENTO]):
            return [f"{f}:{c}" for f, c in camino]
    serpiente = []
    for f in range(filas):
        rango = range(cols) if f % 2 == 0 else range(cols - 1, -1, -1)
        serpiente += [f"{f}:{c}" for c in rango]
    return serpiente[:largo]


def medidas_del_circuito(config: dict):
    filas = max(4, min(7, js_clamp(config.get("grid_rows"), 6, -10**9, 10**9)))
    cols = max(4, min(7, js_clamp(config.get("grid_cols"), 6, -10**9, 10**9)))
    largo = max(min(4, filas * cols), min(filas * cols, js_clamp(config.get("path_length"), 10, -10**9, 10**9)))
    return filas, cols, largo


# ------------------------------------------------------------------------------------------------- Laberinto

ARRIBA, DERECHA, ABAJO, IZQUIERDA = 1, 2, 4, 8
DIRECCIONES = [(-1, 0, ARRIBA, ABAJO), (0, 1, DERECHA, IZQUIERDA), (1, 0, ABAJO, ARRIBA), (0, -1, IZQUIERDA, DERECHA)]


def _abiertos(paredes, filas, cols, i):
    f, c = divmod(i, cols)
    out = []
    for df, dc, pared, _ in DIRECCIONES:
        if paredes[i] & pared:
            continue
        nf, nc = f + df, c + dc
        if 0 <= nf < filas and 0 <= nc < cols:
            out.append(nf * cols + nc)
    return out


def laberinto(filas_crudas, cols_crudas, semilla: str, agujeros: int, llaves: int, max_pasos: int = 0) -> dict:
    """`generateTiltMaze` de shared/tiltMaze.ts."""
    filas = max(5, min(25, js_round(filas_crudas)))
    cols = max(5, min(25, js_round(cols_crudas)))
    total = filas * cols
    r = _mulberry(_fnv(f"{semilla}:{filas}:{cols}") or 1)
    paredes = [ARRIBA | DERECHA | ABAJO | IZQUIERDA] * total
    vistos = {0}
    pila = [0]
    while pila:
        actual = pila[-1]
        f, c = divmod(actual, cols)
        candidatos = [
            d for d in _barajar(r, DIRECCIONES)
            if 0 <= f + d[0] < filas and 0 <= c + d[1] < cols and (f + d[0]) * cols + (c + d[1]) not in vistos
        ]
        if not candidatos:
            pila.pop()
            continue
        df, dc, pared, opuesta = candidatos[0]
        siguiente = (f + df) * cols + (c + dc)
        paredes[actual] &= ~pared & M32
        paredes[siguiente] &= ~opuesta & M32
        vistos.add(siguiente)
        pila.append(siguiente)

    distancia = [-1] * total
    padre = [-1] * total
    cola = deque([0])
    distancia[0] = 0
    while cola:
        actual = cola.popleft()
        for s in _abiertos(paredes, filas, cols, actual):
            if distancia[s] >= 0:
                continue
            distancia[s] = distancia[actual] + 1
            padre[s] = actual
            cola.append(s)

    meta = 0
    for i in range(1, total):
        if distancia[i] > distancia[meta] and (max_pasos <= 0 or distancia[i] <= max_pasos):
            meta = i

    ruta = []
    cursor = meta
    while cursor >= 0:
        ruta.append(cursor)
        if cursor == 0:
            break
        cursor = padre[cursor]
    en_ruta = set(ruta)
    orden_ruta = list(dict.fromkeys(ruta))  # el orden de inserción del Set de JS

    beira = set()
    for celda in orden_ruta:
        for v in _abiertos(paredes, filas, cols, celda):
            if v != 0 and v != meta and v not in en_ruta:
                beira.add(v)
    libres = [i for i in range(total) if i != 0 and i != meta and i not in en_ruta]
    candidatos_agujero = _barajar(r, [i for i in libres if i in beira]) + _barajar(r, [i for i in libres if i not in beira])
    huecos = candidatos_agujero[: max(0, min(len(candidatos_agujero), js_round(agujeros)))]
    set_huecos = set(huecos)
    de_ruta = _barajar(r, [i for i in orden_ruta if i != 0 and i != meta])
    extra = _barajar(r, [i for i in range(total) if i != 0 and i != meta and i not in en_ruta and i not in set_huecos])
    candidatos_llave = de_ruta + extra
    llaves_out = sorted(candidatos_llave[: max(0, min(len(candidatos_llave), js_round(llaves)))], key=lambda i: distancia[i])
    return {"filas": filas, "cols": cols, "paredes": paredes, "meta": meta, "agujeros": huecos, "llaves": llaves_out}


def _bfs(lab, desde, hasta):
    prohibido = set(lab["agujeros"])
    distancia = {desde: 0}
    cola = deque([desde])
    while cola:
        actual = cola.popleft()
        if actual == hasta:
            return distancia[actual]
        for s in _abiertos(lab["paredes"], lab["filas"], lab["cols"], actual):
            if s in distancia or s in prohibido:
                continue
            distancia[s] = distancia[actual] + 1
            cola.append(s)
    return None


def pasos_minimos(lab) -> int | None:
    """Pasos mínimos de la salida a la meta recogiendo las llaves en orden, sin pisar agujeros."""
    total = 0
    actual = 0
    for objetivo in [*lab["llaves"], lab["meta"]]:
        tramo = _bfs(lab, actual, objetivo)
        if tramo is None:
            return None
        total += tramo
        actual = objetivo
    return total


def laberinto_de_config(config: dict, semilla: str) -> dict:
    """Con los mismos números que tiltMaze/RuntimeScreen.tsx."""
    tope = max(1, math.floor((js_clamp(config.get("time_limit_s"), 75, 20, 180) - 20) / 1.3))
    return laberinto(
        js_clamp(config.get("grid_rows"), 9, 5, 25),
        js_clamp(config.get("grid_cols"), 9, 5, 25),
        semilla,
        js_clamp(config.get("hole_count"), 4, 0, 18),
        js_clamp(config.get("collectible_count"), 2, 0, 6),
        tope,
    )


# ------------------------------------------------------------------------------------------------- Mosaico

def orden_del_mosaico(n: int, semilla: str) -> list[int]:
    """`shuffledOrder` de placeMosaic con azar sembrado (motor.ts `azar`)."""
    r = azar(f"{semilla}:orden")
    minimo = min(3, n) if n <= 4 else math.ceil(n * 0.62)
    for _ in range(18):
        valores = _barajar(r, list(range(n)))
        if sum(1 for i, v in enumerate(valores) if v != i) >= minimo:
            return valores
    return [(i + 1) % n for i in range(n)]


def giros_del_mosaico(n: int, girar: bool, semilla: str) -> list[int]:
    if not girar:
        return [0] * n
    r = azar(f"{semilla}:giros")
    giros = [math.floor(r() * 4) for _ in range(n)]
    if not any(giros):
        giros[0] = 1
    return giros


def movimientos_minimos(orden: list[int], giros: list[int]) -> int:
    """Intercambios para ordenar (n - ciclos) más los toques de giro que faltan a cada pieza."""
    vistos = set()
    ciclos = 0
    for i in range(len(orden)):
        if i in vistos:
            continue
        ciclos += 1
        j = i
        while j not in vistos:
            vistos.add(j)
            j = orden[j]
    return (len(orden) - ciclos) + sum((4 - g % 4) % 4 for g in giros)
