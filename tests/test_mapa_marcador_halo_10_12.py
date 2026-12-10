# -*- coding: utf-8 -*-
"""10/12/2026 (el organizador, probando el mapa): tu foto se separaba de tu posición al cambiar el zoom o la inclinación, y el halo del
nodo no era su radio real (al reducir se abría y tapaba edificios; a zoom máximo salía un disco morado ampliado).

Causas medidas en el banco del mapa (Playwright con GPU):
- el halo tenía un MÍNIMO en píxeles (`radioMinimoDelHaloPx`) y el reparto llevaba tu retrato «dentro del halo inflado»; la moneda
  también lo apartaba (`al-lado`): la separación crecía en metros al alejarte;
- el aro de imagen (CAPA_NODO_ENTRADA) y el latido del DOM eran bitmaps/discos de píxeles, sin metros ni perspectiva;
- la altura de 1 m del retrato lo subía 10,5 px a z20 con 65° de inclinación.
"""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player" / "components"


def leer(ruta):
    return (SRC / ruta).read_text(encoding="utf-8-sig")


def test_tu_retrato_va_siempre_en_tu_posicion():
    m = leer("MapSurfaceGL.tsx")
    assert "const TU_SOBRE_LA_MONEDA: 'al-lado' | 'encima' | 'translucido' = 'translucido'" in m
    # con 'translucido' no se usa lo apartado: tu retrato es tu posición filtrada
    assert "(TU_SOBRE_LA_MONEDA === 'al-lado' ? fuente.retratoPropio(CLAVE_YO, ahora) : null) ?? posYo" in m


def test_la_altura_del_retrato_ya_no_lo_despega_al_inclinar():
    c = leer("mapa/capas.ts")
    assert "export const ALTURA_JUGADORES_M = 0.5" in c


def test_el_halo_es_el_radio_real_sin_minimo():
    j = leer("jugadoresEnMapa.ts")
    cuerpo = j.split("export function radioMinimoDelHaloPx(zoom: number): number {")[1].split("\n}")[0]
    assert "return 0" in cuerpo and "alturaEnPantallaPx" not in cuerpo


def test_el_halo_3d_es_el_poligono_en_metros_y_no_hay_aro_de_pixeles():
    m = leer("MapSurfaceGL.tsx")
    assert "(plano ? repartibles : repartibles.filter((n) => n.actual))" in m
    assert "vivo.setLayoutProperty(CAPA_NODO_ENTRADA, 'visibility', 'none')" in m
    assert "if (vivo) pulsoNodoRef.current?.poner(vivo, null)" in m
