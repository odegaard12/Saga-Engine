# -*- coding: utf-8 -*-
"""6/11/2026: la mancha negra y la pista «CALIENTE» de Mapa mudo («queda fea y no la entiendo», el organizador).

- La mancha eran las sombras de suelo de VARIOS nodos en el mismo punto, sumadas: el filtro que deja uno solo sólo
  miraba a los que estaban bajo el nodo en juego, y el de Mapa mudo tiene su punto en el centro del círculo difuso.
  Ahora de cada grupo a menos de 3 m se pinta uno; y la sombra es más pequeña y suave.
- La pista: tres tramos (frío/templado/caliente) con el actual encendido y una frase, fuera de caja, y sólo mientras
  se busca. El cálculo (mapaMudo.ts) no se toca.
"""
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "frontend" / "src" / "player"


def leer(relativo: str) -> str:
    return (SRC / relativo).read_text(encoding="utf-8-sig")


def test_los_nodos_juntos_se_reparten_y_el_de_mapa_mudo_no_entra():
    # 7/11: ya no se pinta uno de cada grupo (mancha negra de 6/11): se abren en arco sin taparse. El de mapa mudo
    # queda fuera del reparto: ni se mueve ni aparta a nadie (su punto no es el suyo).
    m = leer("components/MapSurfaceGL.tsx")
    assert "const repartibles = base.filter((n) => !n.mudo)" in m and "debajoDelActual" not in m


def test_la_pista_va_en_tres_tramos_y_fuera_de_la_caja():
    p = leer("components/PistaDeCalor.tsx")
    assert "const ORDEN: BandaDeCalor[] = ['frio', 'templado', 'caliente']" in p
    assert "caliente: 'busca por aquí'" in p and "templado: 'Morno'" in p
    hud = leer("components/PlayerHud.tsx")
    assert "{mostrarCalor ? <PistaDeCalor banda={hotCold as BandaDeCalor} locale={locale} /> : null}" in hud
    # La caja de la pista sólo existe si hay pista de verdad (texto o foto): nunca vacía con una pastilla dentro.
    assert "{esMapaMudo && !finished && (pistaTexto || pistaFoto) ? (" in hud
    assert "hotColdEtiqueta" not in hud


def test_la_pista_de_calor_sale_solo_mientras_se_busca():
    hud = leer("components/PlayerHud.tsx")
    bloque = hud.split("const mostrarCalor =", 1)[1][:300]
    assert "!inRange" in bloque and "primaryReason !== 'within_radius'" in bloque
    # El cálculo sigue siendo el de mapaMudo.ts (o el del servidor), sin tocar.
    assert "const hotCold = calorMapaMudo || (typeof configMapaMudo.hot_cold === 'string'" in hud


def test_gallego_de_la_pista():
    i18n = (SRC.parent / "i18n" / "index.ts").read_text(encoding="utf-8")
    assert "hotColdLabel: 'Que preto estou?'" in i18n and "¿Canto de cerca estou?" not in i18n
