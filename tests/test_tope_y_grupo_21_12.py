# -*- coding: utf-8 -*-
"""21/12/2026: posicionamiento en el mapa (iPhone). El sitio de cada uno sale de su posición real y del zoom, nunca de la cámara; tú y los demás pasáis
a cuerpo a la vez. Mide: tests/js/giro_21_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
F = (RAIZ / "frontend/src/player/posicion/fuentePosicion.ts").read_text(encoding="utf-8-sig")
M = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")


def test_con_cuerpos_nadie_va_en_grupo_y_tu_cuerpo_sale_con_los_demas():
    # 21/12 (noche, iPhone): «los jugadores tienen que aparecer en 3D a la misma altura que mi personaje»
    assert "corrosQueNoCaben" not in M and "corrosQueNoCaben" not in F
    assert "conGrupoContigo: () => grupoContigoRef.current !== null," in M
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8-sig")
    assert "(quiere && !(j.esYo && opciones.conGrupoContigo?.()))" in capa


def test_el_icono_del_grupo_sale_de_ti_y_de_las_fotos():
    assert "fuente.separacionGrupoYoM = huella(zoom)" in M
    assert "for (const o of this.obstaculosFijos) {" in F[F.index("private grupoFueraDeTodo(") :]


def test_el_grupo_contigo_va_como_chapita_en_tu_retrato():
    assert "...(el === grupoContigoRef.current ? { oculto: true } : {})," in M
    assert "icono: `otros-mas-${grupoContigoRef.current.jugadores.length}`," in M
    assert "if (contigo && evento.features?.some((f) => (f.properties as { fid?: string })?.fid === 'mas')) {" in M
    assert "/^otros-mas-(\\d+)$/" in M


def test_el_sitio_en_el_suelo_no_depende_de_la_camara():
    # 21/12 (noche, iPhone): «mi jugador se reubica si yo giro»
    i = M.index("function ponerSeparacion(")
    cuerpo = M[i : M.index("const ZOOM_DE_REFERENCIA", i)]
    assert "getBearing" not in cuerpo and cuerpo.count("getPitch") == 1, "la inclinación sólo decide si hay cuerpos"


def test_de_2d_a_3d_sin_grupo_ni_foto_que_se_va():
    # Sueltos en 2D: no se juntan en el grupo mientras cargan los cuerpos; cada retrato se funde con el suyo
    assert "if (espera && esperaDelGrupoRef.current === 0 && lejosJugadoresRef.current === false) return false" in M
    assert "conGrupo: () => lejosJugadoresRef.current !== false," in M
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8-sig")
    assert "if (!todosListos) esperaConGrupo = opciones.conGrupo?.() ?? true" in capa and "if (todosListos && esperaConGrupo) sinFundidoHastaFotograma = fotogramas + 30" in capa
    # La miniatura 2D se queda hasta que entra el cartel 3D y se apaga con lo que a él le falta
    assert "conCarteles(coleccion, conCartelesRef.current && fotos2DFueraRef.current)" in M
    assert "const v = 1 - (cartelesRef.current?.mezcla() ?? 0)" in M


def test_los_cuerpos_se_montan_antes_en_2d():
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8-sig")
    # 29/12 («10-15 segundos y aparecen todos de golpe»): todos, en cualquier vista, a cualquier zoom y también con el ahorro.
    i = capa.index("const cerca = lista.filter((j) => !ocultos.has(j.clave))")
    bloque = capa[i : i + 1500]
    assert ".slice(0, CUERPOS_MONTADOS)" in bloque and "const CUERPOS_MONTADOS = 16" in capa
    assert "e.vistaEn = ctx.ahora" in bloque, "los montados antes no se tiran a los 20 s"
    pedir = capa[capa.index("function pedirSusProgramas("):][:400]
    assert "pedirSusProgramas(e, ctx.renderer)" in bloque and pedir.index("e.holder.visible = true") < pedir.index("compilarEnSegundoPlano(") < pedir.index("e.holder.visible = visible"), "three sólo compila lo visible"


def test_la_miniatura_2d_es_solida():
    assert "...fuente.obstaculosFijos," in M and "const miniaturas2D = () => {" in M


def test_los_retratos_del_grupo_se_registran_antes_de_abrirlo():
    assert "prepararImagenRef.current = (id) => {" in M and "if (!mapa.hasImage(id)) void alFaltarImagen({ id })" in M
    i = M.index("elementosOtrosRef.current = elementos")
    assert "prepararImagenRef.current(idDeRetratoConFoto(" in M[i : i + 1200]


def test_girar_o_inclinar_no_mueve_a_nadie():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend/node_modules/typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests/js/giro_21_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert p.returncode == 0, p.stderr[-2000:]
    d = json.loads(p.stdout)
    assert len(d) == 12 and max(d.values()) < 0.01, d
