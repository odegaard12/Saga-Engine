# -*- coding: utf-8 -*-
"""16/12: ¿aparece el nodo en juego (poste + halo) a la vez que los demás nodos, sin parpadeo?
Cambia 2D -> 3D (y vuelve) y, fotograma a fotograma, anota la opacidad EFECTIVA de cada capa de nodos (la expresión de icon-opacity
con el estado global `entradaNodos`). Informa: ms hasta que cada capa pasa de 0,05 y de 0,95, y cuántas veces SUBE Y BAJA (cambios de sentido) en la subida.
  NIVEL=9  GPU=1  SALIDA=carpeta"""
import json
import os

from pw import SALIDA, URL, abrir, esperar

NIVEL = os.environ.get("NIVEL", "9")
JS = r"""() => new Promise((ok) => {
  const m = window.__sagaMapa
  const capas = ['saga-nodos-iconos-capa', 'saga-nodos-moneda-capa', 'saga-nodos-suelo-capa', 'saga-nodos-halo-capa', 'saga-nodos-monedas2d-capa', 'saga-radios-2d-relleno', 'saga-radios-2d-borde']
  const prop = (c) => (c.endsWith('relleno') ? 'fill-opacity' : c.endsWith('borde') ? 'line-opacity' : 'icon-opacity')
  const ef = (c) => {
    const e = m.getPaintProperty(c, prop(c)), s = JSON.stringify(e)
    const k = m.getGlobalState ? (m.getGlobalState().entradaNodos ?? 1) : 1
    const so = m.getGlobalState ? (m.getGlobalState().salidaNodos ?? 0) : 0
    if (typeof e === 'number') return e
    const base = s.includes('0.2') || s.includes('"case"') ? null : null
    // expresión: ['*', ENTRADA, v] o ['*', SALIDA, v]; v número o case(cerca ? .3 : 1)
    const v = Array.isArray(e) ? e[2] : 1
    // los radios: match por nivel -> el del nodo en juego (primer valor tras 'actual')
    const vn = typeof v === 'number' ? v : (Array.isArray(v) && v[0] === 'match' ? v[3] : 1)
    if (typeof e === 'object' && e && e[0] === 'match') return e[3]
    if (s.includes('"min"')) return Math.min(1, k + so) * vn
    if (s.includes('salidaNodos')) return so * vn
    if (s.includes('entradaNodos')) return k * vn
    return vn
  }
  const filas = []
  const t0 = performance.now()
  const paso = () => {
    filas.push([Math.round(performance.now() - t0), ...capas.map((c) => (m.getLayer(c) && m.getLayoutProperty(c, 'visibility') !== 'none' ? Math.round(ef(c) * 1000) / 1000 : -1))])
    if (performance.now() - t0 < 2500) requestAnimationFrame(paso); else ok({ capas, filas })
  }
  if (window.__ACCION) window.__ACCION(); else window.__h.setTresD(true)
  requestAnimationFrame(paso)
})"""


def resumen(r):
    out = {}
    for i, c in enumerate(r["capas"]):
        ser = [f[i + 1] for f in r["filas"]]
        ts = [f[0] for f in r["filas"]]
        sube = next((t for t, v in zip(ts, ser) if v > 0.05), None)
        llega = next((t for t, v in zip(ts, ser) if v > 0.95 * max(ser, default=1) and max(ser) > 0.05), None)
        cambios = 0
        ult = 0
        for a, b in zip(ser, ser[1:]):
            d = b - a
            if abs(d) < 0.004:
                continue
            s = 1 if d > 0 else -1
            if ult and s != ult:
                cambios += 1
            ult = s
        out[c] = {"sube_ms": sube, "llena_ms": llega, "max": max(ser), "cambios_de_sentido": cambios, "primer_valor": ser[0]}
    return out


def main():
    with abrir(f"{URL}&nivel={NIVEL}&tresd=0&dentro=6", cpu=1) as pag:
        esperar(5000)
        n = pag.evaluate("(i) => window.__h.nodos()[i]", int(NIVEL))
        pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: 17, pitch: 0, bearing: 0 }); return 0 }", [[n["lon"], n["lat"]]])
        esperar(3000)
        if os.environ.get("ZOOMEN"):  # ZOOMEN=12,14: ya en 3D, salta de un zoom a otro (los nodos cambian de forma al cruzar z13)
            a, b = os.environ["ZOOMEN"].split(",")
            pag.evaluate("() => window.__h.setTresD(true)")
            pag.evaluate("([c, z]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: 55, bearing: 0 }); return 0 }", [[n["lon"], n["lat"]], float(a)])
            esperar(4000)
            pag.evaluate("([c, z]) => { window.__ACCION = () => window.__sagaMapa.jumpTo({ center: c, zoom: z }); return 0 }", [[n["lon"], n["lat"]], float(b)])
        r = pag.evaluate(JS)
    res = resumen(r)
    print(json.dumps(res, indent=1))
    (SALIDA / "aparicion10.json").write_text(json.dumps({"resumen": res, "filas": r["filas"][:400]}), encoding="utf-8")


if __name__ == "__main__":
    main()
