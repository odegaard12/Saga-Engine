"""11/12: la entrada es UNA pantalla continua (el dueño veía «preparando partida» al 0, un salto al 94, el tiempo que se
quitaba y volvía, y una segunda pantalla). Los tests leen los literales del código fuente."""
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "frontend" / "src"


def leer(ruta: str) -> str:
    return (SRC / ruta).read_text(encoding="utf-8").replace("\r\n", "\n")


def test_ya_no_hay_bienvenida_apilada_sobre_la_carga():
    assert "BienvenidaSiToca" not in leer("App.tsx")
    b = leer("player/components/Bienvenida.tsx")
    assert "export function Bienvenida(" not in b and "BienvenidaSiToca" not in b and "hayBienvenida" not in b
    assert "directo=1" not in leer("login/LoginApp.tsx")


def test_cambiar_de_jugador_esta_en_la_pantalla_de_carga_con_confirmacion():
    carga = leer("player/components/PantallaDeCarga.tsx")
    assert "<OpcionesDeEntrada" in carga and "modo === 'entrada'" in carga
    o = leer("player/components/OpcionesDeEntrada.tsx")
    assert "cambiar: 'Cambiar de jugador'" in o and "cambiar: 'Cambiar de xogador'" in o
    assert "seguro: 'Toca otra vez para cambiar'" in o
    # dos toques: el primero pide confirmar, el segundo olvida al recordado y vuelve a la lista
    assert "olvidarJugadorRecordado()" in o and "window.location.assign('/?cambiar=1')" in o
    assert "data-saga-cambiar-jugador" in o


def test_la_barra_sale_en_cero_y_sube_mientras_se_comprueba():
    m = leer("player/offline/motorDeCarga.ts")
    assert "export const TOPE_DE_COMPROBAR = 10" in m and "export function avanceDeComprobar(" in m
    carga = leer("player/components/PantallaDeCarga.tsx")
    assert "const comprobando = modo === 'entrada' && !continuar && calculado === null" in carga
    assert "avanceDeComprobar(ahoraComprobar - inicioComprobar)" in carga
    # un solo mensaje del 90 % al 100 %: «Casi listo» ya no existe
    assert "casi: 'Casi listo…'" not in carga and "casi: 'Case listo…'" not in carga


def test_el_tiempo_de_partida_no_se_quita_y_vuelve():
    t = leer("player/components/TiempoDelJuego.tsx")
    assert "let ultimoTiempo: Tiempo | null = null" in t
    assert "useState<Tiempo | null>(() => ultimoTiempo ?? leerGuardado())" in t
    app = leer("player/PlayerApp.tsx")
    # la previsión sólo se apaga en su sitio si estuvo a la vista (si no, saldría un parpadeo de entrada y salida)
    # 14/12 tarde: ya no se apaga ni se compacta: una sola forma, en todas las pantallas de la entrada (`contenidoDeLaCarga`).
    assert "previsionEnLaCargaRef.current = true\n" in app and "<PrevisionDePartida />" in app and "compacta" not in app


def test_el_velo_se_puede_tocar_y_no_esta_oculto_al_lector():
    app = leer("player/PlayerApp.tsx")
    assert "pointerEvents: veloSaliendo ? 'none' : 'auto'" in app
    assert "aria-hidden={tarjetaEnElVelo ? undefined : true}" not in app


def test_sin_red_el_paquete_guardado_espera_lo_que_haga_falta_en_un_movil_flojo():
    j = leer("shared/jugadorRecordado.ts")
    assert "export const ESPERA_DEL_PAQUETE_MS = 8000" in j and "esperaMs = ESPERA_DEL_PAQUETE_MS" in j
    assert "esperaMs = 2000" not in j
