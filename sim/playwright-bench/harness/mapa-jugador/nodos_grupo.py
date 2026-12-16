# -*- coding: utf-8 -*-
"""16/12: zoom continuo 14,5 -> 11 -> 14,5 con la vista 3D: cada cambio de QUE nodos se pintan (grupos de numeros que se parten o se juntan, grupo <-> postes) debe ocurrir con la
opacidad global de los nodos (`entradaNodos`) en 0 (todo apagado): nunca un salto con nodos visibles. Mide los cambios y la opacidad en ese instante."""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
SAL = Path(os.environ.get("SALIDA", "out/nodo_16_12/nodos")); SAL.mkdir(parents=True, exist_ok=True)
JS = r"""async ([za, zb, ms]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  let k = 1
  const f0 = m.setGlobalStateProperty.bind(m)
  m.setGlobalStateProperty = (n, v) => { if (n === 'entradaNodos') k = v; return f0(n, v) }
  const firma = () => { const d = m.getSource('saga-nodos-iconos').serialize().data; return JSON.stringify((d.features || []).filter((x) => !x.properties.entrada).map((x) => [x.properties.icono, x.geometry.coordinates.map((q) => Math.round(q * 1e5))])) }
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  const ev = []; let prev = null, fotogramas = 0, zmin = 99
  async function tramo(z1) {
    m.easeTo({ center: [c.lon, c.lat], zoom: z1, pitch: 60, bearing: 0, duration: ms, easing: (t) => t })
    const t0 = performance.now()
    while (performance.now() - t0 < ms + 1500) {
      await raf(); fotogramas++
      const f = firma(); zmin = Math.min(zmin, m.getZoom())
      if (prev !== null && f !== prev) {
        const a = JSON.parse(prev), b = JSON.parse(f); let px = 0
        if (a.length === b.length && a.every((x, i) => x[0] === b[i][0])) for (let i = 0; i < a.length; i++) { const p0 = m.project([a[i][1][0] / 1e5, a[i][1][1] / 1e5]), p1 = m.project([b[i][1][0] / 1e5, b[i][1][1] / 1e5]); px = Math.max(px, Math.hypot(p0.x - p1.x, p0.y - p1.y)) }
        ev.push({ z: Math.round(m.getZoom() * 100) / 100, k: Math.round(k * 100) / 100, n: b.length, px: Math.round(px * 10) / 10, comp: !(a.length === b.length && a.every((x, i) => x[0] === b[i][0])) }) }
      prev = f
    }
  }
  m.jumpTo({ center: [c.lon, c.lat], zoom: za, pitch: 60, bearing: 0 }); await new Promise((ok) => setTimeout(ok, 2500)); prev = firma()
  await tramo(zb); await tramo(za)
  return { ev, fotogramas, zmin }
}"""
with abrir(f"{URL}&esc=nodo13&yonodo=1&ajeno=1&tresd=1", cpu=1) as pag:
    esperar(6000)
    c = pag.evaluate("() => window.__h.yo()")
    r = pag.evaluate(JS, [14.5, 11, 5000])
    # un cambio de QUE nodos hay (grupo <-> postes, grupos que se parten) con los nodos visibles = salto; los desplazamientos de reparto a cuartos de zoom (px) se anotan aparte
    con_saltos = [e for e in r["ev"] if e["comp"] and e["k"] > 0.35]
    print(json.dumps({"cambios": r["ev"], "saltos_de_composicion": len(con_saltos), "desplazamiento_max_px": max((e["px"] for e in r["ev"]), default=0), "fotogramas": r["fotogramas"], "zmin": r["zmin"]}))
    (SAL / "nodos_grupo.json").write_text(json.dumps(r), encoding="utf-8")
    if con_saltos:
        raise SystemExit("FALLA: los nodos cambian con nodos visibles")
