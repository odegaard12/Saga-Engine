"""Proxy de teselas: qué zona se sirve, cuánto se guarda y cómo se escribe.

Las rutas `/map-tiles`, `/dem-tiles` y `/api/teselas/lote` son PÚBLICAS (el
service worker y un `<img>` no pueden llevar credenciales de otro tipo), hacían
una petición a Esri/AWS por cada tesela que no tenían y la guardaban sin límite.
Cualquiera podía pedir teselas de medio planeta y llenar el disco del
servidor; con el disco lleno `save_json` traga el error y SQLite da «disk is
full»: el progreso y las sospechas se perdían sin avisar (caza de fallos S4).

Tres defensas, todas aquí:

1. **Zona.** Sólo se sirve lo que cae dentro de la caja de la misión (nodos,
   trazado y centro del mapa) más un margen que depende del zoom: el mismo que
   usa el paquete offline del móvil (continente/país/región a zoom bajo, unos
   kilómetros a zoom alto). Fuera de ahí, 404.
2. **Tope de disco.** La caché se poda por antigüedad de uso cuando pasa de su
   límite (`SAGA_TILE_CACHE_MAX_MB`, `SAGA_DEM_CACHE_MAX_MB`).
3. **Escritura atómica.** `.tmp` + `os.replace`, primero el tipo y después los
   bytes: una tesela a medias ya no se sirve para siempre.
"""
from __future__ import annotations

import hashlib
import math
import os
import threading
import time
from pathlib import Path
from typing import Any

#: Hasta qué distancia de la caja de la misión se sirve cada zoom (km). Copia de
#: `NIVELES` de frontend/src/player/offline/mapTileCache.ts: es lo que el móvil
#: puede pedir legítimamente al preparar el mapa.
MARGEN_KM_POR_ZOOM = {
    3: 3000.0,
    4: 3000.0,
    5: 2000.0,
    6: 1000.0,
    7: 700.0,
    8: 400.0,
    9: 260.0,
    10: 180.0,
    11: 110.0,
    12: 60.0,
}
#: Zoom medio (13-15): el paquete baja 30 km alrededor; zoom alto (16+): el
#: corredor de la ruta y el detalle de los nodos.
#: 5.56.3: 30/10 km → 120/60 km. Probando lejos, a decenas de km de la ruta de
#: prueba: a su alrededor sólo se servían teselas de z12 (margen 60 km), estiradas,
#: y el fondo del mapa salía borroso con el muñeco nítido. Fuera del margen ya no se
#: contesta 404 (con relieve, MapLibre degrada toda la capa) sino una tesela en blanco.
MARGEN_KM_ZOOM_MEDIO = 120.0
MARGEN_KM_ZOOM_ALTO = 60.0
#: Hasta este zoom (incluido) las teselas del mundo entero son pocas y se
#: sirven siempre: 1 + 4 + 16 = 21.
ZOOM_LIBRE = 2

_KM_POR_GRADO = 111.32

_CERROJO = threading.Lock()
_AREA_EN_MEMORIA: dict[str, Any] = {}
_TTL_DEL_AREA_S = 30.0


def margen_km(zoom: int) -> float:
    if zoom in MARGEN_KM_POR_ZOOM:
        # 24/11 (ensayo general): más una tesela. El móvil pide un cuadrado de teselas ENTERAS alrededor del centro
        # (`cuadrado` en mapTileCache.ts / plan_teselas.py: radio redondeado hacia arriba), así que en zoom bajo la
        # vecina queda casi una tesela más allá del radio. Sin esto, con la ruta cerca del borde de una tesela (40,5 N
        # cae junto al de 41 N en zoom 3), esas 8 salían vacías, la carga nunca llegaba a «completa» y TODOS los
        # móviles veían «No se ha podido completar · Faltan trozos del mapa (8)» con la red perfecta.
        return MARGEN_KM_POR_ZOOM[zoom] + 40075.016686 / 2**zoom
    if zoom < 3:
        return 20000.0
    return MARGEN_KM_ZOOM_MEDIO if zoom <= 15 else MARGEN_KM_ZOOM_ALTO


