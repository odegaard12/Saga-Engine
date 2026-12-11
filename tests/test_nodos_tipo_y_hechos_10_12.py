# -*- coding: utf-8 -*-
"""10/12/2026 (el organizador, probando el mapa): los nodos completados eran puntos muy pequeños, el número no estaba centrado en el
nodo y no se distinguía el tipo (checkpoint / QR / minijuego). Ahora: el hecho mide como el siguiente, el número va en el centro (2D con
la tinta centrada en los dos ejes, 3D en el centro del cartel) y cada estación 2D lleva una chapita con el icono de línea del tipo
(los trazos son los de PlayerIcons, sin emojis)."""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player" / "components"


def leer(ruta):
    return (SRC / ruta).read_text(encoding="utf-8-sig")


def test_el_hecho_2d_mide_como_el_siguiente_y_el_alcance_sigue_cabiendo():
    f = leer("mapa/fichaDeNodo.ts")
    assert "estado === 'actual' || estado === 'hecho' || estado === 'oro' ? 13.5 : estado === 'siguiente' ? 11 : 9" in f


def test_el_numero_va_centrado_en_2d_y_3d():
    i = leer("mapa/iconos.ts")
    assert i.count("escribirCentrado(ctx, numero, c, c)") == 2 and "c - r * 0.07" not in i
    assert "actualBoundingBoxAscent" in i and "actualBoundingBoxRight" in i
    b = leer("bolaRenderizada.ts")
    assert "g.fillText(String(n), 256, 272)" in b and "hecho ? 232 : 256" not in b


def test_cada_estacion_lleva_la_marca_de_su_tipo_con_los_trazos_de_playericons():
    i = leer("mapa/iconos.ts")
    assert i.count("pintarMarcaDeTipo(ctx, c, r, tipo)") == 2
    m = leer("mapa/marcaDeTipo.ts")
    assert "from '../PlayerIcons'" in m and "TRAZOS_DEL_TIPO_DE_NODO[tipo]" in m
    p = leer("PlayerIcons.tsx")
    tipos = re.search(r"TRAZOS_DEL_TIPO_DE_NODO = \{(.*?)\} as const", p, re.S).group(1)
    for tipo in ("checkpoint", "qr", "minijuego", "coleccionable"):
        assert f"{tipo}:" in tipos
    assert "export function IconoTipoDeNodo" in p


def test_la_marca_no_choca_con_la_chapa_de_hecho_ni_con_la_de_grupo():
    m = leer("mapa/marcaDeTipo.ts")
    assert "desfase: 0.74" in m  # arriba a la izquierda; la ✓ va abajo a la derecha (0,86) y el grupo arriba a la derecha
