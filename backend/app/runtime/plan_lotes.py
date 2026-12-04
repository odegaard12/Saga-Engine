"""Los LOTES de teselas que pide un móvil sin nada guardado, calculados en el servidor.

Es la copia en Python de `urlsDeLotesDelPlan` (frontend/src/player/offline/mapTileCache.ts): el plan ENTERO (satélite doble
y relieve, con su orden), la versión de los lotes y la URL de cada uno, byte a byte. Lo usa el precalentado automático
(`precalentado.py`): al arrancar con una versión de teselas nueva, el propio servidor pide esos lotes por la dirección
pública para que Cloudflare los tenga guardados antes de que salga el primer móvil.

Si cambia el plan o la versión del cliente hay que cambiar éste: tests/test_precalentado_04_12.py ejecuta los dos con las
mismas rutas y compara las listas de URL de lote una a una.
"""
from __future__ import annotations

import json
import math
import re
from typing import Any, Iterable
from urllib.parse import quote

from backend.app.runtime import plan_teselas as _pt

#: Igual que TILE_CACHE_NAME de mapTileCache.ts (entra en la versión de los lotes).
TILE_CACHE_NAME = "saga-route-tile-coverage-v5.55-terrarium"
TESELAS_POR_LOTE = 30
MAX_TILE_URLS = 16000
ZOOMS_RELIEVE = [8, 9, 10, 11, 12, 13, 14]
RELIEVE_LEJANO_KM = {11: 90, 12: 60}
NIVELES = [
    (3, 3000, 9, "nivel-continente-z3"),
    (4, 3000, 9, "nivel-continente-z4"),
    (5, 2000, 25, "nivel-continente-z5"),
    (6, 1000, 25, "nivel-pais-z6"),
    (7, 700, 49, "nivel-pais-z7"),
    (8, 400, 25, "nivel-region-z8"),
    (9, 260, 49, "nivel-region-z9"),
    (10, 180, 121, "nivel-comarca-z10"),
    (11, 110, 169, "nivel-comarca-z11"),
    (12, 60, 169, "nivel-entorno-z12"),
]
CORREDORES = [
    (15, 7, 1600, 1500),
    (16, 4, 1100, 3000),
    (17, 2, 850, 4000),
    (18, _pt.MARGEN_A_PIE_KM + 0.8, 400, 6000),
    (19, 0.15, 150, 1500),
]
_FIRMA_DEL_PLAN = json.dumps(
    {
        "tope": MAX_TILE_URLS,
        "relieve": ZOOMS_RELIEVE,
        "niveles": [list(n) for n in NIVELES],
        "mision": [_pt.MISSION_AREA_RADIUS_KM, _pt.ROUTE_CORRIDOR_KM, _pt.NODE_DETAIL_RADIUS_KM],
        "grafo": 2,
        "plan": 12,
        "corredores": [list(c) for c in CORREDORES],
        "edificios": 1,
        "relieveLejano": {str(k): v for k, v in RELIEVE_LEJANO_KM.items()},
    },
    separators=(",", ":"),
)
_RE_VERSION = re.compile(r"^[A-Za-z0-9_-]{1,40}$")


def _limpiar(version: Any) -> str:
    texto = version.strip() if isinstance(version, str) else ""
    return texto if _RE_VERSION.match(texto) else ""


def _rango(etiqueta: str) -> int:
    """`rangoDeTesela` del cliente."""
    if re.match(r"^(node-z18|corridor-z1[5-8])", etiqueta):
        return 0
    if re.match(r"^(node-z19|corridor-z19|mission-z1[456])$", etiqueta):
        return 1
    if re.match(r"^relieve-z1[34]$", etiqueta):
        return 2
    if re.match(r"^(mission-|relieve-z12$|nivel-entorno)", etiqueta):
        return 3
    return 4


def _fnv(texto: str) -> int:
    h = 0x811C9DC5
    for unidad in _unidades_utf16(texto):
        h ^= unidad
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def _unidades_utf16(texto: str) -> list[int]:
    b = texto.encode("utf-16-le")
    return [b[i] | (b[i + 1] << 8) for i in range(0, len(b), 2)]


def _base36(n: int) -> str:
    if n == 0:
        return "0"
    cifras = "0123456789abcdefghijklmnopqrstuvwxyz"
    salida = ""
    while n:
        n, r = divmod(n, 36)
        salida = cifras[r] + salida
    return salida