def _numero(valor: Any):
    try:
        numero = float(valor)
    except (TypeError, ValueError, OverflowError):
        return None
    return numero if math.isfinite(numero) else None


def _puntos_de(pista: Any):
    for punto in pista if isinstance(pista, list) else []:
        if isinstance(punto, (list, tuple)) and len(punto) >= 2:
            lat, lon = _numero(punto[0]), _numero(punto[1])
        elif isinstance(punto, dict):
            lat, lon = _numero(punto.get("lat")), _numero(punto.get("lon", punto.get("lng")))
        else:
            continue
        if lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180:
            yield lat, lon


def caja_de_los_puntos(nodos_crudos: list, cfg: dict | None) -> tuple[float, float, float, float] | None:
    """(lat_min, lat_max, lon_min, lon_max) de la misión, o None si no hay nada.

    Nodos (`lat`/`lon`) y su trazado (`route_track`, `route_via`). El centro del
    mapa de la configuración sólo cuenta si no hay nada más: suele quedarse en el
    valor de serie (Madrid) y estiraba la zona de la misión a media España.
    """
    puntos: list[tuple[float, float]] = []

    for nodo in nodos_crudos if isinstance(nodos_crudos, list) else []:
        if not isinstance(nodo, dict):
            continue
        lat, lon = _numero(nodo.get("lat")), _numero(nodo.get("lon"))
        if lat is None or lon is None:
            ubicacion = nodo.get("location") if isinstance(nodo.get("location"), dict) else {}
            lat, lon = _numero(ubicacion.get("lat")), _numero(ubicacion.get("lon"))
        if lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180:
            puntos.append((lat, lon))
        puntos.extend(_puntos_de(nodo.get("route_track")))
        puntos.extend(_puntos_de(nodo.get("route_via")))

    if not puntos:
        centro = (cfg or {}).get("map_center")
        puntos.extend(_puntos_de([centro] if isinstance(centro, (list, tuple)) else []))

    if not puntos:
        return None

    latitudes = [p[0] for p in puntos]
    longitudes = [p[1] for p in puntos]
    return min(latitudes), max(latitudes), min(longitudes), max(longitudes)


def caja_de_la_mision() -> tuple[float, float, float, float] | None:
    """La caja de la misión actual, con una copia en memoria.

    Se recalcula cuando cambia la firma de los nodos guardados
    (`runtime_store.stages_signature`, también si el fichero llega por una copia externa); el
    centro del mapa de la configuración se relee, como mucho, cada 30 s.
    """
    import main

    from backend.app.storage import runtime_store

    clave = (main.STAGES_DB, os.getenv("SAGA_SQLITE_DB") or "", runtime_store.stages_signature(main.STAGES_DB))
    ahora = time.monotonic()
    with _CERROJO:
        guardada = _AREA_EN_MEMORIA.get("v")
        if guardada and guardada[0] == clave and ahora - guardada[1] < _TTL_DEL_AREA_S:
            return guardada[2]

    caja = caja_de_los_puntos(runtime_store.load_stages(main.STAGES_DB), main.load_config())
    with _CERROJO:
        _AREA_EN_MEMORIA["v"] = (clave, ahora, caja)
    return caja


def olvidar_area() -> None:
    with _CERROJO:
        _AREA_EN_MEMORIA.clear()


def limites_de_tesela(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    """(lat_min, lat_max, lon_min, lon_max) de una tesela XYZ de Web Mercator."""
    n = 2 ** z
    lon_min = x / n * 360.0 - 180.0
    lon_max = (x + 1) / n * 360.0 - 180.0
    lat_max = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    lat_min = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1) / n))))
    return lat_min, lat_max, lon_min, lon_max


