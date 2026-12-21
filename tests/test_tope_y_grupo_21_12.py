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


def test_el_grupo_contigo_va_como_chapita_en_tu_retrato():
    assert "...(el === grupoContigoRef.current ? { oculto: true } : {})," in M
    assert "icono: `otros-mas-${grupoContigoRef.current.jugadores.length}`," in M
    assert "if (contigo && evento.features?.some((f) => (f.properties as { fid?: string })?.fid === 'mas')) {" in M
    assert "/^otros-mas-(\\d+)$/" in M


def test_la_franja_de_la_foto_hacia_la_camara_es_solida_y_se_sale_de_lado():
    assert "fuente.obstaculosFijos = cuerpos ? [...peanas(Math.max(ZOOM_MINIMO_CUERPOS, zoom)), ...conFranja(" in M
    assert "if (q.eje) {" in F


def test_de_2d_a_3d_sin_grupo_ni_foto_que_se_va():
    # Sueltos en 2D: no se juntan en el grupo mientras cargan los cuerpos; cada retrato se funde con el suyo
    assert "if (espera && esperaDelGrupoRef.current === 0 && lejosJugadoresRef.current === false) return false" in M
    assert "conGrupo: () => lejosJugadoresRef.current !== false," in M
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8-sig")
    assert "if (!todosListos) esperaConGrupo = opciones.conGrupo?.() ?? true" in capa and "if (todosListos && esperaConGrupo) sinFundidoHastaFotograma = fotogramas + 30" in capa
    # La miniatura 2D se queda hasta que entra el cartel 3D (con tu cuerpo)
    assert "conCarteles(coleccion, conCartelesRef.current && fotos2DFueraRef.current)" in M
    assert "const v = 1 - (avataresRef.current?.mezcla(CLAVE_YO) ?? 1)" in M


def test_los_cuerpos_se_montan_antes_en_2d():
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8-sig")
    assert "if (!permitido && !enAhorro && !construido && ctx.zoom >= ZOOM_MINIMO_CUERPOS - 2) {" in capa
    i = capa.index("ctx.zoom >= ZOOM_MINIMO_CUERPOS - 2) {")
    bloque = capa[i : i + 1500]
    assert "e.vistaEn = ctx.ahora" in bloque, "los montados antes no se tiran a los 20 s"
    assert "e.holder.visible = true" in bloque and "e.holder.visible = false" in bloque, "three sólo compila lo visible"


def test_la_miniatura_2d_es_solida():
    assert "...fuente.obstaculosFijos," in M and "const miniaturas2D = () => {" in M


def test_los_retratos_del_grupo_se_registran_antes_de_abrirlo():
    assert "prepararImagenRef.current = (id) => {" in M and "if (!mapa.hasImage(id)) void alFaltarImagen({ id })" in M
    i = M.index("elementosOtrosRef.current = elementos")
    assert "prepararImagenRef.current(idDeRetratoConFoto(" in M[i : i + 1200]
