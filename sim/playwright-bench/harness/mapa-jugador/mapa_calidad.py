"""16/12 (el dueño: «el mapa 3D recarga a distintas alturas: lejos pierde calidad y al ampliar es otra; la transicion es muy DE GOLPE»).
Mide los saltos del suelo al cambiar de nivel de teselas, con la camara QUIETA (asi la unica diferencia entre fotogramas es el mapa que se refina):
por cada zoom objetivo Z (de Z0 a Z1 en pasos de PASO) salta de Z-PASO a Z con jumpTo y, durante 1,6 s, captura cada fotograma del lienzo (reducido) y mide
la diferencia media absoluta (0-255, sobre los 3 canales):
  - `paso_max`: la mayor diferencia entre dos fotogramas consecutivos (un salto de golpe da un pico; un fundido suave, varios pequenos);
  - `total`: diferencia entre el primer fotograma tras el salto y el ultimo (lo que cambia el suelo al terminar de cargar);
  - `ms_fundido`: cuanto tarda en pasar del 10 % al 90 % del cambio.
Tambien una pasada CONTINUA (easeTo de Z0 a Z1 en DURACION s): diferencia media entre fotogramas consecutivos y los picos sobre la mediana.
Entorno: GPU=1 DPR=1 P=60 Z0=16 Z1=19.5 PASO=0.5 DURACION=20 SALIDA=out ETIQUETA=x. El servidor del arnés con RETARDO_TESELAS=250 imita la red.
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

P = float(os.environ.get("P", "60"))
Z0 = float(os.environ.get("Z0", "16"))
Z1 = float(os.environ.get("Z1", "19.5"))
PASO = float(os.environ.get("PASO", "0.5"))
DURACION = float(os.environ.get("DURACION", "20"))
SAL = Path(os.environ.get("SALIDA", "out"))
ETIQUETA = os.environ.get("ETIQUETA", "x")
OCULTAR = [c for c in os.environ.get("OCULTAR", "").split(",") if c]  # capas a apagar para aislar de cuál viene el salto

JS = r"""
window.__cal = {
  grab(ms) {
    return new Promise((fin) => {
      const m = window.__sagaMapa, c = document.createElement('canvas'); c.width = 98; c.height = 211
      const x = c.getContext('2d', { willReadFrequently: true })
      const fr = []; const t0 = performance.now()
      const iv = setInterval(() => m.triggerRepaint(), 40) // sin cambios no hay `render`: se pide uno cada 40 ms
      const al = () => {
        x.drawImage(m.getCanvas(), 0, 0, c.width, c.height)
        fr.push({ t: performance.now() - t0, d: x.getImageData(0, 0, c.width, c.height).data, z: m.getZoom() })
        if (performance.now() - t0 > ms) { m.off('render', al); clearInterval(iv); fin(fr) }
      }
      m.on('render', al); m.triggerRepaint()
    })
  },
  dif(a, b) { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4) / 3 },
  async paso(c, z0, z1, p, ms) {
    const m = window.__sagaMapa
    m.jumpTo({ center: c, zoom: z0, pitch: p, bearing: 0 }); await new Promise((r) => setTimeout(r, 3500))
    m.jumpTo({ center: c, zoom: z1, pitch: p, bearing: 0 })
    const fr = (await this.grab(ms)).slice(2) // los dos primeros son el salto de camara, no del mapa
    const d = fr.slice(1).map((f, i) => this.dif(fr[i].d, f.d))
    const tot = this.dif(fr[0].d, fr[fr.length - 1].d)
    const cum = fr.map((f) => this.dif(fr[0].d, f.d))
    const t10 = fr.find((f, i) => cum[i] >= 0.1 * tot), t90 = fr.find((f, i) => cum[i] >= 0.9 * tot)
    return { z: z1, fotogramas: fr.length, paso_max: Math.max(0, ...d), total: tot, ms_fundido: t10 && t90 ? t90.t - t10.t : null, pasos: d.map((v) => +v.toFixed(2)) }
  },
  async continuo(c, z0, z1, p, dur) {
    const m = window.__sagaMapa
    m.jumpTo({ center: c, zoom: z0, pitch: p, bearing: 0 }); await new Promise((r) => setTimeout(r, 4000))
    m.easeTo({ center: c, zoom: z1, pitch: p, duration: dur * 1000, easing: (t) => t })
    const fr = await this.grab(dur * 1000 + 500)
    return fr.slice(1).map((f, i) => ({ z: +f.z.toFixed(3), d: +this.dif(fr[i].d, f.d).toFixed(3) }))
  },
}
"""


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    url = f"{URL}&nivel=9&esc=0&fotos=0&tresd=0"
    with abrir(url, cpu=1) as pag:
        pag.evaluate("() => { " + JS + " }")
        esperar(6000)
        yo = pag.evaluate("() => window.__h.yo()")
        if os.environ.get("SINTERRENO") == "1":
            pag.evaluate("() => { window.__sagaMapa.setTerrain(null); return 0 }")
        if os.environ.get("FADE"):
            pag.evaluate("(f) => { window.__sagaMapa.setPaintProperty('saga-raster-capa', 'raster-fade-duration', f); return 0 }", float(os.environ["FADE"]))
        for capa in OCULTAR:
            pag.evaluate("(c) => { window.__sagaMapa.setLayoutProperty(c, 'visibility', 'none'); return 0 }", capa)
        c = [yo["lon"] + 0.004, yo["lat"] + 0.003]  # lejos de nodos y jugadores: sólo suelo
        pasos = []
        z = Z0 + PASO
        while z <= Z1 + 1e-6:
            r = pag.evaluate("([c, a, b, p]) => window.__cal.paso(c, a, b, p, 1600)", [c, z - PASO, z, P])
            pasos.append(r)
            print(f"z {z - PASO:.2f}->{z:.2f}: paso_max {r['paso_max']:.2f} total {r['total']:.2f} fundido {r['ms_fundido']} ms", flush=True)
            z += PASO
        cont = pag.evaluate("([c, a, b, p, d]) => window.__cal.continuo(c, a, b, p, d)", [c, Z0, Z1, P, DURACION])
    ds = sorted(x["d"] for x in cont)
    med = ds[len(ds) // 2]
    picos = sorted(({"z": x["z"], "d": x["d"]} for x in cont if x["d"] > max(3 * med, med + 1)), key=lambda x: -x["d"])[:12]
    res = {"mediana_continuo": med, "max_continuo": ds[-1], "picos_continuo": picos, "paso_max_global": max(p["paso_max"] for p in pasos), "pasos": [{k: v for k, v in p.items() if k != "pasos"} for p in pasos]}
    (SAL / f"mapa-calidad-{ETIQUETA}.json").write_text(json.dumps({"resumen": res, "pasos": pasos, "continuo": cont}), encoding="utf-8")
    print("RESUMEN", json.dumps({k: v for k, v in res.items() if k != "pasos"}), flush=True)


main()