def tesela_de(lat: float, lon: float, z: int) -> tuple[int, int]:
    """La tesela XYZ que contiene el punto (para las pruebas y el cliente)."""
    n = 2 ** z
    x = int((lon + 180.0) / 360.0 * n)
    lat_rad = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    return max(0, min(n - 1, x)), max(0, min(n - 1, y))


#: Ortofoto PNOA (IGN / Xunta, CC BY 4.0): admite guardar las teselas en el móvil,
#: cosa que el World Imagery gratuito de Esri no permite. Sólo cubre España.
URL_PNOA = (
    "https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&version=1.0.0"
    "&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg"
    "&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}"
)
#: `blankTile=false`: donde Esri no tiene foto a ese zoom contesta 404 y no la tesela gris
#: «Map data not yet available» (2,5 KB con un 200, que se guardaba como una tesela más).
#: Con el 404, MapLibre pinta la del zoom de abajo.
URL_ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false"
#: 27/11 (nitidez al acercar): el zoom más alto que se pide. Medido en cuatro sitios de Galicia: hasta z19
#: Esri da un mosaico de satélite blando (varianza del laplaciano a la misma escala: 180-420 en monte y
#: campo, 1400-1600 en ciudad) y en z20 cambia a una ortofoto aérea nítida (6500-9200 en monte, 4500 en
#: ciudad). z21 ya no existe (404). El móvil pide z20 a partir del zoom 18,5 del mapa.
ZOOM_MAXIMO_SATELITE = 20
#: Este zoom de Esri se sirve hecho con sus cuatro hijas de z20 (ver `componer_de_hijas`): la z19 propia de
#: Esri es el mismo mosaico blando, y es la que se ve del zoom 17,5 al 18,5, al acercarse un poco.
ZOOM_COMPUESTO = 19
#: JPEG de lo que se monta aquí (la compuesta y las teselas dobles): 88, sin bloques visibles al ampliar.
CALIDAD_COMPUESTA = 88
#: 28/11: las teselas DOBLES del móvil (`/map-tiles/2x/z/x/y`, 512 px con las cuatro hijas de z+1 sin reducir):
#: dos píxeles de foto por píxel de pantalla en vez de uno (el iPhone tiene tres). Hasta z19 (sus hijas, z20).
ZOOM_MAXIMO_2X = 19
#: 28/11: PNOA otra vez, de z11 a z19. Medido a la misma escala en tres sitios de Galicia (varianza del laplaciano):
#: la PNOA z18 da 2180-2570 y la de Esri 160-2010 (en monte y campo, diez veces menos); y la PNOA es UN vuelo en
#: todos los zooms, así que al inclinar el mapa no hay costura de color entre la banda cercana y la lejana (con Esri
#: hasta z19 y la aérea de z20 cerca, sí). En 5.54 se apagó por «borrosa»: entonces el mapa estiraba z18 hasta el zoom
#: 19,5 y el relieve era el MDT05; ahora no. z20 sigue siendo de Esri (ver `origen_satelite`).
PNOA_EN_EL_MAPA = True
#: Lo que pesa la tesela «sin datos» de la PNOA en mar abierto (un color liso, 912 B): menos que esto, se usa Esri.
PNOA_VACIA_BYTES = 1500
#: Por debajo de este zoom, Esri: la PNOA generalizada de zoom bajo deja en negro
#: todo lo que no es España (el mar abierto, Portugal, Francia).
ZOOM_MINIMO_PNOA = 11
#: (lat_min, lat_max, lon_min, lon_max): península con Baleares, y Canarias.
_ESPANA = ((35.8, 43.9, -9.5, 4.4), (27.5, 29.5, -18.3, -13.3))  # zona-de-ejemplo


