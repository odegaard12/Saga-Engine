# -*- coding: utf-8 -*-
"""16/12/2026 (6.12.59 en el iPhone: «la chincheta 3D a veces queda delante de mi jugador y a veces detrás al ampliar o girar»):
la foto NO se mueve de su coordenada con el zoom ni el giro, y siempre hay una y sólo una. Cómo es en 3D, en test_foto_en_3d_29_12.py.
Banco: sim/playwright-bench/harness/mapa-jugador/foto_deriva.py."""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CARTELES = RAIZ / "frontend/src/player/components/mapa/cartelesDeFotos.ts"
MAPA = RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx"


def test_la_foto_no_se_mueve_nunca_de_su_coordenada():
    """16/12 (6.12.64: «al desampliar la foto se desplaza y gira alrededor de mi personaje»): el apartado respecto de tu cuerpo movía la foto con el
    zoom (hasta 17 m medidos en el banco). Ya no hay: la foto se dibuja en su sitio, en alto, y nadie se aparta."""
    t = CARTELES.read_text(encoding="utf-8-sig")
    # 30/12 (el dueño: «parece que somos la base»): con alguien parado justo ahí, el palo sale en el hueco libre de al lado (`plantarPoste`)
    assert "MercatorCoordinate.fromLngLat([suelo.lon, suelo.lat]" in t and "tuCuerpo" not in t and "apartado" not in t
    assert "apartarMiniaturas" not in MAPA.read_text(encoding="utf-8-sig")
    assert "apartadoDelCuerpo" not in (RAIZ / "frontend/src/player/components/mapa/cartelDeFoto.ts").read_text(encoding="utf-8-sig")


def test_miniaturas_2d_aparecen_por_tamano_y_siempre_opacas():
    """16/12: nada de fundido por opacidad con el zoom (salía translúcida): 0 a z16 y a su tamaño en z17."""
    e = (RAIZ / "frontend/src/player/components/mapa/estilo.ts").read_text(encoding="utf-8-sig")
    assert "'icon-opacity': 1," in e and "'icon-opacity': [\n      'interpolate'" not in e.replace("\r\n", "\n")
    c = (RAIZ / "frontend/src/player/components/mapa/capas.ts").read_text(encoding="utf-8-sig")
    # 23/12: con los cuerpos que se recogen, la foto acaba en z16,15 (antes quedaba en un puntito suelto)
    assert "[16.15, 0]," in c and "=> [z, ['*', v, SIN_ESCALON]])" in c


def test_la_cota_de_la_foto_no_se_mide_en_mitad_de_un_gesto():
    assert "(!ctx.enMovimiento && ctx.ahora - p.cota.en > 500)" in CARTELES.read_text(encoding="utf-8-sig")


def test_la_miniatura_es_un_poco_menor_que_tu_retrato():
    c = (RAIZ / "frontend/src/player/components/mapa/capas.ts").read_text(encoding="utf-8-sig")
    assert "RELACION_FOTO_RETRATO = 0.9" in c
    e = (RAIZ / "frontend/src/player/components/mapa/estilo.ts").read_text(encoding="utf-8-sig")
    assert "OPACIDAD_DE_CERCA = ['interpolate', ['linear'], ['zoom'], 18.5, 0, 19.3, 1]" in e and "FUNDIDO_TESELAS_MS = 450" in e
