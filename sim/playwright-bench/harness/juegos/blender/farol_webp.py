"""De los PNG de farol.py a los WebP del juego: python farol_webp.py <carpeta de los PNG> <carpeta de destino>"""
import sys
from PIL import Image, ImageChops, ImageFilter
SAL, DES = sys.argv[1:3]
VUELTA = 16
abre = lambda n: Image.open(f"{SAL}/{n}.png").convert("RGBA")
apagado, encendido = abre("farol_apagado"), abre("farol_encendido")
L = apagado.width
CAJA = tuple(round(v * L) for v in (0.05, 0.10, 0.95, 1.0))  # cuadrado: el farol con su base, y aire para el resplandor


def con_resplandor(im):
    """El halo cálido de la bombilla: lo que brilla en la imagen encendida, desenfocado y detrás."""
    luz = ImageChops.subtract(im.convert("L"), apagado.convert("L")).point(lambda v: min(255, v * 3))
    c = tuple(round(v * L) for v in (0.3, 0.28, 0.7, 0.62))  # sólo el cristal: lo que alumbra la base no da halo
    cristal = Image.new("L", im.size, 0); cristal.paste(luz.crop(c), c[:2]); luz = cristal
    halo = ImageChops.lighter(luz.filter(ImageFilter.GaussianBlur(L * 0.035)), luz.filter(ImageFilter.GaussianBlur(L * 0.09)).point(lambda v: min(255, int(v * 1.5))))
    fondo = Image.new("RGBA", im.size, (255, 196, 92, 0)); fondo.putalpha(halo.point(lambda v: int(max(0, v - 8) * 0.85)))
    fuera = Image.alpha_composite(fondo, im)
    return Image.alpha_composite(fuera, Image.merge("RGBA", (*Image.new("RGB", im.size, (255, 214, 140)).split(), halo.point(lambda v: int(max(0, v - 8) * 0.22)))))


def guarda(im, n, q=82):
    im.save(f"{DES}/{n}.webp", quality=q, method=6, alpha_quality=90); print(n, im.size)


guarda(apagado.crop(CAJA), "farol_apagado")
guarda(con_resplandor(encendido).crop(CAJA), "farol_encendido")
fot = [abre(f"manivela_{k:02d}").crop(CAJA) for k in range(VUELTA)]
c = [f.getbbox() for f in fot]
m = 3
b = (min(x[0] for x in c) - m, min(x[1] for x in c) - m, max(x[2] for x in c) + m, max(x[3] for x in c) + m)
an, al = b[2] - b[0], b[3] - b[1]
tira = Image.new("RGBA", (an * VUELTA, al))
for k, f in enumerate(fot):
    tira.paste(f.crop(b), (an * k, 0))
guarda(tira, "farol_manivela", 78)
lado = CAJA[2] - CAJA[0]
print("manivela en %% del cuadro: left %.2f top %.2f width %.2f height %.2f" % tuple(100 * v / lado for v in (b[0], b[1], an, al)))
mv = abre("movil"); guarda(mv.crop(mv.getbbox()), "farol_movil")
