# -*- coding: utf-8 -*-
"""15/12: la previsión de la pantalla de carga con la propuesta A (elegida por el dueño): arriba la lluvia (o hasta cuándo
no llueve) y el viento; debajo hora, cielo y temperatura; al pie «Ofrecido por …» según quién contestó."""
import json
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def test_frase_de_lluvia_o_seco_viento_y_credito_por_fuente():
    p = subprocess.run(["node", str(RAIZ / "tests/js/prevision_a_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    r = json.loads(p.stdout.strip().splitlines()[-1])
    assert r["lluvia"] == "Lluvia a las 14h · 3 mm" and r["lluviaGl"] == "Choiva ás 14h · 3 mm" and r["llueve"]
    assert r["seco"] == "Sin lluvia hasta las 17h" and r["secoGl"] == "Sen choiva ata as 17h"
    assert r["ahora"] == "Lluvia ahora · 0,4 mm"
    # 23/12: décimas con probabilidad baja no son lluvia; de lo guardado, lo que queda por venir (la de ayer no sale).
    assert r["decimas"] is False
    assert r["vigente"] == {"recien": 6, "a4h": [1, 0], "ayer": None, "nada": None}
    # La hora con más rachas manda.
    assert r["viento"] == "Viento SO 12 km/h, rachas 30" and r["vientoGl"] == "Vento SO 12 km/h, refachos 30"
    assert r["sinDato"] == {"lluvia": "", "llueve": False, "viento": "", "credito": ""}
    # 16/12: el crédito es la marca del servidor (quien sea la fuente); sin marca configurada, Open-Meteo.
    assert r["soloModelo"] == "Ofrecido por Marca"
    assert r["ambas"] == "Ofrecido por Marca"
    assert r["estacionSinMarca"] == "Ofrecido por Open-Meteo"
    assert r["servidorViejo"] == "Ofrecido por Marca", "sin `fuentes`, de `fuente` y las horas"


def test_una_sola_forma_sin_marca_escrita_ni_termometro_repetido():
    t = (RAIZ / "frontend/src/player/components/TiempoDelJuego.tsx").read_text(encoding="utf-8")
    prev = t[t.index("export function PrevisionDePartida"):t.index("const CIELO_MC")]
    assert "Datos:" not in t and "Servido por" not in t
    # 21/12 (el dueño: «no muestra el tiempo por horas»): las horas, siempre. Sin cielo, la que llueve lleva su nube y la seca un hueco: nunca el
    # termómetro por defecto.
    assert "hora.cielo ?? (llueve(hora) ? 'lluvia' : null)" in prev
    assert "<span style={{ width: 21, height: 21 }} />" in prev


def test_la_linea_de_temperaturas_y_las_barras_de_lluvia():
    """31/12 (el dueño: «es un poco feo»): sin caja; la temperatura en una línea y la lluvia en barras."""
    p = subprocess.run(["node", str(RAIZ / "tests/js/prevision_a_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    c = json.loads(p.stdout.strip().splitlines()[-1])["curva"]
    assert c["temps"] == [13, 14, 15, 14, 13, 13] and c["y"][2] == 20 and c["y"][0] == 33, "la más alta arriba; dos grados no llenan el dibujo"
    assert c["barras"] == [19, 13], "sólo las horas que llueve, según lo que cae"
    assert c["huecos"] == 1 and c["sinDato"] == {"puntos": [], "linea": "", "barras": []}
    t = (RAIZ / "frontend/src/player/components/TiempoDelJuego.tsx").read_text(encoding="utf-8")
    prev = t[t.index("export function PrevisionDePartida"):t.index("const CIELO_MC")]
    assert 'data-saga-tiempo="lluvia"' in prev and 'data-saga-tiempo="viento"' in prev and "data-saga-tiempo=\"atribucion\"" in prev