def firma_de_puntos(puntos: list[tuple[float, float]]) -> str:
    """`firmaDePuntos` (revisiones.ts)."""
    texto = ";".join("%.5f,%.5f" % (lat, lon) for lat, lon in puntos)
    return "%s:%d" % (format(_fnv(texto), "x").rjust(8, "0"), len(puntos))


class _Plan:
    def __init__(self, sufijo_relieve: str) -> None:
        self.urls: dict[str, str] = {}  # url -> etiqueta, en orden de entrada (como el Map del cliente)
        self.sufijo = sufijo_relieve

    def _url_doble(self, z: int, x: int, y: int) -> str:
        n = 2**z
        return "/map-tiles/2x/%d/%d/%d.png" % (z, ((x % n) + n) % n, max(0, min(n - 1, y)))

    def _url_relieve(self, z: int, x: int, y: int) -> str:
        n = 2**z
        return "/dem-tiles/%d/%d/%d.png%s" % (z, ((x % n) + n) % n, max(0, min(n - 1, y)), self.sufijo)

    def anadir(self, z: int, x: int, y: int, etiqueta: str) -> None:
        if len(self.urls) >= MAX_TILE_URLS:
            return
        self.urls.setdefault(self._url_doble(z, x, y), etiqueta)

    def cuadrado(self, punto, z: int, radio_km: float, presupuesto: int, etiqueta: str) -> None:
        cx, cy = _pt._tesela(punto[0], punto[1], z)
        metros = max(80, _pt._metros_por_tesela(punto[0], z))
        r = max(0, math.ceil(radio_km * 1000 / metros))
        while (r * 2 + 1) ** 2 > presupuesto and r > 0:
            r -= 1
        for dx in range(-r, r + 1):
            for dy in range(-r, r + 1):
                self.anadir(z, cx + dx, cy + dy, etiqueta)

    def caja(self, puntos, z: int, margen_km: float, presupuesto: int, etiqueta: str) -> None:
        lat_media = sum(p[0] for p in puntos) / len(puntos)
        margen = margen_km * 1000
        while margen >= 500:
            d_lat = margen / 111320
            d_lon = margen / (111320 * max(0.25, math.cos(math.radians(lat_media))))
            nw = _pt._tesela(max(p[0] for p in puntos) + d_lat, min(p[1] for p in puntos) - d_lon, z)
            se = _pt._tesela(min(p[0] for p in puntos) - d_lat, max(p[1] for p in puntos) + d_lon, z)
            x0, x1 = min(nw[0], se[0]), max(nw[0], se[0])
            y0, y1 = min(nw[1], se[1]), max(nw[1], se[1])
            if (x1 - x0 + 1) * (y1 - y0 + 1) <= presupuesto:
                for x in range(x0, x1 + 1):
                    for y in range(y0, y1 + 1):
                        self.anadir(z, x, y, etiqueta)
                return
            margen *= 0.72

    def corredor(self, puntos, z: int, ancho_km: float, paso_m: float, max_nuevas: int, etiqueta: str, lado: int) -> None:
        antes = len(self.urls)
        for p in _pt._muestras(puntos, paso_m):
            if len(self.urls) - antes >= max_nuevas:
                return
            metros = max(80, _pt._metros_por_tesela(p[0], z))
            r = max(0, math.ceil(ancho_km * 1000 / metros))
            while r * 2 + 1 > lado and r > 1:
                r -= 1
            cx, cy = _pt._tesela(p[0], p[1], z)
            for dx in range(-r, r + 1):
                for dy in range(-r, r + 1):
                    if len(self.urls) - antes >= max_nuevas:
                        return
                    if dx * dx + dy * dy <= (r + 1) * (r + 1):
                        self.anadir(z, cx + dx, cy + dy, etiqueta)


def _caja_de_teselas(puntos, z: int, km: float):
    lat_min, lat_max = min(p[0] for p in puntos), max(p[0] for p in puntos)
    lon_min, lon_max = min(p[1] for p in puntos), max(p[1] for p in puntos)
    lat_pad = km * 1000 / 111320
    lon_pad = km * 1000 / (111320 * max(0.25, math.cos(math.radians((lat_min + lat_max) / 2))))
    nw = _pt._tesela(lat_max + lat_pad, lon_min - lon_pad, z)
    se = _pt._tesela(lat_min - lat_pad, lon_max + lon_pad, z)
    return nw[0], se[0], nw[1], se[1]  # minX, maxX, minY, maxY (sin ordenar, como el cliente)


