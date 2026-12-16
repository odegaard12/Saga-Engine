# -*- coding: utf-8 -*-
"""7/11/2026: prueba de estrés de la corona de retratos (el organizador: «¿es seguro que ya no se solapan?»).

Pantalla simulada (tests/js/corona_estres_7_11.cjs): 2-15 compañeros a 1-15 m, z15-z18, mapa girado e inclinado y
posiciones nuevas en cada paso (movimiento); y dos corros a 15-120 m uno de otro. Antes del arreglo, con dos corros
cercanos una corona caía encima de la otra en 56 de 576 casos; ahora se juntan (o pasan al número) y no se tapa nada.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


def test_ningun_retrato_tapa_a_otro_en_la_prueba_de_estres():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "corona_estres_7_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    d = json.loads(p.stdout)
    assert d["casos"] == 720 and d["solapes"] == 0, d["peores"]
    assert d["casosDos"] == 576 and d["solapesDos"] == 0, d["peoresDos"]
    # Con un nodo en medio del corro y un vecino a 30-90 m, ningún retrato encima de la chincheta de SU nodo (la del
    # vecino se tolera un poco: antes eso que alejarlos).
    assert d["casosNodo"] == 135 and d["tapanNodo"] == 0, d["peoresNodo"]
    # 7/11 (4, el organizador: «no superlejos»): cada retrato, cerca de su sitio real (en retratos de ancho).
    assert d["distancia"]["max"] <= 2.0 and d["distancia"]["media"] <= 1.0, d["distancia"]
    # 7/11 (nodos A): el nodo entero es obstáculo DURO (el suyo y los vecinos): hasta ~2,5 retratos de paso y, con
    # el racimo, su radio. 11/11: con el retrato otra vez redondo (sin punta) vuelve a caber en 3,5 (el 8/11 subió a 3,7).
    assert d["distanciaNodo"]["max"] <= 3.5, d["distanciaNodo"]
    # 11/11 (el organizador: «5-10 sin agrupar»): de 7 a 10 juntos ya no son un icono con número sino un panal; por fuerza
    # quedan algo más lejos de su sitio (el panal de 10 mide ~3 retratos), pero no «superlejos».
    # 15/12: 2,45 con el retrato de cerca menor (la unidad, su ancho, baja de 102 a 77 px a z19,5 y el aire entre dos sigue en 3 px).
    assert d["distanciaGrande"]["max"] <= 2.5 and d["distanciaGrande"]["media"] <= 1.3, d["distanciaGrande"]
    assert d["distanciaNodoGrande"]["max"] <= 3.7, d["distanciaNodoGrande"]
    # 23/11: el racimo ya no mira la pantalla (ni bordes ni HUD): es geográfico, no se mueve con la cámara.


def test_los_corros_que_se_tapan_se_juntan_y_se_vuelven_a_colocar():
    j = (RAIZ / "frontend" / "src" / "player" / "components" / "jugadoresEnMapa.ts").read_text(encoding="utf-8")
    bucle = j.split("for (let vuelta = 0; vuelta < 8; vuelta += 1) {", 1)[1][:1400]
    assert "if (grupoDe[a] === grupoDe[c]) continue" in bucle
    assert "!separados(pts[a], pts[c])" in bucle and "padre[raiz(grupoDe[a])] = raiz(grupoDe[c])" in bucle
    assert "if (!junto) break" in bucle


def test_el_mapa_pasa_los_nodos_a_evitar():
    m = (RAIZ / "frontend" / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    # 24/11: el mapa ya no usa el racimo (evitaba las monedas en 2D); manda la fuente de posición en las dos vistas.
    assert "{ lejos, racimos: false, solape: { zoom: zSolape, sueltos: lejos && !estaLejos(zoom) ? new Set<string>() : sueltos, cuerpo }, propio: miPosicionRef.current ?? null })" in m


def test_la_corona_se_recoloca_al_girar_o_inclinar_el_mapa():
    m = (RAIZ / "frontend" / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    # 23/11: al contrario que antes, girar o inclinar NO rehace el plan: la firma no mira ni giro, ni inclinación, ni centro.
    firma = m.split("const firma = JSON.stringify([", 1)[1].split("])", 1)[0]
    assert "getBearing" not in firma and "getPitch" not in firma and "getCenter" not in firma and "getZoom" not in firma
    assert "bocadillos, tresD, pintarFuente, giroDeLaVista, monedas, versionEstilo])" in m



def test_el_grupo_prueba_sitios_que_no_tapen_ninguna_chincheta():
    j = (RAIZ / "frontend" / "src" / "player" / "components" / "jugadoresEnMapa.ts").read_text(encoding="utf-8")
    assert "export function tamanoDeNodoPx(zoom: number)" in j and "return { alto: 78 * tamano, ancho: 36 * tamano }" in j
    # 7/11 (4): como mucho un paso pequeño (hasta ~1 retrato), corona compacta o arco de 180° al lado libre. 7/11 (nodos A):
    # la moneda de un nodo vecino también se esquiva (duro: pesa 12, más que cualquier paso).
    assert "for (const r of [0.55, 1.1, 1.6, 2.05, 2.5]) {" in j and "const SEP = 0.95" in j
    assert "for (const nodo of nodos) if (tapaNodo(q, nodo)) nota += 12" in j


def test_ya_no_hay_saltar_que_corte_un_deslizamiento_en_curso():
    # 23/11: el plan no alimenta a los deslizadores con su corro: `saltar()` (que cortaba el tramo de quien andaba en cada
    # `moveend`) se borró. Dónde se dibuja cada uno sale de la fuente de posición.
    mov = (RAIZ / "frontend" / "src" / "player" / "avatares" / "movimientoSuave.ts").read_text(encoding="utf-8")
    assert "saltar(fix: Punto, ahora: number)" not in mov
    m = (RAIZ / "frontend" / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert ".saltar(" not in m


def test_la_corona_mira_la_vista_del_mapa_y_se_recoloca_al_moverlo():
    m = (RAIZ / "frontend" / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    # 16/11 (decisión de ingeniería): el plan NO recibe la vista (`vista: undefined`): recolocar la corona según la pantalla movía a la gente al
    # soltar un gesto (medido con gestos reales). Los retratos van anclados a su coordenada; la corona geográfica sigue pasando por
    # planDeJugadores(vista) en las pruebas puras (cortados == 0 arriba).
    # 23/11: y desde entonces ni existe la vista en el plan (`vista`, `cortado`, `enLienzo`): se borraron con el reparto en pantalla.
    assert "vista:" not in m.split("planDeJugadores(otrosAnclados", 1)[1][:600] and "mapa.on('moveend', alGirarLaVista)" in m
    j = (RAIZ / "frontend" / "src" / "player" / "components" / "jugadoresEnMapa.ts").read_text(encoding="utf-8")
    assert "cortado" not in j and "enLienzo" not in j and "aVista" not in j and "kEn" not in j
