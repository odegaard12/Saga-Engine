"""El plan de teselas de SATÉLITE del paquete offline, el mismo que calcula el móvil.

Es una copia en Python de `planificarTeselas` (frontend/src/player/offline/
mapTileCache.ts), sin el relieve: lo usa «Preparar mapa 3D de la zona» para
llenar la caché del servidor (fase «satélite», ver mapa3d.py) con justo las teselas
que la pantalla de carga de cada móvil va a pedir.

Por qué hace falta: la caché PNOA del servidor empieza vacía y el IGN tarda ~3,7 s por
tesela. El primer móvil que entraba pedía ~3000 teselas en frío, los lotes no
llegaban a tiempo y la carga caía a pedirlas de una en una. Con la caché caliente
el servidor las sirve de su disco.

Si cambia el plan del cliente hay que cambiar éste: tests/test_plan_de_teselas.py
ejecuta los dos con la misma ruta y compara las listas.
"""
from __future__ import annotations

import math
from typing import Any, Iterable

MAX_TILE_URLS = 16000

#: (zoom, radio máximo en km, presupuesto de teselas). Igual que NIVELES del cliente.
NIVELES = [
    (3, 3000, 9),
    (4, 3000, 9),
    (5, 2000, 25),
    (6, 1000, 25),
    (7, 700, 49),
    (8, 400, 25),
    (9, 260, 49),
    (10, 180, 121),
    (11, 110, 169),
    (12, 60, 169),
]
MISSION_AREA_RADIUS_KM = 10
ROUTE_CORRIDOR_KM = 2
NODE_DETAIL_RADIUS_KM = 0.5
#: 31/10: igual que CORREDORES de mapTileCache.ts: (zoom, ancho a cada lado en km, paso en m, tope de nuevas).
MARGEN_A_PIE_KM = 0.5
#: 27/11: z19 (la compuesta nítida, ver teselas.ZOOM_COMPUESTO) sólo pegada al camino, y en segunda fila.
CORREDORES = [
    (15, 7, 1600, 1500),
    (16, 4, 1100, 3000),
    (17, 2, 850, 4000),
    (18, MARGEN_A_PIE_KM + 0.8, 400, 6000),
    (19, 0.15, 150, 1500),
]

Punto = tuple[float, float]  # (lat, lon)


def _tesela(lat: float, lon: float, z: int) -> tuple[int, int]:
    n = 2**z
    lat_rad = math.radians(lat)
    return (
        math.floor((lon + 180) / 360 * n),
        math.floor((1 - math.asinh(math.tan(lat_rad)) / math.pi) / 2 * n),
    )


def _metros_por_tesela(lat: float, z: int) -> float:
    return (156543.03392 * math.cos(math.radians(lat)) / 2**z) * 256


