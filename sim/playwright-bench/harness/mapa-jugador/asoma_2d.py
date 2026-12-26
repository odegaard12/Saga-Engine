"""25/12: al ampliar del grupo a los cuerpos, ¿cuántos ms se ve algún retrato 2D suelto? CPU=n frena el navegador como un móvil lento."""
import json, os
from pw import URL, abrir
CPU = float(os.environ.get("CPU", 6))
JS = r"""() => new Promise((fin) => {
  const m = window.__sagaMapa, r = [], t0 = performance.now(); let fuente
  const paso = () => {
    const A = window.__sagaAvatares(), P = window.__sagaPos()
    const otros = Object.keys(P).filter((k) => k !== 'yo'); const grupo = otros.some((k) => k.startsWith('grupo'))
    let f = []; try { f = m.queryRenderedFeatures({ layers: ['saga-otros-capa'] }) } catch (e) { f = String(e) }
    const sueltos = Array.isArray(f) ? f.filter((x) => !x.properties.grupo && (1 - (x.state.tresD ?? 0)) * (x.properties.opacidad ?? 1) > 0.15).length : f
    r.push([Math.round(performance.now() - t0), +m.getZoom().toFixed(2), sueltos, otros.filter((k) => !k.startsWith('grupo') && A.mezcla(k) > 0.5).length, JSON.stringify(A.diagnostico?.().espera ?? A.estado?.().espera ?? null)])
    if (performance.now() - t0 < 9000) requestAnimationFrame(paso); else fin(r)
  }
  m.easeTo({ zoom: 18.3, duration: 1200 }); requestAnimationFrame(paso)
})"""
with abrir(f"{URL}&nivel=9&tresd=1&esc=siembra7&campo=1&mx=1", cpu=CPU) as pag:
    pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
    pag.evaluate("() => { const y = window.__h.yo(); window.__sagaMapa.jumpTo({ center: [y.lon, y.lat], zoom: 14, pitch: 55, bearing: 0 }); return 0 }")
    pag.wait_for_timeout(int(os.environ.get("ANTES", 1500)))
    m = pag.evaluate(JS)
ms = sum(b[0] - a[0] for a, b in zip(m, m[1:]) if isinstance(a[2], int) and a[2] > 0)
print("ms con retratos 2D sueltos:", ms, "| cuerpos todos a los", next((a[0] for a in m if a[3] >= 7), None), "ms | fotogramas", len(m))
ant = None
for a in m:
    q = a[2:4] + [{k: v for k, v in (json.loads(a[4]) or {}).items() if k not in ('edadMs', 'esperaMs')}]
    if q != ant: print(a); ant = q
