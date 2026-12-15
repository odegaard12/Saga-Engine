# -*- coding: utf-8 -*-
"""15/12 (propuesta A): la foto de campo es un CARTEL 3D sólido (con cuerpos) o una miniatura con piquito encima de los retratos (sin ellos).

Escenas: `fotos=2&campo=1&fn=FN` (la foto FN m al norte de ti; 0 = en tu sitio exacto, justo tras hacerla) con N jugadores a 0-10 m (`esc=cN`),
o con PILA=1 `fotos=4&nivel=4` (3 fotos en el nodo en juego: un cartel por foto en corro). Por vista (zoom x inclinación x rumbo), tras el
reposo de los cuerpos (el apartado se suaviza en ~1 s):
  - carteles: cuántos se dibujan y su sitio (lat/lon) frente al que les toca (`sitiosDeCarteles`): debe ser el de la foto;
  - dentro: pares cartel-cuerpo (también tú) más cerca que la suma de sus huellas (radio del cartel + 0,5 m de cuerpo a la escala): debe ser 0;
  - pisados: pares de carteles más cerca que dos huellas: debe ser 0;
  - miniatura: si la capa de la miniatura (2D) tiene la foto a la vista.
CAPTURAS=1 guarda una captura por vista en SALIDA.
  GPU=1 DPR=2 ESCS=c1,c15 TRESDS=1 ZOOMS=17,19 PITCHS=60 RUMBOS=0 FN=0 PILA=0 CAPTURAS=1 SALIDA=out ETIQUETA=x
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

ESCS = os.environ.get("ESCS", "c1,c15").split(",")
TRESDS = os.environ.get("TRESDS", "1").split(",")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "17,19").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "60").split(",")]
RUMBOS = [float(r) for r in os.environ.get("RUMBOS", "0").split(",")]
FN = os.environ.get("FN", "0")
PILA = os.environ.get("PILA") == "1"
CAPTURAS = os.environ.get("CAPTURAS", "1") == "1"
SAL = Path(os.environ.get("SALIDA", "out"))
ETIQUETA = os.environ.get("ETIQUETA", "x")

# Mercator (0-1) -> metros este/norte respecto a un punto.
MEDIR = r"""() => {
  const m = window.__sagaMapa
  const car = window.__sagaCarteles?.()?.diagnostico() ?? []
  const av = window.__sagaAvatares?.()?.estadisticas?.()?.suelo ?? {}
  const lonlat = (x, y) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI]
  const metros = (a, b) => { const k = 111320 * Math.cos((a[1] * Math.PI) / 180); return Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * 111320) }
  const cuerpos = Object.entries(av).map(([clave, s]) => [clave, lonlat(s[0], s[1])])
  const esc = (k) => window.__sagaFuente?.()?.escala(k) ?? 1 // 15/12: el cuerpo se dibuja a la escala de su grupo
  let dentro = 0, peor = Infinity, pisados = 0, yoDentro = Infinity
  for (const c of car) {
    const rc = c.radio, rb = (rc * 0.5) / 0.7 // huella de un cuerpo (0,5 m del modelo) a la misma escala que el cartel (0,7 m)
    for (const [k, p] of cuerpos) { const d = metros([c.lon, c.lat], p) - (rc + rb * esc(k)); if (k === 'yo') { yoDentro = Math.min(yoDentro, d); continue } peor = Math.min(peor, d); if (d < -0.01) dentro++ }
    for (const o of car) if (o.clave < c.clave && metros([c.lon, c.lat], [o.lon, o.lat]) < 2 * rc - 0.01) pisados++
  }
  const mini = m.queryRenderedFeatures({ layers: ['saga-fotos-capa'] }).filter((f) => f.properties.tipo === 'foto' || f.properties.tipo === 'pila').length
  return { carteles: car.length, sitios: car.map((c) => [c.clave, +c.lat.toFixed(7), +c.lon.toFixed(7)]), cuerpos: cuerpos.length, dentro, holgura_min_m: peor === Infinity ? null : +peor.toFixed(3), yo_m: yoDentro === Infinity ? null : +yoDentro.toFixed(2), pisados, miniatura: mini }
}"""


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    filas = []
    for esc in ESCS:
        for tresd in TRESDS:
            escena = "fotos=4&nivel=4" if PILA else f"fotos=2&campo=1&nivel=9&fn={FN}"
            with abrir(f"{URL}&{escena}&tresd={tresd}&esc={esc}", cpu=1) as pag:
                esperar(8000)
                if PILA:
                    obj = pag.evaluate("() => window.__h.nodos()[4]")
                else:
                    obj = pag.evaluate("() => window.__h.foto()")
                pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
                primera = True
                for p in PITCHS:
                    for r in RUMBOS:
                        for z in ZOOMS:
                            pag.evaluate("([z, p, b, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [z, p, r, [obj["lon"], obj["lat"]]])
                            # Los cuerpos tardan en cargar la primera vez; luego, el reposo del apartado (~1 s).
                            esperar(25000 if primera else 10000)
                            primera = False
                            k = f"{'pila' if PILA else 'fn' + FN}_{esc}_z{z:g}_p{p:g}_r{r:g}_{'3d' if tresd == '1' else '2d'}"
                            fila = {"vista": k, **pag.evaluate(MEDIR)}
                            if CAPTURAS:
                                pag.screenshot(path=str(SAL / f"{ETIQUETA}_{k}.png"), timeout=60000)
                            filas.append(fila)
                            print(json.dumps(fila), flush=True)
    (SAL / f"foto-visible-{ETIQUETA}.json").write_text(json.dumps(filas, indent=1), encoding="utf-8")
    print("RESUMEN", json.dumps({
        "vistas": len(filas), "dentro": sum(f["dentro"] for f in filas), "pisados": sum(f["pisados"] for f in filas),
        "holgura_min_m": min([f["holgura_min_m"] for f in filas if f["holgura_min_m"] is not None] or [None]) if any(f["holgura_min_m"] is not None for f in filas) else None,
        "carteles": sorted({f["carteles"] for f in filas}), "miniaturas": sorted({f["miniatura"] for f in filas}),
    }), flush=True)


main()
