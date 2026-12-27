"""27/12 (lámina B): el menú del ordenador dice cómo está la partida y da el dato de cada apartado, sin inventar ninguno."""
import json
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ADMIN = RAIZ / "frontend" / "src" / "admin"


def test_los_datos_del_menu():
    salida = subprocess.run(
        ["node", "tests/js/resumen_del_menu.cjs"], cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", timeout=60
    )
    assert salida.returncode == 0, salida.stderr
    r = json.loads(salida.stdout)
    assert r["sinDato"] is None and r["vacio"] == {}
    assert r["sinHora"] == {"titulo": "Sin hora de salida", "viva": False}
    assert r["marcha"] == {"titulo": "Partida en marcha", "viva": True}
    assert r["luego"] == {"titulo": "Salida a las 15:30", "viva": False}
    assert r["linea"] == "3 jugadores · 1 con señal" and r["lineaSinRed"] == "1 jugador"
    assert r["datos"]["listos"] == {"texto": "0 de 1", "ojo": True}
    assert r["datos"]["historia"]["texto"] == "2 de 5" and r["datos"]["match-log"]["ojo"] is True


def test_en_el_movil_el_menu_del_ordenador_no_pide_nada():
    menu = (ADMIN / "components" / "MenuDelPanel.tsx").read_text(encoding="utf-8")
    assert "useEstadoEnVivo(enOrdenador)" in menu and "if (!enOrdenador) return" in menu
