# -*- coding: utf-8 -*-
"""¿Quedan CLAVADOS a su coordenada los símbolos del mapa (tu foto, la de los demás, las tarjetas de los nodos) con cualquier zoom,
rumbo e inclinación? Por cada capa de símbolos levantada del suelo (retratos, fotos, tarjetas y monedas 2D de los nodos) mide, en px CSS, la
distancia entre el centro de CADA símbolo dibujado y `map.project(coordenada)`. Cada símbolo se aísla con un filtro `within`
alrededor de su coordenada (captura con y sin él), así que dos pegados no se funden en una mancha. A cada medida se le resta el sesgo medio
de su capa con el mapa cenital (el ancla y el desplazamiento del icono ya traen uno de diseño). La referencia es donde la fuente
dibuja al jugador (`__sagaPos().dibujo`, ya separado de los demás), no su posición real.

  ESC=0|1|5|6|7|10  NIVEL=4 (nodo en juego; 9 = sin halo junto a ti)  REAL=1 (contra `project(real)`)  SOLO=jugador,otros  FOTOS=1  ZOOMS=13,17,19.5  PITCHS=45,65  RUMBOS=0,90,180,270,37  TRESD=0|1  (el cenital se mide siempre; con él sólo rumbo 0)
Imprime una fila por caso y capa: n y, para `lev` (símbolo dibujado menos el mismo pegado al suelo: lo que corrige el asiento) y `proy`
(neta a `project()`), la media de |dx|, |dy| y el peor (dx, dy).
"""
import json
import os
import re
from pathlib import Path

from pw import URL, abrir, esperar

ESC = os.environ.get("ESC", "5")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "13,17,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45,65").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0,90,180,270,37").split(",")]
TRESD = os.environ.get("TRESD", "0")
ANCLA = Path(__file__).with_name("ancla.py").read_text(encoding="utf-8")
JS = re.search(r'JS = r"""(.*?)"""', ANCLA, re.S).group(1)
EXCLUIR = ["saga-nodos-moneda-capa"]  # la moneda 3D flotante sube y baja a propósito

