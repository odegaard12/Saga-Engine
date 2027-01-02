"""El tiempo en la zona de la misión: lo que hace ahora, las próximas horas y avisos.

Tres fuentes, todas opcionales:

- **Estación propia** (`SAGA_TIEMPO_URL`): un `/api/weather` con el formato
  habitual de una estación propia. Es lo MEDIDO (temperatura, viento, racha, intensidad de lluvia).
  Sólo tiene sentido si la estación está en la zona de la misión: con
  `SAGA_TIEMPO_ESTACION_LATLON` («lat,lon») se deja de preguntar a la estación
  cuando la misión cae a más de `ESTACION_ALCANCE_KM`. Fuera de su zona (otra
  provincia, fuera de Galicia) el servicio sigue: la previsión del modelo para
  la zona de la misión, servida igual por el servicio propio.
- **Trece modelos** para la lluvia de cada hora en el sitio de la misión: siete globales, cinco regionales (AROME, ARPEGE, HARMONIE) y, en Galicia, el WRF
  de MeteoGalicia. Manda la mayoría (23/12: la misma regla que la web de la estación propia).
- **Open-Meteo** (encendido salvo `SAGA_TIEMPO_OPENMETEO=0`): previsión por horas
  y por cuartos de hora en el centro de la misión. Es lo que da «lluvia en 30 min».

Lo medido manda sobre lo previsto para «ahora». Si una fuente no contesta se usa
la otra; si no contesta ninguna se sirve lo último bueno con su hora; si nunca
hubo nada, `disponible: false` y el móvil no enseña nada.

Caché de 12 min por zona y, tras un fallo, 2 min sin volver a preguntar: con
quince móviles pidiendo, al servicio de fuera le llega una petición, no quince.
"""
from __future__ import annotations

import calendar
import csv
import math
import os
import statistics
import threading
import time
from typing import Any

import httpx

TTL_S = 12 * 60
REINTENTO_S = 120
#: Un dato caducado de hace menos de esto se da al momento mientras se pide otro.
#: 02/01: tres horas (eran 30 min): si nadie lo había mirado, el primero en abrir la app se quedaba sin el tiempo mientras contestaban los de fuera.
VALE_MIENTRAS_S = 3 * 3600
TIMEOUT_S = 8.0  # 23/12: pedir los doce modelos a la vez ha llegado a tardar 3,8 s
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

#: Una estación que lleva más de media hora sin dato no dice lo que hace ahora.
ESTACION_VIEJA_S = 30 * 60
#: Lluvia fuerte: 4 mm/h (1 mm en un cuarto de hora). Ya empapa en minutos.
LLUVIA_FUERTE_MM_H = 4.0
#: Rachas que tiran a alguien en un collado o arrancan ramas.
RACHA_FUERTE_KMH = 50.0
#: Los avisos miran las próximas dos horas.
HORIZONTE_S = 2 * 3600
#: El viento, sólo la próxima hora: a más distancia el aviso no ayuda y cansa.
HORIZONTE_VIENTO_S = 3600
HORAS_DE_PREVISION = 6
#: Más allá de esto lo que mide la estación no es el tiempo de la misión.
ESTACION_ALCANCE_KM = 25.0

#: 23/12: la lluvia de cada hora la dicen estos modelos y manda la mayoría. Con uno solo, 0,1 mm suyos ya eran «Lluvia a las 18h» en un día seco.
MODELOS_GLOBALES = "ecmwf_ifs025 gfs_seamless icon_seamless meteofrance_seamless metno_seamless ukmo_seamless gem_seamless".split()
MODELOS_REGIONALES = "meteofrance_arome_france meteofrance_arome_france_hd meteofrance_arpege_europe knmi_harmonie_arome_europe dmi_harmonie_arome_europe".split()
MM_QUE_MOJA = 0.1
#: Y se dice que llueve si la mitad de ellos da al menos esto.
MM_QUE_CUENTA = 0.2
#: El de MeteoGalicia, a 1 km. La pasada de cada día se archiva hacia las 07:35.
WRF_URL = "https://thredds.meteogalicia.gal/thredds/ncss/grid/modelos/WRF_ARW_1KM_HIST/{dia}/wrf_arw_det_history_d02_{dia}_0000.nc4"

