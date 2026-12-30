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


def test_barra_lateral_en_una_columna_con_relleno_en_la_activa():
    r5 = leer("styles/admin-r5.css")
    assert ".saga-menu-botones button.active" in r5
    # «Desblo-queables» partido con guion.
    assert "hyphens: none !important;" in r5


def test_en_el_movil_el_apartado_tapa_la_barra_de_nodos_y_las_tablas_se_desplazan():
    r5 = leer("styles/admin-r5.css")
    assert ".saga-admin-shell:has(.saga-floating-panel) .saga-barra-nodos" in r5
    assert "white-space: nowrap !important;" in r5.split(".saga-admin-shell .saga-floating-body :is(td, th)", 2)[2]


def test_el_pie_de_cada_apartado_se_queda_a_la_vista():
    """28/12: «Guardar» va en un pie fijo abajo (`.fl-pie`), con fondo sólido, y ningún apartado limita su propia altura
    (Altas y Ajustes se cortaban a 52vh y el pie quedaba a media pantalla)."""
    pie = leer("styles/admin-filas.css").split("\n.fl-pie {", 1)[1].split("}", 1)[0]
    assert "position: sticky;" in pie and "bottom: 0;" in pie and "background: var(--r7-fondo);" in pie
    assert "52vh" not in leer("adminStylesParte1.ts") + leer("adminStylesParte2.ts")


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


def test_el_mapa_del_constructor_usa_el_del_jugador_y_no_carto():
    m = leer("AdminMissionMap.tsx")
    assert "cartocdn" not in m
    assert "/map-tiles/{z}/{x}/{y}.png" in m
    assert "'CAMIÑO'" not in leer("components/AdminMissionControlShell.tsx")


def test_la_copia_de_respaldo_baja_json_y_gpx():
    s = leer("components/AdminMissionControlShell.tsx")
    bloque = s.split("async function handleExportBackup()", 1)[1][:1800]
    assert "${marcaDeTiempo()}.json" in s.split("async function bajarCopia()", 1)[1][:500]
    assert "await bajarCopia()" in bloque and "saga-ruta-${marcaDeTiempo()}.gpx" in bloque
