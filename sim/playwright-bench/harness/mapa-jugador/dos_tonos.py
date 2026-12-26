"""25/12: el corte de tono entre las dos fotos (servir el banco con DOS_FOTOS=1). TONO=0 quita el de la capa de fondo antes de la primera vista (con relieve,
MapLibre no repinta lo ya pintado al cambiar el color). Imprime el color medio de la banda lejana y de la cercana, y los niveles que se pintan."""
import io, os
from PIL import Image
from pw import URL, abrir
with abrir(f"{URL}&nivel=9&tresd=1&esc=0&campo=1", cpu=1) as pag:
    if os.environ.get("TONO") == "0":
        pag.evaluate("() => { const m = window.__sagaMapa; m.setPaintProperty('saga-raster-fondo-capa', 'raster-contrast', 0); m.setPaintProperty('saga-raster-fondo-capa', 'raster-brightness-min', 0); return 0 }")
    ir = "() => { const y = window.__h.yo(); window.__sagaMapa.jumpTo({ center: [y.lon, y.lat], zoom: 10, pitch: 60, bearing: 0 }); return 0 }"
    for _ in range(7):  # la cámara de entrada de la app vuelve a z17: se insiste hasta que se quede
        pag.wait_for_timeout(1500); pag.evaluate(ir); pag.wait_for_timeout(3000)
        if pag.evaluate("() => window.__sagaMapa.getZoom()") < 11: break
    pag.wait_for_timeout(3500)
    print(pag.evaluate("() => { const m = window.__sagaMapa, r = {zoom: m.getZoom()}, tm = m.style.tileManagers || m.style.sourceCaches; for (const k of ['saga-raster-fondo', 'saga-raster']) { r[k] = {}; for (const t of tm[k].getVisibleCoordinates()) r[k][t.canonical.z] = (r[k][t.canonical.z] || 0) + 1 } return r }"))
    im = Image.open(io.BytesIO(pag.screenshot())).convert("RGB")
w, h = im.size
banda = lambda a, b: im.crop((0, int(h * a), w, int(h * b))).resize((1, 1), Image.BOX).getpixel((0, 0))
a, b = banda(.02, .1), banda(.125, .175)
print("lejos", a, "cerca", b, "diferencia", sum(abs(p - q) for p, q in zip(a, b)) // 3)
im.save(f"out/dos_tonos_{os.environ.get('TONO', '1')}.png")
