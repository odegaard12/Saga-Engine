# -*- coding: utf-8 -*-
"""¿Se tiñe el mapa de cerca? (14/12, iPhone: «en 2D el mapa se ve MORADO hasta que desamplío más»).

Color medio del LIENZO del mapa (sin la interfaz, que es HTML) en 2D y en 3D de Z0 a Z1, en dos sitios: junto a ti (las
teselas de cerca del plan) y lejos del trazado (fuera del plan: ahí la capa de cerca pone su PNG vacío). El satélite del
arnés es verde: `azul` = B − (R+G)/2 por encima de 0 es tinte. Guarda: en 2D, ningún zoom con más azul que el 3D del
mismo sitio y zoom + MARGEN. Captura del peor 2D de z19 en adelante (SALIDA/morado-<ETIQUETA>-2d-*.png).
Con el servidor del arnés en CERCA_VACIA=azul, las z19 llegan como las da un service worker VIEJO con la red lenta.

  GPU=1 DPR=1 ZOOMS=14,15,16,17,18,18.5,19,19.5,20 MARGEN=12 SALIDA=carpeta ETIQUETA=antes|despues
"""
import base64
import json
import os
import sys
from pathlib import Path

from pw import URL, abrir, esperar

ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "14,15,16,17,18,18.5,19,19.5,20").split(",")]
MARGEN = float(os.environ.get("MARGEN", "12"))
ETIQUETA = os.environ.get("ETIQUETA", "x")
SAL = Path(os.environ.get("SALIDA", "out"))
SAL.mkdir(parents=True, exist_ok=True)

# Media de la mitad central del lienzo (fuera los bordes y, en 3D, el cielo de arriba).
MEDIA = r"""async () => {
  const m = window.__sagaMapa
  const url = await new Promise((res) => {
    m.once('render', () => res(m.getCanvas().toDataURL('image/png')))
    m.triggerRepaint()
    setTimeout(() => res(m.getCanvas().toDataURL('image/png')), 4000)
  })
  const im = new Image(); im.src = url; await im.decode()
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0)
  const d = x.getImageData(Math.floor(im.width / 4), Math.floor(im.height * 0.4), Math.floor(im.width / 2), Math.floor(im.height * 0.4)).data
  let r = 0, g = 0, b = 0, a = 0, n = 0
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; n++ }
  return { r: r / n, g: g / n, b: b / n, a: a / n, png: url.split(',')[1] }
}"""


def medir(pag, centro, z):
    pag.evaluate("([c, z]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z }); return 0 }", [centro, z])
    esperar(1800)
    m = pag.evaluate(MEDIA)
    m["azul"] = round(m["b"] - (m["r"] + m["g"]) / 2, 1)
    return m


def main():
    filas, peor = [], None
    with abrir(f"{URL}&nivel=4&tresd=0", cpu=1) as pag:
        esperar(5000)
        yo = pag.evaluate("() => window.__h.yo()")
        sitios = {"cerca": [yo["lon"], yo["lat"]], "lejos": [yo["lon"] + 0.02, yo["lat"] + 0.02]}
        for tresd in (False, True):
            pag.evaluate(f"window.__h.setTresD({'true' if tresd else 'false'})")
            esperar(3000)
            for sitio, c in sitios.items():
                for z in ZOOMS:
                    m = medir(pag, c, z)
                    fila = {"vista": "3d" if tresd else "2d", "sitio": sitio, "z": z, "rgb": [round(m[k]) for k in "rgb"], "alfa": round(m["a"]), "azul": m["azul"]}
                    filas.append(fila)
                    print(fila, flush=True)
                    if not tresd and z >= 19 and (peor is None or m["azul"] > peor[0]):
                        peor = (m["azul"], f"{sitio}-z{z:g}", m["png"])
    if peor:
        (SAL / f"morado-{ETIQUETA}-2d-{peor[1]}.png").write_bytes(base64.b64decode(peor[2]))
    tres = {(f["sitio"], f["z"]): f["azul"] for f in filas if f["vista"] == "3d"}
    malos = [f for f in filas if f["vista"] == "2d" and f["azul"] > tres[(f["sitio"], f["z"])] + MARGEN]
    (SAL / f"morado-{ETIQUETA}.json").write_text(json.dumps({"filas": filas, "malos": malos}, indent=1))
    print("MORADO" if malos else "OK", len(malos), "zooms teñidos en 2D", flush=True)
    sys.exit(1 if malos else 0)


main()
