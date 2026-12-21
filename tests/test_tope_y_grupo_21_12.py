# -*- coding: utf-8 -*-
"""21/12/2026 (iPhone: «se reubican… al desampliar se ponen en otra ubicación del mapa»; el dueño eligió «tope y grupo»): con cuerpos, el
corro que tendría que apartar a alguien más de un cuerpo de lo que se aparta a z19,5 va en un icono de grupo; su icono, fuera de ti y de las
fotos. Banco: sim/playwright-bench/harness/mapa-jugador/norte.py (`esc=siembra7`)."""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
F = (RAIZ / "frontend/src/player/posicion/fuentePosicion.ts").read_text(encoding="utf-8-sig")
M = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")


def test_el_tope_es_lo_de_z19_5_mas_un_cuerpo():
    assert "const sepCerca = this.cabe ? this.separacionM * this.cabe.t : sep" in F
    assert "const lejos = (id: string) => largo(m.get(id)) > largo(m0.get(id)) + sep" in F


def test_el_mapa_agrupa_con_la_separacion_de_este_zoom():
    i = M.index("const noCaben = cuerpo && !lejos ? fuente.corrosQueNoCaben(")
    assert "if (cuerpo && !lejos) ponerSeparacion(fuente" in M[i - 400 : i]


def test_el_icono_del_grupo_sale_de_ti_y_de_las_fotos():
    assert "fuente.separacionGrupoYoM = huella(zoom)" in M
    assert "for (const o of this.obstaculosFijos) {" in F[F.index("private grupoFueraDeTodo(") :]
