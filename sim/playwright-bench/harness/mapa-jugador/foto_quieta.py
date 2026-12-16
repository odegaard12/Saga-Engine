"""15/12 (propuesta A): el cartel de la foto no se mueve y los cuerpos que lo rodean no dan saltos. Banco: la foto de campo FN m al norte de ti con
N jugadores a 0-10 m y la cámara girando GIRO grados y luego ampliando de Z0 a Z1, en DURACION s cada tramo. A cada fotograma, en la página:
  - el sitio de cada cartel (lat/lon) frente al del primer fotograma (m): debe ser 0;
  - el paso de cada cuerpo (también tú) en el suelo entre fotogramas, en px de pantalla a ese zoom (lo que se mueve él, no la cámara): ≤ 4;
  - pares cartel-cuerpo más cerca que sus huellas (como foto_visible.py).
Resumen: cambios de sitio del cartel, salto máximo de un cuerpo, fotogramas con salto > 4 px, fotogramas con un cuerpo dentro de un cartel.
Entorno: GPU=1 DPR=1 N=15 ESC=c15 FN=0 Z0=17 Z1=19.5 P=60 GIRO=90 DURACION=10 CAPTURAS=4 SALIDA=out ETIQUETA=x.
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

ESC = os.environ.get("ESC", "c15")
FN = os.environ.get("FN", "0")
Z0 = float(os.environ.get("Z0", "17"))
Z1 = float(os.environ.get("Z1", "19.5"))
P = float(os.environ.get("P", "60"))
GIRO = float(os.environ.get("GIRO", "90"))
DURACION = float(os.environ.get("DURACION", "10"))
CAPTURAS = int(os.environ.get("CAPTURAS", "4"))
SAL = Path(os.environ.get("SALIDA", "out"))
ETIQUETA = os.environ.get("ETIQUETA", "x")

GRABAR = r"""([dur]) => new Promise((fin) => {
  const m = window.__sagaMapa, muestras = []
  const lonlat = (x, y) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI]
  const metros = (a, b) => { const k = 111320 * Math.cos((a[1] * Math.PI) / 180); return Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * 111320) }
  const t0 = performance.now()
  let antes = null, inicio = null
  const paso = () => {
    const car = window.__sagaCarteles?.()?.diagnostico() ?? []
    const av = window.__sagaAvatares?.()?.estadisticas?.()?.suelo ?? {}
    const cuerpos = Object.fromEntries(Object.entries(av).map(([k, s]) => [k, lonlat(s[0], s[1])]))
    const z = m.getZoom(), mpp = (156543.03392 * Math.cos((m.getCenter().lat * Math.PI) / 180)) / 2 ** z
    if (!inicio && car.length) inicio = Object.fromEntries(car.map((c) => [c.clave, [c.lon, c.lat]]))
    const esc = (k) => window.__sagaFuente?.()?.escala(k) ?? 1 // 15/12: el cuerpo se dibuja a la escala de su grupo
    let movido = 0, salto = 0, dentro = 0, yoDentro = 0, solapa = 0, delante = 0
    for (const c of car) {
      // 16/12: orden respecto a tu cuerpo: se solapan en pantalla (lado < medio ancho + radio del cuerpo) y la placa va DELANTE (más de 5 cm)
      const o = c.orden
      if (o && o.ladoM < o.medioM + o.holguraM * 0.5) { solapa++; if (o.fondoM > 0.05) delante++ }
      if (inicio?.[c.clave]) movido = Math.max(movido, metros(inicio[c.clave], [c.lon, c.lat]))
      const rb = (c.radio * 0.5) / 0.7
      // 15/12: tú no te mueves ni el cartel tampoco: si te pisa, cuenta aparte (`yoDentro`)
      for (const [k, p] of Object.entries(cuerpos)) if (metros([c.lon, c.lat], p) < c.radio + rb * esc(k) - 0.01) { if (k === 'yo') yoDentro++; else dentro++ }
    }
    if (antes) for (const [k, p] of Object.entries(cuerpos)) if (antes[k]) salto = Math.max(salto, metros(antes[k], p) / mpp)
    antes = cuerpos
    muestras.push({ t: Math.round(performance.now() - t0), z: +z.toFixed(3), carteles: car.length, movido, salto: +salto.toFixed(2), dentro, yoDentro, solapa, delante })
    if (performance.now() - t0 < dur * 1000) requestAnimationFrame(paso)
    else fin(muestras)
  }
  requestAnimationFrame(paso)
})"""


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    url = f"{URL}&fotos=2&campo=1&nivel=9&fn={FN}&tresd=1&esc={ESC}"
    with abrir(url, cpu=1) as pag:
        esperar(8000)
        foto = pag.evaluate("() => window.__h.foto()")
        pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [Z0, P, [foto["lon"], foto["lat"]]])
        esperar(20000)
        pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
        tarea = pag.evaluate_handle(f"() => ({GRABAR})([{2 * DURACION + 1}])")
        pag.evaluate("([g, d]) => { window.__sagaMapa.easeTo({ bearing: g, duration: d * 1000, easing: (x) => x }); return 0 }", [GIRO, DURACION])
        for i in range(CAPTURAS // 2):
            esperar(int(DURACION * 1000 / (CAPTURAS // 2)) - 300)
            pag.screenshot(path=str(SAL / f"quieta_{ETIQUETA}_giro_{i + 1}.png"), timeout=60000)
        pag.evaluate("([z, d]) => { window.__sagaMapa.easeTo({ zoom: z, duration: d * 1000, easing: (x) => x }); return 0 }", [Z1, DURACION])
        for i in range(CAPTURAS // 2):
            esperar(int(DURACION * 1000 / (CAPTURAS // 2)) - 300)
            pag.screenshot(path=str(SAL / f"quieta_{ETIQUETA}_zoom_{i + 1}.png"), timeout=60000)
        muestras = tarea.json_value()
    res = {
        "fotogramas": len(muestras), "carteles": sorted({m["carteles"] for m in muestras}),
        "cartel_movido_m": round(max((m["movido"] for m in muestras), default=0), 4),
        "salto_max_px": max((m["salto"] for m in muestras), default=0), "saltos_mayores_4px": sum(1 for m in muestras if m["salto"] > 4),
        "fotogramas_con_cuerpo_dentro": sum(1 for m in muestras if m["dentro"]),
        "fotogramas_contigo_dentro": sum(1 for m in muestras if m.get("yoDentro")),
        "fotogramas_solapandote": sum(1 for m in muestras if m.get("solapa")),
        "fotogramas_placa_delante_de_ti": sum(1 for m in muestras if m.get("delante")),
        "cambios_delante_detras": sum(1 for a, b in zip(muestras, muestras[1:]) if a.get("solapa") and b.get("solapa") and bool(a.get("delante")) != bool(b.get("delante"))),
    }
    (SAL / f"foto-quieta-{ETIQUETA}.json").write_text(json.dumps({"resumen": res, "muestras": muestras}, indent=1), encoding="utf-8")
    print("RESUMEN", json.dumps(res), flush=True)


main()
