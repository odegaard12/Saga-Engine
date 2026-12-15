# -*- coding: utf-8 -*-
"""14/12: ¿se ve ENTERA la tarjeta de la foto hecha donde estás de pie, con 1-15 jugadores a 0-10 m, en 2D y 3D?

Escena `fotos=2&campo=1&esc=cN` (foto en tu sitio; N jugadores contigo a 0-10 m) o, con PILA=1, `fotos=4&nivel=4&esc=cN` (el montón de fotos del
nodo, 8 m al este, con el grupo al lado). `cuerpos=1`: cuerpos SUSTITUTOS con la caja de un Mixamo en el hueco de la capa three.js (main.tsx),
porque los GLB no están en git. Por vista (zoom x inclinación x rumbo), tres capturas del lienzo: sin la foto y sin nada más (base), con la foto
sola (con) y con todo (todo). Mide:
  - tapado: fracción de la tarjeta (el naranja de la foto del banco y su marco) que cambia al encender retratos, suelos, aros, cuerpos y nodos;
  - lado_px: lado de la tarjeta en px CSS (el naranja es 42 de 48);
  - deriva_px: la PUNTA (el punto blanco, por erosión) menos `map.project(coordenada)`;
  - encima: si la tarjeta va en la capa de encima de los jugadores (sólo cuando ningún largo de tallo la deja libre).
Y con BARRIDO=1, el icono elegido de z15 a z20 y vuelta en pasos de 0,1 (cambios y vueltas A -> B -> A).

  GPU=1 DPR=1 ESCS=c1,c2,c5,c10,c15 TRESDS=0,1 ZOOMS=15,17,18.5,20 PITCHS=0,60 RUMBOS=0,90,180,270 PILA=0 BARRIDO=0 FOTOS=clave,... SALIDA=out ETIQUETA=x
"""
import json
import os
import re
from pathlib import Path

from pw import URL, abrir, esperar

ESCS = os.environ.get("ESCS", "c1,c2,c5,c10,c15").split(",")
TRESDS = os.environ.get("TRESDS", "0,1").split(",")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "15,17,18.5,20").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,60").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0,90,180,270").split(",")]
PILA = os.environ.get("PILA") == "1"
LEJOS = os.environ.get("LEJOS") == "1"  # la foto a 500 m de todos (`fotos=5`)
BARRIDO = os.environ.get("BARRIDO") == "1"
FOTOS = set(filter(None, os.environ.get("FOTOS", "").split(",")))
SAL = Path(os.environ.get("SALIDA", "out"))
ANCLA = Path(__file__).with_name("ancla.py").read_text(encoding="utf-8")
JS = re.search(r'JS = r"""(.*?)"""', ANCLA, re.S).group(1)
CAPAS_FOTO = ["saga-fotos-tallo-capa", "saga-fotos-capa", "saga-fotos-encima-capa"]

