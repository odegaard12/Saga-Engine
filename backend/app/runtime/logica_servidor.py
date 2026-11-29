# -*- coding: utf-8 -*-
"""El servidor rehace las soluciones de los juegos de lógica (28/11/2026).

Interrogatorio, Mastermind y Balanza se generan en el móvil a partir de una semilla por nodo y jugador
(`semilla_de_jugador` en minigames.py) y el número de intento. Aquí está el MISMO generador que
`frontend/src/player/minigames/families/logica/motor.ts` (mulberry32 sobre FNV-1a de las unidades UTF-16 del texto), así
que el servidor puede comprobar que lo que el móvil dice haber resuelto es la solución de SU caso, sin red de por medio:
la prueba viaja en la evidencia del avance y se revisa también al sincronizar la cola.

Que no cuadre no bloquea nada (evidencia.py: anotar, no rechazar). Lo que esto caza: el «OK» mandado a mano, la
evidencia copiada de otro jugador u otro nodo, y un móvil manipulado que no ha jugado. Lo que no caza: a quien
reimplemente el generador (el código es público). La paridad con motor.ts la comprueba tests/test_juegos2_28_11.py.
"""
from __future__ import annotations

import math

M32 = 0xFFFFFFFF

NOMBRES = ["Xoán", "Antía", "Brais", "Uxía", "Iria", "Martiño", "Carme", "Breixo", "Pelayo", "Noa"]


def azar(semilla: str):
    """mulberry32 sembrado con FNV-1a de las unidades UTF-16 (como `charCodeAt`)."""
    h = 2166136261
    datos = semilla.encode("utf-16-le")
    for i in range(0, len(datos), 2):
        h ^= datos[i] | (datos[i + 1] << 8)
        h = (h * 16777619) & M32
    estado = [h or 1]

    def r() -> float:
        estado[0] = (estado[0] + 0x6D2B79F5) & M32
        t = estado[0]
        t = ((t ^ (t >> 15)) * (t | 1)) & M32
        t = (t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & M32)) & M32)) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return r


def _entero(r, n: int) -> int:
    return math.floor(r() * n)


def _barajar(r, lista):
    copia = list(lista)
    for i in range(len(copia) - 1, 0, -1):
        j = _entero(r, i + 1)
        copia[i], copia[j] = copia[j], copia[i]
    return copia


def generar_codigo(semilla: str, largo: int, simbolos: int, repetir: bool) -> list[int]:
    r = azar(semilla)
    if repetir or largo > simbolos:
        return [_entero(r, simbolos) for _ in range(largo)]
    return _barajar(r, list(range(simbolos)))[:largo]


def bola_pesada(semilla: str, bolas: int) -> int:
    return _entero(azar(semilla), max(2, bolas))


def _es_verdad(dichos, i, culpable):
    d = dichos[i]
    if d["tipo"] == "tiene":
        return culpable == d["sobre"]
    if d["tipo"] == "no_tiene":
        return culpable != d["sobre"]
    otro = _es_verdad(dichos, d["sobre"], culpable)
    return (not otro) if d["tipo"] == "miente" else otro


def soluciones(dichos, regla):
    n = len(dichos)
    out = []
    for k in range(n):
        verdades = sum(1 for i in range(n) if _es_verdad(dichos, i, k))
        if (verdades == 1) if regla == "una_verdad" else (verdades == n - 1):
            out.append(k)
    return out


def culpable_del_caso(semilla: str, sospechosos: int, meta: bool, mixta: bool) -> int:
    """El culpable de `generarCaso` (motor.ts), consumiendo el azar en el mismo orden."""
    r = azar(semilla)
    n = max(3, min(5, math.floor(sospechosos + 0.5)))  # Math.round, no el redondeo bancario
    for _ in range(2000):
        _barajar(r, NOMBRES)  # los nombres no cuentan aquí, pero gastan azar como en el móvil
        regla = "una_mentira" if mixta and r() < 0.5 else "una_verdad"
        dichos = []
        simples = []
        for i in range(n):
            if meta and i > 0 and simples and r() < 0.4:
                sobre = simples[_entero(r, len(simples))]
                dichos.append({"tipo": "miente" if r() < 0.65 else "dice_verdad", "sobre": sobre})
            else:
                dichos.append({"tipo": "tiene" if r() < 0.5 else "no_tiene", "sobre": _entero(r, n)})
                simples.append(i)
        sol = soluciones(dichos, regla)
        if len(sol) != 1:
            continue
        if any(d["tipo"] in ("miente", "dice_verdad") and d["sobre"] == i for i, d in enumerate(dichos)):
            continue
        return sol[0]
    return 1  # el caso de reserva de motor.ts


def _semilla(base: str, intento) -> str:
    """`semillaDelIntento` de los juegos de lógica: la semilla del servidor nunca es fija para ellos."""
    try:
        intento = max(0, math.floor(float(intento or 0) + 0.5))
    except (TypeError, ValueError):
        intento = 0
    return f"{base}:{intento}"


def _num(valor, defecto, minimo, maximo):
    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return defecto
    if not math.isfinite(numero) or numero == 0:
        return defecto
    return max(minimo, min(maximo, numero))


def solucion(game_id: str, config: dict, base: str, ronda: int, intento) -> object:
    """La solución que el móvil tuvo delante en esa ronda/caso e intento. `None` si no se puede saber."""
    semilla = _semilla(base, intento)
    if game_id == "mastermind":
        largo = int(_num(config.get("code_length"), 5, 3, 5))
        simbolos = int(_num(config.get("symbols"), 6, 4, 8))
        repetir = config.get("repeats") is True or largo > simbolos
        return generar_codigo(f"{semilla}:r{ronda}" if ronda > 1 else semilla, largo, simbolos, repetir)
    if game_id == "balanza":
        bolas = int(_num(config.get("balls"), 9, 4, 27))
        return bola_pesada(f"{semilla}:r{ronda}" if ronda > 1 else semilla, bolas)
    if game_id == "interrogatorio":
        propios = config.get("casos_propios") if isinstance(config.get("casos_propios"), list) else []
        if propios:
            caso = propios[ronda - 1] if 0 < ronda <= len(propios) else None
            return caso.get("culpable") if isinstance(caso, dict) else None
        return culpable_del_caso(
            f"{semilla}:caso{ronda}", _num(config.get("suspects"), 4, 3, 5), config.get("meta") is True,
            config.get("regla_mixta") is True,
        )
    return None


def rondas_esperadas(game_id: str, config: dict) -> int:
    if game_id == "interrogatorio":
        propios = config.get("casos_propios") if isinstance(config.get("casos_propios"), list) else []
        return len(propios) or int(_num(config.get("cases"), 5, 1, 99))
    return int(_num(config.get("rounds"), 3 if game_id == "balanza" else 1, 1, 99))