def plan_completo(nodos: Iterable[Any], sufijo_relieve: str = "") -> tuple[list[str], str]:
    """(URLs del plan en su orden, firma de la ruta): `planificarTeselas(...).urls` y `.firmaRuta` del cliente."""
    puntos = _pt.puntos_de_la_ruta(nodos)
    if not puntos:
        return [], firma_de_puntos(puntos)
    plan = _Plan(sufijo_relieve)
    centro = (sum(p[0] for p in puntos) / len(puntos), sum(p[1] for p in puntos) / len(puntos))
    for z, radio, presupuesto, etiqueta in NIVELES:
        plan.cuadrado(centro, z, radio, presupuesto, etiqueta)
    plan.caja(puntos, 12, _pt.MISSION_AREA_RADIUS_KM, 200, "mission-z12")
    plan.caja(puntos, 13, 25, 800, "mission-z13")
    plan.caja(puntos, 14, 13, 450, "mission-z14")
    plan.caja(puntos, 15, min(_pt.MISSION_AREA_RADIUS_KM, 3), 360, "mission-z15")
    plan.caja(puntos, 16, min(_pt.MISSION_AREA_RADIUS_KM, 1.8), 560, "mission-z16")
    for z, km, paso, tope in CORREDORES:
        lado = 2 * math.ceil(km * 1000 / _pt._metros_por_tesela(puntos[0][0], z)) + 1
        plan.corredor(puntos, z, km, paso, tope, "corridor-z%d" % z, lado)

    lejanas = {z: _caja_de_teselas(puntos, z, km) for z, km in RELIEVE_LEJANO_KM.items()}
    for clave, etiqueta in list(plan.urls.items()):
        m = re.match(r"^/map-tiles/2x/(\d+)/(\d+)/(\d+)\.png$", clave)
        if not m:
            continue
        z, x, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if z not in ZOOMS_RELIEVE:
            continue
        entorno_z12 = z == 12 and etiqueta.startswith("nivel-entorno")
        if not entorno_z12 and not re.match(r"^(mission|corridor|nivel-comarca|nivel-region)", etiqueta):
            continue
        caja = lejanas.get(z)
        if caja and (x < caja[0] or x > caja[1] or y < caja[2] or y > caja[3]):
            continue
        url_relieve = plan._url_relieve(z, x, y)
        if url_relieve not in plan.urls:
            plan.urls[url_relieve] = "relieve-z%d" % z

    for p in puntos:
        plan.cuadrado(p, 18, _pt.NODE_DETAIL_RADIUS_KM, 25, "node-z18")

    muestras = _pt._muestras_de_salida(puntos, 200)

    def clave(par):
        i, (url, etiqueta) = par
        tramo = 0
        if re.match(r"^(corridor-z1[78]|node-z18)", etiqueta):
            m = re.match(r"^/map-tiles/2x/(\d+)/(\d+)/(\d+)\.png$", url)
            tramo = _pt._tramo_de_salida(int(m.group(1)), int(m.group(2)), int(m.group(3)), muestras) if m else 1
        return (_rango(etiqueta), tramo, i)

    ordenadas = [url for _, (url, _e) in sorted(enumerate(plan.urls.items()), key=clave)]
    return ordenadas[:MAX_TILE_URLS], firma_de_puntos(puntos)


def version_de_lotes(firma_ruta: str, mapa3d_version: str, teselas_version: str) -> str:
    """`versionDeLotes` del cliente."""
    v3d = _limpiar(mapa3d_version)
    firma_plan = "%s|mapa3d:%s" % (_FIRMA_DEL_PLAN, v3d) if v3d else _FIRMA_DEL_PLAN
    texto = "%s|%s|%s|%s" % (firma_plan, firma_ruta, TILE_CACHE_NAME, _limpiar(teselas_version))
    return "p" + _base36(_fnv(texto))


def url_de_lote(version: str, lista: list[str]) -> str:
    """`urlDeLote` del cliente (misma dirección byte a byte: Cloudflare guarda por URL)."""
    return "/api/teselas/lote/%s?t=%s&f=webp" % (version, quote(",".join(lista), safe="-_.!~*'()"))


def urls_de_lotes(nodos: Iterable[Any], mapa3d_version: str, relieve_version: str, teselas_version: str) -> list[str]:
    """`urlsDeLotesDelPlan(stages)` del cliente, tras `fijarVersionDelMapa3d(mapa3d, {relieve, teselas})`."""
    relieve = _limpiar(relieve_version)
    urls, firma = plan_completo(nodos, "?v=%s" % relieve if relieve else "")
    version = version_de_lotes(firma, mapa3d_version, teselas_version)
    return [url_de_lote(version, urls[i : i + TESELAS_POR_LOTE]) for i in range(0, len(urls), TESELAS_POR_LOTE)]
