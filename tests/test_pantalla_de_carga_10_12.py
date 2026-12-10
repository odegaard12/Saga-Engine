# -*- coding: utf-8 -*-
"""10/12: feedback del dueño en su iPhone sobre la pantalla de carga (secuencia rara: la barra saltaba de 0 al 97 sin haber
bajado nada, el mensaje cambiaba tres veces y «Todo descargado · 451 MB» salía con «Preparando el mapa…»), la «×» de la hoja
de Herramientas escondida y la foto ligera con poca calidad. Módulos TS tal cual (tests/js/pantalla_de_carga_10_12.cjs)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


def leer(relativo: str) -> str:
    return (SRC / relativo).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "pantalla_de_carga_10_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


# ------------------------------------------------------------------ 1. la barra


def test_sin_nada_que_bajar_la_barra_empieza_en_0_y_solo_sube(r):
    assert r["alDiaEntrada"] == 0, "antes: 97 de golpe sin haber bajado nada"
    assert r["serie"] == sorted(r["serie"]) and r["serie"][0] == 0
    assert r["serie"][-2] == 99 and r["serie"][-1] == 100, "el 99 lo da el tiempo del mapa; el 100, el mapa pintado"
    assert r["alDiaPintado"] == 100


def test_con_descarga_real_todo_sigue_como_antes(r):
    assert r["bajadoEntrada"] == 97, "se bajó algo: el tramo bajado llega a 97 y el resto es el mapa"
    assert 0 < r["mitadEntrada"] < 97
    assert r["sinDescarga"] == {"alDia": True, "bajado": False, "mitad": False, "inicial": False}
    assert r["todoListoAlDia"] is True
    assert r["comprobando"] is None, "comprobando: barra sin cifra, no un 0 mentiroso"


def test_al_cerrar_con_el_mapa_pintado_la_barra_termina_deprisa(r):
    s = r["suave"]
    assert s["lento"] == pytest.approx(52) and s["alCerrar"] == 100 and s["nuncaPasa"] == 100


def test_veil_y_bienvenida_arrancan_de_la_misma_cifra_sin_saltos():
    app = leer("player/PlayerApp.tsx")
    # Sin carga a la vista el velo parte de «todo al día» (0 %), no de «todo bajado» (97 %).
    assert "ultimaCargaRef.current\n                          ? darPorTerminada(ultimaCargaRef.current)\n                          : cargaAlDia()" in app.replace("\r\n", "\n")
    # La bienvenida sólo muestra el 97 si se bajó algo; si no, la barra del velo le va dando la cifra.
    assert "if (state.status === 'loading' && state.carga && !sinDescarga(state.carga)) huboDescargaRef.current = true" in app
    carga = leer("player/components/PantallaDeCarga.tsx")
    assert "if (continuar && pct !== null) publicarBienvenida({ pct })" in carga
    # El velo arranca donde la barra estaba de verdad (la cifra vista, no la real).
    assert "ultimoPctMostrado = pct ?? real" in carga


def test_un_solo_mensaje_por_fase_y_el_resumen_solo_al_terminar():
    carga = leer("player/components/PantallaDeCarga.tsx").replace("\r\n", "\n")
    assert "const preparando =\n    mapaEnCurso ||\n    (modo === 'entrada' && !continuar && listo && !fallo) ||" in carga
    assert "preparando ? tx.faseMapa : tx.que[faseDeCarga(partes, pct)]" in carga
    assert "<Relevo texto={resumen && listo && !preparando ? resumen.texto : fase} />" in carga
    # Preparando el mapa la línea de debajo no repite «Todo descargado · N MB».
    assert ": mapaEnCurso && resumen" not in carga and "[resumen.texto, resumen.cuentaAtras]" not in carga


def test_el_tiempo_no_se_va_y_vuelve_al_pasar_al_velo():
    app = leer("player/PlayerApp.tsx").replace("\r\n", "\n")
    velo = app.split("preparandoMapa={", 1)[1].split("</PantallaDeCarga>", 1)[0]
    assert "ENTRADA_EN_SU_SITIO" not in velo


# ------------------------------------------------------------------ 4. herramientas


def test_la_x_de_la_hoja_de_herramientas_no_se_esconde_y_la_barra_no_cambia_de_texto():
    hud = leer("player/components/PlayerHud.tsx").replace("\r\n", "\n")
    # El barrido respeta TODAS las hojas (con la primera, la de Mochila, escondía la «×» de Herramientas).
    assert "const hojas = Array.from(document.querySelectorAll('.saga-hoja'))" in hud
    assert "if (hojas.some((hoja) => hoja.contains(button))) return" in hud
    assert "document.querySelector('.saga-hoja')" not in hud
    # «Pechar ferramentas» ya no sustituye al texto del botón de la barra al abrir la hoja.
    dock = hud.split('className="saga-hud-dock"', 1)[1].split("</section>", 1)[0]
    assert "t('player.tools.close', locale)" not in dock and "t('player.backpack.close', locale)" not in dock
    assert "{t('player.tools.button', locale)}" in dock
    assert "aria-label={t('player.tools.close', locale)}" in hud  # la «×» de la propia hoja sigue diciendo «Cerrar herramientas»


# ------------------------------------------------------------------ 3. foto


def test_la_foto_ligera_sube_con_mas_calidad_y_baja_por_mitades():
    cal = leer("player/utils/calidadDeFoto.ts")
    assert "export const CALIDAD_LIGERA = 0.76" in cal and "export const LADO_LIGERA_PX = 1280" in cal
    # La original no se toca: resolución del sensor al 0,92.
    assert "export const CALIDAD_FOTO = 0.92" in cal and "export const LADO_FOTO_PX = 4608" in cal
    foto = leer("player/offline/fotoEnDosPasos.ts")
    assert "reducirPorMitades(imagen, ancho, alto, dim)" in foto
    assert "while (w / 2 >= destino.ancho && h / 2 >= destino.alto)" in foto
    # Los lienzos intermedios se sueltan (Safari no libera la memoria hasta que se encogen).
    assert "lienzoIntermedio.width = 0" in foto
