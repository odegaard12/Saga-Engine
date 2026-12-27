"""27/12: juegos con objetos 3D. Los golpeadores de Eco caben en el parche, no se pisan y siguen siendo cómodos al dedo."""
import math
import re
from pathlib import Path

JUEGOS = Path(__file__).resolve().parents[1] / "frontend" / "src" / "player" / "minigames"


def test_los_golpeadores_de_eco_caben_sin_pisarse():
    s = (JUEGOS / "families" / "sequenceCode" / "EcoRitmicoRuntimeScreen.tsx").read_text(encoding="utf-8")
    reparto = {int(n): (float(r), float(d)) for n, r, d in re.findall(r"(\d): \[([\d.]+), ([\d.]+)\]", s.split("const REPARTO")[1].split("}\n")[0])}
    assert set(reparto) == {3, 4, 5, 6}
    for n, (radio, lado) in reparto.items():
        assert 2 * radio * math.sin(math.pi / n) > lado, f"{n} golpeadores se pisan"
        assert radio + lado / 2 <= 45, f"{n}: se salen del parche"
        assert 236 * lado / 100 >= 60, f"{n}: pequeños para el dedo en el móvil más bajo"


def test_las_imagenes_de_los_juegos_pesan_poco():
    # Van en la descarga previa de todos los móviles.
    peso = sum(f.stat().st_size for f in (JUEGOS / "objetos3d").glob("*.webp"))
    assert 0 < peso < 400_000
