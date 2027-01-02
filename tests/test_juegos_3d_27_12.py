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
    todas = {f.name: f.stat().st_size for f in (JUEGOS / "objetos3d").glob("*.webp")}
    andan = [p for f, p in todas.items() if f.endswith("_anda.webp")]
    assert 0 < sum(todas.values()) - sum(andan) < 460_000
    # 02/01: los siete que enseñan el gesto. Si uno se pasa, se rehace con animados_webp.py (ANCHO y CALIDAD).
    assert len(andan) == 7 and max(andan) < 130_000 and sum(andan) < 520_000


def test_cada_juego_de_grupo_ensena_su_objeto_y_deja_empezar_a_la_vista():
    grupo = JUEGOS / "families" / "grupo"
    intro = (grupo / "piezas.tsx").read_text(encoding="utf-8").split("export function Inicio(")[1].split("{tx.empezar}")[0]
    assert "<ObjetoDeJuego src={objeto} anda={anda} />" in intro and "style={botonDeInicio}" in intro
    for f in ("CodigoPartido", "Dudo", "RelevoEncadenado", "RumboCompartido", "Semaforo"):
        s = (grupo / f"{f}RuntimeScreen.tsx").read_text(encoding="utf-8")
        # 01/01: la misma entrada en los cinco, y en todos se puede seguir sin jugar y salir a mitad.
        assert "<Inicio" in s and "objeto={objeto}" in s and "onSinJugar=" in s and "<SiAlgoFalla" in s and "<Final" in s, f


def test_las_imagenes_de_los_juegos_se_usan_todas():
    codigo = "".join(p.read_text(encoding="utf-8") for p in JUEGOS.rglob("*.tsx"))
    assert [f.name for f in (JUEGOS / "objetos3d").glob("*.webp") if f"objetos3d/{f.name}" not in codigo] == []


def test_el_cambio_a_3d_no_rehace_los_iconos_ni_deja_atras_los_retratos():
    m = (JUEGOS.parent / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    # Con una opacidad que mira cada nodo, el fundido rehacía todas las teselas en cada fotograma: sólo si hay nodos que atenuar.
    assert "const visto: number | maplibregl.ExpressionSpecification = hayCercanosRef.current ?" in m
    # El retrato sólo deja de moverse cuando su cuerpo ya lo ha tapado del todo.
    assert "enTresDRef.current.has(clave) && mezclaDe(clave) >= 1" in m and "if (!soloCuerpo(base.clave)) sueltoMoviendose = true" in m