def origen_satelite(z: int, x: int, y: int) -> str:
    """'pnoa' dentro de España de z11 a z19 (si `PNOA_EN_EL_MAPA`); 'esri' si no, a zoom bajo, fuera o en z20.

    z20 es la ortofoto de Esri (más nítida que la PNOA, que en z20 sólo amplía su z19) y sólo la usa el mapa plano.
    """
    if not PNOA_EN_EL_MAPA or z < ZOOM_MINIMO_PNOA or z >= ZOOM_MAXIMO_SATELITE:
        return "esri"
    t_lat_min, t_lat_max, t_lon_min, t_lon_max = limites_de_tesela(z, x, y)
    for lat_min, lat_max, lon_min, lon_max in _ESPANA:
        if t_lat_min >= lat_min and t_lat_max <= lat_max and t_lon_min >= lon_min and t_lon_max <= lon_max:
            return "pnoa"
    return "esri"


def pnoa_sin_datos(datos: bytes) -> bool:
    """¿Es la tesela «sin datos» de la PNOA (mar abierto): pequeña y de un solo color?"""
    if len(datos) >= PNOA_VACIA_BYTES:
        return False
    try:
        import io

        from PIL import Image

        with Image.open(io.BytesIO(datos)) as imagen:
            return all(alto - bajo < 8 for bajo, alto in imagen.convert("RGB").getextrema())
    except Exception:
        return False


def url_satelite(origen: str, z: int, x: int, y: int) -> str:
    return (URL_PNOA if origen == "pnoa" else URL_ESRI).format(z=z, x=x, y=y)


