# -*- coding: utf-8 -*-
"""6/11: tres temas completos (Pizarra, Día, Solpor) sobre un solo juego de tokens --s-*.

- Pizarra es «ria» (el id no cambia) y es el tema por defecto: quien no toque nada ve lo de siempre.
- Día y Solpor declaran todos los tokens y, de ellos, los alias de siempre (--theme-*, --saga-pizarra-*, --r5/--r7).
- El mapa lee sus colores de los tokens al montarse y sólo vuelve a pintar si cambia el tema (nada en bucle).
"""
import re
from pathlib import Path
from fuente_del_mapa import fuente_del_mapa  # noqa: E402

RAIZ = Path(__file__).resolve().parents[1]
CSS = (RAIZ / "frontend/src/mobile-themes.css").read_text(encoding="utf-8")
MAPA = fuente_del_mapa()
TEMA_TS = (RAIZ / "frontend/src/shared/tema.ts").read_text(encoding="utf-8")
MAIN = (RAIZ / "main.py").read_text(encoding="utf-8")


def _bloque(selector):
    i = CSS.index(selector)
    return CSS[i : CSS.index("}", i)]


def _tokens(bloque):
    return dict(re.findall(r"(--s-[a-z0-9-]+):\s*([^;]+);", bloque))


def test_pizarra_es_ria_y_va_por_defecto():
    assert "{ id: 'ria', etiqueta: 'Pizarra" in TEMA_TS
    assert "export const TEMA_POR_DEFECTO: IdDeTema = 'ria'" in TEMA_TS
    assert 'theme = str(value or "ria")' in MAIN and '"player_theme": "ria"' in MAIN
    assert "var(--s-" not in _bloque("html.theme-ria,\nbody.theme-ria {"), "los alias de Pizarra no cambian"


def test_dia_y_solpor_declaran_todos_los_tokens_y_los_alias():
    raiz = _tokens(_bloque(":root {\n  --s-fondo:"))
    for tema in ("dia", "solpor"):
        b = _bloque(f"body.theme-{tema} {{")
        tokens = _tokens(b)
        assert set(raiz) <= set(tokens), f"a {tema} le faltan {sorted(set(raiz) - set(tokens))}"
        for alias in ("--theme-card: var(--s-superficie)", "--saga-pizarra: var(--s-superficie)", "--r5-fondo: var(--s-superficie)"):
            assert alias in b, f"{tema}: falta {alias}"


def test_el_mapa_de_pizarra_es_el_de_siempre():
    raiz = _tokens(_bloque(":root {\n  --s-fondo:"))
    for token, color in re.findall(r"\['(--s-[a-z-]+)', '(#[0-9a-f]{6})'\]", MAPA):
        assert raiz[token].strip() == color, f"{token}: Pizarra {raiz[token]} y el respaldo del mapa {color}"


def test_el_mapa_lee_los_tokens_al_montar_y_al_cambiar_el_tema():
    assert "refrescarColoresDelMapa()\n" in MAPA.split("new maplibregl.Map({")[0], "antes de crear el mapa"
    assert "attributeFilter: ['class']" in MAPA and "if (!refrescarColoresDelMapa() || !mapa) return" in MAPA
    assert "'line-color': colorDeLaRuta()" in MAPA and "'#16a34a', // no-tema" not in MAPA


def test_en_dia_los_botones_redondos_del_mapa_no_quedan_blanco_sobre_blanco():
    assert re.search(r"body\.theme-dia(?:\.theme-dia)* \[data-saga-map-control\] button[^{]*\{\s*color: var\(--s-texto\)", CSS)


def test_tanda3_el_panel_ya_no_sigue_el_tema_del_jugador():
    """30/11 (pulido): el admin tiene un solo tema (Pizarra). Sin `data-tema-admin`, sin reglas de Día ni Solpor para el
    panel y sin bajar `mobile-themes.css` en su entrada: sus colores son `var(--a-…, color de hoy)` y en Pizarra sale el
    de siempre."""
    app = (RAIZ / "frontend/src/admin/AdminApp.tsx").read_text(encoding="utf-8")
    assert "temaAdmin" not in app and "data-tema-admin" not in CSS
    entrada = (RAIZ / "frontend/src/admin/entrada.tsx").read_text(encoding="utf-8")
    assert "mobile-themes.css" not in entrada and "styles/admin-base.css" in entrada
    base = (RAIZ / "frontend/src/admin/styles/admin-base.css").read_text(encoding="utf-8")
    assert len(base.encode("utf-8")) < 12 * 1024, "admin-base.css debe seguir siendo pequeño"
    assert "html.theme-ria" in base and "--s-ok:" in base and "theme-dia" not in base and "theme-solpor" not in base
    raiz = CSS[: CSS.index("html.theme-dia,")]
    assert "--a-" not in re.sub(r"/\*.*?\*/", "", raiz, flags=re.DOTALL), "los --a-* no pueden existir en Pizarra"
    shell = (RAIZ / "frontend/src/admin/styles/admin-modern-shell.css").read_text(encoding="utf-8")
    assert shell.count("var(--a-") > 80  # 28/12: la hoja perdió los estilos que ya no usaba nadie
    assert not re.search(r"var\(--a-[a-z0-9-]+\)", shell), "siempre con el color de hoy de respaldo"


def test_tanda3_el_jugador_elige_tema_en_herramientas_y_dia_se_lee():
    hud = (RAIZ / "frontend/src/player/components/PlayerHud.tsx").read_text(encoding="utf-8")
    assert "data-saga-tema-jugador" in hud and "elegirTemaDelJugador(id)" in hud
    assert "ponerClase(temaDelJugador() || tema)" in TEMA_TS
    # 10/12: la barra de respaldo ya no es ámbar (rgba del aviso): lleva la raya y el fondo de la pizarra, que se leen en los tres temas.
    hoja = (RAIZ / "frontend/src/player/components/minijuegos-hoja.css").read_text(encoding="utf-8")
    assert "--s-aviso-rgb" not in hoja and "background: var(--saga-pizarra-b)" in hoja
    assert "body.theme-dia [data-saga-tiempo='chip'] b" in CSS


def test_tanda4_los_juegos_leen_el_tema_y_dia_y_solpor_ya_no_los_pisan():
    """Los colores fijos de los juegos pasan a `var(--a-…, color de hoy)` (Pizarra igual, píxel a píxel) y las reglas
    de Día y Solpor que pisaban hojas y juegos (.mg-*, .lg-*, .pulso-*) desaparecen."""
    tras = CSS[CSS.index("/* === 6/11 · Temas Pizarra"):]
    assert not re.search(r"\.(mg|lg|pulso)-", re.sub(r"/\*.*?\*/", "", tras, flags=re.DOTALL))
    juegos = RAIZ / "frontend/src/player/minigames/families"
    for f, minimo in (("logica/logica.css", 30), ("tiltMaze/RuntimeScreen.tsx", 25), ("placeMosaic/RuntimeScreen.tsx", 20)):
        t = (juegos / f).read_text(encoding="utf-8")
        # 15/11: los juegos pasaron a --mg-* (derivados del tema); cuentan igual que --a-*: ningún color fijo
        assert t.count("var(--a-") + t.count("var(--mg-") >= minimo, f
    hoja = (RAIZ / "frontend/src/player/components/minijuegos-hoja.css").read_text(encoding="utf-8")
    # el texto sobre el botón de acento es --theme-on-primary (= --s-acento-texto en Pizarra/Día/Solpor)
    assert "color: var(--theme-on-primary) !important;" in hoja
