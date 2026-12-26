"""26/12: cinco esperas o pérdidas del servidor que sólo se veían con varios móviles a la vez."""
import threading
import time
from pathlib import Path

from backend.app.routers import field_proofs
from backend.app.runtime import codigo_de_salida, entradas
from backend.app.runtime.integraciones import tiempo

RAIZ = Path(__file__).resolve().parents[1]


def test_parar_el_contenedor_no_espera_a_la_escucha_larga():
    orden = [li for li in (RAIZ / "Dockerfile").read_text(encoding="utf-8").splitlines() if li.startswith("CMD")][-1]
    assert '"--timeout-graceful-shutdown", "3"' in orden


def test_medio_emoji_no_llega_al_disco_y_uno_entero_no_cambia():
    assert entradas.cargar_json(rb'{"a": "x\ud83d"}') == {"a": "x?"}
    assert entradas.cargar_json(b'{"a": "x\xed\xa0\xbd"}')["a"].encode("utf-8")
    assert entradas.cargar_json(rb'{"a": "\ud83d\ude00"}') == {"a": "\U0001f600"}
    assert entradas.cargar_json('{"a": "ñ\U0001f600", "b": 1.5}') == {"a": "ñ\U0001f600", "b": 1.5}


def test_crear_el_codigo_de_salida_no_pisa_lo_que_guarda_el_panel(monkeypatch):
    class Main:
        cfg = {"mission_launch_at": "2030-01-01T10:00"}
        load_config = classmethod(lambda c: dict(c.cfg))

        @classmethod
        def save_config(c, nueva):
            c.cfg = nueva

    def huella(*_):
        Main.save_config({**Main.load_config(), "mision_congelada": True})  # el panel guarda mientras se calcula
        return "h"

    monkeypatch.setattr(codigo_de_salida, "huella", huella)
    assert codigo_de_salida.asegurar(Main)["huella"] == "h"
    assert Main.cfg["mision_congelada"] is True and Main.cfg["salida_codigo"]["huella"] == "h"


def test_una_foto_se_reduce_una_sola_vez_aunque_la_pidan_todos(monkeypatch, tmp_path):
    veces = []

    def fabricar(origen, destino, *_):
        veces.append(1)
        time.sleep(0.05)
        Path(destino).write_bytes(b"x")
        return True

    monkeypatch.setattr(field_proofs, "generar_miniatura", fabricar)
    hilos = [threading.Thread(target=field_proofs.asegurar_miniatura, args=("o", tmp_path / "p.jpg")) for _ in range(8)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert len(veces) == 1


def test_el_tiempo_caducado_se_da_al_momento_y_se_refresca_aparte(monkeypatch):
    ahora = [1_000_000.0]
    seguir = threading.Event()

    def consultar(lat, lon, cliente=None, ahora=None):
        assert seguir.wait(5)
        return {"disponible": True, "actualizado": int(ahora * 1000)}

    monkeypatch.setattr(tiempo, "consultar", consultar)
    tiempo.olvidar()
    seguir.set()
    primero = tiempo.tiempo_para(1, 1, reloj=lambda: ahora[0])
    seguir.clear()
    ahora[0] += tiempo.TTL_S + 1
    assert tiempo.tiempo_para(1, 1, reloj=lambda: ahora[0]) == primero, "no espera a los servicios de fuera"
    assert tiempo.tiempo_para(1, 1, reloj=lambda: ahora[0]) == primero, "ni quien llega mientras otro refresca"
    seguir.set()
    fin = time.time() + 5
    while tiempo.tiempo_para(1, 1, reloj=lambda: ahora[0]) == primero and time.time() < fin:
        time.sleep(0.01)
    assert tiempo.tiempo_para(1, 1, reloj=lambda: ahora[0])["actualizado"] == int(ahora[0] * 1000)
    ahora[0] += tiempo.VALE_MIENTRAS_S + 1
    assert tiempo.tiempo_para(1, 1, reloj=lambda: ahora[0])["actualizado"] == int(ahora[0] * 1000), "uno viejo no se da"
    tiempo.olvidar()
