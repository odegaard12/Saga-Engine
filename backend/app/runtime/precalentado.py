"""Precalentado AUTOMÁTICO del mapa: el servidor pide sus propios lotes por la dirección pública tras cada despliegue.

Por qué: la caché de Cloudflare guarda cada lote por su URL, y la URL lleva la versión del plan, de la ruta y de los datos
de las teselas. Tras desplegar una versión que cambia cualquiera de ellas, nadie había pedido esos lotes todavía: el primer
móvil que salía los bajaba del origen, por el túnel y por la subida de la conexión de casa (~2,3 MB por lote: con 4 a la
vez son ~4-5 Mbit/s y la descarga entera tarda un cuarto de hora). Antes lo arreglaba el organizador pulsando «Precalentar
mapa»; ahora el propio servidor lo hace al arrancar con una versión de teselas nueva.

Cómo (y por qué es seguro):
- Calcula los lotes con `plan_lotes.py` (copia byte a byte de la función del móvil) y los pide a `SAGA_PRECALENTADO_URL`
  (la dirección pública: sin ella, no hace nada), de N en N con N = `SAGA_PRECALENTADO_CONCURRENCIA` (2 por defecto)
  para no llenar la subida de casa.
- Se identifica con un TOKEN firmado por el servidor, de corta duración (10 min), en la cabecera `X-Saga-Precalentado`: nunca
  en la URL (cambiaría la clave de caché) y sin contraseñas de nadie. Sólo vale para `GET /api/teselas/lote/*`
  (ver `main.saga_clave_de_mision`): ni para el resto de /api ni para teselas sueltas.
- Reanudable: apunta en `data/precalentado.json` cuántos lotes seguidos lleva hechos de la versión actual; si el servidor
  se reinicia a medias sigue por ahí, y si la versión ya está completa no repite nada.
- No corre entre las 17:30 y las 18:35 (Madrid), como «Precalentar mapa».
- El estado (lotes hechos, HIT/MISS de Cloudflare, errores) lo enseña el panel: `GET /api/admin/mapa/precalentado`.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import threading
import time
from pathlib import Path
from typing import Any, Callable

CABECERA = "X-Saga-Precalentado"
VALE_S = 600
_CERROJO = threading.Lock()
_ESTADO: dict[str, Any] = {"estado": "desactivado"}
_HILO: threading.Thread | None = None
_PARAR = threading.Event()


# ---------------------------------------------------------------------------
# El token: exp.firma, firmado con la clave de sesión del servidor
# ---------------------------------------------------------------------------

def _firma(secreto: str, exp: int) -> str:
    return hmac.new(secreto.encode("utf-8"), ("precalentado:%d" % exp).encode("ascii"), hashlib.sha256).hexdigest()[:40]


def emitir_token(secreto: str, ahora: float | None = None, vale_s: int = VALE_S) -> str:
    exp = int((ahora if ahora is not None else time.time()) + vale_s)
    return "%d.%s" % (exp, _firma(secreto, exp))


def token_valido(token: str | None, secreto: str, ahora: float | None = None) -> bool:
    """¿Es un token nuestro y vigente? Caduca a los `VALE_S` s y no se acepta uno que caduque en más de eso."""
    if not token or len(token) > 80 or "." not in token:
        return False
    texto, _, firma = token.partition(".")
    if not texto.isdigit():
        return False
    exp = int(texto)
    ahora = ahora if ahora is not None else time.time()
    if exp < ahora or exp > ahora + VALE_S + 5:
        return False
    return hmac.compare_digest(firma, _firma(secreto, exp))


# ---------------------------------------------------------------------------
# El estado, en disco
# ---------------------------------------------------------------------------

def _ruta_estado(data_dir: str) -> Path:
    return Path(data_dir) / "precalentado.json"


def _leer_estado(data_dir: str) -> dict[str, Any]:
    try:
        datos = json.loads(_ruta_estado(data_dir).read_text(encoding="utf-8"))
        return datos if isinstance(datos, dict) else {}
    except (OSError, ValueError):
        return {}


def _guardar_estado(data_dir: str, estado: dict[str, Any]) -> None:
    ruta = _ruta_estado(data_dir)
    temporal = ruta.with_name(ruta.name + ".tmp")
    try:
        temporal.write_text(json.dumps(estado, ensure_ascii=False), encoding="utf-8")
        os.replace(temporal, ruta)
    except OSError:
        pass  # el estado es un extra: sin disco el precalentado sigue, sólo no se recuerda


def estado_actual(data_dir: str | None = None) -> dict[str, Any]:
    """Lo que enseña el panel: el de esta ejecución o, si aún no ha corrido, el último guardado."""
    with _CERROJO:
        if _ESTADO.get("estado") != "desactivado" or data_dir is None:
            return dict(_ESTADO)
    guardado = _leer_estado(data_dir)
    return guardado or {"estado": "desactivado"}


def en_veda(ahora_madrid) -> bool:
    minutos = ahora_madrid.hour * 60 + ahora_madrid.minute
    return 17 * 60 + 30 <= minutos < 18 * 60 + 35


# ---------------------------------------------------------------------------
# El trabajo
# ---------------------------------------------------------------------------

def _ahora_en_madrid():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    return datetime.now(ZoneInfo("Europe/Madrid"))


def lotes_de_ahora() -> tuple[list[str], dict[str, str]]:
    """(URL de cada lote, versiones) de la ruta y los datos de AHORA."""
    import main
    from backend.app.routers import public
    from backend.app.runtime import mapa3d, plan_lotes
    from backend.app.runtime import mision as _mision

    proyectados = _mision.recortar_tras_mapa_mudo(
        [main.project_stage_for_player(crudo, completed=False) for crudo in main.get_runtime_stages()]
    )
    nodos = [{k: nodo[k] for k in ("lat", "lon", "route_track") if k in nodo} for nodo in proyectados]
    versiones = {
        "mapa3d": mapa3d.version(main.DATA_DIR),
        "relieve": public._version_del_relieve(main.DATA_DIR),
        "teselas": public.version_de_teselas(),
    }
    return plan_lotes.urls_de_lotes(nodos, versiones["mapa3d"], versiones["relieve"], versiones["teselas"]), versiones


def _pedir_con_httpx(url_base: str, ruta: str, token: str) -> tuple[int, dict[str, str], int]:
    import httpx

    total = 0
    with httpx.Client(timeout=httpx.Timeout(60.0, read=180.0), follow_redirects=False, trust_env=False) as cliente:
        with cliente.stream("GET", url_base.rstrip("/") + ruta, headers={CABECERA: token, "User-Agent": "SAGA-Engine/precalentado"}) as r:
            for trozo in r.iter_bytes():
                total += len(trozo)
            cabeceras = {k.lower(): v for k, v in r.headers.items()}
            return r.status_code, cabeceras, total


def ejecutar(
    data_dir: str,
    url_base: str,
    secreto: str,
    lotes: list[str],
    versiones: dict[str, str],
    *,
    concurrencia: int = 2,
    pedir: Callable[[str, str, str], tuple[int, dict[str, str], int]] = _pedir_con_httpx,
    espera_entre_lotes_s: float = 0.2,
    veda: Callable[[], bool] = lambda: en_veda(_ahora_en_madrid()),
    reintentos_s: tuple[float, ...] = (5.0, 15.0, 45.0),
) -> dict[str, Any]:
    """Pide `lotes` de `concurrencia` en `concurrencia`, reanudando donde lo dejó la última vez de esta versión."""
    clave = hashlib.sha1("|".join([lotes[0] if lotes else "", str(len(lotes))]).encode("utf-8")).hexdigest()[:12]
    previo = _leer_estado(data_dir)
    retoma = previo.get("clave") == clave
    if retoma and previo.get("estado") == "completo":
        with _CERROJO:
            _ESTADO.clear()
            _ESTADO.update(previo)
        return dict(_ESTADO)
    desde = int(previo.get("hecho", 0)) if retoma else 0
    estado: dict[str, Any] = {
        "estado": "en_curso", "clave": clave, "versiones": versiones, "total": len(lotes), "hecho": desde,
        "hit": previo.get("hit", 0) if retoma else 0, "miss": previo.get("miss", 0) if retoma else 0,
        "otros": previo.get("otros", 0) if retoma else 0, "incompletos": previo.get("incompletos", 0) if retoma else 0,
        "errores": 0, "bytes": previo.get("bytes", 0) if retoma else 0, "concurrencia": concurrencia,
        "inicio": previo.get("inicio") if retoma else int(time.time()), "fin": None, "ultimo_error": "",
        "retomado": bool(retoma and desde), "actualizado": int(time.time()),
    }
    cerrojo = threading.Lock()
    hechos: set[int] = set(range(desde))
    siguiente = [desde]
    seguidos_con_error = [0]

    def publicar(**cambios: Any) -> None:
        with cerrojo:
            prefijo = 0
            while prefijo in hechos:
                prefijo += 1
            estado.update(cambios)
            estado["hecho"] = prefijo
            estado["actualizado"] = int(time.time())
            copia = dict(estado)
        with _CERROJO:
            _ESTADO.clear()
            _ESTADO.update(copia)
        _guardar_estado(data_dir, copia)

    publicar()

    def trabajador() -> None:
        while not _PARAR.is_set():
            with cerrojo:
                if siguiente[0] >= len(lotes) or seguidos_con_error[0] >= 10:
                    return
                i = siguiente[0]
                siguiente[0] += 1
            while veda() and not _PARAR.is_set():
                publicar(estado="pausado")
                _PARAR.wait(60)
            if _PARAR.is_set():
                return
            ok = False
            for pausa in (0.0, *reintentos_s):
                if pausa:
                    _PARAR.wait(pausa)
                try:
                    codigo, cab, nbytes = pedir(url_base, lotes[i], emitir_token(secreto))
                except Exception as error:  # noqa: BLE001 - red caída, túnel reiniciándose…
                    codigo, cab, nbytes = 0, {}, 0
                    estado["ultimo_error"] = "%s" % type(error).__name__
                if codigo == 200:
                    ok = True
                    cf = (cab.get("cf-cache-status") or "").upper()
                    with cerrojo:
                        hechos.add(i)
                        seguidos_con_error[0] = 0
                        estado["bytes"] += nbytes
                        estado["hit" if cf == "HIT" else "miss" if cf in ("MISS", "EXPIRED", "REVALIDATED", "UPDATING") else "otros"] += 1
                        if cab.get("x-saga-lote") != "completo":
                            estado["incompletos"] += 1
                    break
                with cerrojo:
                    estado["ultimo_error"] = "HTTP %s" % codigo if codigo else estado.get("ultimo_error", "")
            publicar(estado="en_curso")
            if not ok:
                with cerrojo:
                    estado["errores"] += 1
                    seguidos_con_error[0] += 1
            _PARAR.wait(espera_entre_lotes_s)

    hilos = [threading.Thread(target=trabajador, daemon=True, name="precalentado-%d" % n) for n in range(max(1, concurrencia))]
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()
    prefijo_final = estado["hecho"]
    if _PARAR.is_set():
        publicar(estado="parado")
    elif prefijo_final >= len(lotes):
        publicar(estado="completo", fin=int(time.time()))
    else:
        publicar(estado="error", fin=int(time.time()))
    return dict(_ESTADO)


def arrancar(forzar: bool = False) -> bool:
    """Lanza el precalentado en un hilo, si hay dirección pública y no está apagado. `True` si lo lanzó."""
    global _HILO
    import main

    url_base = (os.getenv("SAGA_PRECALENTADO_URL") or "").strip()
    if not url_base.startswith("https://") or (os.getenv("SAGA_PRECALENTADO") or "1").strip() == "0":
        return False
    if _HILO is not None and _HILO.is_alive():
        return False

    def correr() -> None:
        try:
            _PARAR.wait(float(os.getenv("SAGA_PRECALENTADO_ESPERA_S") or 30))  # a que el servidor esté entero
            if _PARAR.is_set():
                return
            lotes, versiones = lotes_de_ahora()
            if not lotes:
                with _CERROJO:
                    _ESTADO.clear()
                    _ESTADO.update({"estado": "sin_ruta"})
                return
            if forzar:
                _ruta_estado(main.DATA_DIR).unlink(missing_ok=True)
            ejecutar(
                main.DATA_DIR, url_base, main.get_session_signing_secret(), lotes, versiones,
                concurrencia=max(1, min(4, int(os.getenv("SAGA_PRECALENTADO_CONCURRENCIA") or 2))),
            )
        except Exception as error:  # noqa: BLE001
            with _CERROJO:
                _ESTADO.clear()
                _ESTADO.update({"estado": "error", "ultimo_error": type(error).__name__})

    _PARAR.clear()
    with _CERROJO:
        _ESTADO.clear()
        _ESTADO.update({"estado": "esperando"})
    _HILO = threading.Thread(target=correr, daemon=True, name="precalentado")
    _HILO.start()
    return True


def parar() -> None:
    _PARAR.set()