def _distancia_m(a: Punto, b: Punto) -> float:
    d_lat = math.radians(b[0] - a[0])
    d_lon = math.radians(b[1] - a[1])
    h = math.sin(d_lat / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(d_lon / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def _numero(valor: Any) -> float | None:
    try:
        n = float(valor)
    except (TypeError, ValueError, OverflowError):
        return None
    return n if math.isfinite(n) else None


def _puntos_del_track(nodo: dict) -> list[Punto]:
    bruto = nodo.get("route_track")
    if not isinstance(bruto, list):
        return []
    puntos: list[Punto] = []
    for entrada in bruto:
        if isinstance(entrada, (list, tuple)) and len(entrada) >= 2:
            lat, lon = _numero(entrada[0]), _numero(entrada[1])
        elif isinstance(entrada, dict):
            lat, lon = _numero(entrada.get("lat")), _numero(entrada.get("lon", entrada.get("lng")))
        else:
            continue
        if lat is not None and lon is not None:
            puntos.append((lat, lon))
    return puntos


def puntos_de_la_ruta(nodos: Iterable[Any]) -> list[Punto]:
    """Nodos y su trazado muestreado, sin repetidos (`uniqueStagePoints`)."""
    vistos: set[str] = set()
    puntos: list[Punto] = []

    def anadir(lat: float, lon: float) -> None:
        clave = "%.4f:%.4f" % (lat, lon)
        if clave in vistos:
            return
        vistos.add(clave)
        puntos.append((lat, lon))

    for nodo in nodos or []:
        # El cliente sólo mira números de verdad (`typeof === 'number'`).
        if not isinstance(nodo, dict):
            continue
        lat, lon = nodo.get("lat"), nodo.get("lon")
        if isinstance(lat, bool) or isinstance(lon, bool) or not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        anadir(float(lat), float(lon))
        track = _puntos_del_track(nodo)
        paso = max(1, len(track) // 40)
        for i in range(0, len(track), paso):
            anadir(*track[i])
    return puntos


class _Plan:
    def __init__(self) -> None:
        # tesela -> importancia (0 = imprescindible), la de la PRIMERA vez que entra, como en el móvil.
        self.urls: dict[tuple[int, int, int], int] = {}
        self.rango = 4

    def anadir(self, z: int, x: int, y: int) -> None:
        if len(self.urls) >= MAX_TILE_URLS:
            return
        n = 2**z
        clave = (z, ((x % n) + n) % n, max(0, min(n - 1, y)))
        self.urls.setdefault(clave, self.rango)

    def cuadrado(self, punto: Punto, z: int, radio_km: float, presupuesto: int) -> None:
        cx, cy = _tesela(punto[0], punto[1], z)
        metros = max(80, _metros_por_tesela(punto[0], z))
        r = max(0, math.ceil(radio_km * 1000 / metros))
        while (r * 2 + 1) ** 2 > presupuesto and r > 0:
            r -= 1
        for dx in range(-r, r + 1):
            for dy in range(-r, r + 1):
                self.anadir(z, cx + dx, cy + dy)

    def caja(self, puntos: list[Punto], z: int, margen_km: float, presupuesto: int) -> None:
        lat_media = sum(p[0] for p in puntos) / len(puntos)
        margen = margen_km * 1000
        while margen >= 500:
            d_lat = margen / 111320
            d_lon = margen / (111320 * max(0.25, math.cos(math.radians(lat_media))))
            nw = _tesela(max(p[0] for p in puntos) + d_lat, min(p[1] for p in puntos) - d_lon, z)
            se = _tesela(min(p[0] for p in puntos) - d_lat, max(p[1] for p in puntos) + d_lon, z)
            x0, x1 = min(nw[0], se[0]), max(nw[0], se[0])
            y0, y1 = min(nw[1], se[1]), max(nw[1], se[1])
            if (x1 - x0 + 1) * (y1 - y0 + 1) <= presupuesto:
                for x in range(x0, x1 + 1):
                    for y in range(y0, y1 + 1):
                        self.anadir(z, x, y)
                return
            margen *= 0.72

    def corredor(self, puntos: list[Punto], z: int, ancho_km: float, paso_m: float, max_nuevas: int, lado: int = 7) -> None:
        antes = len(self.urls)
        for p in _muestras(puntos, paso_m):
            if len(self.urls) - antes >= max_nuevas:
                return
            metros = max(80, _metros_por_tesela(p[0], z))
            r = max(0, math.ceil(ancho_km * 1000 / metros))
            while r * 2 + 1 > lado and r > 1:
                r -= 1
            cx, cy = _tesela(p[0], p[1], z)
            for dx in range(-r, r + 1):
                for dy in range(-r, r + 1):
                    if len(self.urls) - antes >= max_nuevas:
                        return
                    # 30/11: un círculo, no un cuadrado (igual que el cliente).
                    if dx * dx + dy * dy <= (r + 1) * (r + 1):
                        self.anadir(z, cx + dx, cy + dy)


def _muestras(puntos: list[Punto], paso_m: float) -> list[Punto]:
    if len(puntos) <= 1:
        return list(puntos)
    salida = [puntos[0]]
    for a, b in zip(puntos, puntos[1:]):
        pasos = max(1, math.ceil(_distancia_m(a, b) / paso_m))
        for i in range(1, pasos + 1):
            t = i / pasos
            salida.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return salida


#: 02/12: tramos de la ruta en que se parte lo imprescindible de cerca (z17-z18). Igual que TRAMOS_DE_SALIDA del cliente.
TRAMOS_DE_SALIDA = 6


def _muestras_de_salida(puntos: list[Punto], cada_m: float) -> list[Punto]:
    """Puntos de la ruta cada ~`cada_m` metros (el primero y el último siempre). Igual que `muestrasDeSalida` del cliente."""
    if not puntos:
        return []
    salida = [puntos[0]]
    acumulado = 0.0
    for a, b in zip(puntos, puntos[1:]):
        acumulado += _distancia_m(a, b)
        if acumulado >= cada_m:
            salida.append(b)
            acumulado = 0.0
    if salida[-1] is not puntos[-1]:
        salida.append(puntos[-1])
    return salida


def _tramo_de_salida(z: int, x: int, y: int, muestras: list[Punto]) -> int:
    """1..TRAMOS_DE_SALIDA: el tramo de la ruta (por la muestra más cercana, distancia plana) de una tesela."""
    if not muestras:
        return 1
    n = 2**z
    centro = (math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 0.5) / n)))), (x + 0.5) / n * 360 - 180)
    cos_lat = math.cos(math.radians(centro[0]))
    mejor, distancia = 0, math.inf
    for k, m in enumerate(muestras):
        dy = m[0] - centro[0]
        dx = (m[1] - centro[1]) * cos_lat
        d = dx * dx + dy * dy
        if d < distancia:
            mejor, distancia = k, d
    avance = mejor / (len(muestras) - 1) if len(muestras) > 1 else 0
    return 1 + min(TRAMOS_DE_SALIDA - 1, math.floor(avance * TRAMOS_DE_SALIDA))


