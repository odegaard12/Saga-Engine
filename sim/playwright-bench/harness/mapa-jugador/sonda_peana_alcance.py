"""Hasta dónde (m en el suelo) llega la peana DIBUJADA por dirección: los píxeles de peana de la imagen real del nodo (alfa>=128, filas desde el
suelo detectado) llevados a pantalla con su rectángulo y al suelo con unproject. Contra el podio del reparto."""
import math
from pw import URL, abrir, esperar
raw = open("../../../../out_tmp/a.bin", "rb").read(); W, H = 120, 261
fila0 = int(0.6897 * H)
pix = [(x, y) for y in range(fila0, H) for x in range(W) if raw[(y * W + x) * 4 + 3] >= 128]
borde = [(x, y) for (x, y) in pix if any(not (0 <= x + dx < W and 0 <= y + dy < H) or raw[((y + dy) * W + x + dx) * 4 + 3] < 128 for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
with abrir(URL, cpu=4) as pag:
    esperar(25000)
    for pitch in (45, 55, 60):
        for z in (18.4, 19.0, 19.6):
            r = pag.evaluate("""async ([z, p, pts, W, H]) => { const m = window.__sagaMapa, c = window.__h.yo(); m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: 0 }); await new Promise(o => setTimeout(o, 1500))
              const R = window.__h.rectas(); const q = R.reduce((a, b) => (b.y1 > a.y1 ? b : a))
              const kLon = 111320 * Math.cos(c.lat * Math.PI / 180), pe = window.__h.medidasPeana(m.getZoom(), c.lat)
              const g = pts.map(([x, y]) => { const s = m.unproject([q.x0 + (x + 0.5) / W * (q.x1 - q.x0), q.y0 + (y + 0.5) / H * (q.y1 - q.y0)]); return [(s.lng - c.lon) * kLon, (s.lat - c.lat) * 111320] })
              return { pe, g } }""", [z, pitch, borde, W, H])
            g = r["g"]; pe = r["pe"]
            def maxen(f): return round(max([math.hypot(*p) for p in g if f(p)] or [0]), 2)
            print(pitch, z, "podio", round(pe["podio"], 2), "obst", round(pe["podio"] + pe["pies"] + 0.05 * pe["podio"] + 0.1, 2),
                  "delante", maxen(lambda p: p[1] < -abs(p[0])), "lado", maxen(lambda p: abs(p[0]) >= abs(p[1])), "detras", maxen(lambda p: p[1] > abs(p[0])))
