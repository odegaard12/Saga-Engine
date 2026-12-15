# -*- coding: utf-8 -*-
"""¿Cae la FOTO de cada jugador en su posición real, a cualquier zoom e inclinación y con relieve?

Mide, en píxeles CSS, la distancia entre el centro de cada retrato (símbolo del mapa) y `map.project(posición real)`.
Cómo: una captura del lienzo con y sin la capa del retrato (la diferencia es el retrato); lo que cae en el suelo
(un cuadrado de 3 m dibujado como relleno, que se pega a la malla del terreno) sirve de verdad de terreno.

  ESC=0|5|6|10  (0: sólo tú)   ZOOMS=12,15,17,19.5   PITCHS=0,45,65   TRESD=0|1   SALIDA=carpeta   CRUZ=1 (guarda capturas con cruz)
  RELIEVE=local lo lee el servidor del arnés (vite.config.mjs), no este guion.
"""
import base64
import json
import os

from pw import SALIDA, URL, abrir, esperar

ESC = os.environ.get("ESC", "0")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "12,14,15,16,17,18,19,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45,65").split(",")]
TRESD = os.environ.get("TRESD", "0")
CRUZ = os.environ.get("CRUZ", "0") == "1"
CAPAS_RETRATO = ["saga-jugador-capa", "saga-otros-capa"]

JS = r"""
window.__ancla = {
  cap() {
    const m = window.__sagaMapa
    return new Promise((res) => { m.once('render', () => res(m.getCanvas().toDataURL('image/png'))); m.triggerRepaint() })
  },
  async datos(url) {
    const im = new Image(); im.src = url; await im.decode()
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0)
    return x.getImageData(0, 0, im.width, im.height)
  },
  // componentes conexos de la diferencia entre dos capturas -> [{cx, cy, area, x0, y0, x1, y1}] en px CSS
  async piezas(a, b, minArea) {
    const A = await this.datos(a), B = await this.datos(b)
    const w = A.width, h = A.height, k = w / window.__sagaMapa.getCanvas().clientWidth
    const masc = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) {
      const d = Math.abs(A.data[i*4]-B.data[i*4]) + Math.abs(A.data[i*4+1]-B.data[i*4+1]) + Math.abs(A.data[i*4+2]-B.data[i*4+2])
      if (d > 90) masc[i] = 1
    }
    const salida = []
    const pila = []
    for (let i0 = 0; i0 < w * h; i0++) {
      if (!masc[i0]) continue
      let sx = 0, sy = 0, n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0
      pila.push(i0); masc[i0] = 0
      while (pila.length) {
        const i = pila.pop(); const x = i % w, y = (i / w) | 0
        sx += x; sy += y; n++
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
          const j = yy * w + xx
          if (masc[j]) { masc[j] = 0; pila.push(j) }
        }
      }
      if (n >= minArea * k * k) salida.push({ cx: sx / n / k, cy: sy / n / k, area: n / k / k, x0: x0 / k, y0: y0 / k, x1: x1 / k, y1: y1 / k })
    }
    return salida
  },
  poner(capas, ver) { const m = window.__sagaMapa; for (const id of capas) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', ver ? 'visible' : 'none') },
  verdad(puntos) {
    const m = window.__sagaMapa
    const dLat = 1.5 / 111320
    const feats = puntos.map((p) => { const dLon = dLat / Math.cos(p.lat * Math.PI / 180); return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[p.lon-dLon,p.lat-dLat],[p.lon+dLon,p.lat-dLat],[p.lon+dLon,p.lat+dLat],[p.lon-dLon,p.lat+dLat],[p.lon-dLon,p.lat-dLat]]] } } })
    if (!m.getSource('__verdad')) {
      m.addSource('__verdad', { type: 'geojson', data: { type: 'FeatureCollection', features: feats } })
      m.addLayer({ id: '__verdad', type: 'fill', source: '__verdad', paint: { 'fill-color': '#ff00ff', 'fill-opacity': 1 } })
    } else m.getSource('__verdad').setData({ type: 'FeatureCollection', features: feats })
  },
  esperarReposo() { const m = window.__sagaMapa; return new Promise((res) => { const t = () => (m.isMoving() || !m.areTilesLoaded() ? setTimeout(t, 150) : res(true)); t() }) },
}
return 0
"""


