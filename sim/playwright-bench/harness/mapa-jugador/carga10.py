# -*- coding: utf-8 -*-
"""16/12: ¿en qué orden y cuándo se dibuja cada nodo 3D al cargar? Grabadora desde el primer fotograma: por nodo, el primer instante en que
el mapa lo dibuja (queryRenderedFeatures de los postes), si su imagen estaba horneada y cuántas veces entra y sale de pantalla (parpadeo).
Cuando el mapa existe se pone a ZOOM/PITCH con todos los nodos a la vista.  NIVEL=9 ZOOM=15 PITCH=55 MS=7000  GPU=1 SALIDA=carpeta"""
import json
import os

from pw import SALIDA, URL, abrir, esperar

NIVEL = os.environ.get("NIVEL", "9")
ZOOM = float(os.environ.get("ZOOM", "15"))
PITCH = float(os.environ.get("PITCH", "55"))
MS = int(os.environ.get("MS", "7000"))
INIT = r"""(() => {
  const R = { nodos: {}, halo: [], t0: 0, frames: 0 }
  window.__carga = R
  let puesto = false
  const paso = () => {
    const m = window.__sagaMapa
    if (m && m.getLayer && m.getLayer('saga-nodos-iconos-capa') && window.__h) {
      if (!R.t0) R.t0 = performance.now()
      if (!puesto) { puesto = true; const n = window.__h.nodos()[%NIVEL%]; m.jumpTo({ center: [n.lon, n.lat], zoom: %ZOOM%, pitch: %PITCH%, bearing: 0 }) }
      const t = Math.round(performance.now() - R.t0)
      R.frames++
      const f = m.queryRenderedFeatures({ layers: ['saga-nodos-iconos-capa'] })
      const vistos = new Set(f.map((x) => x.properties.icono3d || x.properties.icono))
      for (const k of vistos) { const r = (R.nodos[k] ||= { primero: t, estados: [] }); if (r.estados.length === 0 || r.estados[r.estados.length - 1][1] === 0) r.estados.push([t, 1]) }
      for (const k of Object.keys(R.nodos)) if (!vistos.has(k)) { const r = R.nodos[k]; if (r.estados[r.estados.length - 1][1] === 1) r.estados.push([t, 0]) }
      const h = m.queryRenderedFeatures({ layers: ['saga-nodos-halo-capa'] }).length
      if (!R.halo.length || R.halo[R.halo.length - 1][1] !== h) R.halo.push([t, h])
    }
    requestAnimationFrame(paso)
  }
  requestAnimationFrame(paso)
})()""".replace("%NIVEL%", NIVEL).replace("%ZOOM%", str(ZOOM)).replace("%PITCH%", str(PITCH))


def main():
    with abrir(f"{URL}&nivel={NIVEL}&tresd=1&dentro=6", cpu=1, init=INIT) as pag:
        esperar(MS)
        r = pag.evaluate("() => window.__carga")
    nodos = r["nodos"]
    filas = sorted(((v["primero"], k, len(v["estados"])) for k, v in nodos.items()))
    for t, k, n in filas:
        print(f"{t:6d} ms  {k:42s} entradas/salidas: {n}")
    print("halo (ms, nº dibujados):", r["halo"][:10])
    en_juego = [t for t, k, _ in filas if "-actual-" in k]
    otros = [t for t, k, _ in filas if "-actual-" not in k]
    res = {"en_juego_ms": en_juego, "otros_primero_ms": min(otros, default=None), "otros_ultimo_ms": max(otros, default=None), "parpadeos": sum(max(0, n - 1) for _, _, n in filas), "nodos_vistos": len(filas), "halo": r["halo"][:10]}
    print(json.dumps(res))
    (SALIDA / "carga10.json").write_text(json.dumps({"resumen": res, "nodos": nodos}), encoding="utf-8")


if __name__ == "__main__":
    main()
