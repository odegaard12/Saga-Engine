"""14/12: en 2D y de cerca el mapa se veía MORADO.

La tesela de cerca que no se pide (fuera del plan, o rebajada por el service worker con la red lenta) salía como un PNG de
1×1 «transparente» que en realidad era azul al 50 % (0, 0, 255, 127). MapLibre lo estira sobre la tesela entera y, como la
capa de cerca sólo va con el mapa plano y desde z18,5, la foto se teñía sólo en 2D y sólo hasta desampliar por debajo.
"""
import base64
import re
import struct
import zlib
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]


def _pixeles_rgba(b64: str) -> list[tuple[int, int, int, int]]:
    png = base64.b64decode(b64)
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    ancho, alto, bits, tipo = struct.unpack(">IIBB", png[16:26])
    assert (ancho, alto, bits, tipo) == (1, 1, 8, 6), "un píxel RGBA de 8 bits"
    datos, i = b"", 8
    while i < len(png):
        (largo,) = struct.unpack(">I", png[i : i + 4])
        if png[i + 4 : i + 8] == b"IDAT":
            datos += png[i + 8 : i + 8 + largo]
        i += 12 + largo
    crudo = zlib.decompress(datos)
    assert crudo[0] in (0, 1), "filtro None o Sub: con un píxel, el valor es el mismo"
    return [tuple(crudo[1:5])]


def _base64_de(ruta: str, patron: str) -> str:
    m = re.search(patron, (RAIZ / ruta).read_text(encoding="utf-8"))
    assert m, f"no encuentro el PNG vacío en {ruta}"
    return m.group(1)


def test_la_tesela_de_cerca_que_no_se_pide_es_transparente_de_verdad():
    b64 = _base64_de(
        "frontend/src/player/components/mapa/teselasDeCerca.ts", r"PNG_TRANSPARENTE\s*=\s*'([A-Za-z0-9+/=]+)'"
    )
    assert all(a == 0 for *_, a in _pixeles_rgba(b64)), "un alfa > 0 tiñe toda la foto de cerca"


def test_el_pixel_vacio_del_service_worker_es_transparente_de_verdad():
    b64 = _base64_de("frontend/public/sw.js", r"PIXEL_VACIO\s*=\s*'([A-Za-z0-9+/=]+)'")
    assert all(a == 0 for *_, a in _pixeles_rgba(b64)), "un alfa > 0 tiñe toda la foto de cerca"


def test_la_vacia_de_un_service_worker_viejo_no_tine_la_foto():
    # 6.12.57 seguía morado en el iPhone: con el worker viejo al mando, la vacía (azul) le llegaba igual al mapa.
    import json
    import subprocess

    p = subprocess.run(["node", str(RAIZ / "tests/js/cerca_vacia_14_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    r = json.loads(p.stdout.strip().splitlines()[-1])
    assert r == {"enPlan": True, "vaciaEsLaTransparente": True, "deVerdadPasa": True}, r


def test_el_azul_al_50_no_vuelve():
    # El «1×1 transparente» que circula por ahí: azul al 50 %. Fuera del código del mapa.
    for ruta in ("frontend/src/player/components/mapa/teselasDeCerca.ts", "frontend/public/sw.js"):
        assert "mNkYPhfDwAChwGA" not in (RAIZ / ruta).read_text(encoding="utf-8"), ruta
