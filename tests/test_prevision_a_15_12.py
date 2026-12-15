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
    # La hora con más rachas manda.
    assert r["viento"] == "Viento SO 12, rachas 30" and r["vientoGl"] == "Vento SO 12, refachos 30"
    assert r["sinDato"] == {"lluvia": "", "llueve": False, "viento": "", "credito": ""}
    # La marca sólo si la estación aportó; sin marca, sólo Open-Meteo.
    assert r["soloModelo"] == "Ofrecido por Open-Meteo"
    assert r["ambas"] == "Ofrecido por Marca · Open-Meteo"
    assert r["estacionSinMarca"] == "Ofrecido por Open-Meteo"
    assert r["servidorViejo"] == "Ofrecido por Marca · Open-Meteo", "sin `fuentes`, de `fuente` y las horas"


def test_una_sola_forma_sin_marca_escrita_ni_termometro_repetido():
    t = (RAIZ / "frontend/src/player/components/TiempoDelJuego.tsx").read_text(encoding="utf-8")
    prev = t[t.index("export function PrevisionDePartida"):t.index("const CIELO_MC")]
    assert "Datos:" not in t and "Servido por" not in t
    # Sin cielo, la hora con lluvia lleva la nube con lluvia y la seca un hueco: nunca el termómetro por defecto.
    assert "hora.cielo ?? (mojada ? 'lluvia' : null)" in prev
    assert "<span style={{ width: 19, height: 19 }} />" in prev
    assert "{ ...tempEstilo, color: AGUA }" in prev
