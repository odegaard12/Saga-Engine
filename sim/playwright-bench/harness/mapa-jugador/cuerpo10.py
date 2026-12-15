# -*- coding: utf-8 -*-
"""16/12 (nodo 10 del iPhone): tu cuerpo 3D (Mixamo real) dentro del radio del nodo en juego. Por vista (z x inclinación x giro):
  (1) recortado_px: píxeles del cuerpo que tapa la silueta del nodo en la profundidad (captura con y sin las siluetas, menos el ruido de dos capturas
      iguales). Con el cuerpo dentro de la huella del nodo (DENTRO <= 1 m) debe ser 0; a más de un cuerpo DETRÁS del nodo sí es legítimo.
  (2) near/far: las 8 esquinas de la caja del cuerpo (alto virtual, radio 0,5 m a escala) por la matriz del mapa: ¿w > 0 y z/w en [-1, 1]? (verif_px: error de la fórmula
      con el nodo contra map.project).
  DENTRO=0|1|3|6  ZOOMS=17,18,19,19.5  PITCHS=45,60  GIROS=0,90,180,270  RELIEVE=plano|local (servidor)  ETIQUETA=antes|despues  SALIDA=carpeta  FOTOS=1
  GPU=1  SAGA_AVATAR_DIR=... (en el servidor)"""
import json
import os

from cuerpos import reposo
from pw import SALIDA, URL, abrir, esperar

DENTRO = os.environ.get("DENTRO", "1")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "17,18,19,19.5").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "45,60").split(",")]
GIROS = [float(g) for g in os.environ.get("GIROS", "0,90,180,270").split(",")]
ETIQUETA = os.environ.get("ETIQUETA", "antes")
FOTOS = os.environ.get("FOTOS", "0") == "1"
NIVEL = os.environ.get("NIVEL", "9")

SONDA = r"""() => {
  const m = window.__sagaMapa
  if (m.getLayer('__sonda')) return 0
  m.addLayer({ id: '__sonda', type: 'custom', onAdd() {}, render(gl, o) { window.__o = { near: o.nearZ, far: o.farZ, M: Array.from(o.defaultProjectionData.mainMatrix) } } })
  return 1
}"""
CLIP = r"""([nivel]) => {
  const m = window.__sagaMapa, h = window.__h, o = window.__o
  if (!o) return null
  const pos = window.__sagaFuente().retratoPropio('yo', performance.now())
  const lat = pos.lat, lon = pos.lon
  const merc = (lo, la) => ({ x: (lo + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) / Math.PI) / 2 })
  const u = 1 / (40075016.686 * Math.cos((lat * Math.PI) / 180))
  const cota = m.queryTerrainElevation({ lng: lon, lat }) ?? 0
  const z = m.getZoom(), md = h.medidasCuerpo(z, lat), esc = md.alto / md.estatura
  const W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const clip = (x, y, zz) => { const M = o.M; const c = (i) => M[i] * x + M[4 + i] * y + M[8 + i] * zz + M[12 + i]; return [c(0), c(1), c(2), c(3)] }
  const p0 = merc(lon, lat), r = md.radio * esc * u
  let zmin = 9, zmax = -9, wmin = 9e9, fuera = 0, xmin = 9e9, xmax = -9e9, ymin = 9e9, ymax = -9e9
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const hh of [0, 1.75 * esc]) {
    const c = clip(p0.x + dx * r, p0.y + dy * r, (cota + hh) * u)
    wmin = Math.min(wmin, c[3])
    if (c[3] <= 0) { fuera++; continue }
    const nz = c[2] / c[3]; zmin = Math.min(zmin, nz); zmax = Math.max(zmax, nz)
    if (nz < -1 || nz > 1) fuera++
    const sx = (0.5 + c[0] / c[3] / 2) * W, sy = (0.5 - c[1] / c[3] / 2) * H
    xmin = Math.min(xmin, sx); xmax = Math.max(xmax, sx); ymin = Math.min(ymin, sy); ymax = Math.max(ymax, sy)
  }
  const n = h.nodos()[nivel], pn = merc(n.lon, n.lat), cn = clip(pn.x, pn.y, ((m.queryTerrainElevation({ lng: n.lon, lat: n.lat }) ?? 0) + 2) * u)
  const sn = m.project([n.lon, n.lat])
  // dónde está el cuerpo respecto al nodo, en metros del suelo, y cuánto DETRÁS de él (a lo largo de donde mira la cámara; + = más lejos de la cámara)
  const nn = h.nodos()[nivel], kLon = 111320 * Math.cos((lat * Math.PI) / 180), de = (lon - nn.lon) * kLon, dn = (lat - nn.lat) * 111320, br = (m.getBearing() * Math.PI) / 180
  const dist_nodo = Math.hypot(de, dn), detras = de * Math.sin(br) + dn * Math.cos(br)
  return { dist_nodo, detras, near: o.near, far: o.far, zmin, zmax, wmin, esquinas_fuera: fuera, alto_virtual_m: md.alto, caja: [xmin, ymin, xmax, ymax], verif_px: Math.hypot((0.5 + cn[0] / cn[3] / 2) * W - sn.x, (0.5 - cn[1] / cn[3] / 2) * H - sn.y) }
}"""
DIFF = r"""async ([a, b, caja]) => {
  const dat = async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height) }
  const A = await dat(a), B = await dat(b), k = A.width / window.__sagaMapa.getCanvas().clientWidth
  const x0 = Math.max(0, Math.floor(caja[0] * k)), x1 = Math.min(A.width, Math.ceil(caja[2] * k)), y0 = Math.max(0, Math.floor(caja[1] * k)), y1 = Math.min(A.height, Math.ceil(caja[3] * k))
  let n = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * A.width + x) * 4; if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 60) n++ }
  return n / (k * k)
}"""


