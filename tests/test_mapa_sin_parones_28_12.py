"""28/12: lo que paraba el mapa al entrar en 3D (medido con diez jugadores).

- Un lienzo que se lee con `getImageData` y vive en la grafica obliga a esperar a que esta acabe todo: 200-550 ms cada vez.
- three pinta en dos pasadas lo transparente a dos caras y rehace el material dos veces en cada fotograma.
- Leer el registro de cada programa (`checkShaderErrors`) espera a que compile, con el mapa parado.
"""

import re
from pathlib import Path

PLAYER = Path(__file__).resolve().parents[1] / "frontend/src/player"
NODOS = (PLAYER / "components/nodosTresD.ts").read_text(encoding="utf-8")
BOLA = (PLAYER / "components/bolaRenderizada.ts").read_text(encoding="utf-8")


def test_los_lienzos_del_mapa_que_se_leen_viven_en_memoria_normal():
    sueltos = []
    for carpeta in ("avatares", "components/mapa"):
        for f in (PLAYER / carpeta).rglob("*.ts"):
            src = f.read_text(encoding="utf-8")
            if "getImageData" in src and re.search(r"getContext\('2d'\)", src):
                sueltos.append(f.name)
    assert not sueltos, f"sin willReadFrequently: {sueltos}"
    texturas = (PLAYER / "avatares3d/mixamo/texturasDeMapa.ts").read_text(encoding="utf-8")
    assert len(re.findall(r"getImageData", texturas.split("function conAlfa")[1])) == len(re.findall(r"lienzo\(img, lado, true", texturas))


def test_el_volcado_va_en_una_pasada_y_se_compila_al_poner_la_capa():
    material = NODOS.split("const materialVolcado")[1].split("const escenaVolcado")[0]
    assert "forceSinglePass: true" in material
    alta = NODOS.split("onAdd(m, gl) {")[1].split("lucesPuestas = true")[0]
    assert "renderer.compile(escenaVolcado, camaraVolcado)" in alta
    assert "renderer.debug.checkShaderErrors = false" in alta
    assert "renderer.debug.checkShaderErrors = false" in BOLA


def test_hornear_un_nodo_no_borra_su_programa():
    # three borra el programa con su ultimo material: se conserva uno de cada, y cada imagen no lo recompila.
    liberar = BOLA.split("function liberar(")[1].split("\n}")[0]
    assert "programasConservados.add(programa)" in liberar and "else m.dispose()" in liberar


def test_el_verde_del_panel_tambien_en_su_version_rgb():
    css = (PLAYER.parent / "admin/styles/admin-r5.css").read_text(encoding="utf-8")
    raiz = css.split(".saga-admin-shell,\n.admin-root {")[1].split("}")[0]
    assert "--a-acento-rgb: 123, 227, 160" in raiz, "sin el, halos y degradados del panel salen en azul"
