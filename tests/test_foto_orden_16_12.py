# -*- coding: utf-8 -*-
"""16/12/2026 (6.12.59 en el iPhone: «la chincheta 3D a veces queda delante de mi jugador y a veces detrás al ampliar o girar»):
- la foto NO se mueve de su coordenada con el zoom ni el giro (sin apartado: se apartan los cuerpos);
- la tarjeta 3D es la de la miniatura 2D (mismo tamaño en pantalla, cuadrado de esquinas redondeadas con piquito, sin poste ni marco grueso);
Banco: sim/playwright-bench/harness/mapa-jugador/foto_deriva.py."""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CARTELES = RAIZ / "frontend/src/player/components/mapa/cartelesDeFotos.ts"
MAPA = RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx"


def test_la_foto_no_se_mueve_nunca_de_su_coordenada():
    """16/12 (6.12.64: «al desampliar la foto se desplaza y gira alrededor de mi personaje»): el apartado respecto de tu cuerpo movía la foto con el
    zoom (hasta 17 m medidos en el banco). Ya no hay: la foto se dibuja en su sitio (23/12: y en alto si hay gente en él, `alturaDeCartelM`; nadie se aparta)."""
    t = CARTELES.read_text(encoding="utf-8-sig")
    assert "p.dibujado = [s.lon, s.lat]" in t and "apartado" not in t.replace("apartan", "")
    assert "apartarMiniaturas" not in MAPA.read_text(encoding="utf-8-sig")
    assert "apartadoDelCuerpo" not in (RAIZ / "frontend/src/player/components/mapa/cartelDeFoto.ts").read_text(encoding="utf-8-sig")


def test_la_tarjeta_3d_es_la_miniatura_sin_poste_ni_marco_grueso():
    t = CARTELES.read_text(encoding="utf-8-sig")
    assert "roundRect(0, 0, lado, lado, RADIO_ESQUINA_PX)" in t and "MARCO_PX = 3" in t
    assert "p.poste.visible = p.alto > 1" in t, "23/12: sólo hay poste cuando sube por encima de alguien"
    assert "p.tarjeta.rotation.x = -inclin" in t


def test_miniaturas_2d_aparecen_por_tamano_y_siempre_opacas():
    """16/12: nada de fundido por opacidad con el zoom (salía translúcida): 0 a z16, la primera de cada sitio a su tamaño en z17 y las demás en z18."""
    e = (RAIZ / "frontend/src/player/components/mapa/estilo.ts").read_text(encoding="utf-8-sig")
    assert "'icon-opacity': 1," in e and "'icon-opacity': [\n      'interpolate'" not in e.replace("\r\n", "\n")
    c = (RAIZ / "frontend/src/player/components/mapa/capas.ts").read_text(encoding="utf-8-sig")
    # 23/12: con los cuerpos que se recogen, la foto acaba en z16,15 (antes quedaba en un puntito suelto)
    assert "[16.15, 0]," in c and "['case', ['==', ['get', 'orden'], 0], v, 0]" in c and "ZOOM_FOTOS_REPARTIDAS = 18" in c


def test_el_cartel_3d_es_opaco_y_su_cota_no_se_reubica():
    t = CARTELES.read_text(encoding="utf-8-sig")
    # 21/12: sigue opaca, pero sin escribir profundidad (los cuerpos, siempre encima: test_cartel_bajo_cuerpos_21_12).
    assert "transparent: false, alphaTest: 0.5, depthWrite: false" in t
    assert "(!ctx.enMovimiento && ctx.ahora - p.cota.en > 500)" in t and "p.cotaVista" in t
    assert "RADIO_ANCLA_PX" in t and "matAncla" in t


def test_el_cartel_entra_con_los_cuerpos_y_la_miniatura_es_un_poco_menor_que_tu_retrato():
    t = CARTELES.read_text(encoding="utf-8-sig")
    assert "const e = curvaDeMezcla(vis)" in t and "_s.makeScale(u * e, -u * e, u * e)" in t
    m = MAPA.read_text(encoding="utf-8-sig")
    assert "visibles: () => conCartelesRef.current && cartelesListosRef.current" in m and "avataresRef.current?.cuerposEnsenados()) cartelesListosRef.current = true" in m
    c = (RAIZ / "frontend/src/player/components/mapa/capas.ts").read_text(encoding="utf-8-sig")
    assert "RELACION_FOTO_RETRATO = 0.9" in c
    e = (RAIZ / "frontend/src/player/components/mapa/estilo.ts").read_text(encoding="utf-8-sig")
    assert "OPACIDAD_DE_CERCA = ['interpolate', ['linear'], ['zoom'], 18.5, 0, 19.3, 1]" in e and "FUNDIDO_TESELAS_MS = 450" in e