# El mismo recorte con lo que tapa la silueta en rojo (ampliado x3), para ver DÓNDE se corta el cuerpo.
MAPA = r"""async ([a, b, caja]) => {
  const dat = async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height) }
  const A = await dat(a), B = await dat(b), k = A.width / window.__sagaMapa.getCanvas().clientWidth
  const x0 = Math.max(0, Math.floor((caja[0] - 40) * k)), x1 = Math.min(A.width, Math.ceil((caja[2] + 40) * k)), y0 = Math.max(0, Math.floor((caja[1] - 40) * k)), y1 = Math.min(A.height, Math.ceil((caja[3] + 40) * k))
  const c = document.createElement('canvas'); c.width = (x1 - x0) * 3; c.height = (y1 - y0) * 3; const g = c.getContext('2d')
  const o = g.createImageData(x1 - x0, y1 - y0)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * A.width + x) * 4, j = ((y - y0) * (x1 - x0) + (x - x0)) * 4
    const d = Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 60
    o.data[j] = d ? 255 : B.data[i]; o.data[j + 1] = d ? 0 : B.data[i + 1]; o.data[j + 2] = d ? 0 : B.data[i + 2]; o.data[j + 3] = 255 }
  const t = document.createElement('canvas'); t.width = x1 - x0; t.height = y1 - y0; t.getContext('2d').putImageData(o, 0, 0)
  g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, c.width, c.height)
  return c.toDataURL('image/png').split(',')[1]
}"""


def main():
    filas = []
    carpeta = SALIDA / ETIQUETA
    carpeta.mkdir(parents=True, exist_ok=True)
    with abrir(f"{URL}&nivel={NIVEL}&tresd=1&dentro={DENTRO}&mx=1" + (f"&{os.environ['EXTRA']}" if os.environ.get("EXTRA") else ""), cpu=1) as pag:
        pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
        pag.evaluate(SONDA)
        n = pag.evaluate("(i) => window.__h.nodos()[i]", int(NIVEL))
        esperar(15000)
        for pitch in PITCHS:
            for giro in GIROS:
                for z in ZOOMS:
                    pag.evaluate("([c, z, p, g]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: g }); return 0 }", [[n["lon"], n["lat"]], z, pitch, giro])
                    reposo(pag, 2500)
                    pag.evaluate("() => { window.__sagaMapa.triggerRepaint(); return 0 }")
                    esperar(600)
                    clip = pag.evaluate(CLIP, [int(NIVEL)])
                    if not clip:
                        print("sin matriz", z, pitch, giro)
                        continue
                    a = pag.evaluate("() => window.__ancla ? 0 : 0")
                    cap = "() => new Promise((res) => { const m = window.__sagaMapa; m.once('render', () => res(m.getCanvas().toDataURL('image/png'))); m.triggerRepaint() })"
                    u1 = pag.evaluate(cap)
                    u2 = pag.evaluate(cap)
                    pag.evaluate("() => window.__h.quitarSiluetas()")
                    esperar(300)
                    u3 = pag.evaluate(cap)
                    pag.evaluate("() => window.__h.ponerSiluetas()")
                    ruido = pag.evaluate(DIFF, [u1, u2, clip["caja"]])
                    dif = pag.evaluate(DIFF, [u1, u3, clip["caja"]])
                    fila = {"zoom": z, "pitch": pitch, "giro": giro, "dentro_m": float(DENTRO), "recortado_px": round(max(0, dif - ruido), 1), "ruido_px": round(ruido, 1), "near": round(clip["near"], 1), "far": round(clip["far"], 1), "z_ndc": [round(clip["zmin"], 4), round(clip["zmax"], 4)], "esquinas_fuera_de_near_far": clip["esquinas_fuera"], "verif_px": round(clip["verif_px"], 2), "alto_virtual_m": round(clip["alto_virtual_m"], 1), "cuerpo_a_nodo_m": round(clip["dist_nodo"], 2), "cuerpo_detras_del_nodo_m": round(clip["detras"], 2)}
                    print(json.dumps(fila), flush=True)
                    filas.append(fila)
                    if FOTOS:
                        import base64
                        (carpeta / f"cuerpo10-d{DENTRO}-z{z:g}-p{pitch:g}-g{giro:g}-recorte.png").write_bytes(base64.b64decode(pag.evaluate(MAPA, [u3, u1, clip["caja"]])))
                        pag.screenshot(path=str(carpeta / f"cuerpo10-d{DENTRO}-z{z:g}-p{pitch:g}-g{giro:g}.png"), timeout=60000)
    (carpeta / f"cuerpo10-d{DENTRO}.json").write_text(json.dumps(filas, indent=1), encoding="utf-8")
    print("recortado total px:", round(sum(f["recortado_px"] for f in filas)), " vistas con recorte >30px:", sum(1 for f in filas if f["recortado_px"] > 30), "de", len(filas), " esquinas fuera de near/far:", sum(f["esquinas_fuera_de_near_far"] for f in filas))


if __name__ == "__main__":
    main()
