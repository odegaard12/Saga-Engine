# -*- coding: utf-8 -*-
"""5/11/2026: las tres propuestas que aprobó el organizador tras el repaso de textos y 3D."""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


def leer(relativo: str) -> str:
    return (SRC / relativo).read_text(encoding="utf-8-sig")


def test_en_pantallas_bajas_los_botones_de_logica_y_eco_se_ven():
    """01/01: con las barras de Safari (660 px) el botón de la Balanza y «Verla otra vez» caían fuera de la hoja."""
    css = leer("minigames/families/logica/logica.css")
    baja = css.split("@media (max-height: 760px) {", 1)[1].split("@media (prefers-reduced-motion", 1)[0]
    fila = baja.split(".lg-root:has(.lg-bolas) > .lg-fila {", 1)[1].split("}", 1)[0]
    assert "position: sticky" in fila and "env(safe-area-inset-bottom" in fila
    assert "max-height: 760px" in leer("minigames/families/sequenceCode/eco.css")
    m = leer("minigames/families/logica/MastermindRuntimeScreen.tsx")
    assert "lista.current?.scrollTo(" in m and "[intentos.length]" in m, "el último intento, siempre a la vista"


def test_en_pantallas_bajas_se_ve_el_boton_de_los_juegos_de_grupo():
    """01/01: a 660 px, «Comprobar» y «Seguir la ruta» quedaban debajo del borde."""
    css = leer("minigames/core/objetoDeJuego.css")
    final = css.split("[data-grupo-paso='fin'] .objeto-juego,", 1)[1].split("}", 1)[0]
    assert "[data-cofre-paso='abierto'] .objeto-juego" in final and "21vh" in final
    grupo = "minigames/families/grupo/"
    teclado = leer(grupo + "piezas.tsx").split("export function Teclado(", 1)[1]
    assert "{children}" in teclado and "gridTemplateColumns: '1fr 2fr'" in teclado, "borrar y comprobar, en la misma fila"
    for f in ("CodigoPartidoRuntimeScreen", "RelevoEncadenadoRuntimeScreen"):
        assert "</Teclado>" in leer(f"{grupo}{f}.tsx"), f


def test_los_juegos_individuales_empiezan_igual():
    """01/01: título, una explicación y «Empezar»; sin antetítulos, sin píldoras y sin nada en marcha detrás."""
    fam = "minigames/families/"
    for f in ("sequenceCode/EcoRitmicoRuntimeScreen", "logica/MastermindRuntimeScreen", "logica/BalanzaRuntimeScreen",
              "logica/InterrogatorioRuntimeScreen", "wordTrap/RuntimeScreen", "tiltMaze/RuntimeScreen", "sparkRadar/RuntimeScreen"):
        assert re.search(r'key="inicio"\s+className="[^"]*mg-entra', leer(f"{fam}{f}.tsx")), f
    for f in ("motionChallenge/DinamoRuntimeScreen", "bearingHunt/FarosRuntimeScreen"):
        s = leer(f"{fam}{f}.tsx")
        assert "kicker" not in s and "border-radius:99px; background:var(--saga-pizarra-tarjeta)" not in s, f
    assert "border" not in leer(fam + "logica/logica.css").split(".lg-chip {")[1].split("}")[0]
    # Chispas: la pantalla de reglas va antes que el marcador. Circuito: la primera vez espera al botón.
    chispas = leer(fam + "sparkRadar/RuntimeScreen.tsx")
    assert chispas.index("if (phase === 'ready') {") < chispas.index("<div style={hud}>")
    assert "phase !== 'ready' || !yaEmpezoRef.current" in leer(fam + "circuitMatrix/RuntimeScreen.tsx")


def test_la_tienda_dice_solo_el_nombre_del_personaje():
    t = leer("avatares3d/mixamo/TiendaDeRopa.tsx")
    assert "{t.personaje} <b>{MX_NOMBRES[aspecto.mx]}</b>" not in t
    assert "<b>{MX_NOMBRES[aspecto.mx]}</b>" in t


def test_la_peana_es_un_blanco_apagado():
    b = leer("components/bolaRenderizada.ts")
    peana = b.split("const peana = new THREE.Mesh(", 1)[1][:300]
    assert "plastico(0xe2e6ea, { roughness: 0.3 })" in peana and "0xf8fafc" not in peana
