# -*- coding: utf-8 -*-
"""20/12 (iPhone: "amplio en los nodos y se bloquea"): ciclos de zoom z14 <-> z19,5 sobre un nodo con 13 jugadores, CPU x4.
Por ciclo: tareas largas (>50 ms), fotograma mas largo, memoria JS y recursos WebGL vivos (texturas, buffers, framebuffers).
Si los recursos crecen ciclo a ciclo, hay fuga: en el iPhone acaba en cierre de la pestana.
  GPU=1 DPR=3 ARNES=... python sonda_bloqueo.py"""
import json, os
from pw import URL, abrir, esperar

CONTAR = r"""
(() => {
  const vivos = { tex: 0, buf: 0, fb: 0, rb: 0, prog: 0, vao: 0 }
  window.__glVivos = vivos
  const par = [['createTexture','deleteTexture','tex'],['createBuffer','deleteBuffer','buf'],['createFramebuffer','deleteFramebuffer','fb'],
               ['createRenderbuffer','deleteRenderbuffer','rb'],['createProgram','deleteProgram','prog'],['createVertexArray','deleteVertexArray','vao']]
  for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype])
    for (const [c, d, k] of par) {
      const oc = P[c], od = P[d]
      if (!oc) continue
      P[c] = function (...a) { const r = oc.apply(this, a); if (r) vivos[k]++; return r }
      P[d] = function (o, ...a) { if (o) vivos[k]--; return od.call(this, o, ...a) }
    }
  window.__largas = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__largas.push(Math.round(e.duration)) }).observe({ entryTypes: ['longtask'] })
})()
"""

CICLO = r"""async ([za, zb, ms]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  window.__largas.length = 0
  let peor = 0, n = 0
  async function tramo(z) {
    m.easeTo({ center: [c.lon, c.lat], zoom: z, pitch: 60, bearing: 0, duration: ms })
    const t0 = performance.now()
    let t = t0
    while (performance.now() - t0 < ms + 1500) { await raf(); const a = performance.now(); peor = Math.max(peor, a - t); t = a; n++ }
  }
  await tramo(zb); await tramo(za)
  return { peorMs: Math.round(peor), fotogramas: n, largas: window.__largas.length, sumaLargas: window.__largas.reduce((s, x) => s + x, 0),
           maxLarga: Math.max(0, ...window.__largas), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), gl: { ...window.__glVivos } }
}"""

if __name__ == "__main__":
  with abrir(f"{URL}&esc={os.environ.get('ESC','nodo13')}&yonodo=1&ajeno=1&tresd=1", cpu=int(os.environ.get("CPU", "4")), init=CONTAR) as pag:
    esperar(8000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 14, pitch: 60, bearing: 0 }); return 0 }", [c])
    esperar(8000)
    for i in range(int(os.environ.get("CICLOS", "6"))):
        r = pag.evaluate(CICLO, [14, 19.5, 2500])
        print(i, json.dumps(r), flush=True)
