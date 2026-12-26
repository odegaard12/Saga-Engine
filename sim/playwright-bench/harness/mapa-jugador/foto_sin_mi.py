"""25/12: la foto con el corro delante y detrás, y con TU cuerpo fuera de la pantalla: tiene que seguir. Uso: foto_sin_mi.py CARPETA"""
import json, os, sys
from pw import URL, abrir, esperar
D = f"out/{sys.argv[1]}"; os.makedirs(D, exist_ok=True)
with abrir(f"{URL}&nivel=9&tresd=1&mx=1&esc=siembra7&campo=1&fotos=2&fn=9", cpu=1) as pag:
    pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=45000)
    [b.evaluate("e => e.click()") for b in pag.get_by_text("×", exact=True).all()[:1]]; pag.add_style_tag(content="[data-saga-diagnostico],#saga-diagnostico{display:none!important}")
    f = pag.evaluate("() => { const y = window.__h.foto(); return [y.lon, y.lat] }")
    ir = lambda z, p, b, norte=0: pag.evaluate("([c,z,p,b,n]) => { window.__sagaMapa.jumpTo({ center: [c[0], c[1] + n / 111320], zoom: z, pitch: p, bearing: b }); return 0 }", [f, z, p, b, norte])
    ir(19.3, 55, 0); pag.wait_for_function("window.__sagaAvatares().mezcla('yo') === 1", timeout=40000); esperar(1500)
    for n, v in {"a_0": (19.3, 60, 0), "b_120": (19.3, 60, 120), "c_240": (18.6, 55, 240), "d_sin_mi": (19.5, 60, 180, 22)}.items():
        ir(*v); esperar(1200)
        d = pag.evaluate("() => ({ yo: window.__sagaAvatares().mezcla('yo'), m2d: window.__sagaMapa.getPaintProperty('saga-fotos-capa', 'icon-opacity') ?? null, cajas: window.__sagaCarteles().diagnostico().map((x) => x.caja && Object.values(x.caja).map(Math.round)) })")
        pag.screenshot(path=f"{D}/{n}.png"); print(n, json.dumps(d))
from PIL import Image
i = [Image.open(f"{D}/{x}.png").convert("RGB") for x in ("a_0", "b_120", "c_240", "d_sin_mi")]
i = [a.resize((a.width * 1000 // a.height, 1000)) for a in i]
o = Image.new("RGB", (sum(a.width for a in i), 1000)); x = 0
for a in i: o.paste(a, (x, 0)); x += a.width
o.save(f"{D}/hoja.jpg", quality=85)