def plan_de_satelite(nodos: Iterable[Any]) -> list[tuple[int, int, int]]:
    """Las teselas (z, x, y) de satélite que pedirá la pantalla de carga, en su orden."""
    puntos = puntos_de_la_ruta(nodos)
    plan = _Plan()
    if not puntos:
        return []
    centro = (sum(p[0] for p in puntos) / len(puntos), sum(p[1] for p in puntos) / len(puntos))
    # Importancia: la misma que `rangoDeTesela` en mapTileCache.ts (16/10: lo de la ruta primero).
    for z, radio, presupuesto in NIVELES:
        plan.rango = 3 if z == 12 else 4  # z12 es el nivel «entorno»
        plan.cuadrado(centro, z, radio, presupuesto)
    plan.rango = 3
    plan.caja(puntos, 12, MISSION_AREA_RADIUS_KM, 200)
    plan.caja(puntos, 13, 25, 800)
    plan.rango = 1
    plan.caja(puntos, 14, 13, 450)
    plan.caja(puntos, 15, min(MISSION_AREA_RADIUS_KM, 3), 360)
    plan.caja(puntos, 16, min(MISSION_AREA_RADIUS_KM, 1.8), 560)
    for z, km, paso, tope in CORREDORES:
        plan.rango = 0 if z <= 18 else 1
        plan.corredor(puntos, z, km, paso, tope, 2 * math.ceil(km * 1000 / _metros_por_tesela(puntos[0][0], z)) + 1)
    # (Aquí el cliente pone las gemelas de relieve: no son satélite. El tope de
    # 8000 no llega a contar con ellas en ninguna ruta real: ~2000 teselas.)
    for p in puntos:
        plan.rango = 0
        plan.cuadrado(p, 18, NODE_DETAIL_RADIUS_KM, 25)
    # Estable: dentro de cada importancia, el orden en que entraron; y lo imprescindible de z17-z18 por tramos de la ruta
    # (02/12, igual que `tramoDeSalida` del cliente).
    muestras = _muestras_de_salida(puntos, 200)

    def clave(par):
        (z, x, y), rango = par
        return (rango, _tramo_de_salida(z, x, y, muestras) if rango == 0 and z in (17, 18) else 0)

    return [t for t, _ in sorted(plan.urls.items(), key=clave)]
