# -*- coding: utf-8 -*-
"""3/12: en la pantalla de la clave NADA se pisa ni se corta, en ningún tamaño habitual.

Mide rectángulos (no a ojo) con un navegador de verdad (Playwright, Chromium emulado, sin servidor: sirve el `dist` ya
compilado y contesta 401 a /api/config para que salga la pantalla de la clave). Si falta Playwright o el `dist`
(`frontend/dist`, o el que diga SAGA_DIST_PRUEBA), el test se salta.

Zonas: logo, título, casillas, ayuda o error, botón, etiqueta del botón, teclado y enlace de emergencia. Comprueba:
- ningún par de zonas visibles se solapa;
- casillas, botón y teclado se ven siempre (el logo y la ayuda son los que se pliegan primero);
- nada sale del ancho de la pantalla y ningún texto se corta por los lados;
- sin scroll cuando la altura lo permite (en horizontal bajo o con texto ×1,3 hay scroll ordenado, sin tapar nada).
Tamaños: 320, 360, 375, 390, 414 y 430 de ancho, alturas bajas (320×568, 375×667, 360×640), con y sin barra del navegador,
texto agrandado ×1,3, zona segura de la web app instalada y horizontal.
"""
import json
import os
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
DIST = Path(os.environ.get("SAGA_DIST_PRUEBA") or RAIZ / "frontend" / "dist")

playwright_sync = pytest.importorskip("playwright.sync_api")

ZONAS = {
    "logo": ".puerta-emblema",
    "titulo": ".puerta-titulo",
    "casillas": ".puerta-fichas",
    "ayuda": ".puerta-ayuda, .puerta-error",
    "boton": ".puerta-redondo",
    "etiqueta": ".puerta-etiqueta",
    "teclado": ".puerta-teclas",
    "socorro": "[data-puerta-socorro]",
}
SIEMPRE = ("casillas", "boton", "teclado", "socorro")

#: (ancho, alto): verticales con y sin barra del navegador, bajas, y horizontales.
TAMANOS = [
    (320, 568), (360, 640), (375, 667), (360, 800), (375, 812), (390, 844), (414, 896), (430, 932),
    (390, 754), (414, 790), (320, 480),
    (568, 320), (667, 375), (800, 360), (844, 390), (932, 430),
]
MEDIR = """
(zonas) => {
  const forma = document.querySelector('.puerta-forma')
  const salida = {rects: {}, recortes: [], scroll: forma.scrollHeight - forma.clientHeight, ancho: innerWidth, alto: innerHeight,
                  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth}
  for (const [nombre, sel] of Object.entries(zonas)) {
    const e = document.querySelector(sel)
    if (!e || getComputedStyle(e).display === 'none') continue
    const r = e.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    salida.rects[nombre] = [r.left, r.top, r.right, r.bottom]
    if (['titulo', 'ayuda', 'etiqueta', 'socorro'].includes(nombre) && e.scrollWidth > e.clientWidth + 1) salida.recortes.push(nombre)
  }
  return salida
}
"""
AGRANDAR = """
() => {
  for (const e of document.querySelectorAll('main *')) {
    const f = parseFloat(getComputedStyle(e).fontSize)
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) e.style.fontSize = f * 1.3 + 'px'
  }
}
"""
ZONA_SEGURA = ".puerta-forma{padding-top:calc(47px + 18px)!important;padding-bottom:calc(34px + 14px)!important}"


def _solapan(a, b):
    ancho = min(a[2], b[2]) - max(a[0], b[0])
    alto = min(a[3], b[3]) - max(a[1], b[1])
    return ancho > 1 and alto > 1


def analizar(medida: dict, ancho: int, alto: int, con_scroll_permitido: bool) -> list[str]:
    """Los problemas de una medida (lista vacía = bien)."""
    fallos = []
    rects = medida["rects"]
    nombres = list(rects)
    for i, a in enumerate(nombres):
        for b in nombres[i + 1:]:
            if _solapan(rects[a], rects[b]):
                fallos.append(f"se solapan {a} y {b}: {rects[a]} / {rects[b]}")
    for z in SIEMPRE:
        if z not in rects:
            fallos.append(f"no se ve {z}")
    for z, r in rects.items():
        if r[0] < -0.5 or r[2] > ancho + 0.5:
            fallos.append(f"{z} sale por los lados: {r}")
    if medida["overflowX"] > 0:
        fallos.append(f"scroll horizontal de {medida['overflowX']} px")
    if medida["recortes"]:
        fallos.append(f"texto cortado: {medida['recortes']}")
    if medida["scroll"] > 1 and not con_scroll_permitido:
        fallos.append(f"hace scroll ({medida['scroll']} px) y debería caber")
    if medida["scroll"] <= 1:
        for z in SIEMPRE:
            if z in rects and (rects[z][1] < -0.5 or rects[z][3] > alto + 0.5):
                fallos.append(f"{z} sale por arriba o abajo sin haber scroll: {rects[z]}")
    return fallos


