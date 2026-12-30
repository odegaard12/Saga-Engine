# -*- coding: utf-8 -*-
"""29/12/2026 (iPhone, 6.14.0): al pasar de 2D a 3D «se veía el antiguo icono de la foto en 3D y de repente apareció el nuevo»; «se ubica mal, no es 3D como los
nodos: hay que hacerlo igual, que a los personajes que pasan por detrás se les difumine».

La foto en la vista 3D es una pieza horneada con la misma cámara y la misma luz que los nodos (`renderizarSoporteDeFoto`), del mismo tamaño que ellos, y entra con
su propio fundido, sin esperar a los personajes. Bancos: cerca3d/toque_foto.py en sim/playwright-bench/harness/mapa-jugador."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
JUGADOR = RAIZ / "frontend/src/player"
COMPONENTES = JUGADOR / "components"


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8-sig")


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend/node_modules/three").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests/js/foto_en_3d_29_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_la_foto_cae_justo_en_el_hueco_del_marco(r):
    assert r["hueco"] < 0.01, "el hueco que calcula el sombreador es el que ve la cámara con la que se hornea"
    assert r["dentro"], "el marco cabe en la imagen y queda por encima de la peana"


def test_quien_esta_en_el_sitio_de_la_foto_no_la_tapa(r):
    """«La foto nunca puede ponerse encima de un personaje» y «me gusta mucho más ver la foto así elevada»."""
    assert min(r["libre"].values()) > 0, r["libre"]


def test_en_2d_la_foto_de_un_nodo_va_prendida_de_su_moneda(r):
    n = r["nodo2D"]
    for x, y in n["corrida"]:
        assert abs(x) < 0.1 and abs(y - 5.7) < 0.1, ("siempre abajo en la pantalla, a escala con la moneda y con su misma compensación", n["corrida"])
    # El número (±5,1 px de alto) y el tipo y el grupo (arriba) quedan libres; el ✓ va abajo a la derecha (desde 0,86·9 − 5 px).
    assert n["arriba"] > 5.1 and n["izquierda"] + n["lado"] / 2 < 6, n
    lejos = ((abs(n["izquierda"]) + n["lado"] / 2) ** 2 + (n["arriba"] + n["lado"]) ** 2) ** 0.5
    assert n["moneda"] < lejos <= n["alcance"] < lejos + 2, "la gente deja sitio a la moneda con su foto, con cualquier rumbo"
    m = leer(COMPONENTES / "MapSurfaceGL.tsx")
    assert "nodosConFotoRef.current.has(n.clave) ? Math.max(n.monedaPx, ALCANCE_DE_PRENDIDA_PX) : n.monedaPx" in m


def test_en_3d_cuelga_del_poste_de_su_nodo_a_cualquier_rumbo(r):
    for f in r["nodo3D"]:
        assert f["recta"], "se tapa y tapa con su nodo"
    a = [(round(f["x0"], 2), round(f["abajo"], 2), round(f["arriba"], 2)) for f in r["nodo3D"][1:]]
    assert len(set(a)) == 1, ("igual con cualquier rumbo y a escala con él", a)
    x0, abajo, _ = a[0]
    assert x0 > 22 and abajo > 36, "a la derecha de la moneda y por encima de las cabezas"
    assert r["nodo3DSinNodo"] is False, "sin nodo a la vista (o de mapa mudo) no hay foto que diga dónde está"
    m = leer(COMPONENTES / "MapSurfaceGL.tsx").replace("\r\n", "\n")
    assert ".map((nodo) => (esMudo(nodo) ? { lat: NaN, lon: NaN } : " in m, "las hechas junto a un mapa mudo, en su sitio y no en el del nodo"
    assert "{ clave: n.clave, ...sitioDe(n), props: n.silueta }" in m and "sitiosDeNodosRef.current = new Map(" in m, "con su nodo donde se dibuja, aunque otro lo aparte"


def test_entra_sin_esperar_a_los_personajes_y_siempre_hay_una_foto(r):
    v = r["vida"]
    assert 0 < v["entrada"] <= 700 and 0 < v["salida"] <= 700, v
    # Sin WebGL (o sin memoria) para hornear el soporte, la miniatura no se apaga y no se piden fotogramas en balde.
    assert r["sinSoporte"] == {"mezcla": 0, "hay": False, "espera": None}
    m = leer(COMPONENTES / "MapSurfaceGL.tsx")
    assert "visibles: () => conCartelesRef.current,\n" in m.replace("\r\n", "\n")
    fundido = m[m.index("const alPintarFotos = "):m.index("mapa.on('render', alPintarFotos)")]
    assert "const v = 1 - (cartelesRef.current?.mezcla() ?? 0)" in fundido and "requestAnimationFrame" not in fundido and "performance.now" not in fundido
    assert v["alAmpliar"] == 1, "ampliando dentro de la vista 3D no asoma antes la miniatura"
    assert v["otraSinCota"] == [1, 1, 33, 1], "una que llega sin su cota no echa a las demás"
    assert v["calma"][0] == 1 and 0 < v["calma"][1] < 1, "con «menos movimiento», al volver a 2D siempre hay una de las dos"


def test_se_prepara_en_2d_y_quieta_no_gasta(r):
    v = r["vida"]
    assert v["moviendo"] == [0, 0], "con el mapa moviéndose no se hornea ni se dibuja nada"
    assert v["quieta"] == [1, 1, None, 0], "quieta se estrena una vez (programa y texturas) y deja de pedir fotogramas"
    assert v["conImagen"] == [1, None], "y otra al llegar la foto"
    assert v["esperaQuieta"] is None, "en 3D y quieta, ningún fotograma"
    assert "for (const n of [1, 2, 3]) trabajos.push(() => renderizarSoporteDeFoto(n), () => renderizarSoporteDeFoto(n, true))" in leer(COMPONENTES / "MapSurfaceGL.tsx")
    assert v["soportes"] == [4, False, True], "un montón que crece no acumula soportes, y al recuperar la gráfica se estrena otra vez"


def test_tapa_y_se_tapa_como_un_nodo(r):
    v = r["vida"]
    color, silueta = v["orden"]
    # Tras las siluetas de los nodos (-100), antes de los fantasmas (-50) y de los cuerpos (0); a quien está delante lo pintan antes (-1000).
    assert -100 < color["orden"] < silueta["orden"] < -50
    assert color["color"] and not color["profundidad"], "no se cruza con nadie: sólo cuenta su silueta"
    assert not silueta["color"] and silueta["profundidad"] and silueta["plantilla"], "su silueta tapa y marca dónde se ve el fantasma"
    assert v["rectas"] == [[True] * 4], "y cada cuerpo decide con ella si va entero por delante o por detrás"
    assert color["pasaCon"] == silueta["pasaCon"] == [0, 1], "sólo donde no hay nadie delante: le cortaba la cabeza a quien pasaba por debajo"
    assert "...dondeNoHayNadieDelante()" in leer(COMPONENTES / "ocultarTrasNodos.ts"), "y la silueta del nodo, igual"
    k = r["marca"]
    assert k["sinTocar"][0] is False and k["delante"] == [True, 2, True, False] and k["luego"] is False
    assert k["sombra"] == [1, True, True], "la sombra, una sola vez por píxel: sin manchas donde se cruzan dos piezas"
    # El orden de los complementos es el de sus rectángulos: siluetas de nodos, fotos, cuerpos.
    m = leer(COMPONENTES / "MapSurfaceGL.tsx")
    assert m.index("anadirComplemento(carteles)") < m.index("anadirComplemento(comp)")


def test_esta_clavada_en_su_coordenada_y_se_toca_en_su_marco(r):
    v = r["vida"]
    assert v["punta"] == [200, 400]
    assert v["tocadas"] == ["a", None, None], "en el marco; ni al lado ni en el poste"


def test_el_poste_no_sale_de_nadie(r):
    """30/12, sobre la 6.15.1: «parece que somos la base, el palo sale de nosotros»."""
    p = r["poste"]
    assert p["vacio"] == p["lejos"] == {"x": 0, "y": 0} and p["sola"] == [0, 0], "sin nadie encima, en su coordenada exacta"
    assert p["tuyo"][0] >= 0.74 and p["tuyo"][1] < 0.9, "contigo encima, al lado y pegada"
    assert p["corro"] >= 0.6, "en un corro apretado, en el hueco que hay"
    assert p["seQueda"], "no cambia de sitio porque alguien pase cerca"
    assert 0 < p["saliendo"] < p["alLado"] and p["alIrse"] == p["alLado"], "se va andando, no de golpe, y ahí se queda"
    assert p["quieta"] is None, "y quieta no pide fotogramas"


def test_sale_del_suelo_al_acercarse(r):
    t = r["tamanos"]
    assert t[0] == t[1] == 0 and 0 < t[2] < t[3] and t[3:] == r["factores"], "desde donde hay cuerpos y enseguida del tamaño de los nodos"


def test_los_bordes_sin_filo_claro_y_lo_oscuro_sin_escalones():
    """La escena 3D se volcaba al mapa pasando a sRGB el color ya multiplicado por la cobertura: cada borde salía más claro (los personajes, «recortados»)."""
    n = leer(COMPONENTES / "nodosTresD.ts")
    assert "objetivo.texture.colorSpace = THREE.SRGBColorSpace" in n
    v = n[n.index("const materialVolcado = "):n.index("const escenaVolcado")]
    assert "premultipliedAlpha: true" in v and "diffuseColor.rgb /= max(diffuseColor.a, 0.001);" in v
    assert re.search(r"alphaToCoverage: true", leer(COMPONENTES / "ocultarTrasNodos.ts")), "las siluetas, sin dientes de sierra"
