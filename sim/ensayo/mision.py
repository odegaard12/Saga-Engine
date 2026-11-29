# -*- coding: utf-8 -*-
"""La ruta inventada del ensayo general: un nodo de cada clase que sale en la ruta, con coordenadas de mentira.

Determinista con la semilla: la misma semilla da los mismos nodos en los mismos sitios. Las coordenadas son de
un descampado inventado (no es la ruta de verdad ni ningún sitio donde viva nadie). Cada nodo lleva su código de
respaldo (`answer`, «RESPALDO_n») y los de pegatina su `qr_payload` («ENSAYO_QR_n»).
"""
import json
import math
import random
from pathlib import Path

REGISTRO = Path(__file__).resolve().parents[2] / "shared" / "game_registry.json"
ORIGEN = (40.5012, -3.4987)  # inventado

# (id del juego, lo que da / pide). Orden de la ruta: los coleccionables antes de la puerta que piden.
ORDEN = [
    "simple_checkpoint",
    "qr_collectible",
    "cuenta_senales",
    "trampa_palabras",
    "qr_key_gate",
    "mapa_mudo",
    "logic_circuit",
    "sequence_code",
    "clue_card",
    "place_mosaic",
    "tilt_maze",
    "spark_radar",
    "shake_charge",
    "rumbo_doble",
    "bonus_cache",
    "interrogatorio",
    "mastermind",
    "balanza",
    "simple_checkpoint",
]


def _juegos():
    datos = json.loads(REGISTRO.read_text(encoding="utf-8"))
    return {j["id"]: j for j in datos["games"] if not j.get("retired_for")}


def _desplazar(lat, lon, metros, rumbo_deg):
    d_lat = metros * math.cos(math.radians(rumbo_deg)) / 111_320
    d_lon = metros * math.sin(math.radians(rumbo_deg)) / (111_320 * math.cos(math.radians(lat)))
    return lat + d_lat, lon + d_lon


def ruta(semilla=1, nodos=None):
    """Lista de nodos (stages) lista para `main.save_stages`."""
    rnd = random.Random(f"ruta-{semilla}")
    juegos = _juegos()
    orden = ORDEN[: nodos or len(ORDEN)]
    lat, lon = ORIGEN
    rumbo = rnd.uniform(0, 360)
    etapas = []
    for i, game_id in enumerate(orden):
        juego = juegos[game_id]
        if i:
            rumbo = (rumbo + rnd.uniform(-50, 50)) % 360
            lat, lon = _desplazar(lat, lon, rnd.uniform(70, 110), rumbo)
        config = json.loads(json.dumps(juego.get("default_config") or {"game_id": game_id}))
        etapa = {
            "id": 9001 + i,
            "title": f"Ensayo {i + 1} · {juego.get('title', game_id)}",
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "radius": 25,
            "answer": f"RESPALDO_{i + 1}",
            "minigame": {"type": juego["family"], "config": config},
            "config": {},
        }
        # Las pegatinas, como las deja el editor: clase física (QR_KIND del registro), código impreso y objeto.
        clase_qr = juego.get("qr_kind")
        if juego.get("node_kind") == "qr" or clase_qr:
            etapa["qr_payload"] = f"ENSAYO_QR_{i + 1}"
            etapa["physical_node_kind"] = clase_qr or "collectible"
        if game_id == "qr_collectible":
            # Como lo deja el editor: el objeto físico de la pegatina y el mismo id de premio.
            etapa.update(physical_item_id="llave_ensayo", physical_item_label="Llave del ensayo",
                         reward_item_id="llave_ensayo", reward_item_label="Llave del ensayo", reward_item_quantity=1)
        if game_id == "qr_key_gate":
            etapa.update(required_item_id="llave_ensayo", required_item_label="Llave del ensayo", required_item_quantity=1,
                         consume_required_item=True)
        if game_id in ("clue_card", "bonus_cache"):
            etapa.update(physical_item_id=f"pieza_{game_id}", physical_item_label=f"Pieza {game_id}",
                         reward_item_id=f"pieza_{game_id}", reward_item_label=f"Pieza {game_id}", reward_item_quantity=1)
        if game_id == "mapa_mudo":
            config.update(clue_text="Junto al poste inventado")  # el punto a buscar es el propio nodo
        etapas.append(etapa)
    return etapas


