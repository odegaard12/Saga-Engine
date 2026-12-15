"""15/12/2026 (6.12.58 en el iPhone: «la foto gira alrededor y va muy mal, va a saltos»). Banco: la foto de campo en tu sitio con N jugadores
andando a 0,5 m/s a 0-10 m (`mover=1`) y la cámara girando GIRO grados en DURACION s. A cada fotograma, en la página:
  - el lado de la tarjeta respecto a su punta en pantalla (arriba/abajo/izquierda/derecha) y su dirección (cambio > 20°);
  - el salto de la tarjeta respecto a su punta entre fotogramas (px CSS): la punta se mueve con la cámara, la tarjeta no debe dar tirones;
  - si va encima de los jugadores.
Resumen: cambios de lado, salto máximo, fotogramas con salto > 4 px, % de tiempo encima. CAPTURAS=4 capturas repartidas.
Entorno: GPU=1 DPR=1 N=13 ESC=c15 Z=19 P=60 GIRO=90 DURACION=30 TRESD=1 SALIDA=out ETIQUETA=x.
"""
import json
import math
import os
from pathlib import Path

from pw import URL, abrir, esperar

N = int(os.environ.get("N", "13"))
ESC = os.environ.get("ESC", "c15")
Z = float(os.environ.get("Z", "19"))
P = float(os.environ.get("P", "60"))
GIRO = float(os.environ.get("GIRO", "90"))
DURACION = float(os.environ.get("DURACION", "30"))
TRESD = os.environ.get("TRESD", "1")
CAPTURAS = int(os.environ.get("CAPTURAS", "4"))
SAL = Path(os.environ.get("SALIDA", "out"))
ETIQUETA = os.environ.get("ETIQUETA", "x")

GRABAR = r"""([dur]) => new Promise((fin) => {
  const m = window.__sagaMapa, foto = window.__h.foto(), muestras = []
  const t0 = performance.now()
  const paso = () => {
    const p = m.project([foto.lon, foto.lat])
    const f = m.queryRenderedFeatures({ layers: ['saga-fotos-capa', 'saga-fotos-encima-capa'].filter((c) => m.getLayer(c)) })
      .find((q) => q.properties.tipo === 'foto')
    if (f) {
      // El centro de la tarjeta en pantalla respecto a la punta: `icon-offset` x `icon-size` evaluados por el propio estilo para esa foto (vale
      // para el brazo de 8 direcciones de antes, `dir`/`k`, y para el tallo de ahora, `largo`). Con ancla `center` es el centro de la imagen.
      const capa = m.style._layers[f.layer.id], rasgo = { type: 'Point', properties: f.properties }
      const s = capa.layout.get('icon-size').evaluate(rasgo, {}), off = capa.layout.get('icon-offset').evaluate(rasgo, {})
      const largo = Number(f.properties.largo ?? f.properties.k ?? f.properties.dir ?? 0)
      const dx = off[0] * s, dy = off[1] * s
      muestras.push({ t: performance.now() - t0, dx, dy, encima: f.layer.id === 'saga-fotos-encima-capa', largo, px: p.x, py: p.y })
    }
    if (performance.now() - t0 < dur * 1000) requestAnimationFrame(paso)
    else fin(muestras)
  }
  requestAnimationFrame(paso)
})"""


def lado(dx, dy):
    return ("der" if dx > 0 else "izq") if abs(dx) > abs(dy) else ("abajo" if dy > 0 else "arriba")


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    url = f"{URL}&fotos=2&campo=1&nivel=9&tresd={TRESD}&esc={ESC}&n={N}&mover=1"
    with abrir(url, cpu=1) as pag:
        esperar(6000)
        foto = pag.evaluate("() => window.__h.foto()")
        pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [Z, P, [foto["lon"], foto["lat"]]])
        esperar(4000)
        # El panel de depuración tapa la parte de arriba de la captura: fuera (sólo de la vista; el mapa sigue igual).
        pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
        pag.evaluate("([g, d]) => { window.__sagaMapa.easeTo({ bearing: g, duration: d * 1000, easing: (x) => x }); return 0 }", [GIRO, DURACION])
        tarea = pag.evaluate_handle(f"() => ({GRABAR})([{DURACION}])")
        for i in range(CAPTURAS):
            esperar(int(DURACION * 1000 / CAPTURAS) - 300)
            pag.screenshot(path=str(SAL / f"quieta_{ETIQUETA}_{i + 1}.png"), timeout=60000)
        muestras = tarea.json_value()
    lados = [lado(m["dx"], m["dy"]) for m in muestras]
    cambios = sum(1 for a, b in zip(lados, lados[1:]) if a != b)
    # Cambios de DIRECCIÓN de la tarjeta respecto a su punta (más de 20°; con la tarjeta pegada, dx = dy = 0 no cuenta como dirección).
    angs = [math.degrees(math.atan2(m["dy"], m["dx"])) for m in muestras if abs(m["dx"]) + abs(m["dy"]) > 1]
    direcciones = sum(1 for a, b in zip(angs, angs[1:]) if abs((b - a + 180) % 360 - 180) > 20)
    saltos = [((b["dx"] - a["dx"]) ** 2 + (b["dy"] - a["dy"]) ** 2) ** 0.5 for a, b in zip(muestras, muestras[1:])]
    res = {
        "fotogramas": len(muestras), "lados": sorted(set(lados)), "cambios_de_lado": cambios, "cambios_de_direccion": direcciones,
        "salto_max_px": round(max(saltos or [0]), 2), "saltos_mayores_4px": sum(1 for s in saltos if s > 4),
        "encima_pct": round(100 * sum(1 for m in muestras if m["encima"]) / max(1, len(muestras)), 1),
        "largo_min": min((m["largo"] for m in muestras), default=None), "largo_max": max((m["largo"] for m in muestras), default=None),
    }
    (SAL / f"foto-quieta-{ETIQUETA}.json").write_text(json.dumps({"resumen": res, "muestras": muestras}, indent=1), encoding="utf-8")
    print("RESUMEN", json.dumps(res), flush=True)


main()