# Captura del lienzo con una cruz blanca (borde negro) en cada posición real (project) y su id al lado.
CRUCES = """async ([ps, nombre]) => {
  const url = await window.__ancla.cap()
  const im = new Image(); im.src = url; await im.decode()
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
  const x = c.getContext('2d'); x.drawImage(im, 0, 0)
  const k = im.width / window.__sagaMapa.getCanvas().clientWidth
  for (const p of ps) {
    const cx = p.x * k, cy = p.y * k, r = 10 * k
    for (const [col, w] of [['#000', 4 * k / 2], ['#fff', 1.5 * k / 2]]) {
      x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(cx - r, cy); x.lineTo(cx + r, cy); x.moveTo(cx, cy - r); x.lineTo(cx, cy + r); x.stroke()
    }
  }
  return c.toDataURL('image/png').split(',')[1]
}"""


def reales(pag):
    """Posición real de cada jugador (id -> lat, lon) y su pantalla según el mapa."""
    return pag.evaluate(
        """() => {
      const m = window.__sagaMapa, h = window.__h
      const pos = window.__sagaPos ? window.__sagaPos() : {}
      const lista = [{ id: 'yo', ...h.yo() }, ...h.otros().map((o) => ({ id: o.user, lat: o.lat, lon: o.lon }))]
      return lista.map((p) => {
        const q = m.project([p.lon, p.lat])
        const d = pos[p.id] && pos[p.id].dibujo
        let dq = d ? m.project([d.lon, d.lat]) : q
        // tu cuerpo 3D va en `retratoPropio` (lo que usa la capa de avatares), no en `dibujo`
        const cu = p.id === 'yo' && window.__sagaFuente ? window.__sagaFuente().retratoPropio('yo', performance.now()) : null
        if (cu) dq = m.project([cu.lon, cu.lat])
        return { ...p, px: q.x, py: q.y, dx: dq.x, dy: dq.y, h: m.queryTerrainElevation([p.lon, p.lat]) }
      })
    }"""
    )


def resumir(res, jug, z):
    """Lo que importa de un caso con compañeros: cuánto se apartan de su sitio real (px), y cuántas fotos se pisan."""
    t = 0.8 + 1.1 * ((1.25 ** (min(max(z, 12), 20) - 12) - 1) / (1.25 ** 8 - 1))  # TAMANO_JUGADOR (capas.ts)
    diam = 50 * t
    dentro = [j for j in jug if -10 < j["dx"] < 400 and -10 < j["dy"] < 854]
    otros = [r for r in res if r["id"] != "yo" and not r.get("fuera")]
    ap = [r["apartado_px"] for r in otros]
    pares = [(a, b) for i, a in enumerate(dentro) for b in dentro[i + 1:]]
    solapes = sum(1 for a, b in pares if ((a["dx"] - b["dx"]) ** 2 + (a["dy"] - b["dy"]) ** 2) ** 0.5 < 0.85 * diam)
    return {"apartado_medio": round(sum(ap) / len(ap), 1) if ap else 0, "apartado_max": max(ap) if ap else 0, "solapes": solapes, "pares": len(pares), "dentro": len(dentro), "diametro_px": round(diam, 1)}