@pytest.fixture(scope="module")
def navegador():
    if not (DIST / "index.html").exists():
        pytest.skip("sin frontend/dist compilado (o SAGA_DIST_PRUEBA)")
    with playwright_sync.sync_playwright() as p:
        try:
            b = p.chromium.launch(args=["--disable-gpu"])
        except Exception as e:  # sin Chromium instalado
            pytest.skip(f"sin Chromium de Playwright: {e}")
        yield b
        b.close()


def _abrir(navegador, ancho, alto):
    ctx = navegador.new_context(viewport={"width": ancho, "height": alto}, is_mobile=True, has_touch=True, device_scale_factor=1, locale="es-ES")

    def servir(route):
        ruta = route.request.url.split("saga.test", 1)[1].split("?")[0].split("#")[0]
        if ruta.startswith("/api/"):
            return route.fulfill(status=401, content_type="application/json", body=json.dumps({"detail": "mission key required"}))
        f = DIST / ruta.lstrip("/")
        if ruta != "/" and f.is_file():
            return route.fulfill(path=str(f))
        return route.fulfill(path=str(DIST / "index.html"), content_type="text/html")

    ctx.route("http://saga.test/**", servir)
    page = ctx.new_page()
    page.goto("http://saga.test/", wait_until="commit")
    page.wait_for_selector(".puerta-teclas", timeout=45000)
    page.wait_for_timeout(600)
    return ctx, page


@pytest.mark.parametrize("ancho,alto", TAMANOS)
@pytest.mark.parametrize("variante", ["normal", "texto130", "web_app", "con_clave", "error"])
def test_nada_se_pisa(navegador, ancho, alto, variante):
    ctx, page = _abrir(navegador, ancho, alto)
    try:
        if variante == "web_app":
            page.add_style_tag(content=ZONA_SEGURA)
        if variante in ("con_clave", "error"):
            for c in "ACDEF34MQR":
                page.locator(f'button[aria-label="{("número " if c.isdigit() else "letra ") + c}"]').tap()
        if variante == "error":
            page.route("**/api/mission/unlock", lambda route, *_: route.fulfill(status=403, content_type="application/json", body=json.dumps({"detail": "wrong mission password"})))
            page.locator(".puerta-redondo").tap()
            page.wait_for_selector(".puerta-error", timeout=10000)
        if variante == "texto130":
            page.evaluate(AGRANDAR)
        page.wait_for_timeout(300)
        medida = page.evaluate(MEDIR, ZONAS)
        horizontal_bajo = ancho > alto and alto < 560
        # con texto agrandado o en horizontal bajo (y con zona segura en alturas justas) se admite scroll ordenado
        permitido = variante in ("texto130", "web_app") or horizontal_bajo or alto < 600
        fallos = analizar(medida, ancho, alto, permitido)
        assert not fallos, f"{ancho}x{alto} {variante}: " + "; ".join(fallos)
    finally:
        ctx.close()


def test_el_analisis_detecta_un_solape_y_un_recorte():
    # el propio medidor tiene que fallar cuando algo se pisa (si no, los tests de arriba no valdrían nada)
    mala = {"rects": {"casillas": [10, 100, 300, 160], "boton": [100, 150, 160, 210], "teclado": [0, 300, 320, 500], "socorro": [50, 520, 270, 560]},
            "recortes": ["etiqueta"], "scroll": 0, "ancho": 320, "alto": 568, "overflowX": 0}
    fallos = analizar(mala, 320, 568, False)
    assert any("se solapan casillas y boton" in f for f in fallos) and any("texto cortado" in f for f in fallos)
    buena = {"rects": {"casillas": [10, 100, 300, 160], "boton": [100, 170, 160, 230], "teclado": [0, 300, 320, 500], "socorro": [50, 520, 270, 560]},
             "recortes": [], "scroll": 0, "ancho": 320, "alto": 568, "overflowX": 0}
    assert analizar(buena, 320, 568, False) == []