_TORMENTA = {95, 96, 99}

_CERROJO = threading.Lock()  # la caché: nunca se pide nada fuera con él cogido
_REFRESCO = threading.Lock()  # quien pregunta fuera, uno cada vez
_CACHE: dict[str, Any] = {}


def cielo(codigo: Any) -> str | None:
    """Código WMO -> una palabra que el móvil traduce."""
    try:
        c = int(codigo)
    except (TypeError, ValueError):
        return None
    if c <= 1:
        return "despejado"
    if c <= 3:
        return "nubes"
    if c in (45, 48):
        return "niebla"
    if 51 <= c <= 57:
        return "llovizna"
    if 71 <= c <= 77 or c in (85, 86):
        return "nieve"
    if c in _TORMENTA:
        return "tormenta"
    if 61 <= c <= 82:
        return "lluvia"
    return None


def _num(valor: Any) -> float | None:
    try:
        n = float(valor)
    except (TypeError, ValueError):
        return None
    return n if n == n else None  # fuera NaN


def de_la_estacion(datos: Any, ahora: float) -> dict | None:
    """Lo medido, de un `/api/weather` de una estación propia. None si no vale."""
    if not isinstance(datos, dict):
        return None
    edad = _num(datos.get("data_age_sec"))
    if edad is not None and edad > ESTACION_VIEJA_S:
        return None
    temp = _num(datos.get("temp"))
    if temp is None:
        return None
    lluvia = _num(datos.get("rain_rate"))
    return {
        "temp": temp,
        "viento": _num(datos.get("wind")),
        "racha": _num(datos.get("gust")),
        "dir": _num(datos.get("wind_deg")),
        "lluvia_mm_h": lluvia,
        "cielo": "lluvia" if (lluvia or 0) > 0 else None,
    }


def _serie(bloque: dict, clave: str, n: int) -> list:
    valores = bloque.get(clave) if isinstance(bloque, dict) else None
    valores = list(valores) if isinstance(valores, list) else []
    return (valores + [None] * n)[:n]


def de_open_meteo(datos: Any, ahora: float) -> dict | None:
    """Ahora, próximas horas y avisos de una respuesta de Open-Meteo (`timeformat=unixtime`)."""
    if not isinstance(datos, dict):
        return None
    actual = datos.get("current") if isinstance(datos.get("current"), dict) else {}
    horario = datos.get("hourly") if isinstance(datos.get("hourly"), dict) else {}
    cuartos = datos.get("minutely_15") if isinstance(datos.get("minutely_15"), dict) else {}

    tiempos_h = [t for t in (horario.get("time") or []) if _num(t) is not None]
    n = len(tiempos_h)
    temps, codigos, lluvias, probs, rachas, vientos, dirs, de_dia = (
        _serie(horario, k, n)
        for k in (
            "temperature_2m", "weather_code", "precipitation", "precipitation_probability", "wind_gusts_10m",
            "wind_speed_10m", "wind_direction_10m", "is_day",
        )
    )
    # La lluvia horaria de Open-Meteo es la de la hora ANTERIOR a `t`: la que cae desde `t` está en la siguiente (23/12: salía una hora tarde).
    llueve_desde = lluvias[1:] + [None]
    prob_desde = probs[1:] + [None]
    horas = []
    for i, t in enumerate(tiempos_h):
        if t + 3600 <= ahora:
            continue
        horas.append({
            "hora": int(t) * 1000,
            "temp": _num(temps[i]),
            "cielo": cielo(codigos[i]),
            "prob_lluvia": _num(prob_desde[i]),
            "lluvia_mm": _num(llueve_desde[i]),
            "racha": _num(rachas[i]),
            # 15/12: viento medio y de dónde viene, para «Viento SO 12, rachas 30» (los clientes viejos no los miran).
            "viento": _num(vientos[i]),
            "dir": _num(dirs[i]),
            # 22/12: de noche, despejado es una luna (salía un sol a las 23h).
            "noche": _num(de_dia[i]) == 0,
        })

    ahora_modelo = None
    if _num(actual.get("temperature_2m")) is not None:
        ahora_modelo = {
            "temp": _num(actual.get("temperature_2m")),
            "viento": _num(actual.get("wind_speed_10m")),
            "racha": _num(actual.get("wind_gusts_10m")),
            "dir": _num(actual.get("wind_direction_10m")),
            "lluvia_mm_h": None,
            "cielo": cielo(actual.get("weather_code")),
            "noche": _num(actual.get("is_day")) == 0,
        }

    tiempos_q = [t for t in (cuartos.get("time") or []) if _num(t) is not None]
    lluvia_q = _serie(cuartos, "precipitation", len(tiempos_q))
    return {
        "ahora": ahora_modelo,
        "horas": horas[:HORAS_DE_PREVISION],
        "cuartos": [(int(t), _num(mm)) for t, mm in zip(tiempos_q, lluvia_q)],
        "horas_todas": [
            (int(t), _num(codigos[i]), _num(lluvias[i]), _num(rachas[i])) for i, t in enumerate(tiempos_h)
        ],
    }


