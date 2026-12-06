# -*- coding: utf-8 -*-
"""Mide, endpoint a endpoint, lo que cuesta cada petición del jugador (cabeceras + cuerpo, con gzip como el móvil).

  python sim/datos-por-accion/api.py <carpeta de datos del ensayo> [puerto]

El servidor del ensayo (sim/ensayo/servidor.py) debe estar en marcha. Imprime una tabla JSON: endpoint, subida, bajada,
estado, bajada con gzip. Las cabeceras se cuentan como HTTP/1.1 (sin la compresión de cabeceras de HTTP/2).
"""
import base64
import gzip
import http.client
import io
import json
import sys
import time

datos = sys.argv[1]
puerto = int(sys.argv[2]) if len(sys.argv) > 2 else 18790
ens = json.load(open(datos + "/ensayo.json", encoding="utf-8"))
COOKIE = lambda u: f"{ens['cookie']}={ens['tokens'][u]}"  # noqa: E731
FILAS = []


def llamar(nombre, metodo, ruta, usuario="ENS01", cuerpo=None, tipo="application/json", extra=None):
    c = http.client.HTTPConnection("127.0.0.1", puerto, timeout=60)
    if cuerpo is not None and not isinstance(cuerpo, (bytes, bytearray)):
        cuerpo = json.dumps(cuerpo).encode()
    cab = {"Accept-Encoding": "gzip", "Cookie": COOKIE(usuario), "Accept": "application/json",
           "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1",
           "Host": f"127.0.0.1:{puerto}"}
    if cuerpo is not None:
        cab["Content-Type"] = tipo
        cab["Content-Length"] = str(len(cuerpo))
    cab.update(extra or {})
    subida = len(f"{metodo} {ruta} HTTP/1.1") + sum(len(k) + len(v) + 4 for k, v in cab.items()) + 2 + len(cuerpo or b"")
    c.request(metodo, ruta, body=cuerpo, headers=cab)
    r = c.getresponse()
    datos_ = r.read()
    cabs = r.getheaders()
    bajada = 12 + sum(len(k) + len(v) + 4 for k, v in cabs) + 2 + len(datos_)
    sin = len(gzip.decompress(datos_)) if r.getheader("Content-Encoding") == "gzip" else len(datos_)
    FILAS.append({"nombre": nombre, "metodo": metodo, "ruta": ruta.split("?")[0], "estado": r.status, "subida": subida,
                  "bajada": bajada, "cuerpo": len(datos_), "cuerpo_sin_comprimir": sin,
                  "cache": r.getheader("Cache-Control") or "", "etag": bool(r.getheader("ETag"))})
    c.close()
    return r.status, datos_, dict(cabs)


e0 = ens["etapas"][0]
llamar("config (entrada)", "GET", "/api/config?_=1")
llamar("version", "GET", "/api/version?_=1")
llamar("partida ligera", "GET", "/api/game/ENS01?fotos_por_url=1")
llamar("paquete de misión entero", "GET", "/api/game/ENS01?offline_pack=1&fotos_por_url=1")
lat = {"user": "ENS01", "lat": e0["lat"], "lon": e0["lon"], "accuracy": 8, "gps_status": "ok", "equipo": True,
       "equipo_campos": True, "intervalo_s": 30}
for u in ["ENS02", "ENS03", "ENS04", "ENS05", "ENS06", "ENS07", "ENS08"]:
    llamar("(latido de relleno)", "POST", "/api/heartbeat", u, {"user": u, "lat": e0["lat"] + 0.0001, "lon": e0["lon"], "accuracy": 8})
FILAS[:] = [f for f in FILAS if not f["nombre"].startswith("(")]
llamar("latido con tabla de equipo (8 jugadores, 1.ª vez)", "POST", "/api/heartbeat", "ENS01", lat)
llamar("latido con tabla de equipo (8 jugadores)", "POST", "/api/heartbeat", "ENS01", lat)
llamar("latido sin tabla", "POST", "/api/heartbeat", "ENS01", {**lat, "equipo": False})
llamar("clasificación de equipos", "GET", "/api/equipos/clasificacion")
llamar("tiempo (chip)", "GET", "/api/tiempo")
llamar("desbloqueos (tienda)", "GET", "/api/desbloqueos/ENS01")
llamar("estado del personaje", "GET", "/api/personaje/ENS01")
llamar("elegir personaje", "POST", "/api/personaje", "ENS01", {"user": "ENS01", "avatar": {"character": "iria"}})
time.sleep(1.6)
llamar("mensaje o gesto", "POST", "/api/reaccion", "ENS01", {"user": "ENS01", "mensaje": "hola"})
llamar("mensaje seguido (rechazado)", "POST", "/api/reaccion", "ENS01", {"user": "ENS01", "mensaje": "vamos"})
llamar("cambios del panel (sondeo)", "GET", "/api/jugador/cambios?user=ENS01&desde=x", extra={"X": "y"}) if False else None
llamar("lista de fotos de campo", "GET", "/api/field-proofs?user=ENS01")

# foto de campo: una ligera de 1280 px y su miniatura y su vista
try:
    from PIL import Image
    import random

    rnd = random.Random(3)
    im = Image.new("RGB", (1280, 960))
    im.putdata([(rnd.randrange(30, 200), rnd.randrange(60, 220), rnd.randrange(20, 160)) for _ in range(1280 * 960)])
    b = io.BytesIO()
    im.save(b, "JPEG", quality=45)
    ligera = b.getvalue()
    st, cuerpo, _ = llamar("subir foto de campo (ligera, binaria)", "POST",
                           f"/api/field-proofs?user=ENS01&lat={e0['lat']}&lon={e0['lon']}&client_proof_id=medida-1&ligera=1",
                           "ENS01", ligera, "image/jpeg")
    st, lista, _ = llamar("lista de fotos con una", "GET", "/api/field-proofs?user=ENS01")
    try:
        pid = json.loads(gzip.decompress(lista) if lista[:2] == b"\x1f\x8b" else lista)["proofs"][0]["id"]
        llamar("foto: miniatura", "GET", f"/api/field-proofs/{pid}/thumb")
        llamar("foto: la grande (visor)", "GET", f"/api/field-proofs/{pid}/image")
    except Exception as e:  # noqa: BLE001
        FILAS.append({"nombre": "foto (fallo)", "error": str(e)[:100]})
except ImportError:
    pass

llamar("tesela suelta de cerca (z18, doble)", "GET", "/map-tiles/2x/18/128525/98765.png")
llamar("tesela sencilla (z17)", "GET", "/map-tiles/17/64263/49381.png")
llamar("casas del Catastro (zona)", "GET", "/api/edificios")
llamar("red de caminos", "GET", "/api/road-graph")
llamar("avance de nodo (cola de eventos)", "POST", "/api/events/sync", "ENS01",
       {"user": "ENS01", "events": [{"id": "ENS01:medida:1", "type": "node_complete", "payload": {"stage_id": ens["etapas"][0]["id"]},
                                       "ts": int(time.time() * 1000)}]})
llamar("bitácora (lote pequeño)", "POST", "/api/bitacora", "ENS01", {"s": "x", "entradas": [{"i": 1, "t": int(time.time() * 1000), "k": "reto_abierto"}]})
print(json.dumps(FILAS, ensure_ascii=False, indent=1))
