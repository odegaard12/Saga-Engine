# -*- coding: utf-8 -*-
"""22/11/2026: repaso de los minijuegos sin auditar (Dinamo, Faros, Rumbo, Trampa, Mosaico, Eco, lógica, audio,
Cuenta las señales, Relevo). Cada test es un fallo arreglado; leen el código fuente, como el resto de la suite."""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
JUEGOS = RAIZ / "frontend" / "src" / "player" / "minigames" / "families"


def leer(rel: str) -> str:
    return (JUEGOS / rel).read_text(encoding="utf-8-sig")


# --- Dinamo ---------------------------------------------------------------------------------------------------------


def test_dinamo_el_farol_gira_sin_lienzo_ni_fotogramas_propios():
    """01/01 (el dueño no quería la escena de la bici): farol de Blender, una orden en grande y nada más."""
    s = leer("motionChallenge/DinamoRuntimeScreen.tsx")
    f = leer("motionChallenge/Farol.tsx")
    assert not (JUEGOS / "motionChallenge" / "escenaDinamo.ts").exists()
    assert "canvas" not in s + f and "requestAnimationFrame" not in s + f
    # La manivela la mueve el navegador: al cambiar el ritmo sólo cambia la velocidad, así que no salta de fotograma.
    assert "a.playbackRate = velocidad" in f and "a.pause()" in f
    assert "usePrefiereMenosMovimiento()" in s and "quieto={reducido}" in s
    # En el borde de la zona la orden no parpadea entre «Más rápido» y «¡Así!».
    assert "ahora - o.otraDesde >= ORDEN_MS" in s


def test_dinamo_doble_toque_en_empezar_no_pide_dos_permisos():
    s = leer("motionChallenge/DinamoRuntimeScreen.tsx")
    assert "if (empezandoRef.current) return" in s
    assert "await pedirPermiso().finally(() => (empezandoRef.current = false))" in s


# --- Faros y Rumbo ----------------------------------------------------------------------------------------------------


def test_faros_botones_de_giro_no_se_quedan_girando():
    s = leer("bearingHunt/FarosRuntimeScreen.tsx")
    # Un gesto que el navegador cancela (pointercancel, no pointerup) dejaba el haz girando solo.
    assert s.count("onPointerCancel={() => (giroBotonRef.current = 0)}") == 2
    assert s.count("onContextMenu={(e) => e.preventDefault()}") == 2
    assert "-webkit-touch-callout:none" in s


def test_faros_el_haz_barre_seguido_y_no_da_la_vuelta_al_pasar_por_el_norte():
    s = leer("bearingHunt/FarosRuntimeScreen.tsx")
    # 22/11 «Mirando al mar»: el horizonte se pinta a cada fotograma con el giro sin normalizar (paso más corto).
    assert "giroPintadoRef.current += delta(normalizar(giroPintadoRef.current), rumboRef.current) * k" in s
    assert "const x = enPanorama(rumbo, c.rumbo, CAMPO)" in s
    assert "requestAnimationFrame(paso)" in s and "cancelAnimationFrame(id)" in s
    assert "if (empezandoRef.current) return" in s


# --- Trampa de palabras ------------------------------------------------------------------------------------------------


def test_trampa_el_reloj_no_salta_a_lleno_al_contestar():
    s = leer("wordTrap/RuntimeScreen.tsx")
    assert "setRemainingMs(paused ? durationMs" not in s
    assert "    if (paused) return\n    setRemainingMs(Math.max(0, durationMs - (Date.now() - inicioRef.current)))" in s.replace(
        "\r\n", "\n"
    )
    # La barra con transform, no width.
    assert "style={{ transform: `scaleX(${barRatio})` }}" in s
    assert "transition: width" not in s


def test_trampa_la_pausa_final_no_gana_con_la_hoja_cerrada():
    s = leer("wordTrap/RuntimeScreen.tsx")
    assert "useEffect(() => () => window.clearTimeout(pausaRef.current), [])" in s
    assert "pausaRef.current = window.setTimeout(() => {" in s


