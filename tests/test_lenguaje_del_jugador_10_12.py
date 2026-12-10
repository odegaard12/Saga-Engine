# -*- coding: utf-8 -*-
"""10/12/2026: el lenguaje del jugador deja de parecer «hecho por IA» (escáner, hojas de minijuegos, final, ranking, tienda).

Un test por cambio claro; todo es piel, maquetación y textos: la lógica del QR no se toca.
"""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"
PLAYER = SRC / "player"


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8")


def test_el_codigo_de_respaldo_es_un_unico_desplegable_discreto():
    comp = leer(PLAYER / "components" / "CodigoDeRespaldo.tsx")
    assert "aria-expanded" in comp
    # Lo usan el escáner y la hoja de los minijuegos: un solo patrón.
    assert "CodigoDeRespaldo" in leer(PLAYER / "components" / "QuickProofPanel.tsx")
    assert "CodigoDeRespaldo" in leer(PLAYER / "components" / "InteractionSheet.tsx")
    # Sin el recuadro ámbar «¿Atascado?» ni el botón amarillo «Enviar».
    for f in ("QuickProofPanel.tsx", "InteractionSheet.tsx", "CodigoDeRespaldo.tsx", "minijuegos-hoja.css", "escaner-qr.css"):
        txt = leer(PLAYER / "components" / f)
        assert "¿Atascado?" not in txt, f
        assert "#fbbf24" not in txt.lower() and "#f59e0b" not in txt.lower(), f


def test_el_escaner_tiene_objetivos_de_44_y_respeta_el_movimiento_reducido():
    css = leer(PLAYER / "components" / "escaner-qr.css")
    assert "height: 44px" in css
    assert "prefers-reduced-motion" in css
    assert "saga-ahorro" in css
    assert "minmax(0, 1fr)" in css  # sin desbordar en 360x640


def test_las_opciones_de_trampa_de_palabras_no_son_fichas_circulares():
    txt = leer(PLAYER / "minigames" / "families" / "wordTrap" / "RuntimeScreen.tsx")
    assert "borderRadius: '50%'" not in txt and "border-radius: 50%" not in txt


def test_el_final_no_usa_emojis_ni_mayusculas_ni_pildora_ambar():
    final = leer(PLAYER / "components" / "MissionCompleteScreen.tsx")
    clas = leer(PLAYER / "components" / "clasificacion.ts")
    for emoji in ("🥇", "🥈", "🥉", "🏆"):
        assert emoji not in final and emoji not in clas
    layout = leer(PLAYER / "components" / "PlayerLayout.tsx")
    bloque = layout[layout.index("export const finishOverlayStyle"):]
    assert "text-transform: uppercase" not in bloque.split(".saga-finish-btn-secondary:hover")[0]
    assert "saga-fin-pildora--ok" not in final
    assert "nodo 0" not in leer(PLAYER / "components" / "textosDePantallas.ts").lower().replace("(n ?", "")


def test_sin_nodo_cero_se_dice_sin_empezar():
    final = leer(PLAYER / "components" / "MissionCompleteScreen.tsx")
    assert "tx.sinEmpezar" in final
    txt = leer(PLAYER / "components" / "textosDePantallas.ts")
    assert txt.count("sinEmpezar") >= 3  # tipo + es + gl


def test_los_tres_primeros_llevan_oro_plata_y_bronce_legibles_en_los_tres_temas():
    temas = leer(SRC / "mobile-themes.css")
    for token in ("--saga-podio-oro", "--saga-podio-plata", "--saga-podio-bronce", "--saga-podio-texto"):
        assert token in temas
    rank = leer(PLAYER / "components" / "RankingSheet.tsx")
    assert "var(--saga-podio-oro)" in rank and "var(--saga-podio-bronce)" in rank
    assert "var(--theme-primary)', '#c0c0c0'" not in rank  # el oro ya no es el azul del tema
    # Día lo redefine (fondo claro): el oro sale de su propio bloque.
    assert len(re.findall(r"--saga-podio-oro:", temas)) >= 2


def test_el_atajo_al_final_se_esconde_con_una_hoja_abierta_y_ya_no_es_un_emoji():
    app = leer(PLAYER / "PlayerApp.tsx")
    assert "dismissedFinishScreen && !filaRapidaAtenuada" in app
    assert "🏆" not in app
    lay = leer(PLAYER / "components" / "PlayerLayout.tsx")
    trofeo = lay[lay.index("export const floatingTrophyButton"):lay.index("export const finishOverlayStyle")]
    assert "zIndex: 4000" in trofeo  # por debajo de las hojas (4100)


def test_la_tienda_sin_check_ni_hueco_ni_latido():
    tienda = leer(PLAYER / "avatares3d" / "mixamo" / "TiendaDeRopa.tsx")
    assert "✓" not in tienda
    css = leer(PLAYER / "avatares3d" / "mixamo" / "tienda.css")
    assert "saga-tienda-gesto-late" not in css
    assert ".saga-tienda-vitrina .saga-tienda-hoja {\n  justify-content: flex-end;" in css.replace("\r\n", "\n")