def lluvia_por_mayoria(horas: list[dict], datos: Any) -> None:
    """Pone en `horas` la probabilidad (qué parte de los modelos moja esa hora), los mm (la mediana) y la temperatura (la media de los globales).
    Con pocos modelos no toca nada."""
    horario = datos.get("hourly") if isinstance(datos, dict) and isinstance(datos.get("hourly"), dict) else {}
    posicion = {int(t): i for i, t in enumerate(horario.get("time") or []) if _num(t) is not None}

    def de_los_modelos(claves: list[str], t: int) -> list[float]:
        i = posicion.get(t)
        series = [horario[k] for k in claves if isinstance(horario.get(k), list)]
        return [v for v in (_num(s[i]) for s in series if i is not None and i < len(s)) if v is not None]

    for hora in horas:
        t = hora["hora"] // 1000
        temps = de_los_modelos([f"temperature_2m_{m}" for m in MODELOS_GLOBALES], t)
        if len(temps) >= 4:
            hora["temp"] = round(statistics.fmean(temps), 1)
        mms = de_los_modelos([k for k in horario if k.startswith("precipitation_")], t + 3600)
        if len(mms) < 3:
            continue
        prob = round(100 * sum(mm >= MM_QUE_MOJA for mm in mms) / len(mms))
        hora.update(prob_lluvia=prob, lluvia_mm=round(statistics.median(mms), 1))
        # El dibujo de la hora, de acuerdo con la mayoría (la tormenta se queda: es un aviso).
        if prob < 50 and hora["cielo"] in ("lluvia", "llovizna"):
            hora["cielo"] = "nubes"
        elif hora["lluvia_mm"] >= MM_QUE_CUENTA and hora["cielo"] in ("despejado", "nubes", None):
            hora["cielo"] = "lluvia" if hora["lluvia_mm"] >= 0.5 else "llovizna"


def calcular_avisos(medido: dict | None, modelo: dict | None, ahora: float) -> list[dict]:
    """Un aviso por tipo (lluvia, tormenta, viento), el más cercano, en las próximas 2 h."""
    primero: dict[str, float] = {}

    def anotar(tipo: str, desde: float) -> None:
        en = max(0.0, desde - ahora)
        tope = HORIZONTE_VIENTO_S if tipo == "viento" else HORIZONTE_S
        if en <= tope and (tipo not in primero or en < primero[tipo]):
            primero[tipo] = en

    if medido:
        if (medido.get("lluvia_mm_h") or 0) >= LLUVIA_FUERTE_MM_H:
            anotar("lluvia", ahora)
        if (medido.get("racha") or 0) >= RACHA_FUERTE_KMH:
            anotar("viento", ahora)
    if modelo:
        for fin, mm in modelo.get("cuartos") or []:
            if fin > ahora and (mm or 0) * 4 >= LLUVIA_FUERTE_MM_H:
                anotar("lluvia", fin - 900)
        for t, codigo, mm, racha in modelo.get("horas_todas") or []:
            if t + 3600 <= ahora:
                continue
            if codigo in _TORMENTA:
                anotar("tormenta", t)
            if (mm or 0) >= LLUVIA_FUERTE_MM_H:
                anotar("lluvia", t - 3600)
            if (racha or 0) >= RACHA_FUERTE_KMH:
                anotar("viento", t)
        ahora_m = modelo.get("ahora") or {}
        if (ahora_m.get("racha") or 0) >= RACHA_FUERTE_KMH:
            anotar("viento", ahora)
    orden = ("tormenta", "lluvia", "viento")
    return [{"tipo": tipo, "en_min": int(round(primero[tipo] / 60))} for tipo in orden if tipo in primero]