def medir(pag, tag):
    if os.environ.get("DIFF", "1") == "0":
        esperar(1500)
        jug = reales(pag)
        return [{"id": j["id"], "apartado_px": round(((j["dx"] - j["px"]) ** 2 + (j["dy"] - j["py"]) ** 2) ** 0.5, 1)} for j in jug], [], jug
    """Devuelve, por jugador, el desplazamiento (px) retrato -> project() y suelo-dibujado -> project()."""
    jug = reales(pag)
    pag.evaluate("(p) => { window.__ancla.verdad(p); return 0 }", [{"lat": j["lat"], "lon": j["lon"]} for j in jug])
    pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
    esperar(1200)
    jug = reales(pag)
    pag.evaluate("() => { window.__ancla.poner(['__verdad'], false); window.__ancla.poner(%s, false); return 0 }" % json.dumps(CAPAS_RETRATO))
    esperar(500)
    base = pag.evaluate("() => window.__ancla.cap()")
    pag.evaluate("() => { window.__ancla.poner(['__verdad'], true); return 0 }")
    esperar(500)
    con_suelo = pag.evaluate("() => window.__ancla.cap()")
    pag.evaluate("() => { window.__ancla.poner(['__verdad'], false); window.__ancla.poner(%s, true); return 0 }" % json.dumps(CAPAS_RETRATO))
    esperar(500)
    con_foto = pag.evaluate("() => window.__ancla.cap()")
    suelos = pag.evaluate("([a, b]) => window.__ancla.piezas(a, b, 6)", [base, con_suelo])
    fotos = pag.evaluate("([a, b]) => window.__ancla.piezas(a, b, 150)", [base, con_foto])
    pag.evaluate("() => { window.__ancla.poner(['__verdad'], true); return 0 }")
    res = []
    for j in jug:
        if not (-20 < j["px"] < 432 and -20 < j["py"] < 900):
            res.append({"id": j["id"], "fuera": True})
            continue
        s = min(suelos, key=lambda c: (c["cx"] - j["px"]) ** 2 + (c["cy"] - j["py"]) ** 2, default=None)
        f = min(fotos, key=lambda c: (c["cx"] - j["px"]) ** 2 + (c["cy"] - j["py"]) ** 2, default=None)
        r = {"id": j["id"], "h": j["h"], "apartado_px": round(((j["dx"] - j["px"]) ** 2 + (j["dy"] - j["py"]) ** 2) ** 0.5, 1)}
        if s:
            r["suelo_vs_project"] = round(((s["cx"] - j["px"]) ** 2 + (s["cy"] - j["py"]) ** 2) ** 0.5, 1)
        if f:
            # el centro del círculo del retrato es el punto: su caja es el círculo + el canto
            r["foto_vs_project"] = round(((f["cx"] - j["px"]) ** 2 + (f["cy"] - j["py"]) ** 2) ** 0.5, 1)
            r["foto_vs_dibujo"] = round(((f["cx"] - j["dx"]) ** 2 + (f["cy"] - j["dy"]) ** 2) ** 0.5, 1)
            r["foto_dx_dy"] = [round(f["cx"] - j["px"], 1), round(f["cy"] - j["py"], 1)]
            r["foto_ancho"] = round(f["x1"] - f["x0"], 1)
        if s and f:
            r["foto_vs_suelo"] = round(((f["cx"] - s["cx"]) ** 2 + (f["cy"] - s["cy"]) ** 2) ** 0.5, 1)
        res.append(r)
    return res, fotos, jug


def main():
    url = f"{URL}&nivel=4&tresd={TRESD}&esc={ESC}"
    salida = []
    with abrir(url, cpu=2) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(5000)
        for pitch in PITCHS:
            for z in ZOOMS:
                pag.evaluate("([z, p]) => { const h = window.__h.yo(); window.__sagaMapa.jumpTo({ center: [h.lon, h.lat], zoom: z, pitch: p, bearing: 0 }); return 0 }", [z, pitch])
                esperar(1500)
                res, fotos, jug = medir(pag, f"z{z}-p{pitch}")
                salida.append({"zoom": z, "pitch": pitch, "jugadores": res})
                yo = next((r for r in res if r["id"] == "yo"), {})
                resumen = resumir(res, jug, z)
                salida[-1]["resumen"] = resumen
                if ESC != "0":
                    print(f"     otros: apartado medio {resumen['apartado_medio']} max {resumen['apartado_max']} px | solapes {resumen['solapes']} (de {resumen['pares']} pares) | dentro de pantalla {resumen['dentro']}", flush=True)
                print(f"pitch {pitch:>4} z{z:>5}  yo: apartado {yo.get('apartado_px')}  foto-project {yo.get('foto_vs_project')}  dx,dy {yo.get('foto_dx_dy')}  suelo-project {yo.get('suelo_vs_project')}  ancho {yo.get('foto_ancho')}", flush=True)
                if CRUZ:
                    pag.evaluate("() => { window.__ancla.poner(['__verdad'], false); return 0 }")
                    png = pag.evaluate(CRUCES, [[{"x": j["px"], "y": j["py"]} for j in jug], ""])
                    (SALIDA / f"ancla-esc{ESC}-3d{TRESD}-p{pitch:g}-z{z:g}.png").write_bytes(base64.b64decode(png))
    (SALIDA / f"ancla-esc{ESC}-3d{TRESD}.json").write_text(json.dumps(salida, indent=1))


if __name__ == "__main__":
    main()
