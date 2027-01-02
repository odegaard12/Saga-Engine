"""De los PNG de animados.py al WebP animado de cada juego: python animados_webp.py <carpeta de los PNG> <carpeta de destino> [juego...]"""
import os, sys
from PIL import Image, ImageChops, ImageFilter
SAL, DES, *QUE = sys.argv[1:]
ANCHO, CALIDAD = int(os.environ.get('ANCHO', 320)), int(os.environ.get('CALIDAD', 55))
# El orden en que se ven los fotogramas y cuánto dura cada uno (ms). Los que se repiten no se dibujan dos veces.
PASOS = {
    "laberinto": [(k, 95) for k in range(16)],
    "eco": [(k, 70) for k in range(16)],
    "mastermind": [(0, 500)] + [(k, 90 if k % 2 else 190) for k in range(1, 8)] + [(8, 420), (9, 60), (10, 60), (11, 60), (12, 60), (8, 380), (13, 90)],
    "dudo": [(0, 900)] + [(k, 70) for k in range(1, 6)] + [(6, 1300)] + [(k, 60) for k in range(5, 0, -1)],
    "banderas": [(k, 520 if k % 4 == 0 else 75) for k in range(16)],
    "partido": [(0, 800), (1, 70), (2, 70), (3, 70), (4, 110), (5, 1400), (3, 70), (2, 70), (1, 70)],
    "tres_llaves": [(0, 600)] + [(k, 230 if k % 3 == 0 else 95) for k in range(1, 10)] + [(10, 1300)],
}
for q in QUE or PASOS:
    fot = {k: Image.open(f"{SAL}/{q}_{k:02d}.png").convert("RGBA") for k, _ in PASOS[q]}
    c = [f.getbbox() for f in fot.values()]
    caja = (min(x[0] for x in c), min(x[1] for x in c), max(x[2] for x in c), max(x[3] for x in c))
    tira = [fot[k].crop(caja) for k, _ in PASOS[q]]
    tira = [f.resize((ANCHO, round(f.height * ANCHO / f.width)), Image.LANCZOS) for f in tira]
    # Lo que no se mueve se copia del fotograma anterior: el ruido del render hacía distintos todos los píxeles y pesaba el doble.
    for i in range(1, len(tira)):
        r, g, b, a = ImageChops.difference(tira[i], tira[i - 1]).split()
        cambia = ImageChops.lighter(ImageChops.lighter(r, g), ImageChops.lighter(b, a)).point(lambda v: 255 if v > 14 else 0)
        tira[i] = Image.composite(tira[i], tira[i - 1], cambia.filter(ImageFilter.MaxFilter(5)))
    ruta = f"{DES}/{q}_anda.webp"
    tira[0].save(ruta, save_all=True, append_images=tira[1:], duration=[d for _, d in PASOS[q]], loop=0, quality=CALIDAD, alpha_quality=70, method=6, minimize_size=True)
    print(q, tira[0].size, len(tira), os.path.getsize(ruta))