def _pedir_json(cliente, url: str, params: dict | None = None) -> Any:
    try:
        respuesta = cliente.get(url, params=params)
        if respuesta.status_code != 200:
            return None
        return respuesta.json()
    except (httpx.HTTPError, ValueError):
        return None


def estacion_en_zona(lat: float, lon: float) -> bool:
    """¿La estación (si se dijo dónde está) queda cerca de la misión? Sin decirlo, sí."""
    crudo = (os.getenv("SAGA_TIEMPO_ESTACION_LATLON") or "").strip()
    if not crudo:
        return True
    try:
        e_lat, e_lon = (float(x) for x in crudo.split(","))
    except ValueError:
        return True
    # Equirrectangular: de sobra para decidir «a menos de 25 km».
    x = math.radians(lon - e_lon) * math.cos(math.radians((lat + e_lat) / 2))
    y = math.radians(lat - e_lat)
    return 6371.0 * math.hypot(x, y) <= ESTACION_ALCANCE_KM


def _wrf(cliente, lat: float, lon: float, ahora: float) -> dict[int, float]:
    """{hora: mm caídos en la hora anterior} del WRF de MeteoGalicia; {} fuera de Galicia o si no contesta (se sigue con los demás)."""
    if not (41.5 <= lat <= 44.0 and -9.6 <= lon <= -6.6):  # zona-de-ejemplo
        return {}
    iso = "%Y-%m-%dT%H:00:00Z"
    try:
        r = cliente.get(
            WRF_URL.format(dia=time.strftime("%Y%m%d", time.gmtime(ahora - 7 * 3600))),
            params={
                "var": "prec",
                "latitude": round(lat, 2),
                "longitude": round(lon, 2),
                "time_start": time.strftime(iso, time.gmtime(ahora)),
                "time_end": time.strftime(iso, time.gmtime(ahora + (HORAS_DE_PREVISION + 1) * 3600)),
                "accept": "csv",
            },
        )
        if r.status_code != 200:
            return {}
        filas = csv.DictReader(r.text.splitlines())
        return {
            calendar.timegm(time.strptime(f["time"], "%Y-%m-%dT%H:%M:%SZ")): float(next(v for k, v in f.items() if k.startswith("prec[")))
            for f in filas
        }
    except (httpx.HTTPError, ValueError, KeyError, StopIteration):
        return {}


def _los_modelos(cliente, url: str, lat: float, lon: float, ahora: float) -> Any:
    """La respuesta de Open-Meteo con los doce modelos y, como uno más, el WRF."""
    datos = _pedir_json(
        cliente,
        url,
        {
            "latitude": round(lat, 3),
            "longitude": round(lon, 3),
            "hourly": "precipitation,temperature_2m",
            "models": ",".join(MODELOS_GLOBALES + MODELOS_REGIONALES),
            "forecast_hours": HORAS_DE_PREVISION + 1,
            "timeformat": "unixtime",
        },
    )
    horario = datos.get("hourly") if isinstance(datos, dict) else None
    if isinstance(horario, dict):
        wrf = _wrf(cliente, lat, lon, ahora)
        horario["precipitation_wrf"] = [wrf.get(int(t)) for t in horario.get("time") or [] if _num(t) is not None]
    return datos


