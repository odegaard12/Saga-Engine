"""11/12 (pulido de la entrada): una sola secuencia continua, sin botón duplicado y reabrir sin red entra con la caché.
Los tests leen los literales del código fuente."""
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "frontend" / "src"


def leer(ruta: str) -> str:
    return (SRC / ruta).read_text(encoding="utf-8").replace("\r\n", "\n")


def test_entrando_directo_no_hay_segunda_portada_con_entrando_como():
    # antes: portada -> «SAGA · Entrando como…» (otra pantalla) -> portada del Suspense -> carga: la portada salía dos veces
    login = leer("login/LoginApp.tsx")
    assert "if (entrandoDirecto || state.status === 'idle' || state.status === 'loading') {" in login
    rama = login.split("if (entrandoDirecto || state.status === 'idle'")[1].split("if (state.status === 'error')")[0]
    assert "<PortadaDeArranque />" in rama
    assert "entrandoComo" not in login and "sagaWordmark" not in rama
    # «No soy yo» sigue, pero sólo asoma si la comprobación se alarga (1,6 s; no se ve en una entrada normal)
    assert "loginText(getLoginLocale()).noSoyYo" in rama and "olvidarJugadorRecordado()" in rama
    assert "sagaNoSoyYo 300ms ease-out 1600ms both" in login


def test_la_barrita_de_la_portada_sigue_por_donde_iba_al_volver_a_montarse():
    p = leer("shared/PuertaDeMision.tsx")
    assert "useState(() => Math.round(performance.now() % 1400))" in p
    assert "sagaArranque 1.4s ease-in-out -${fase}ms infinite" in p


def test_reabrir_sin_red_entra_con_la_cache_sin_pasar_por_la_lista():
    j = leer("shared/jugadorRecordado.ts")
    assert "export const ESPERA_DEL_PAQUETE_MS = 8000" in j
    # sin red + paquete guardado = entrar; sin paquete = la lista (no se queda cargando)
    assert "(estado === 'sin-red' && datosSinRed) ? 'entrar' : 'lista'" in j
    login = leer("login/LoginApp.tsx")
    assert "estado === 'sin-red' ? await tieneDatosSinRed(recordado) : false" in login
    assert "decidirEntrada(estado, datos) === 'entrar'" in login