# 27/11: la ruta «típica» (como la de verdad): 10 nodos de radio 50 m, entrada por GPS o libre, juegos, coleccionables
# y pegatinas QR, a 80-160 m unos de otros (unos 1,2 km en total, ~20 min andando).
TIPICA = [
    ("simple_checkpoint", "gps"), ("qr_collectible", "gps"), ("cuenta_senales", "gps"), ("trampa_palabras", "free"),
    ("qr_key_gate", "gps"), ("mapa_mudo", "gps"), ("logic_circuit", "free"), ("clue_card", "gps"),
    ("place_mosaic", "gps"), ("simple_checkpoint", "gps"),
]


def ruta_tipica(semilla=1):
    """La ruta de 10 nodos de `TIPICA`: mismos juegos y objetos que `ruta`, radio 50 m y tramos de ruta real."""
    global ORDEN
    previo = ORDEN
    try:
        ORDEN = [g for g, _ in TIPICA]
        etapas = ruta(semilla)
    finally:
        ORDEN = previo
    rnd = random.Random(f"tipica-{semilla}")
    lat, lon = ORIGEN
    rumbo = rnd.uniform(0, 360)
    for i, (e, (_, entrada)) in enumerate(zip(etapas, TIPICA)):
        if i:
            rumbo = (rumbo + rnd.uniform(-60, 60)) % 360
            lat, lon = _desplazar(lat, lon, rnd.uniform(80, 160), rumbo)
        e.update(lat=round(lat, 6), lon=round(lon, 6), radius=50, entry_mode=entrada)
    return etapas


def coords(e):
    """(lat, lon, radio) de un nodo, en formato viejo (lat/lon/radius) o nuevo (location)."""
    ub = e.get("location") if isinstance(e.get("location"), dict) else {}
    lat, lon = e.get("lat", ub.get("lat")), e.get("lon", ub.get("lon"))
    radio = e.get("radius", ub.get("radius_m"))
    return float(lat or 0), float(lon or 0), float(radio or 0)


def desde_exportacion(ruta_fichero):
    """La misión y la plantilla de «Exportar partida» (el ZIP, o su `config_mision.json`), SIN nombres.

    Devuelve (etapas, modos): los nodos tal cual (con sus coordenadas: sólo viven en la carpeta temporal del ensayo,
    que se borra al acabar) y el modo de juego de cada jugador por orden. Los nombres no se leen: el ensayo los llama
    J01, J02… Una exportación anonimizada no vale (redondea las coordenadas a ~1 km y la ruta se amontona).
    """
    import zipfile

    ruta_fichero = Path(ruta_fichero)
    if ruta_fichero.suffix.lower() == ".zip":
        with zipfile.ZipFile(ruta_fichero) as z:
            datos = json.loads(z.read("config_mision.json").decode("utf-8"))
    else:
        datos = json.loads(ruta_fichero.read_text(encoding="utf-8"))
    etapas = [e for e in datos.get("nodos") or [] if isinstance(e, dict)]
    jugadores = (datos.get("config") or {}).get("jugadores") or []
    if not etapas or not jugadores:
        raise SystemExit("la exportación no trae nodos o jugadores (config_mision.json)")
    if len({(round(coords(e)[0], 4), round(coords(e)[1], 4)) for e in etapas}) < max(2, len(etapas) // 2):
        raise SystemExit("exportación anonimizada (coordenadas redondeadas): expórtala con anonimizar=0")
    return etapas, [str(j.get("modo") or "solo") for j in jugadores]


def nombres(n):
    return [f"ENS{i:02d}" for i in range(1, n + 1)]


if __name__ == "__main__":
    r = ruta(1)
    assert r == ruta(1) and r != ruta(2), "la semilla manda"
    assert len({e["id"] for e in r}) == len(r)
    assert all(e["answer"] for e in r)
    t = ruta_tipica(1)
    assert len(t) == 10 and all(e["radius"] == 50 for e in t) and {e["entry_mode"] for e in t} == {"gps", "free"}
    print(json.dumps([(e["title"], e["lat"], e["lon"]) for e in r], ensure_ascii=False, indent=1))