MEDIR = r"""async ([capasFoto, lon, lat]) => {
  const m = window.__sagaMapa, A = window.__ancla
  const fotos = capasFoto.filter((c) => m.getLayer(c))
  const p0 = m.project([lon, lat])
  const espera = () => new Promise((r) => setTimeout(r, 350))
  const resto = m.getStyle().layers.filter((l) => !fotos.includes(l.id) && ['symbol', 'circle', 'custom'].includes(l.type) && m.getLayoutProperty(l.id, 'visibility') !== 'none').map((l) => l.id)
  const ver = (ids, v) => { for (const i of ids) m.setLayoutProperty(i, 'visibility', v ? 'visible' : 'none') }
  ver(resto, false)
  const ops = fotos.map((c) => m.getPaintProperty(c, 'icon-opacity'))
  fotos.forEach((c) => m.setPaintProperty(c, 'icon-opacity', 0)); await espera()
  const base = await A.datos(await A.cap())
  fotos.forEach((c, i) => m.setPaintProperty(c, 'icon-opacity', ops[i] ?? 1)); await espera()
  const con = await A.datos(await A.cap())
  ver(resto, true); await espera()
  const todo = await A.datos(await A.cap())
  const W = con.width, H = con.height, k = W / m.getCanvas().clientWidth
  const px = (D, i) => [D.data[i], D.data[i + 1], D.data[i + 2]]
  const dif = (a, b, i) => Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])
  // La tarjeta: el naranja de la foto del banco (que no estaba sin fotos) a menos de 450 px de la punta.
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (Math.hypot(x / k - p0.x, y / k - p0.y) > 450) continue
    const [r, g, b] = px(con, (y * W + x) * 4)
    if (r > 150 && g < 110 && b < 70 && r - g > 80 && dif(base, con, (y * W + x) * 4) > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  }
  if (x1 < 0) return null
  const s = (x1 - x0 + 1) / k / 42
  const mg = Math.max(1, Math.round(2.5 * s * k))
  let n = 0, tot = 0
  for (let y = y0 - mg; y <= y1 + mg; y++) for (let x = x0 - mg; x <= x1 + mg; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue
    const i = (y * W + x) * 4; tot++
    if (dif(con, todo, i) > 90) n++
  }
  // La punta: lo blanco de la foto (diferencia con la base) fuera de la tarjeta que sigue blanco tras erosionar 2*s px (el tallo es más fino).
  const e = Math.max(1, Math.round(1.8 * s * k))
  const blanco = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const i = (y * W + x) * 4; const [r, g, b] = px(con, i); return r > 225 && g > 225 && b > 225 && dif(base, con, i) > 60 }
  const cm = Math.round(6 * s * k)
  let sx = 0, sy = 0, np = 0
  for (let y = Math.max(0, Math.floor(p0.y * k - 120 * k)); y < Math.min(H, p0.y * k + 120 * k); y++) for (let x = Math.max(0, Math.floor(p0.x * k - 120 * k)); x < Math.min(W, p0.x * k + 120 * k); x++) {
    if (x >= x0 - cm && x <= x1 + cm && y >= y0 - cm && y <= y1 + cm) continue
    let ok = blanco(x, y)
    for (let dy = -e; ok && dy <= e; dy++) for (let dx = -e; ok && dx <= e; dx++) if (dx * dx + dy * dy <= e * e && !blanco(x + dx, y + dy)) ok = false
    if (ok) { sx += x; sy += y; np++ }
  }
  const f = m.queryRenderedFeatures({ layers: fotos }).find((q) => q.layer.id !== 'saga-fotos-tallo-capa' && (q.properties.tipo === 'foto' || q.properties.tipo === 'pila'))
  // De la coordenada de la foto (donde clava la punta; su deriva va aparte) al borde de la tarjeta con su marco de 3 px de 48, px CSS.
  const fr = 3 * s, px0 = p0.x, py0 = p0.y
  const ddx = Math.max(0, x0 / k - fr - px0, px0 - (x1 + 1) / k - fr), ddy = Math.max(0, y0 / k - fr - py0, py0 - (y1 + 1) / k - fr)
  return {
    punta_tarjeta_px: Math.hypot(ddx, ddy),
    tapado: n / tot, lado_px: (x1 - x0 + 1) / k * 48 / 42,
    deriva_px: np ? Math.hypot(sx / np / k - p0.x, sy / np / k - p0.y) : -1,
    encima: f ? f.layer.id === 'saga-fotos-encima-capa' : null, icono: f ? f.properties.icono + '@' + f.properties.largo : null,
  }
}"""

ICONO = r"""([capas]) => { const m = window.__sagaMapa; const f = m.queryRenderedFeatures({ layers: capas.filter((c) => m.getLayer(c)) }).find((q) => q.layer.id !== 'saga-fotos-tallo-capa' && (q.properties.tipo === 'foto' || q.properties.tipo === 'pila')); return f ? f.properties.icono + '@' + f.properties.largo + (f.layer.id === 'saga-fotos-encima-capa' ? '^' : '') : null }"""


