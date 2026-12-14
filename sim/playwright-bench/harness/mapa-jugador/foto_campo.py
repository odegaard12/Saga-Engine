# -*- coding: utf-8 -*-
"""¿Queda CLAVADA la FOTO DE CAMPO (la tarjeta cuadrada del disparo) a su coordenada con cualquier zoom, rumbo e inclinación, en 2D y en 3D?

Escena: `fotos=2&campo=1` del arnés (una foto en TU sitio, en campo abierto, a >100 m de todo nodo) y `esc=1` (un compañero a 3 m).
Por vista (zoom x rumbo x inclinación) captura el lienzo con y sin la capa `saga-fotos-capa` y mide la tarjeta (la diferencia):
  - `ex`, `ey`: la PUNTA de la chincheta con brazo (14/12; se saca del centro de la tarjeta menos el brazo de la dirección elegida, `dir`), menos `map.project(coordenada de la foto)` (px CSS). Clavada = 0 (<= 2 px).
  - `suelo_m`: a cuántos metros del suelo de la coordenada cae ese punto (`map.unproject`, con el relieve si lo hay).
  - `jx`, `jy`: lo mismo respecto a `map.project(tu posición)` (la foto está en tu sitio: debe dar lo mismo que `ex`, `ey`).

  GPU=1 DPR=1 TRESD=0|1 ANTES=0|1 ZOOMS=13,16,19.5 PITCHS=0,45,65 RUMBOS=0,90,180,270,37 SALIDA=carpeta ARNES=http://127.0.0.1:PUERTO/index.html?v=1&depurar-mapa=1
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "13,16,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45,65").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0,90,180,270,37").split(",")]
TRESD = os.environ.get("TRESD", "0")
ANTES = os.environ.get("ANTES") == "1"
CAPA = "saga-fotos-capa"
ANCLA = Path(__file__).with_name("ancla.py").read_text(encoding="utf-8")
import re  # noqa: E402

JS = re.search(r'JS = r"""(.*?)"""', ANCLA, re.S).group(1)

MEDIR = r"""async ([capa, lon, lat, antes]) => {
  const m = window.__sagaMapa, A = window.__ancla
  const kLon = 111320 * Math.cos(lat * Math.PI / 180)
  const p0 = m.project([lon, lat])
  const yo = window.__h.yo(), py = m.project([yo.lon, yo.lat])
  // sólo la capa de fotos a la vista: retratos y nodos tapan parte de la tarjeta (el retrato va centrado en el mismo punto)
  const otras = m.getStyle().layers.filter((l) => l.type === 'symbol' && l.id !== capa && m.getLayoutProperty(l.id, 'visibility') !== 'none').map((l) => l.id)
  for (const o of otras) m.setLayoutProperty(o, 'visibility', 'none')
  const op = m.getPaintProperty(capa, 'icon-opacity')
  m.setPaintProperty(capa, 'icon-opacity', 0); await new Promise((r) => setTimeout(r, 500))
  const base = await A.cap()
  m.setPaintProperty(capa, 'icon-opacity', op); await new Promise((r) => setTimeout(r, 500))
  const con = await A.cap()
  for (const o of otras) m.setLayoutProperty(o, 'visibility', 'visible')
  // 14/12: chincheta CON BRAZO. La punta no se ve sola: se mide el centro de la tarjeta (el naranja de la foto del banco) y se le resta
  // lo que el brazo la separa de la punta (BRAZO_FOTO_PX x tamano en la dirección `dir` elegida): lo que queda es la deriva de la PUNTA.
  const D = await A.datos(con), k = D.width / m.getCanvas().clientWidth
  let sx = 0, sy = 0, n = 0, x0 = 1e9, x1 = -1e9
  for (let y = 0; y < D.height; y++) for (let x = 0; x < D.width; x++) {
    const i = (y * D.width + x) * 4, r = D.data[i], g = D.data[i + 1], b = D.data[i + 2]
    if (r > 150 && g < 110 && b < 70 && Math.hypot(x / k - p0.x, y / k - p0.y) < 125) { sx += x; sy += y; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x) }
  }
  if (!n) return null
  const cx = sx / n / k, cy = sy / n / k, tamano = (x1 - x0 + 1) / k / 42
  const dir = (m.queryRenderedFeatures({ layers: [capa] })[0] || { properties: { dir: 0 } }).properties.dir
  const U = [[1, 0], [-1, 0], [Math.SQRT1_2, -Math.SQRT1_2], [-Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2], [0, -1], [0, 1]][dir]
  const tx = cx - U[0] * 100 * tamano, ty = cy - U[1] * 100 * tamano
  const u = m.unproject([tx, ty])
  return { ex: tx - p0.x, ey: ty - p0.y, dir, jx: tx - py.x, jy: ty - py.y,
           suelo_m: Math.hypot((u.lng - lon) * kLon, (u.lat - lat) * 111320), tamano }
}"""


def main():
    url = f"{URL}&nivel=9&tresd={TRESD}&esc=1&fotos=2&campo=1"
    filas = []
    with abrir(url, cpu=2) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(6000)
        # el estilo del banco real trae la capa con `foto-f1`; esperar a que su imagen esté en el mapa
        pag.wait_for_function("window.__sagaMapa.getStyle().layers.some((l) => l.id === 'saga-fotos-capa') && window.__sagaMapa.queryRenderedFeatures({ layers: ['saga-fotos-capa'] }).length > 0", timeout=30000)
        yo = pag.evaluate("() => window.__h.yo()")
        for pitch in PITCHS:
            for rumbo in ([0.0] if pitch == 0 else RUMBOS):
                for z in ZOOMS:
                    pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, pitch, rumbo, [yo["lon"], yo["lat"]]])
                    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                    esperar(1500)
                    r = pag.evaluate(MEDIR, [CAPA, yo["lon"], yo["lat"], ANTES])
                    fila = {"tresd": TRESD, "antes": ANTES, "pitch": pitch, "rumbo": rumbo, "zoom": z, **({k: round(v, 1) for k, v in r.items()} if r else {"sin_tarjeta": True})}
                    filas.append(fila)
                    print(fila, flush=True)
    sal = Path(os.environ.get("SALIDA", "out"))
    sal.mkdir(parents=True, exist_ok=True)
    (sal / f"foto-campo-tresd{TRESD}-{'antes' if ANTES else 'despues'}.json").write_text(json.dumps(filas, indent=1))


main()
