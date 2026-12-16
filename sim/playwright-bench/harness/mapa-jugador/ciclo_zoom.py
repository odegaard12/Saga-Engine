# -*- coding: utf-8 -*-
"""16/12 (6.12.63, iPhone): ciclo continuo z19,5 -> 14 -> 19,5 (3D p60) con 13 jugadores en un nodo: por fotograma, la escala con que se pinta cada cuerpo
(`diagnostico().crece`) y cuantos hay a la vista; la diferencia maxima entre jugadores en cada fotograma debe ser ~0 (todos siguen la MISMA curva de mezcla),
y nadie debe estar a medias mientras otros estan enteros.
  GPU=1 DPR=1 ARNES=... SALIDA=out/nodo_16_12/ciclo python ciclo_zoom.py"""
import json, os
from pathlib import Path
from pw import URL, abrir, esperar
SAL = Path(os.environ.get("SALIDA", "out/nodo_16_12/ciclo"))
SAL.mkdir(parents=True, exist_ok=True)
MS = int(os.environ.get("MS", "6000"))
CICLO = r"""async ([za, zb, ms]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  const filas = []
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  async function tramo(z0, z1) {
    m.easeTo({ center: [c.lon, c.lat], zoom: z1, pitch: 60, bearing: 0, duration: ms, easing: (t) => t })
    const t0 = performance.now()
    while (performance.now() - t0 < ms + 1200) {
      await raf()
      const d = window.__sagaAvatares()?.diagnostico(), P = window.__sagaPos(), enGrupo = window.__sagaFuente().enGrupo || new Set()
      const cr = d ? d.crece : {}
      const vals = Object.entries(cr).filter(([k]) => k !== 'yo').map(([, v]) => v)
      let grupos = 0
      for (const k of Object.keys(P)) if (k.startsWith('grupo:')) grupos++
      filas.push({ z: Math.round(m.getZoom() * 1000) / 1000, t: Math.round(performance.now() - t0), n: vals.filter((v) => v > 0).length, tot: vals.length,
        min: Math.min(...vals), max: Math.max(...vals), spread: Math.max(...vals) - Math.min(...vals), grupos, enGrupo: enGrupo.size,
        medio: vals.filter((v) => v > 0.02 && v < 0.98).length, yo: cr.yo ?? null })
    }
  }
  m.jumpTo({ center: [c.lon, c.lat], zoom: za, pitch: 60, bearing: 0 })
  await new Promise((ok) => setTimeout(ok, 1500))
  await tramo(za, zb)
  const sal = filas.length
  await tramo(zb, za)
  return { filas, sal }
}"""
with abrir(f"{URL}&esc={os.environ.get('ESC','nodo13')}&yonodo=1&ajeno=1&tresd=1", cpu=1) as pag:
    esperar(6000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 19.5, pitch: 60, bearing: 0 }); return 0 }", [c])
    esperar(25000)
    r = pag.evaluate(CICLO, [19.5, 14, MS])
    f = r["filas"]
    # solo con cuerpos a medias (0 < crece < 1) importa la curva; "spread" = diferencia maxima entre jugadores en un mismo fotograma
    # (entre los que se pintan; quien aun no esta -0- cuenta como diferencia)
    res = {"fotogramas": len(f), "spread_max": max(x["spread"] for x in f), "frames_spread_gt_0_02": sum(1 for x in f if x["spread"] > 0.02),
           "frames_medio": sum(1 for x in f if x["medio"]), "max_a_medias_a_la_vez": max(x["medio"] for x in f),
           "z_con_spread": sorted({round(x["z"], 1) for x in f if x["spread"] > 0.02})[:20],
           "z_grupo": [min((x["z"] for x in f if x["grupos"]), default=None), max((x["z"] for x in f if x["grupos"]), default=None)],
           "z_cuerpos": [min((x["z"] for x in f if x["n"]), default=None), max((x["z"] for x in f if x["n"]), default=None)],
           "frames_cuerpos_y_grupo": sum(1 for x in f if x["n"] and x["grupos"]), "frames_sin_nada": sum(1 for x in f if not x["n"] and not x["grupos"])}
    # lo que cambia la escala de un cuerpo entre dos fotogramas (a 30-60 fps un fundido de 600 ms no pasa de ~0,2): un salto grande = aparece o desaparece de golpe
    res["salto_max_entre_fotogramas"] = round(max((abs(b["max"] - a["max"]) for a, b in zip(f, f[1:])), default=0), 3)
    (SAL / "ciclo.json").write_text(json.dumps({"res": res, "filas": f, "sal": r["sal"]}), encoding="utf-8")
    print(json.dumps(res))
    # tabla por tramo cada ~10 fotogramas para verla
    for i in range(0, len(f), 12):
        x = f[i]; print(i, x["z"], "n", x["n"], "min/max %.2f/%.2f" % (x["min"], x["max"]), "grupos", x["grupos"])
    malos = [k for k, bad in (("spread", res["spread_max"] > 0.02), ("sin_nada", res["frames_sin_nada"] > 0), ("salto", res["salto_max_entre_fotogramas"] > 0.35), ("sin_fundido", res["frames_medio"] < 6)) if bad]
    if malos:
        raise SystemExit(f"FALLA: {malos}")
