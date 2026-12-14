# -*- coding: utf-8 -*-
"""14/12: 1, 2, 5, 10 y 15 jugadores (contigo) a 0-10 m de ti (`esc=cN`, campo abierto), en 2D y 3D, z15/z17/z18,5/z20, cenital y 60°.
Por vista mide: (1) discrepancias de modo (estado `tresD` de cada punto frente al tuyo), (2) pares de retratos/iconos que se pisan en
pantalla (con tu elemento aparte), (3) elementos con opacidad o escala < 1 (degradados) o fuera de la pantalla. Guarda capturas.
Sin los GLB privados el banco no pinta cuerpos: todos van en retrato (y el modo debe coincidir igual).

  ESCS=c2,c15 ZOOMS=17,19,20 PITCHS=0,45,60 TRESDS=0,1 SALIDA=out/capturas_14_12 ETIQUETA=despues
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

ESCS = os.environ.get("ESCS", "c1,c2,c5,c10,c15").split(",")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "15,17,18.5,20").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "0,45,60").split(",")]
TRESDS = os.environ.get("TRESDS", "0,1").split(",")
FOTOS = set(os.environ.get("FOTOS", "").split(","))  # claves esc_z_p_t de las que guardar captura
SAL = Path(os.environ.get("SALIDA", "out/capturas_14_12"))

MEDIR = r"""() => {
  const m = window.__sagaMapa
  const z = m.getZoom(), t = Math.min(1, Math.max(0, (z - 12) / 8)), b8 = 1.25 ** (t * 8)
  const tam = 0.8 + ((b8 - 1) / (1.25 ** 8 - 1)) * 1.1, radio = 25 * tam
  const W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const els = []
  for (const [capa, fuente] of [['saga-jugador-capa', 'saga-jugador'], ['saga-otros-capa', 'saga-otros']]) {
    for (const f of m.queryRenderedFeatures({ layers: [capa] })) {
      const id = f.id ?? f.properties.fid
      const p = m.project(f.geometry.coordinates)
      const st = m.getFeatureState({ source: f.source, id }) || {}
      els.push({ id: String(id), yo: capa === 'saga-jugador-capa', x: p.x, y: p.y, tresD: Number(st.tresD || 0), op: Number(f.properties.opacidad ?? 1), esc: Number(f.properties.escala ?? 1), grupo: String(f.properties.icono || '').startsWith('otros-grupo') })
    }
  }
  const yo = els.find((e) => e.yo)
  let disc = 0, pares = 0, conYo = 0, degr = 0, fuera = 0
  for (const e of els) {
    if (!e.yo && !e.grupo && yo && Math.round(e.tresD) !== Math.round(yo.tresD)) disc++
    if (e.op < 0.999 || e.esc < 0.999) degr++
    if (e.x < 0 || e.y < 0 || e.x > W || e.y > H) fuera++
  }
  for (let a = 0; a < els.length; a++) for (let b = a + 1; b < els.length; b++) {
    const d = Math.hypot(els[a].x - els[b].x, els[a].y - els[b].y)
    if (d < 2 * radio - 0.5) { if (els[a].yo || els[b].yo) conYo++; else pares++ }
  }
  // 14/12 (tarde): hueco (px) entre tu borde y el del más cercano (retratos e iconos de grupo, círculos de `radio`). 14/12 (noche): y el de
  // cada uno con su vecino más cercano (el menor y el mayor), y cuántos van sueltos.
  const huecos = yo ? els.filter((e) => !e.yo).map((e) => Math.hypot(e.x - yo.x, e.y - yo.y) - 2 * radio) : []
  const r1 = (v) => Math.round(v * 10) / 10
  const hueco = huecos.length ? r1(Math.min(...huecos)) : null
  const vecino = els.length > 1 ? els.map((e) => Math.min(...els.filter((o) => o !== e).map((o) => Math.hypot(e.x - o.x, e.y - o.y) - 2 * radio))) : []
  return { elementos: els.length, sueltos: els.filter((e) => !e.yo && !e.grupo).length, grupos: els.filter((e) => e.grupo).length, disc, pares, conYo, degr, fuera, hueco,
    vecinoMin: vecino.length ? r1(Math.min(...vecino)) : null, vecinoMax: vecino.length ? r1(Math.max(...vecino)) : null, yoTresD: yo ? yo.tresD : null }
}"""


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    filas = []
    for esc in ESCS:
        for tresd in TRESDS:
            url = f"{URL}&nivel=9&tresd={tresd}&esc={esc}&campo=1"
            with abrir(url, cpu=1) as pag:
                esperar(5000)
                yo = pag.evaluate("() => window.__h.yo()")
                for p in PITCHS:
                    for z in ZOOMS:
                        pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [z, p, [yo["lon"], yo["lat"]]])
                        esperar(3500)
                        r = pag.evaluate(MEDIR)
                        k = f"{esc}_z{z:g}_p{p:g}_{'3d' if tresd == '1' else '2d'}"
                        filas.append({"vista": k, **r})
                        print(k, r, flush=True)
                        if k in FOTOS or "todas" in FOTOS:
                            try:
                                pag.screenshot(path=str(SAL / f"{k}.png"), timeout=60000)
                            except Exception as e:  # noqa: BLE001
                                print("sin captura", k, e)
    (SAL / f"medidas-{os.environ.get('ETIQUETA', 'x')}.json").write_text(json.dumps(filas, indent=1))


main()
