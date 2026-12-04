# -*- coding: utf-8 -*-
"""7/11/2026: el panel de admin con la claridad de la propuesta B y el color de ahora, y los fallos de la revisión.

Un test por arreglo. El color no se toca: sólo variables --r5-* (otro trabajo prepara los temas).
"""
from pathlib import Path

ADMIN = Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin"


def leer(relativo: str) -> str:
    return (ADMIN / relativo).read_text(encoding="utf-8-sig")


def sin_comentarios(texto: str) -> str:
    return chr(10).join(l for l in texto.splitlines() if not l.strip().startswith("//"))


def bloque_7_11() -> str:
    css = leer("styles/admin-r5.css")
    return css.split("/* 7/11 (el organizador): la claridad de la propuesta B con el color de ahora.", 1)[1]


def test_el_bloque_nuevo_no_mete_colores_a_mano():
    import re
    b = bloque_7_11()
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(", b), "sólo variables --r5-*"


def test_barra_lateral_en_una_columna_con_relleno_en_la_activa():
    b = bloque_7_11()
    assert "flex-direction: column !important;" in b
    # 30/11 (pulido): la entrada activa se distingue por RELLENO, ya no por una raya de color.
    assert "border-left-color" not in b
    assert ".saga-menu-botones button.active" in b
    # «Desblo-queables» partido con guion.
    assert "hyphens: none !important;" in b and "white-space: nowrap !important;" in b


def test_panel_a_toda_la_altura_y_sin_barra_de_nodos():
    b = bloque_7_11()
    assert ".saga-admin-shell:has(.saga-floating-panel) .saga-barra-nodos" in b
    assert "bottom: calc(16px + var(--r5-seguro-abajo)) !important;" in b


def test_tablas_mas_apretadas_y_en_el_movil_se_desplazan_de_lado():
    b = bloque_7_11()
    assert ".saga-floating-body :is(td, th) {\n    padding: 6px 10px !important;" in b
    movil = b.split("@media (max-width: 860px)", 1)[1]
    assert "overflow-x: auto !important;" in movil and "white-space: nowrap !important;" in movil


def test_la_barra_de_la_ruta_no_corta_desnivel_en_el_movil():
    movil = bloque_7_11().split("@media (max-width: 860px)", 1)[1]
    assert "flex-wrap: wrap !important;" in movil and ".saga-hud-sep" in movil


def test_la_barra_de_guardar_es_un_pie_solido_y_la_insignia_no_pisa_el_boton():
    b = bloque_7_11()
    assert ".admin-panel-sticky-actions" in b and "background: var(--r5-fondo) !important;" in b
    assert "body:has(.saga-admin-shell .saga-floating-panel) .saga-build-info.saga-build-info--floating" in b


def test_novedades_con_la_version_real():
    n = leer("components/ReleaseNotesModal.tsx")
    assert "VERSIÓN ACTUAL" not in sin_comentarios(n)
    assert "fetchBuildInfo()" in n and "data-saga-version-publicada" in n


def test_jugador_sin_conexion_nunca_y_la_fila_no_se_descoloca():
    # 15/11: la fila nueva (chips) no se pinta desde `textoTiempo`: sin conexión nunca (last_seen 0) no da «hace 20763 d».
    ev = leer("lib/estadoEnVivo.ts")
    assert "visto <= 0" in ev and "return null" in ev
    ej = leer("lib/estadoDeJugador.ts")
    assert "antiguedadS === null ? 'Sin conexión'" in ej
    # 23/11: la fila vieja (`r7-jugador-principal`) ya no la pone ningún componente y su CSS se quitó con ella.
    assert "r7-jugador-principal" not in leer("styles/admin-r7-paneles.css")


def test_un_grupo_de_una_sola_entrada_va_directo():
    s = leer("components/AdminMissionControlShell.tsx")
    assert "grupo.entradas.length === 1\n                ? pulsarEntrada(grupo.entradas[0])" in s


def test_titulo_por_defecto_en_castellano():
    a = leer("AdminApp.tsx")
    # 14/11: el valor por defecto sale de shared/textos_por_defecto.json (el mismo que el servidor), no de un literal.
    assert "admin_title: missionDraft.admin_title || TEXTOS_POR_DEFECTO.admin_title" in a
    assert "Mission editor" not in sin_comentarios(a) and "Map-first control panel" not in a


def test_chinchetas_en_singular_o_plural():
    o = leer("components/ObjectsPanel.tsx")
    assert "chincheta(s)" not in o
    assert "missingInputs.length === 1 ? 'chincheta' : 'chinchetas'" in o


def test_el_mapa_del_constructor_usa_el_del_jugador_y_no_carto():
    m = leer("AdminMissionMap.tsx")
    assert "cartocdn" not in m
    assert "/map-tiles/{z}/{x}/{y}.png" in m
    assert "'CAMIÑO'" not in leer("components/AdminMissionControlShell.tsx")


def test_la_copia_de_respaldo_baja_json_y_gpx():
    s = leer("components/AdminMissionControlShell.tsx")
    bloque = s.split("async function handleExportBackup()", 1)[1][:1800]
    assert "saga-copia-${marcaDeTiempo()}.json" in bloque and "saga-ruta-${marcaDeTiempo()}.gpx" in bloque
