# -*- coding: utf-8 -*-
"""¿Cómo aparecen los nodos al ampliar? Mide, fotograma a fotograma, cuántos nodos (y de qué clase: suelto o grupo) se dibujan
mientras el zoom sube. MODO=3d|2d  DESDE=12  HASTA=15  MS=4000"""
import os

from pw import URL, abrir, esperar

MODO = os.environ.get("MODO", "3d")
DESDE, HASTA, MS = float(os.environ.get("DESDE", 12)), float(os.environ.get("HASTA", 15)), int(os.environ.get("MS", 4000))
JS = """
([desde, hasta, ms]) => new Promise((ok) => {
  const m = window.__sagaMapa
  const capas = ['saga-nodos-iconos-capa', 'saga-nodos-monedas2d-capa', 'saga-nodos-moneda-capa']
  const ids = capas.filter((c) => m.getLayer(c))
  m.jumpTo({ zoom: desde })
  const filas = []
  let ultimo = ''
  const t0 = performance.now()
  m.once('idle', () => {
    m.easeTo({ zoom: hasta, duration: ms, easing: (t) => t })
    const paso = () => {
      const z = m.getZoom()
      const f = m.queryRenderedFeatures({ layers: ids })
      const sueltos = new Set(f.filter((x) => !x.properties.grupoId).map((x) => x.properties.icono)).size
      const grupos = new Set(f.filter((x) => x.properties.grupoId).map((x) => x.properties.icono)).size
      const op = ids.map((c) => JSON.stringify(m.getPaintProperty(c, 'icon-opacity')).slice(0, 12)).join('|')
      const clave = sueltos + '/' + grupos
      if (clave !== ultimo) { filas.push([Math.round(z * 100) / 100, sueltos, grupos, Math.round(performance.now() - t0)]); ultimo = clave }
      if (z >= hasta - 0.01 && !m.isMoving()) return ok({ filas, op })
      requestAnimationFrame(paso)
    }
    paso()
  })
})
"""
with abrir(f"{URL}&nivel=5&tresd={1 if MODO == '3d' else 0}", cpu=2) as pag:
    esperar(3000)
    r = pag.evaluate(JS, [DESDE, HASTA, MS])
    print("opacidades", r["op"])
    print("zoom, sueltos, grupos, ms:")
    for f in r["filas"]:
        print(f)
