# -*- coding: utf-8 -*-
"""16/12: ¿es 100 % OPACA la tarjeta de la foto de campo (3D y 2D) y de su color? Mide el marco blanco (#f8fafc) y guarda capturas del lienzo.
  GPU=1 DPR=1 TRESD=1 ZOOMS=15,17,19 PITCH=60 SALIDA=carpeta ETIQUETA=x"""
import base64, json, os
from pathlib import Path
from pw import URL, abrir, esperar
Z = [float(z) for z in os.environ.get("ZOOMS", "15,17,19").split(",")]
P = float(os.environ.get("PITCH", "60")); T = os.environ.get("TRESD", "1")
SAL = Path(os.environ.get("SALIDA", "out")); ET = os.environ.get("ETIQUETA", "x")
SAL.mkdir(parents=True, exist_ok=True)
CAP = """async () => { const m = window.__sagaMapa; return await new Promise((r) => { m.once('render', () => r(m.getCanvas().toDataURL('image/png'))); m.triggerRepaint() }) }"""
# marco: píxeles casi blancos (r,g,b >= 200 y b>=r) cerca de la coordenada de la foto; se informa el color medio de los más claros
MED = """async ([url, px, py]) => {
  const im = new Image(); im.src = url; await im.decode()
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0)
  const k = im.width / window.__sagaMapa.getCanvas().clientWidth
  const d = x.getImageData(0, 0, im.width, im.height).data
  const lista = []
  for (let y = 0; y < im.height; y++) for (let xx = 0; xx < im.width; xx++) {
    if (Math.hypot(xx / k - px, y / k - py) > 90) continue
    const i = (y * im.width + xx) * 4
    if (d[i] > 225 && d[i+1] > 225 && d[i+2] > 225) lista.push([d[i], d[i+1], d[i+2]])
  }
  const n = lista.length || 1
  const m = [0,1,2].map((j) => Math.round(lista.reduce((a, q) => a + q[j], 0) / n))
  const mx = [0,1,2].map((j) => Math.max(...lista.map((q) => q[j]), 0))
  return { n: lista.length, medio: m, max: mx }
}"""
with abrir(f"{URL}&nivel=9&tresd={T}&esc=c1&fotos=2&campo=1&fn=3", cpu=1) as pag:
    esperar(25000)
    yo = pag.evaluate("() => window.__h.foto()")
    for z in Z:
        pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [z, P, [yo["lon"], yo["lat"]]])
        esperar(2500)
        if T == "1":
            pag.wait_for_function("(window.__sagaCarteles?.()?.diagnostico() ?? []).some((c) => c.caja)", timeout=90000)
            esperar(1500)
        png = pag.screenshot(path=str(SAL / f"{ET}-z{z}.png"), timeout=60000)
        url = "data:image/png;base64," + base64.b64encode(png).decode()
        p0 = pag.evaluate("([lo, la]) => { const q = window.__sagaMapa.project([lo, la]); return [q.x, q.y] }", [yo["lon"], yo["lat"]])
        print(z, json.dumps(pag.evaluate(MED, [url, p0[0], p0[1] - 30])), flush=True)
        cj = pag.evaluate("() => (window.__sagaCarteles?.()?.diagnostico() ?? []).map((c) => c.caja)")
        print("caja", json.dumps(cj), "punto", p0, flush=True)
