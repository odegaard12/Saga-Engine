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
    assert r["decimas"] == [False, "0"]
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
    # 21/12 (el dueño: «no muestra el tiempo por horas»): vuelven las columnas, debajo de las dos casillas. Sin cielo, la hora con lluvia
    # lleva la nube con lluvia y la seca un hueco: nunca el termómetro por defecto.
    assert "hora.cielo ?? (mojada ? 'lluvia' : null)" in prev
    assert "<span style={{ width: 19, height: 19 }} />" in prev
    assert "{ ...tempEstilo, color: AGUA }" in prev


def test_opcion_b_dos_casillas_con_cifra_grande_y_texto_debajo():
    """16/12 (el dueño elige la B): Lluvia 0,7 mm/h | Viento SO 12 km/h, la cifra grande y el texto pequeño debajo."""
    p = subprocess.run(["node", str(RAIZ / "tests/js/prevision_a_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    c = json.loads(p.stdout.strip().splitlines()[-1])["casillas"]
    assert c["ahora"] == {"cifra": "0,7", "unidad": "mm/h", "texto": "Lluvia ahora", "llueve": True}
    assert c["lluvia"] == {"cifra": "2,0", "unidad": "mm/h", "texto": "Lluvia a las 14h", "llueve": True}
    assert c["lluviaGl"]["texto"] == "Choiva ás 14h"
    assert c["prob"] == {"cifra": "70", "unidad": "%", "texto": "Prob. de lluvia", "llueve": True}
    assert c["probSinAgua"] is False, "23/12: probabilidad alta pero sin agua que se note (menos de 0,2 mm): no se anuncia, como en la web"
    assert c["seco"] == {"cifra": "0", "unidad": "mm/h", "texto": "Sin lluvia hasta las 17h", "llueve": False}
    assert c["viento"] == {"cifra": "12", "unidad": "km/h", "texto": "Viento SO"} and c["vientoGl"]["texto"] == "Vento SO"
    assert c["rachas"]["texto"] == "Viento SO, rachas 30"
    assert c["sinDato"]["lluvia"]["cifra"] == "—" and c["sinDato"]["viento"]["cifra"] == "—"
    t = (RAIZ / "frontend/src/player/components/TiempoDelJuego.tsx").read_text(encoding="utf-8")
    prev = t[t.index("export function PrevisionDePartida"):t.index("const CIELO_MC")]
    assert 'data-saga-tiempo="lluvia"' in prev and 'data-saga-tiempo="viento"' in prev and "data-saga-tiempo=\"atribucion\"" in prev