MEDIR = r"""async ([excluir, solo, real]) => {
  const m = window.__sagaMapa, A = window.__ancla, W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const espera = (ms) => new Promise((r) => setTimeout(r, ms))
  // Mientras se mide, nadie (asientoDeSimbolos) toca el `icon-translate`: cada capa lleva el que tenía en reposo.
  if (!m.__origPaint) { m.__origPaint = m.setPaintProperty.bind(m); m.setPaintProperty = (a, k, v, o) => (window.__bloquea && k === 'icon-translate' ? m : m.__origPaint(a, k, v, o)) }
  window.__bloquea = false
  const h = window.__h, kLon = 111320 * Math.cos(m.getCenter().lat * Math.PI / 180)
  // Coordenadas VERDADERAS (la de un símbolo que sale de una tesela vectorial viene redondeada hasta ~0,5 m con el mapa inclinado)
  const pos = window.__sagaPos ? window.__sagaPos() : {}
  const dib = (id, p) => (pos[id] && pos[id].dibujo) || p  // dónde dibuja la fuente a cada jugador (separado de los demás en pantalla)
  // REAL=1: la referencia es la coordenada REAL del jugador (la de su cuerpo 3D), no donde la fuente dibuja su foto (`dibujo`):
  // el símbolo se reconoce por donde está dibujado y se mide contra `project(real)`. Así se ve cuánto se aparta la foto de su sitio.
  const jug = (id, p) => ({ llave: dib(id, p), lon: p.lon, lat: p.lat })
  const verdad = [...h.nodos(), ...h.fotos()].map((p, i) => ({ i, llave: p, lon: p.lon, lat: p.lat })).concat([...h.otros().map((o) => jug(o.user, o)), jug('yo', h.yo())].map((p, i) => ({ i: 1000 + i, llave: p.llave, lon: real ? p.lon : p.llave.lon, lat: real ? p.lat : p.llave.lat })))
  const cerca = (c) => { let b = null; for (const v of verdad) { const d = Math.hypot((v.llave.lon - c[0]) * kLon, (v.llave.lat - c[1]) * 111320); if (d < 2.5 && (!b || d < b.d)) b = { d, v } } return b && b.v }
  const capas = m.getStyle().layers.filter((l) => l.type === 'symbol' && l.layout && l.layout['symbol-height-offset'] > 0 && l.layout['icon-pitch-alignment'] !== 'map' && !excluir.includes(l.id) && (!solo || solo.split(',').some((t) => l.id.includes(t)))).map((l) => l.id)
  const tr0 = {}
  for (const id of capas) tr0[id] = m.getPaintProperty(id, 'icon-translate')
  const salida = []
  const trabajo = []
  for (const id of capas) {
    if (m.getLayoutProperty(id, 'visibility') === 'none' || m.getPaintProperty(id, 'icon-opacity') === 0) continue  // el modo 2D/3D apaga capas por opacidad
    const vistos = new Map()
    for (const f of m.queryRenderedFeatures({ layers: [id] })) {
      const c = f.geometry && f.geometry.coordinates
      const v = f.geometry && f.geometry.type === 'Point' && cerca(c)
      const w = v || (f.geometry.type === 'Point' ? { i: -1, lon: c[0], lat: c[1] } : null)  // sin verdad conocida: la del propio símbolo
      if (w && ![...vistos.values()].some((u) => Math.hypot((u.v.lon - w.lon) * kLon, (u.v.lat - w.lat) * 111320) < 0.8)) vistos.set(vistos.size, { v: w, c })
    }
    const lista = [...vistos.values()].filter(({ v }) => { const p = m.project([v.lon, v.lat]); return p.x > 20 && p.y > 20 && p.x < W - 20 && p.y < H - 20 })
    if (!lista.length) continue
    trabajo.push([id, lista])
  }
  const blob = (piezas, p) => { let mejor = null; for (const q of piezas) { const d = Math.hypot(q.cx - p.x, q.cy - p.y); if (d < 90 && (!mejor || q.area > mejor.area)) mejor = q } return mejor }
  const poli = (c, r) => { const dLat = r / 111320, dLon = dLat / Math.cos(c[1] * Math.PI / 180); return { type: 'Polygon', coordinates: [[[c[0]-dLon,c[1]-dLat],[c[0]+dLon,c[1]-dLat],[c[0]+dLon,c[1]+dLat],[c[0]-dLon,c[1]+dLat],[c[0]-dLon,c[1]-dLat]]] } }
  for (const [id, lista] of trabajo) {
    window.__bloquea = true
    const orig = m.getFilter(id)
    // sólo esta capa a la vista: si no, al aparecer un símbolo grande tapa (colisión) a otros y la diferencia los arrastra
    const otras = capas.filter((o) => o !== id && m.getLayoutProperty(o, 'visibility') !== 'none')
    for (const o of otras) m.setLayoutProperty(o, 'visibility', 'none')
    m.__origPaint(id, 'icon-translate', tr0[id])
    m.setLayoutProperty(id, 'visibility', 'none'); await espera(250)
    const base = await A.cap()
    m.setLayoutProperty(id, 'visibility', 'visible')
    const aislar = (c) => m.setFilter(id, orig ? ['all', orig, ['within', poli(c, 0.8)]] : ['within', poli(c, 0.8)])
    const filas = []
    // A: el símbolo como se dibuja (levantado y con la corrección)
    for (const { v, c } of lista) {
      aislar(c); await espera(500)
      const q = blob(await A.piezas(base, await A.cap(), 20), m.project([v.lon, v.lat]))
      filas.push(q ? { lon: v.lon, lat: v.lat, dx: q.cx - m.project([v.lon, v.lat]).x, dy: q.cy - m.project([v.lon, v.lat]).y, w: q.x1 - q.x0, h: q.y1 - q.y0, ax: q.cx, ay: q.cy, top: q.y0 - m.project([v.lon, v.lat]).y, gm: (() => { const u = m.unproject([(q.x0 + q.x1) / 2, q.y0]); return Math.hypot((u.lng - v.lon) * kLon, (u.lat - v.lat) * 111320) })() } : null)
    }
    // B: el mismo símbolo pegado al suelo (sin levantar ni corregir): su propia ancla, con el mismo tamaño y desplazamiento de icono
    const h0 = m.getLayoutProperty(id, 'symbol-height-offset')
    m.__origPaint(id, 'icon-translate', [0, 0]); m.setLayoutProperty(id, 'symbol-height-offset', 0.01); await espera(600)
    for (let i = 0; i < lista.length; i++) {
      aislar(lista[i].c); await espera(500)
      const q = blob(await A.piezas(base, await A.cap(), 20), m.project([lista[i].v.lon, lista[i].v.lat]))
      if (filas[i] && q) { filas[i].lx = filas[i].ax - q.cx; filas[i].ly = filas[i].ay - q.cy }
    }
    const tr = tr0[id]
    m.setLayoutProperty(id, 'symbol-height-offset', h0); m.__origPaint(id, 'icon-translate', tr0[id]); m.setFilter(id, orig || null)
    for (const o of otras) m.setLayoutProperty(o, 'visibility', 'visible')
    window.__bloquea = false
    salida.push({ id, filas: filas.filter(Boolean), tr })
  }
  return salida
}"""