def componer_de_hijas(hijas: list[bytes], lado: int = 256) -> bytes | None:
    """Las cuatro teselas hijas (arriba izquierda, arriba derecha, abajo izquierda, abajo derecha) en UNA, JPEG.

    Juntas miden 512 px: con `lado=512` van tal cual (la tesela doble); con 256 se reducen con Lanczos (la tesela de
    un zoom con el detalle del siguiente, al mismo tamaño). None si alguna no es una imagen.
    """
    if len(hijas) != 4:
        return None
    try:
        import io

        from PIL import Image

        lienzo = Image.new("RGB", (512, 512))
        for indice, datos in enumerate(hijas):
            with Image.open(io.BytesIO(datos)) as imagen:
                lienzo.paste(imagen.convert("RGB").resize((256, 256)), ((indice % 2) * 256, (indice // 2) * 256))
        salida = io.BytesIO()
        if lado != 512:
            lienzo = lienzo.resize((lado, lado), Image.LANCZOS)
        # 30/11: progresivo: los mismos píxeles (mismos coeficientes, otro orden) y un 4 % menos de bytes (medido en 60).
        lienzo.save(salida, format="JPEG", quality=CALIDAD_COMPUESTA, optimize=True, progressive=True)
        return salida.getvalue()
    except Exception:  # una hija rota o Pillow sin JPEG: se sirve la tesela de Esri de este zoom
        return None


def carpeta_satelite(origen: str) -> str:
    """Cada origen en su carpeta: una tesela de Esri no se sirve nunca como PNOA (ni como compuesta)."""
    if origen == "compuesta":
        return "tile_cache_compuesta"
    if origen == "2x":
        return "tile_cache_2x"
    if origen == "2x-avif":
        return "tile_cache_2x_avif"
    return "tile_cache_pnoa" if origen == "pnoa" else "tile_cache"


def tesela_permitida(z: int, x: int, y: int, caja: tuple[float, float, float, float] | None = None) -> bool:
    """¿Esta tesela cae en la zona de la misión (más su margen de este zoom)?"""
    if z < 0 or x < 0 or y < 0:
        return False
    n = 2 ** z
    if x >= n or y >= n:
        return False
    if z <= ZOOM_LIBRE:
        return True

    caja = caja if caja is not None else caja_de_la_mision()
    if caja is None:
        return False

    lat_min, lat_max, lon_min, lon_max = caja
    km = margen_km(z)
    d_lat = km / _KM_POR_GRADO
    lat_extrema = min(89.0, max(abs(lat_min), abs(lat_max)) + d_lat)
    d_lon = km / (_KM_POR_GRADO * max(0.05, math.cos(math.radians(lat_extrema))))

    t_lat_min, t_lat_max, t_lon_min, t_lon_max = limites_de_tesela(z, x, y)
    if t_lat_max < lat_min - d_lat or t_lat_min > lat_max + d_lat:
        return False
    if d_lon >= 180.0:
        return True
    return not (t_lon_max < lon_min - d_lon or t_lon_min > lon_max + d_lon)


# ---------------------------------------------------------------------------
# Caché en disco: lectura, escritura atómica y poda
# ---------------------------------------------------------------------------

def _limite_en_bytes(variable: str, por_defecto_mb: int) -> int:
    try:
        mb = int(os.getenv(variable) or por_defecto_mb)
    except ValueError:
        mb = por_defecto_mb
    return max(16, mb) * 1024 * 1024


def limite_cache_mapa() -> int:
    return _limite_en_bytes("SAGA_TILE_CACHE_MAX_MB", 2048)


def limite_cache_relieve() -> int:
    return _limite_en_bytes("SAGA_DEM_CACHE_MAX_MB", 256)


#: Se toca la fecha de uso de una tesela servida si tiene más de esto, para que la
#: poda tire lo que hace tiempo que nadie pide (LRU aproximado, sin una escritura
#: de metadatos por cada tesela servida).
_RENOVAR_USO_TRAS_S = 3600.0


def leer_de_cache(ruta_binario: Path, ruta_tipo: Path, tipo_defecto: str):
    """(bytes, tipo) de la caché, o None si no hay, está vacía o no se puede leer.

    Un solo `open` + `fstat` + `read` del `.bin` y otro `open` del `.ct`: sin los tres `exists()`/`stat()` de antes, que
    eran llamadas al sistema de más en cada tesela de cada lote.
    """
    try:
        with open(ruta_binario, "rb") as f:
            contenido = f.read()
            modificada = os.fstat(f.fileno()).st_mtime
    except OSError:
        return None
    if not contenido:
        return None  # una tesela vacía de una escritura vieja a medias: se vuelve a pedir
    tipo = ""
    if ruta_tipo is not None:  # None: la carpeta sólo guarda un tipo (las dobles, el relieve en WebP): sin abrir el `.ct`
        try:
            with open(ruta_tipo, "rb") as f:
                tipo = f.read().decode("utf-8", "replace").strip()
        except OSError:
            pass
    if time.time() - modificada > _RENOVAR_USO_TRAS_S:
        try:
            os.utime(ruta_binario, None)
        except OSError:
            pass
    return contenido, tipo or tipo_defecto


def leer_varias_de_cache(pares: list) -> list:
    """`leer_de_cache` de varias teselas en UN salto de hilo: [(binario, tipo, tipo_defecto), ...] -> [(bytes, tipo) | None].

    Un lote son ~30 teselas: con un salto de hilo por tesela, las lecturas de todos los lotes en vuelo se turnaban en un
    cupo de 4 hilos y cada salto costaba casi tanto como leer el fichero.
    """
    salida = []
    for binario, tipo, defecto in pares:
        try:
            salida.append(leer_de_cache(binario, tipo, defecto))
        except Exception:  # una tesela rara no tumba el lote entero: es un hueco y sigue su camino de siempre
            salida.append(None)
    return salida


#: 5.55: apagado, relieve Terrarium como en 5.51.1. Con el MDT05 del IGN (5.52-5.54) el organizador
#: veía en su iPhone el fondo del mapa borroso aunque el jugador saliera bien; con 5.51.1
#: (Terrarium, sin casas) se veía nítido. Ponerlo a True vuelve a servir `data/dem_ign`.
RELIEVE_IGN_EN_EL_MAPA = False
#: Cómo se recodifica el relieve (ver `relieve_a_webp`). Entra en la versión de las teselas (public.version_de_teselas).
PARAMETROS_WEBP_RELIEVE = {"lossless": True, "method": 2, "quality": 50, "exact": True}
#: Escalón de altura (m) que se guarda en cada zoom; el resto es ruido y, sin pérdida, la mitad del peso (22/12: 6 cm en todos, 62 -> 33 MB).
#: 31/12: el píxel de un zoom lejano mide decenas de metros, y con 6 cm el relieve de lejos pesaba más que el de cerca. Con estos el sombreado cambia
#: como mucho uno de los 256 niveles de la textura con la que MapLibre lo pinta, igual que antes. Medido en la ruta: 38 -> 17 MB. Potencias de dos.
ESCALON_RELIEVE_M = {8: 4, 9: 4, 10: 4, 11: 2, 12: 1, 13: 0.5, 14: 0.125}
ESCALON_RELIEVE_DE_CERCA_M = 0.0625
#: Con los escalones en el nombre: si cambian, no se sirve lo guardado con los de antes.
CARPETA_RELIEVE_WEBP = "dem_webp_" + hashlib.sha1(repr((ESCALON_RELIEVE_M, ESCALON_RELIEVE_DE_CERCA_M)).encode()).hexdigest()[:6]


def mascaras_de_relieve(z: int) -> tuple[int, int]:
    """Bits que se conservan del verde (metros) y del azul (1/256 m) en una pieza de este zoom."""
    quitar = int(ESCALON_RELIEVE_M.get(z, ESCALON_RELIEVE_DE_CERCA_M if z > 14 else 4) * 256) - 1
    return 0xFF & ~(quitar >> 8), 0xFF & ~quitar


def relieve_a_webp(png: bytes, z: int) -> bytes | None:
    """La misma tesela de relieve (terrain-RGB) en WebP sin pérdida, o None si no compensa o no se puede.

    22/11 (cargas): el relieve era el 60 % de los ~70 MB de la primera carga (unas 440 teselas de ~95 KB). En WebP sin
    pérdida pesa un tercio menos. 22/12: antes se quita lo que no se ve (`ESCALON_RELIEVE_M`): la altura baja un escalón
    como mucho, el mar (0) sigue en 0 y pesa menos de la mitad que sin quitarlo. `method=2`:
    ~80 ms por tesela en un PC (64 % del PNG); `method=6` ahorra un 1 % más y tarda 100 veces más. `exact=True`
    conserva el RGB de los píxeles transparentes. MapLibre decodifica la imagen por su contenido, no por el tipo (las
    teselas de satélite ya son JPEG aunque se llamen .png).
    """
    try:
        import io

        from PIL import Image

        imagen = Image.open(io.BytesIO(png))
        if imagen.format != "PNG" or imagen.mode not in ("RGB", "RGBA"):
            return None
        bandas = list(imagen.split())
        for banda, mascara in zip((1, 2), mascaras_de_relieve(z)):
            bandas[banda] = bandas[banda].point(lambda v, m=mascara: v & m)
        imagen = Image.merge(imagen.mode, bandas)
        salida = io.BytesIO()
        imagen.save(salida, format="WEBP", **PARAMETROS_WEBP_RELIEVE)
        webp = salida.getvalue()
    except Exception:  # sin soporte de WebP en Pillow, PNG roto…: se sirve el PNG
        return None
    return webp if 0 < len(webp) < len(png) else None


#: Cómo se recodifica la foto aérea del paquete (ver `foto_a_avif`). Entra en la versión de las teselas.
PARAMETROS_AVIF_FOTO = {"quality": 55, "speed": 8}


def foto_a_avif(jpeg: bytes) -> bytes | None:
    """La tesela DOBLE en AVIF, o None si no compensa o no se puede (se sirve el JPEG).

    22/12: la doble se monta en JPEG al 88 sobre originales más comprimidos: bytes sin detalle nuevo. Medido en 24 teselas
    de la ruta: el AVIF al 55 pesa la MITAD y ampliado al doble no se distingue; WebP al 80 sólo bajaba un 15 %. ~0,1 s
    por tesela en la Raspberry, una vez. Sólo la de 512 px: la sencilla que sale mientras falta alguna hija es provisional.
    """
    try:
        import io

        from PIL import Image

        imagen = Image.open(io.BytesIO(jpeg))
        if imagen.format != "JPEG" or imagen.size != (512, 512):
            return None
        salida = io.BytesIO()
        imagen.convert("RGB").save(salida, format="AVIF", **PARAMETROS_AVIF_FOTO)
        avif = salida.getvalue()
    except Exception:  # sin soporte de AVIF en Pillow, JPEG roto…: se sirve el JPEG
        return None
    return avif if 0 < len(avif) < len(jpeg) else None


def leer_relieve_propio(ruta: Path) -> bytes | None:
    """Los bytes de una tesela de `data/dem_ign`, o None si no está, está vacía o el relieve propio está apagado."""
    if not RELIEVE_IGN_EN_EL_MAPA:
        return None
    try:
        contenido = ruta.read_bytes()
    except OSError:
        return None
    return contenido or None


def _escribir_atomico(destino: Path, datos: bytes) -> None:
    temporal = destino.with_name(f"{destino.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    try:
        temporal.write_bytes(datos)
        os.replace(temporal, destino)
    finally:
        try:
            if temporal.exists():
                temporal.unlink()
        except OSError:
            pass


_ESCRITO_DESDE_LA_PODA: dict[str, int] = {}


def guardar_en_cache(ruta_binario: Path, ruta_tipo: Path, contenido: bytes, tipo: str, limite_bytes: int) -> bool:
    """Guarda una tesela de forma atómica; poda la caché si se pasa del límite.

    Primero el tipo y después los bytes: la tesela «existe» cuando existe el
    `.bin`, y para entonces su `.ct` ya está completo. Devuelve False si no se
    pudo (disco lleno, permisos): la tesela se sirve igual, sólo no queda cacheada.
    """
    try:
        ruta_binario.parent.mkdir(parents=True, exist_ok=True)
        _escribir_atomico(ruta_tipo, (tipo or "").encode("utf-8"))
        _escribir_atomico(ruta_binario, contenido)
    except OSError:
        return False

    raiz = _raiz_de_cache(ruta_binario)
    with _CERROJO:
        acumulado = _ESCRITO_DESDE_LA_PODA.get(str(raiz), 0) + len(contenido)
        toca_podar = acumulado > max(4 * 1024 * 1024, limite_bytes // 20)
        _ESCRITO_DESDE_LA_PODA[str(raiz)] = 0 if toca_podar else acumulado
    if toca_podar:
        podar_cache(raiz, limite_bytes)
    return True


def _raiz_de_cache(ruta_binario: Path) -> Path:
    """`data/tile_cache` o `data/dem_cache`: la carpeta z/x/y.bin cuelga de ahí."""
    return ruta_binario.parent.parent.parent


def podar_cache(raiz: Path, limite_bytes: int) -> int:
    """Borra las teselas menos usadas hasta dejar la caché en el 85 % del límite.

    Devuelve cuántos bytes liberó. Cuenta `.bin` + `.ct`; se ordena por la fecha
    de uso más reciente (ver `leer_de_cache`).
    """
    ficheros: list[tuple[float, int, str]] = []
    total = 0
    try:
        for carpeta, _, nombres in os.walk(raiz):
            for nombre in nombres:
                ruta = os.path.join(carpeta, nombre)
                try:
                    estado = os.stat(ruta)
                except OSError:
                    continue
                total += estado.st_size
                if nombre.endswith(".bin"):
                    ficheros.append((max(estado.st_mtime, estado.st_atime), estado.st_size, ruta))
    except OSError:
        return 0

    if total <= limite_bytes:
        return 0

    objetivo = int(limite_bytes * 0.85)
    liberado = 0
    for _, tamano, ruta in sorted(ficheros):
        if total - liberado <= objetivo:
            break
        try:
            os.unlink(ruta)
            liberado += tamano
            tipo = ruta[:-4] + ".ct"
            if os.path.exists(tipo):
                liberado += os.path.getsize(tipo)
                os.unlink(tipo)
        except OSError:
            continue
    return liberado