def vistas_de(pag, esc, tresd, obj, yo, filas):
    if BARRIDO:
        for p in PITCHS:
            for r in RUMBOS:
                zs = [round(15 + 0.1 * i, 2) for i in range(51)]
                seq = []
                for z in zs + zs[::-1]:
                    pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, p, r, [yo["lon"], yo["lat"]]])
                    esperar(130)
                    seq.append(pag.evaluate(ICONO, [CAPAS_FOTO]))
                v = [s for s in seq if s]
                cambios = sum(1 for a, b in zip(v, v[1:]) if a != b)
                vueltas = sum(1 for a, b, c in zip(v, v[1:], v[2:]) if a != b and b != c and a == c)
                yield {"vista": f"{esc}_p{p:g}_r{r:g}_{'3d' if tresd == '1' else '2d'}", "barrido": True, "cambios": cambios, "vueltas": vueltas, "distintos": sorted(set(v))}
        return
    for p in PITCHS:
        for r in RUMBOS:
            for z in ZOOMS:
                k = f"{'pila_' if PILA else ('lejos_' if LEJOS else '')}{esc}_z{z:g}_p{p:g}_r{r:g}_{'3d' if tresd == '1' else '2d'}"
                if any(f["vista"] == k for f in filas):
                    continue
                pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, p, r, [yo["lon"], yo["lat"]]])
                pag.evaluate("async () => { await window.__ancla.esperarReposo(); return 0 }")
                esperar(900)
                res = pag.evaluate(MEDIR, [CAPAS_FOTO, obj["lon"], obj["lat"]])
                if k in FOTOS:
                    esperar(300)
                    pag.screenshot(path=str(SAL / f"{k}.png"), timeout=60000)
                yield {"vista": k, **({a: (round(b, 3) if isinstance(b, float) else b) for a, b in res.items()} if res else {"sin_tarjeta": True})}


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    salida = SAL / f"foto-visible-{os.environ.get('ETIQUETA', 'x')}.json"
    filas = json.loads(salida.read_text(encoding="utf-8")) if salida.exists() and os.environ.get("SEGUIR") == "1" else []
    for esc in ESCS:
        for tresd in TRESDS:
            escena = "fotos=4&nivel=4" if PILA else ("fotos=5&campo=1&nivel=9" if LEJOS else "fotos=2&campo=1&nivel=9")
            url = f"{URL}&{escena}&tresd={tresd}&esc={esc}" + ("&cuerpos=1" if os.environ.get("SUSTITUTOS") == "1" else "")
            # El navegador con la GPU de verdad se cae a veces (D3D11 compartida): se reabre y sigue por la vista que faltaba.
            for intento in range(4):
                try:
                    with abrir(url, cpu=1) as pag:
                        pag.evaluate("() => { " + JS + " }")
                        esperar(5000)
                        if PILA:
                            obj = pag.evaluate("() => { const n = window.__h.nodos()[4]; return { lat: n.lat, lon: n.lon + 8 / (111320 * Math.cos(n.lat * Math.PI / 180)) } }")
                        else:
                            obj = pag.evaluate("() => window.__h.foto()")
                        yo = obj  # la vista se centra en la punta
                        for fila in vistas_de(pag, esc, tresd, obj, yo, filas):
                            filas.append(fila)
                            print(fila, flush=True)
                            salida.write_text(json.dumps(filas, indent=1), encoding="utf-8")
                    break
                except Exception as e:  # noqa: BLE001
                    print("reintento", esc, tresd, intento, str(e)[:120], flush=True)
    medidas = [f for f in filas if "tapado" in f]
    if medidas:
        print("RESUMEN", json.dumps({
            "vistas": len(medidas), "sin_tarjeta": sum(1 for f in filas if f.get("sin_tarjeta")),
            "tapadas": sum(1 for f in medidas if f["tapado"] > 0.002), "peor_tapado": max(f["tapado"] for f in medidas),
            "lado_min": min(f["lado_px"] for f in medidas), "lado_max": max(f["lado_px"] for f in medidas),
            "peor_deriva": max(f["deriva_px"] for f in medidas), "sin_punta": sum(1 for f in medidas if f["deriva_px"] < 0),
            "encima": sum(1 for f in medidas if f.get("encima")),
            "punta_tarjeta_max_solo": max([f["punta_tarjeta_px"] for f in medidas if f["vista"].split("_")[0 if not (PILA or LEJOS) else 1] == "c1"] or [-1]),
        }), flush=True)


main()