def test_trampa_la_ronda_nueva_entra_fundida():
    s = leer("wordTrap/RuntimeScreen.tsx")
    assert '<div className="wtp-ronda" key={roundIndex}>' in s
    assert "@keyframes wtp-entra" in s and "prefers-reduced-motion" in s


# --- Mosaico ----------------------------------------------------------------------------------------------------------


def test_mosaico_las_piezas_giran_con_ellas_y_sin_vuelta_atras():
    s = leer("placeMosaic/RuntimeScreen.tsx")
    # Cuartos de vuelta acumulados (derecha = múltiplo de 4) y la pieza como clave.
    assert "nextGiros[pieza] = nextGiros[pieza] + 1" in s and "% 4\n" not in s.replace("\r\n", "\n")
    assert "!((giros?.[value] ?? 0) % 4)" in s
    assert "!(giros[originalPiece] % 4)" in s
    assert "key={`${intento}-${originalPiece}`}" in s
    assert "key={`position-${position}`}" not in s


def test_mosaico_las_pantallas_entran_fundidas():
    s = leer("placeMosaic/RuntimeScreen.tsx")
    assert s.count('<section key={phase} className="mosaic-shell saga-glass-panel"') == 7
    assert "@keyframes mosaic-entra" in s


# --- Eco rítmico y juegos de lógica ---------------------------------------------------------------------------------


def test_reabrir_un_juego_resuelto_y_rechazado_ofrece_reintentar():
    # Cerrar la hoja con el envío rechazado (o a medias) dejaba «¡Resuelto!» sin botón, también tras recargar.
    for juego in (
        "sequenceCode/EcoRitmicoRuntimeScreen.tsx",
        "logica/MastermindRuntimeScreen.tsx",
        "logica/BalanzaRuntimeScreen.tsx",
        "logica/InterrogatorioRuntimeScreen.tsx",
    ):
        s = leer(juego)
        assert "const [rechazado, setRechazado] = useState(() => partida.datos.resuelto === true)" in s, juego
        assert "useState(false)\n" not in s.split("const [rechazado")[1][:40], juego


def test_eco_los_golpes_rapidos_no_se_pisan():
    s = leer("sequenceCode/EcoRitmicoRuntimeScreen.tsx")
    assert "const i = toquesRef.current.length" in s
    assert "if (i >= actual.fichas.length) return" in s
    assert "const i = toques.length" not in s


def test_balanza_sin_pesadas_no_pinta_un_cero():
    s = leer("logica/BalanzaRuntimeScreen.tsx")
    assert "!eligiendo && quedan > 0 &&" in s
    assert "!eligiendo && quedan &&" not in s


# --- Audio, Cuenta las señales, Relevo ----------------------------------------------------------------------------------


def test_cuenta_la_pregunta_no_baila_con_el_gps_en_el_borde():
    s = leer("signalHunt/CuentaSenalesRuntimeScreen.tsx")
    assert "if (inRange) setLlegado(true)" in s
    assert "const atNode = !requireProximity || !hasSource || inRange || llegado || gpsBroken" in s
    assert "if (submitting || checking || wonRef.current) return" in s


# --- Lo que salió en las capturas a 360 x 640 (Pizarra y Día) ---------------------------------------------------------


def test_dinamo_con_el_permiso_denegado_no_dice_ademas_que_el_movil_no_da_el_movimiento():
    s = leer("motionChallenge/DinamoRuntimeScreen.tsx")
    assert "{ofrecerTactil && sensor !== 'denegado' ? <p className=\"dn-aviso\">{tx.sinSensor}</p> : null}" in s


def test_toques_de_44_en_rumbo_y_eco():
    e = leer("sequenceCode/eco.css")
    assert ".eco-sonido::after" in e and "inset: -6px 0;" in e


def test_eco_la_pista_se_lee_en_dia():
    # 22/11 (punto y raya): la pista pasó a ser la línea de marcas, con los tonos del tema (se leen en Pizarra y Día).
    e = leer("sequenceCode/eco.css")
    assert ".eco-linea .eco-marca.bien {\n  background: var(--mg-good);" in e
    assert ".eco-linea .eco-marca.mal {\n  background: var(--mg-bad);" in e
    assert ".eco-hueco.ahora .eco-marca.vacia {\n  background: var(--theme-primary);" in e
