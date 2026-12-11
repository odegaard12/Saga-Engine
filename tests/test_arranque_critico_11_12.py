# -*- coding: utf-8 -*-
"""11/12 (ensayo de resistencia sin red): la app entra con «falta ≤ 10 %» y la descarga se corta. En orden alfabético ese
10 % eran `index-*`, `rolldown-runtime` y `vendor-react`: recargar después sin red dejaba «No se ha podido descargar todo»
para siempre. Lo que la página ya necesitó para arrancar (`paquetesDeArranque`) va el primero de la descarga."""
import json
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def _correr():
    p = subprocess.run(["node", str(RAIZ / "tests" / "js" / "arranque_critico_11_12.cjs")], cwd=str(RAIZ), capture_output=True,
                       text=True, encoding="utf-8", timeout=120)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_lo_que_arranca_la_pagina_se_baja_antes_que_todo_lo_demas():
    r = _correr()
    assert r["orden"][:3] == ["/assets/index-aaaaaaaa.js", "/assets/rolldown-runtime-aaaaaaaa.js", "/assets/vendor-react-aaaaaaaa.js"]
    assert r["orden"][3] == "/assets/vendor-maplibre-aaaaaaaa.js", "el motor del mapa sigue el primero de lo demás"
    assert sorted(r["orden"]) == sorted(r["sinArranque"]), "mismo conjunto: sólo cambia el orden"


def test_la_descarga_usa_la_lista_de_arranque_de_la_pagina():
    src = (RAIZ / "frontend" / "src" / "player" / "offline" / "pwaShell.ts").read_text(encoding="utf-8").replace("\r\n", "\n")
    assert "const arranque = paquetesDeArranque()" in src
    assert "opciones.primeros,\n      arranque" in src
    assert "performance.getEntriesByType('resource')" in src


def test_entrar_igualmente_no_corta_lo_de_arranque():
    src = (RAIZ / "frontend" / "src" / "player" / "offline" / "pwaShell.ts").read_text(encoding="utf-8").replace("\r\n", "\n")
    assert "const enArranque = new Set(arranque)" in src
    assert "if (sinEspacio || (cancelado() && !enArranque.has(ruta.split('?')[0]))) return" in src


def test_sin_navegador_la_lista_de_arranque_es_vacia():
    assert _correr()["vacio"] == []
