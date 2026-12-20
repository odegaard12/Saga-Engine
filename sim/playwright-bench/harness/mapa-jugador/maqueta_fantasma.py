"""20/12: maqueta (sin tocar el juego) de «fantasma»: lo que el nodo tapa de un cuerpo se ve como sombra translúcida encima del nodo."""
from PIL import Image, ImageChops, ImageFilter
from pw import SALIDA, URL, abrir, esperar
vistas = [(19.6, 45), (19.6, 270), (18.2, 45)]
with abrir(URL, cpu=4) as pag:
    esperar(25000)
    for i, (z, g) in enumerate(vistas):
        pag.evaluate("window.__h.ponerSiluetas && window.__h.ponerSiluetas()")
        pag.evaluate(f"async () => {{ const m = window.__sagaMapa, c = window.__h.yo(); m.jumpTo({{ center: [c.lon, c.lat], zoom: {z}, pitch: 60, bearing: {g} }}); await new Promise(o => setTimeout(o, 1800)) }}")
        pag.screenshot(path=str(SALIDA / f"con{i}.png"))
        pag.evaluate("window.__h.quitarSiluetas()"); esperar(1500)
        pag.screenshot(path=str(SALIDA / f"sin{i}.png"))
        pag.evaluate("window.__h.ponerSiluetas()"); esperar(800)
paneles = []
for i in range(len(vistas)):
    con = Image.open(SALIDA / f"con{i}.png").convert("RGB"); sin = Image.open(SALIDA / f"sin{i}.png").convert("RGB")
    dif = ImageChops.difference(con, sin).convert("L").point(lambda v: 255 if v > 40 else 0).filter(ImageFilter.MaxFilter(3))
    tinte = Image.blend(con, Image.new("RGB", con.size, (20, 40, 35)), 0.5)
    fantasma = Image.composite(tinte, con, dif)
    w, h = con.size; caja = (0, int(h * 0.1), w, int(h * 0.62))
    paneles += [con.crop(caja), fantasma.crop(caja)]
W, H = paneles[0].size
m = Image.new("RGB", (W * 2, H * len(vistas)), "white")
for k, p in enumerate(paneles): m.paste(p, ((k % 2) * W, (k // 2) * H))
m = m.resize((m.width // 2, m.height // 2), Image.LANCZOS); m.save(SALIDA / "maqueta_fantasma.png"); print(m.size)