def main():
    url = f"{URL}&nivel={os.environ.get('NIVEL', '4')}&tresd={TRESD}&esc={ESC}" + (f"&fotos={os.environ['FOTOS']}" if os.environ.get("FOTOS") else "") + ("&campo=1" if os.environ.get("CAMPO") == "1" else "")
    todo = []
    sesgo = {}  # (capa, zoom) -> (dx, dy) medio con el mapa cenital: lo que el ancla y el desplazamiento del icono ya traen de fábrica
    with abrir(url, cpu=2) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(5000)
        for pitch in sorted(set([0.0] + PITCHS)):
            for rumbo in ([0.0] if pitch == 0 else RUMBOS):
                for z in ZOOMS:
                    pag.evaluate("([z, p, b]) => { const h = window.__h.yo(); window.__sagaMapa.jumpTo({ center: [h.lon, h.lat], zoom: z, pitch: p, bearing: b }); return 0 }", [z, pitch, rumbo])
                    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                    esperar(1500)
                    for r in pag.evaluate(MEDIR, [EXCLUIR, os.environ.get("SOLO", ""), os.environ.get("REAL") == "1"]):
                        capa = r["id"].replace("saga-", "").replace("-capa", "")
                        f0 = r["filas"]
                        if pitch == 0 and f0:
                            sesgo[(capa, z)] = (sum(f["dx"] for f in f0) / len(f0), sum(f["dy"] for f in f0) / len(f0))
                        # lev = desviación POR EL LEVANTAMIENTO: el símbolo dibujado menos el mismo pegado al suelo (lo que corrige asientoDeSimbolos)
                        lev = [(f["lx"], f["ly"]) for f in f0 if "lx" in f]
                        # proy = desviación NETA a `project()`: lo medido menos el sesgo del icono con el mapa cenital (misma capa y zoom)
                        b0 = sesgo.get((capa, z))
                        proy = [(f["dx"] - b0[0], f["dy"] - b0[1]) for f in f0] if b0 else []
                        if os.environ.get("DETALLE"):
                            print("   ", pitch, z, capa, "lev", [(round(a[0], 1), round(a[1], 1)) for a in lev], "proy", [(round(a[0], 1), round(a[1], 1)) for a in proy], "translate", r.get("tr"), flush=True)
                        if not lev:
                            continue
                        media = lambda v, k: round(sum(abs(a[k]) for a in v) / len(v), 1) if v else None
                        peor = lambda v: max(v, key=lambda a: abs(a[0]) + abs(a[1])) if v else (0, 0)
                        fila = {"pitch": pitch, "rumbo": rumbo, "zoom": z, "capa": capa, "n": len(lev), "lev_dx": media(lev, 0), "lev_dy": media(lev, 1), "lev_peor": [round(peor(lev)[0], 1), round(peor(lev)[1], 1)],
                                "top_dy": round(sum(f["top"] for f in f0) / len(f0), 1) if f0 else None, "top_dx": round(sum(f["dx"] for f in f0) / len(f0), 1) if f0 else None, "ancla_m": round(max(f["gm"] for f in f0), 1) if f0 else None, "proy_dx": media(proy, 0), "proy_dy": media(proy, 1), "proy_peor": [round(peor(proy)[0], 1), round(peor(proy)[1], 1)]}
                        todo.append(fila)
                        print(fila, flush=True)
    Path(os.environ.get("SALIDA", "out")).mkdir(parents=True, exist_ok=True)
    (Path(os.environ.get("SALIDA", "out")) / f"anclaje-esc{ESC}.json").write_text(json.dumps(todo, indent=1))


main()
