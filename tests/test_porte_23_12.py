"""23/12/2026: cada personaje con su porte (motor.ts) y el detalle de cerca de tela, piel y pelo (realismo.ts).

Los diez estaban plantados con el mismo reposo. Comportamiento en tests/js/porte_23_12.cjs.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
MIXAMO = RAIZ / "frontend" / "src" / "player" / "avatares3d" / "mixamo"
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node no está disponible")


@pytest.fixture(scope="module")
def porte():
    p = subprocess.run(["node", str(RAIZ / "tests" / "js" / "porte_23_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_cada_mano_llega_a_su_sitio_y_no_se_acumula(porte):
    poses = {"cadera", "bolsillo", "espalda", "agarra", "tirante", "visera", "reloj", "pulgar", "ven", "vientre", "ala"}
    # «mapa:» es el mismo cuerpo con la colocación en espejo del mapa: allí salían los brazos estirados.
    assert set(porte["sitios"]) == poses | {f"mapa:{p}" for p in poses}
    for nombre, s in porte["sitios"].items():
        assert s["lejos"] < 0.001, f"{nombre}: la mano no llega"
        assert s["palma"] < 0.02, f"{nombre}: los dedos no apuntan a donde deben"
        assert s["giro"] < 1e-4, f"{nombre}: los dedos siguen girando fotograma a fotograma"
        assert s["vuelve"] < 1e-4, f"{nombre}: al soltar no vuelve la animación"
        assert s["espejo"] < 1e-4, f"{nombre}: los dos brazos no son simétricos"
        assert s["codoFuera"] > 0.18, f"{nombre}: el codo se mete en el cuerpo"


def test_los_gestos_sin_clip_usan_la_mano_libre_y_no_dejan_rastro(porte):
    r = porte["ratos"]
    dos_manos = {"ge__reverencia"}
    # 27/12: los demás (saludar, aplaudir, pensar...) son movimiento grabado, no cálculo
    assert {k.split(":")[0] for k in r} == dos_manos | {"ge__otear", "ge__reloj", "ge__happy_hand_gesture", "ge__ven"}
    for k, v in r.items():
        gesto, libres = k.split(":")
        if not libres:
            # 26/12: «le damos a gestos y no se hacen»: con las dos manos llenas también se hace, con lo que lleva
            assert v["cuantos"] == 1 and v["vuelve"] < 1e-4 and v["seMueve"] > 0.07, k
            assert v["derecho"] < 0.6, f"{k}: el objeto se tumba"
            continue
        assert v["cuantos"] == 1 and v["vuelve"] < 1e-4, k
        assert v["mano"] == (libres if len(libres) == 1 else ("L" if gesto == "ge__reloj" else "R")), k
        assert v["dos"] == (gesto in dos_manos and libres == "LR"), k
    assert r["ge__otear:LR"]["alto"] > 1.6 and abs(r["ge__otear:LR"]["giroCabeza"]) > 0.3, "la mano en la frente y la cabeza barre"
    assert r["ge__reloj:LR"]["abajo"] > 0.35 and r["ge__reloj:LR"]["delante"] > 0.2, "mira hacia abajo, a la muñeca"


def test_el_brazo_sale_del_hombro(porte):
    """27/12 «los brazos se mueven fatal, no desde el hombro»: al subir la mano la clavícula sube con ella; con el brazo bajo, quieta."""
    h = porte["hombro"]
    assert h["visera"] > 0.2 and h["visera"] > 3 * h["bolsillo"], h


def test_con_la_gaita_suelta_una_mano_y_todos_los_gestos_se_hacen(porte):
    assert porte["gaita"], porte
    for k, v in porte["gaita"].items():
        assert v == {"mano": "R", "suelta": True}, k


def test_los_gestos_del_menu_se_hacen_lleve_lo_que_lleve(porte):
    """Cada gesto del menú, o es un rato (cuerpo entero) o un clip; con las dos manos llenas, solo asentir y negar van sin manos."""
    cat = (MIXAMO / "catalogo.ts").read_text(encoding="utf-8")
    menu = set(re.findall(r"clip: '(ge__\w+)'", cat))
    assert menu - set(porte["conLoQueLleva"]) == {"ge__head_nod_yes", "ge__shaking_head_no"}


def test_lo_que_lleva_puesto_decide_el_porte(porte):
    e = porte["elegido"]
    assert e["Ch02:"] == ["espalda", "agarra"]
    assert e["Ch02:mochila"] == ["tirante", "tirante"], "con mochila, las manos no la atraviesan: van a los tirantes"
    assert e["Ch37:mochila_dia"] == ["tirante", None]
    assert e["Ch02:mochila_vikinga"] == [None, None]
    assert e["Ch01:cantimplora"] == [None, "cadera"] and e["Ch01:cabaza"] == ["cadera", None]
    assert e["Ch01:capa_agua,mochila"] == [None, None], "bajo la capa, los brazos caídos"
    assert e["Ch99:"] == [None, None]


def test_los_diez_tienen_porte_y_casi_todos_distinto(porte):
    assert len(porte["todos"]) == 10 and porte["distintos"] >= 8


def test_el_detalle_de_cerca_encaja_con_los_programas_de_three():
    """Si three.js cambia el nombre de un trozo, el reemplazo no haría nada y nadie se enteraría."""
    texto = (MIXAMO / "realismo.ts").read_text(encoding="utf-8")
    trozos = RAIZ / "frontend" / "node_modules" / "three" / "src" / "renderers" / "shaders"
    if not trozos.exists():
        pytest.skip("faltan las dependencias del frontend")
    fisico = (trozos / "ShaderLib" / "meshphysical.glsl.js").read_text(encoding="utf-8")
    usados = set(re.findall(r"'(#include <\w+>)'", texto))
    assert {"#include <map_fragment>", "#include <normal_fragment_maps>", "#include <opaque_fragment>"} <= usados
    assert all(t in fisico for t in usados), usados
    luces = (trozos / "ShaderChunk" / "lights_fragment_begin.glsl.js").read_text(encoding="utf-8")
    assert "geometryViewDir" in luces and "vRcE" in (MIXAMO / "motor" / "look.ts").read_text(encoding="utf-8")


def test_el_detalle_solo_va_en_la_tienda_y_la_ficha():
    """En el mapa un cuerpo mide 60 px: allí sólo gastaría batería."""
    usan = [f.name for f in MIXAMO.rglob("*.ts") if "detalleDeCerca(" in f.read_text(encoding="utf-8") and f.name != "depuracion.ts"]
    assert sorted(usan) == ["escenaTienda.ts", "realismo.ts"]


def test_a_la_espalda_una_mano_coge_la_otra():
    """28/12: las dos abiertas y en espejo eran dos abanicos cruzados. Una suelta y, por delante de ella, la que agarra."""
    src = (MIXAMO / "motor/motor.ts").read_text(encoding="utf-8")
    pose = {n: src.split(f"  {n}: {{", 1)[1].split("}", 1)[0] for n in ("espalda", "agarra")}
    num = lambda n, k: float(re.search(rf"\b{k}: (-?[\d.]+)", pose[n])[1])
    assert num("espalda", "puno") >= 0.4 and num("agarra", "puno") >= 0.7, "los dedos, cerrados"
    assert num("espalda", "z") - num("agarra", "z") >= 0.03, "la que agarra va pegada al cuerpo"
    for quien in ("Ch02", "Ch23"):
        assert f"{quien}: {{ brazos: ['espalda', 'agarra']" in src


def test_el_recogido_de_carme_no_es_del_color_de_la_piel():
    """28/12: de espaldas en el mapa parecia una cara sin rasgos. «Original» lleva un castano; los demas tonos, los de siempre."""
    cat = (MIXAMO / "catalogo.ts").read_text(encoding="utf-8")
    tono = re.search(r"PELO_DE_SERIE.*Ch26: C\('Original', 'Orixinal', '#(\w{6})'", cat)[1]
    assert max(int(tono[i:i + 2], 16) for i in (0, 2, 4)) < 0xA0
    assert "hair: colorDePelo(a)" in (MIXAMO / "avatar.ts").read_text(encoding="utf-8")
