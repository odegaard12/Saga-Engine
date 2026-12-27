# -*- coding: utf-8 -*-
"""11/12/2026 (Óscar, mapa con 5/6/10 jugadores a 65° de inclinación y mochila de día).

1. Mapa inclinado: «se pisan las fotos». La separación entre personas se medía en metros del suelo; con 65° un metro hacia donde
   mira la cámara se ve cos(65°) = 0,42 veces más corto, y dos retratos a la separación en metros quedaban solapados. Ahora la fuente
   la mide EN PANTALLA (inclinación a pasos de 5° y rumbo a pasos de 15°, que pone el mapa); cenital, todo igual que antes. Tú no
   te mueves. Lógica en Node (tests/js/separacion_en_pantalla_11_12.cjs); medido en el navegador con el banco
   sim/playwright-bench/harness/mapa-jugador/ancla.py (ESC=5|6|10 PITCHS=65 CRUZ=1).
2. Mochila de día (y de peregrino): el plano se apoyaba en el punto más sobresaliente de la espalda y arriba y abajo quedaba a 2-3 cm.
   `pegar` curva la mochila ya montada hasta la espalda medida cada ~4 cm (motor generado: motor/acc.ts desde mixamo4/acc.js).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "separacion_en_pantalla_11_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8-sig")


# ---------------------------------------------------------------- 1. mapa inclinado

def test_inclinado_nadie_se_pisa_en_pantalla_y_tu_quieto(d):
    assert len(d["casos"]) == 12, d["casos"]
    for c in d["casos"]:
        assert c["peorEnPantalla"] >= d["sep"] - 0.01, c   # ninguna pareja (tú incluido) más cerca que la huella que se ve
        assert c["yoMovido"] == 0, c                         # tu foto no se mueve
        assert c["maxApartado"] <= d["sep"] * 2 / 0.3 + 0.5, c  # el tope sigue acotado


def test_cenital_y_de_lado_siguen_en_metros_y_de_fondo_pide_mas(d):
    assert d["cenitalIgual"] is True    # sin inclinación el rumbo no cuenta: mismo resultado
    assert d["lado"] == d["cenital"] == d["sep"], d   # de lado, a 65°, la separación es la de siempre
    assert d["fondo"] > d["sep"] * 2, d  # uno detrás de otro, a 65°: 1/cos(65°) = 2,37 veces


def test_el_mapa_ya_no_pasa_la_camara_a_la_fuente():
    # 11/12 (tarde): ni zoom, ni rumbo ni inclinación mueven una foto; la cámara con que mide el halo ya no llega de fuera.
    f = leer(SRC / "components" / "MapSurfaceGL.tsx")
    assert "fuente.vistaInclinacion" not in f and "fuente.vistaRumbo" not in f and "mapa.getBearing() / 15" not in f
    p = leer(SRC / "posicion" / "fuentePosicion.ts")
    assert "export type VistaDeCamara = { inclinacion: number; rumbo: number; distanciaM?: number }" in p
    assert "const salirEnPantalla = " in p
    assert "this.vistaInclinacion > 0.01" in p
    # cenital no cambia la firma de la memoria si no hay vista (vacía) y con ella sí
    assert "vista ? vista.inclinacion.toFixed(3)" in p


# ---------------------------------------------------------------- 2. mochila pegada a la espalda

def test_la_mochila_se_amolda_a_la_espalda_en_el_motor_y_en_el_banco():
    banco = leer(RAIZ / "sim" / "playwright-bench" / "harness" / "mixamo4" / "acc.js")
    motor = leer(SRC / "avatares3d" / "mixamo" / "motor" / "acc.ts")
    for f in (banco, motor):
        assert "function pegar(Lm, G, A, w, h, yC, holgura = .004)" in f
        assert "Lm.backZ(-w / 2, w / 2, y - .03, y + .03) - holgura" in f
        assert f.count("const zP = pegar(Lm, G, A, w, h, yC)") == 2       # mochila (y de peregrino) y mochila de día
        assert f.count("zFin: zP(yF) + .004") == 2                         # los tirantes terminan en la espalda ya curvada
        assert "zFin: z0 + Math.tan(A.tilt) * (yF - yC) + .004" not in f
    # el escudo (mochila_vikinga) no se curva: sigue con su plano
    assert banco.count("pegar(Lm, G, A") == 3  # la definición y las dos mochilas


# ---------------------------------------------------------------- 3. fotos clavadas a su coordenada

def test_los_simbolos_levantados_se_clavan_con_un_translate_en_el_suelo():
    a = leer(SRC / "components" / "mapa" / "asientoDeSimbolos.ts")
    # 11/12 (tarde): el desplazamiento ya no es «h · sen(inclinación)» en píxeles de pantalla (medido: se quedaba corto):
    # es el punto del suelo donde el rayo cámara-suelo corta el plano elevado (compensacionDeAltura, tests/js/asiento_de_simbolos_11_12.cjs).
    assert "export function compensacionDeAltura(" in a
    assert "l.id === CAPA_NODOS_MONEDA" in a and "=== 'map'" in a          # ni la moneda flotante ni lo tumbado (halo)
    assert "'icon-translate-transition', { duration: 0, delay: 0 }" in a
    assert "'icon-translate-anchor', 'map'" in a   # el desplazamiento ya viene en ejes del mundo: que no gire con el rumbo
    f = leer(SRC / "components" / "MapSurfaceGL.tsx")
    assert "crearAsientoDeSimbolos(mapa)" in f
    # 27/12: `move` salta en todo fotograma (también al ampliar e inclinar); con los tres se calculaba tres veces por fotograma.
    assert "mapa.on('zoom', alAsentar)" not in f and "mapa.on('pitch', alAsentar)" not in f
    for ev in ("move", "styledata"):
        assert f"mapa.on('{ev}', alAsentar)" in f and f"mapa.off('{ev}', alAsentar)" in f