def consultar(lat: float, lon: float, cliente=None, ahora: float | None = None) -> dict | None:
    """Pide a las fuentes configuradas y junta lo que haya. None si no contesta ninguna."""
    ahora = time.time() if ahora is None else ahora
    url_estacion = (os.getenv("SAGA_TIEMPO_URL") or "").strip() if estacion_en_zona(lat, lon) else ""
    usar_modelo = (os.getenv("SAGA_TIEMPO_OPENMETEO") or "1").strip() != "0"
    url_modelo = (os.getenv("SAGA_TIEMPO_OPENMETEO_URL") or "").strip() or OPEN_METEO_URL

    propio = cliente is None
    if propio:
        cliente = httpx.Client(timeout=httpx.Timeout(TIMEOUT_S), follow_redirects=True)
    try:
        medido = de_la_estacion(_pedir_json(cliente, url_estacion), ahora) if url_estacion else None
        modelo = None
        if usar_modelo:
            modelo = de_open_meteo(
                _pedir_json(
                    cliente,
                    url_modelo,
                    {
                        "latitude": round(lat, 3),
                        "longitude": round(lon, 3),
                        "current": "temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day",
                        "hourly": (
                            "temperature_2m,weather_code,precipitation,precipitation_probability,"
                            "wind_gusts_10m,wind_speed_10m,wind_direction_10m,is_day"
                        ),
                        "minutely_15": "precipitation",
                        "forecast_hours": HORAS_DE_PREVISION + 1,
                        "forecast_minutely_15": 8,
                        "timeformat": "unixtime",
                    },
                ),
                ahora,
            )
            if modelo and modelo["horas"]:
                lluvia_por_mayoria(modelo["horas"], _los_modelos(cliente, url_modelo, lat, lon, ahora))
    finally:
        if propio:
            cliente.close()

    ahora_modelo = (modelo or {}).get("ahora")
    if not medido and not ahora_modelo and not (modelo or {}).get("horas"):
        return None
    actual = dict(ahora_modelo or {})
    if medido:
        actual.update({k: v for k, v in medido.items() if v is not None})
        actual.setdefault("cielo", None)
    return {
        "disponible": True,
        "actualizado": int(ahora * 1000),
        "fuente": "estacion" if medido else "modelo",
        # 15/12: quién contestó de verdad, para «Ofrecido por …» (la marca sólo si aporta la estación).
        "fuentes": [f for f, ok in (("estacion", medido), ("modelo", ahora_modelo or (modelo or {}).get("horas"))) if ok],
        # Quién sirve el tiempo, para la tarjeta del login («Servido por …»). Vacío = sin rótulo.
        "marca": (os.getenv("SAGA_TIEMPO_MARCA") or "").strip()[:40],
        "ahora": actual or None,
        "horas": (modelo or {}).get("horas") or [],
        "avisos": calcular_avisos(medido, modelo, ahora),
    }


def tiempo_para(lat: float, lon: float, cliente=None, reloj=time.time) -> dict:
    """`consultar` con caché por zona. Sin nada que dar: `{"disponible": False}`.

    Con un dato de hace poco (`VALE_MIENTRAS_S`) nadie espera a los servicios de fuera: se da ése y se refresca aparte.
    """
    clave = (round(lat, 2), round(lon, 2))
    # ponytail: un solo refresco a la vez en todo el proceso; con una misión por servidor no hace falta uno por zona.
    datos, caducado = _guardado(clave, reloj())
    if not caducado:
        return datos or {"disponible": False}
    if datos and reloj() - datos.get("actualizado", 0) / 1000 < VALE_MIENTRAS_S:
        if _REFRESCO.acquire(blocking=False):
            threading.Thread(target=_refrescar_y_soltar, args=(clave, lat, lon, cliente, reloj), daemon=True).start()
        return datos
    with _REFRESCO:
        datos, caducado = _guardado(clave, reloj())
        if caducado:
            datos = _refrescar(clave, lat, lon, cliente, reloj)
        return datos or {"disponible": False}


def _guardado(clave, ahora) -> tuple[dict | None, bool]:
    """Lo guardado de esta zona y si ya toca pedirlo otra vez."""
    with _CERROJO:
        if _CACHE.get("clave") != clave:
            return None, True
        espera = TTL_S if _CACHE.get("ok") else REINTENTO_S
        return _CACHE.get("datos"), ahora - _CACHE["pedido"] >= espera


def _refrescar(clave, lat, lon, cliente, reloj) -> dict | None:
    ahora = reloj()
    nuevo = consultar(lat, lon, cliente=cliente, ahora=ahora)
    with _CERROJO:
        datos = nuevo or (_CACHE.get("datos") if _CACHE.get("clave") == clave else None)
        _CACHE.clear()
        _CACHE.update({"clave": clave, "pedido": ahora, "ok": nuevo is not None, "datos": datos})
    return datos


def _refrescar_y_soltar(*args) -> None:
    try:
        _refrescar(*args)
    finally:
        _REFRESCO.release()


def olvidar() -> None:
    with _CERROJO:
        _CACHE.clear()
