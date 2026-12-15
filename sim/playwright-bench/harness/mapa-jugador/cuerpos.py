# -*- coding: utf-8 -*-
"""15/12: con los CUERPOS 3D de verdad (los GLB de assets_privados/avatares, ver vite.config.mjs): por escena `esc=cN` (campo abierto)
entra en 3D desde 2D (modelos en frío), recorre z x inclinación y vuelve 3D->2D->3D (en caliente). Mide:
  - modo: quién va en cuerpo y quién en retrato (los del grupo con número aparte) y si alguien va en retrato mientras tú tienes cuerpo;
  - tiempos: desde el cambio a 3D hasta tu cuerpo y hasta todos montados y del todo fundidos (mezcla 1);
  - solapes: siluetas proyectadas (caja pies-cabeza de 0,3 m a cada lado, de `estadisticas().pantalla`) y aros en el suelo (0,47 m;
    el tuyo 0,52 m) con la posición dibujada; qué fracción de tu silueta tapan los que están delante (pies más abajo en pantalla);
  - invisibles al volver: quien va en 3D (enTresD) sin cuerpo pintado;
  - fps: fotogramas del mapa (eventos `render`) y de rAF en 4 s, y el medidor de la capa.

  GPU=1 ESCS=c2,c5,c15 ZOOMS=17.5,19,20 PITCHS=45,60 SALIDA=out/cuerpos_15_12 FOTOS=c15_z19_p60,... (RELIEVE=plano en el servidor)
"""
import base64
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

ESCS = os.environ.get("ESCS", "c2,c5,c15").split(",")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "17.5,19,20").split(",")]
PITCHS = [float(p) for p in os.environ.get("PITCHS", "45,60").split(",")]
FOTOS = set(os.environ.get("FOTOS", "").split(","))
SAL = Path(os.environ.get("SALIDA", "out/cuerpos_15_12"))

# Grabadora: en cada `render` del mapa, quién va en 3D y su mezcla; con `mitad`, una captura del lienzo cuando tu mezcla pasa de 0,35-0,65.
GRABAR = r"""(mitad) => {
  const m = window.__sagaMapa, A = window.__sagaAvatares()
  const g = { t0: performance.now(), f: [], cap: null, raf: 0 }
  const enRender = () => {
    const t = performance.now() - g.t0, en = [...A.enTresD()], mz = {}
    for (const k of A.diagnostico().motivos.keys()) mz[k] = Math.round(A.mezcla(k) * 1000) / 1000
    g.f.push({ t, en, mz, vis: Object.keys(A.estadisticas().pantalla) })
    if (mitad && !g.cap && mz.yo > 0.35 && mz.yo < 0.65) g.cap = { t, mz: mz.yo, url: m.getCanvas().toDataURL('image/png') }
  }
  m.on('render', enRender)
  const raf = () => { g.raf++; if (g.vivo) requestAnimationFrame(raf) }
  g.vivo = true; requestAnimationFrame(raf)
  g.parar = () => { g.vivo = false; m.off('render', enRender) }
  window.__grab = g
  return 0
}"""
PARAR = r"""() => { const g = window.__grab; g.parar(); return { f: g.f, cap: g.cap, raf: g.raf, ms: performance.now() - g.t0 } }"""

MEDIR = r"""() => {
  const m = window.__sagaMapa, A = window.__sagaAvatares(), d = A.diagnostico(), est = A.estadisticas()
  const P = window.__sagaPos(), W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const enGrupo = new Set(Object.keys(P).filter((k) => k.startsWith('grupo:')).flatMap((k) => k.slice(6).split('|')))
  const grupos = Object.keys(P).filter((k) => k.startsWith('grupo:')).map((k) => k.slice(6).split('|').length)
  const enPantalla = (k) => { const v = P[k]; if (!v || !v.dibujo) return false; const p = m.project([v.dibujo.lon, v.dibujo.lat]); return p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H }
  const tres = new Set(A.enTresD())
  const otros = Object.keys(P).filter((k) => k !== 'yo' && !k.startsWith('grupo:'))
  const sueltos = otros.filter((k) => !enGrupo.has(k) && enPantalla(k))
  const enRetrato = tres.has('yo') ? sueltos.filter((k) => !tres.has(k)).map((k) => k + ':' + (d.motivos.get(k) ?? 'sin_entrada')) : []
  const pan = est.pantalla, claves = Object.keys(pan)
  const sinCuerpo = [...tres].filter((k) => !pan[k])
  // siluetas: caja de 0,3 m a cada lado (ancho = px de 1,2 m) de la coronilla a los pies
  const caja = (k) => { const s = pan[k], w = (s.ancho / 1.2) * 0.3; return { x0: s.x - w, x1: s.x + w, y0: s.cabeza, y1: s.pies } }
  const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0)
  const inter = (a, b) => area({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) })
  let paresCuerpo = 0, peorCuerpo = 0, peorPar = null
  for (let i = 0; i < claves.length; i++) for (let j = i + 1; j < claves.length; j++) {
    const a = caja(claves[i]), b = caja(claves[j]), f = inter(a, b) / Math.max(1e-6, Math.min(area(a), area(b)))
    if (f > 0.02) paresCuerpo++
    if (f > peorCuerpo) { peorCuerpo = f; peorPar = claves[i] + '/' + claves[j] }
  }
  // tu silueta tapada por los de delante (rejilla 20x40 sobre tu caja)
  let tapadaYo = 0, quienTapa = []
  if (pan.yo) {
    const y = caja('yo'), del = claves.filter((k) => k !== 'yo' && pan[k].pies > pan.yo.pies).map((k) => [k, caja(k)])
    let n = 0, t = 0
    for (let i = 0; i < 20; i++) for (let j = 0; j < 40; j++) {
      const px = y.x0 + (i + 0.5) * (y.x1 - y.x0) / 20, py = y.y0 + (j + 0.5) * (y.y1 - y.y0) / 40
      t++
      const q = del.find(([, b]) => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1)
      if (q) { n++; if (!quienTapa.includes(q[0])) quienTapa.push(q[0]) }
    }
    tapadaYo = n / t
  }
  // aros en el suelo: distancia entre posiciones dibujadas (m) frente a la suma de radios
  const kLon = 111320 * Math.cos(m.getCenter().lat * Math.PI / 180)
  let paresAro = 0, peorAroM = 0
  const conCuerpo = claves.filter((k) => P[k] && P[k].dibujo)
  for (let i = 0; i < conCuerpo.length; i++) for (let j = i + 1; j < conCuerpo.length; j++) {
    const a = P[conCuerpo[i]].dibujo, b = P[conCuerpo[j]].dibujo
    const dm = Math.hypot((a.lon - b.lon) * kLon, (a.lat - b.lat) * 111320)
    const r = (conCuerpo[i] === 'yo' || conCuerpo[j] === 'yo' ? 0.52 : 0.47) + 0.47
    if (dm < r) { paresAro++; peorAroM = Math.max(peorAroM, r - dm) }
  }
  const r2 = (v) => Math.round(v * 100) / 100
  return { zoom: r2(m.getZoom()), pitch: r2(m.getPitch()), tope: d.tope, calidad: d.calidad, fpsCapa: r2(d.fps), enTresD: [...tres].length, pintados: claves.length,
    sueltosEnPantalla: sueltos.length, grupos, enRetrato, sinCuerpo, paresCuerpo, peorCuerpo: r2(peorCuerpo), peorPar, tapadaYo: r2(tapadaYo), quienTapa,
    paresAro, peorAroM: r2(peorAroM), altoYoPx: pan.yo ? Math.round(pan.yo.pies - pan.yo.cabeza) : null,
    mezclaMin: tres.size ? Math.round(Math.min(...[...tres].map((k) => A.mezcla(k))) * 1000) / 1000 : null,
    alturaPorProfundidad: pan.yo ? claves.filter((k) => k !== 'yo' && Math.abs(pan[k].pies - pan.yo.pies) <= 25).map((k) => r2((pan[k].pies - pan[k].cabeza) / (pan.yo.pies - pan.yo.cabeza))) : [],
    motivos: Object.fromEntries([...d.motivos].filter(([, v]) => v)) }
}"""

FPS = r"""async () => {
  const m = window.__sagaMapa; let r = 0, f = 0, vivo = true
  const on = () => r++; m.on('render', on)
  const raf = () => { f++; if (vivo) requestAnimationFrame(raf) }; requestAnimationFrame(raf)
  // girando el mapa (quieto, la capa congela las poses y el mapa sólo pinta a demanda): 60° en 4 s y vuelta
  const b0 = m.getBearing(); m.easeTo({ bearing: b0 + 60, duration: 4000, easing: (t) => t })
  await new Promise((res) => setTimeout(res, 4000)); vivo = false; m.off('render', on); m.jumpTo({ bearing: b0 })
  return { renderFps: Math.round(r / 4 * 10) / 10, rafFps: Math.round(f / 4 * 10) / 10 }
}"""


# Estabilidad: en cada `render`, dónde se ve cada uno (cuerpo: sus pies; si no, su dibujo proyectado) y su apartado en pantalla (dibujo
# menos punto real). Quieto: lo que se mueve de un fotograma al siguiente; con zoom: lo que salta el apartado. Y cuántos grupos hubo.
ESTABLE = r"""async ([ms, zoomA]) => {
  const m = window.__sagaMapa, A = window.__sagaAvatares()
  let prev = null, zSalto = null, maxQuieto = 0, maxSalto = 0, n = 0, grupos = 0, peorClave = null
  const on = () => {
    const P = window.__sagaPos(), pan = A.estadisticas().pantalla, cur = {}
    const c0 = m.getCenter(), kLon = 111320 * Math.cos(c0.lat * Math.PI / 180), mpp = 78271.517 / 2 ** m.getZoom() * Math.cos(c0.lat * Math.PI / 180)
    for (const [k, v] of Object.entries(P)) {
      if (!v.dibujo) continue
      if (k.startsWith('grupo:')) grupos++
      const d = m.project([v.dibujo.lon, v.dibujo.lat])
      // en pantalla: sus pies si tiene cuerpo (y lo tenía), si no su dibujo; el apartado, en metros del suelo
      cur[k] = { d, b: pan[k] ? { x: pan[k].x, y: pan[k].pies } : null, ae: (v.dibujo.lon - v.real.lon) * kLon, an: (v.dibujo.lat - v.real.lat) * 111320 }
    }
    if (prev) for (const [k, c] of Object.entries(cur)) {
      const p = prev[k]; if (!p) continue
      const q = c.b && p.b ? Math.hypot(c.b.x - p.b.x, c.b.y - p.b.y) : Math.hypot(c.d.x - p.d.x, c.d.y - p.d.y)
      const s = Math.hypot(c.ae - p.ae, c.an - p.an) / mpp
      if (q > maxQuieto) { maxQuieto = q; peorClave = k }
      if (s > maxSalto) { maxSalto = s; zSalto = Math.round(m.getZoom() * 100) / 100 + ':' + k }
    }
    prev = cur; n++
  }
  m.on('render', on)
  if (zoomA) m.easeTo({ zoom: zoomA, duration: ms, easing: (t) => t })
  else { const t0 = performance.now(); const tic = () => { if (performance.now() - t0 < ms) { m.triggerRepaint(); requestAnimationFrame(tic) } }; tic() }
  await new Promise((r) => setTimeout(r, ms + 100)); m.off('render', on)
  const r2 = (v) => Math.round(v * 100) / 100
  return { fotogramas: n, maxDesplazPx: r2(maxQuieto), peor: peorClave, maxSaltoApartadoPx: r2(maxSalto), zSalto, fotogramasConGrupo: grupos }
}"""


# 15/12 (regla del dueño: cada uno SIEMPRE en su sitio del suelo): en cada `render` de un zoom (o giro) lento, cuánto se aleja el dibujo de
# cada jugador (m del suelo) del que tenía al empezar, y si hubo grupos; al final, la mezcla (opacidad) más baja de los cuerpos y la
# altura en px de cada cuerpo frente a la tuya a la misma profundidad (pies a ±25 px de los tuyos).
SUELO = r"""async ([ms, zoomA, giro]) => {
  const m = window.__sagaMapa, A = window.__sagaAvatares()
  const kLon = 111320 * Math.cos(m.getCenter().lat * Math.PI / 180)
  const P0 = window.__sagaPos(), base = {}
  for (const [k, v] of Object.entries(P0)) if (v.dibujo && !k.startsWith('grupo:')) base[k] = v.dibujo
  let maxM = 0, peor = null, grupos = 0, n = 0
  const on = () => {
    const P = window.__sagaPos(); n++
    for (const [k, v] of Object.entries(P)) {
      if (k.startsWith('grupo:')) { grupos++; continue }
      const b = base[k]; if (!b || !v.dibujo) continue
      const d = Math.hypot((v.dibujo.lon - b.lon) * kLon, (v.dibujo.lat - b.lat) * 111320)
      if (d > maxM) { maxM = d; peor = k + '@z' + Math.round(m.getZoom() * 100) / 100 }
    }
  }
  m.on('render', on)
  m.easeTo({ ...(zoomA ? { zoom: zoomA } : {}), ...(giro ? { bearing: m.getBearing() + giro } : {}), duration: ms, easing: (t) => t })
  await new Promise((r) => setTimeout(r, ms + 1500)); m.off('render', on)
  const pan = A.estadisticas().pantalla, yo = pan.yo, tres = [...A.enTresD()]
  const mezclaMin = tres.length ? Math.min(...tres.map((k) => A.mezcla(k))) : null
  const alturas = yo ? Object.entries(pan).filter(([k, s]) => k !== 'yo' && Math.abs(s.pies - yo.pies) <= 25).map(([k, s]) => Math.round(((s.pies - s.cabeza) / (yo.pies - yo.cabeza)) * 100) / 100) : []
  return { fotogramas: n, maxDesplazSueloM: Math.round(maxM * 1000) / 1000, peor, fotogramasConGrupo: grupos, mezclaMin: mezclaMin === null ? null : Math.round(mezclaMin * 1000) / 1000, altoRelativoMismaProfundidad: alturas }
}"""


# 15/12 (tarde): cilindros envolventes. El radio de cada cuerpo con su pose de ahora (`radiosDeCuerpo`, m del modelo) por la escala a que
# se dibuja (alturaVirtualM / 1,75, la de lodAvatares) y la distancia de sus pies en el suelo: holgura = distancia − r1 − r2 (≥ 0: nadie
# dentro de otro). En la peor pareja y en px.
SOLIDOS = r"""() => {
  const m = window.__sagaMapa, A = window.__sagaAvatares(), P = window.__sagaPos(), R = A.radiosDeCuerpo()
  const z = m.getZoom(), lat = m.getCenter().lat, mpp = 78271.517 * Math.cos(lat * Math.PI / 180) / 2 ** z
  const alto = Math.max(Math.min(136, Math.max(64, 80 * 2 ** (0.17 * (z - 16)))), 1.75 / mpp)
  const k = Math.max(1.75, alto * mpp) / 1.75, kLon = 111320 * Math.cos(lat * Math.PI / 180)
  const c = Object.keys(R).filter((x) => P[x] && P[x].dibujo)
  let peor = Infinity, par = null
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    const a = P[c[i]].dibujo, b = P[c[j]].dibujo
    const h = Math.hypot((a.lon - b.lon) * kLon, (a.lat - b.lat) * 111320) - (R[c[i]] + R[c[j]]) * k
    if (h < peor) { peor = h; par = c[i] + '/' + c[j] }
  }
  return { cuerposMedidos: c.length, radioMaxM: Math.max(...Object.values(R)), escala: Math.round(k * 100) / 100,
    holguraMinM: c.length > 1 ? Math.round(peor * 100) / 100 : null, holguraMinPx: c.length > 1 ? Math.round(peor / mpp) : null, par }
}"""


def solidos():
    """SOLIDOS=1: por escena (ESCS), cilindros envolventes a ZOOMS x PITCHS, y fotos de FOTOS (`{esc}_solidos_z{z}_p{p}`)."""
    filas = []
    for esc in ESCS:
        with abrir(f"{URL}&nivel=9&tresd=1&esc={esc}&campo=1&mx={MX}", cpu=1) as pag:
            pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
            c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
            pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: 19, pitch: 60, bearing: 0 }); return 0 }", [c])
            esperar(20000)
            for p in PITCHS:
                for z in ZOOMS:
                    pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [z, p, c])
                    reposo(pag, 3000)
                    k = f"{esc}_solidos_z{z:g}_p{p:g}"
                    fila = {"vista": k, **pag.evaluate(SOLIDOS), "grupos": pag.evaluate(MEDIR)["grupos"]}
                    filas.append(fila)
                    print(json.dumps(fila), flush=True)
                    if k in FOTOS:
                        captura(pag, k)
    (SAL / f"medidas-{os.environ.get('ETIQUETA', 'solidos')}.json").write_text(json.dumps(filas, indent=1, ensure_ascii=False), encoding="utf-8")


def radio_retrato_px(z):
    """`radioDeRetratoPx` de jugadoresEnMapa.ts."""
    t = min(1, max(0, (z - 12) / 8))
    return 58 * (0.8 + (1.25 ** (t * 8) - 1) / (1.25 ** 8 - 1) * 1.1) * 25 / 58


# 2D: posiciones dibujadas en pantalla (contigo) y grupos
PUNTOS = r"""() => { const m = window.__sagaMapa, P = window.__sagaPos(), o = {}
  for (const [k, v] of Object.entries(P)) { if (!v || !v.dibujo) continue; const p = m.project([v.dibujo.lon, v.dibujo.lat]); o[k] = [p.x, p.y] }
  return o }"""


def dos_d():
    """DOSD=1: 2D cenital, por escena: a z16..20 (paso 0,25; el mapa se queda en 19,5) el menor hueco entre retratos (px de borde a borde, contigo) y los
    grupos; un zoom lento de 16 a 20 en 10 s fotograma a fotograma (salto máx en px, quitado el del zoom); fotos `2d_{esc}_z{z}`."""
    filas = []
    for esc in ESCS:
        with abrir(f"{URL}&nivel=9&tresd=0&esc={esc}&campo=1", cpu=1) as pag:
            pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
            c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
            fila = {"vista": f"2d_{esc}", "huecoMinPx": 1e9, "gruposDesde17": 0, "gruposZ16": 0}
            for i in range(17):
                z = 16 + i * 0.25
                pag.evaluate("([z, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: 0, bearing: 0 }); return 0 }", [z, c])
                reposo(pag, 1200)
                pts = pag.evaluate(PUNTOS)
                z = pag.evaluate("() => window.__sagaMapa.getZoom()")  # el mapa no pasa de 19,5
                g = [k for k in pts if k.startswith("grupo:")]
                fila["gruposDesde17" if z >= 17 else "gruposZ16"] += len(g)
                q = [v for k, v in pts.items() if not k.startswith("grupo:")]
                r = radio_retrato_px(z)
                for a in range(len(q)):
                    for b in range(a + 1, len(q)):
                        fila["huecoMinPx"] = min(fila["huecoMinPx"], ((q[a][0] - q[b][0]) ** 2 + (q[a][1] - q[b][1]) ** 2) ** 0.5 - 2 * r)
                if i in (0, 4, 10, 14):
                    captura(pag, f"2d_{esc}_z{z:g}")
            # zoom lento: por fotograma, lo que se aparta cada uno de donde lo llevaría el zoom (centro fijo en ti)
            pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: 16, pitch: 0, bearing: 0 }); return 0 }", [c])
            reposo(pag, 1500)
            salto = pag.evaluate(r"""(c) => new Promise((ok) => { const m = window.__sagaMapa, P = window.__sagaPos
              let prev = null, peor = 0
              const f = () => { const z = m.getZoom(), C = m.project(c), o = {}
                for (const [k, v] of Object.entries(P())) if (v && v.dibujo && !k.startsWith('grupo:')) { const p = m.project([v.dibujo.lon, v.dibujo.lat]); o[k] = [p.x - C.x, p.y - C.y] }
                if (prev) { const e = 2 ** (z - prev.z); for (const k in o) if (prev.o[k]) peor = Math.max(peor, Math.hypot(o[k][0] - prev.o[k][0] * e, o[k][1] - prev.o[k][1] * e)) }
                prev = { z, o } }
              m.on('render', f); m.easeTo({ center: c, zoom: 20, duration: 10000, easing: (t) => t })
              setTimeout(() => { m.off('render', f); ok(Math.round(peor * 10) / 10) }, 10800) })""", c)
            fila["huecoMinPx"] = round(fila["huecoMinPx"], 1)
            fila["saltoMaxPx_zoomLento"] = salto
            filas.append(fila)
            print(json.dumps(fila), flush=True)
    (SAL / "medidas-2d.json").write_text(json.dumps(filas, indent=1, ensure_ascii=False), encoding="utf-8")


def tiempos(g, esperados):
    """Desde el cambio: tu cuerpo (en 3D y mezcla 1), todos los esperados en 3D, todos en mezcla 1; y ms con alguien en retrato y tú con cuerpo."""
    yo = todos = fundidos = None
    mixto = 0.0
    prev = 0.0
    for fr in g["f"]:
        en = set(fr["en"])
        if yo is None and "yo" in en and fr["mz"].get("yo", 0) >= 0.999:
            yo = fr["t"]
        ok = esperados <= en
        if ok and todos is None:
            todos = fr["t"]
        if not ok:
            todos = None
        if ok and all(fr["mz"].get(k, 0) >= 0.999 for k in esperados):
            fundidos = fundidos if fundidos is not None else fr["t"]
        else:
            fundidos = None
        if fr["mz"].get("yo", 0) > 0.5 and any(fr["mz"].get(k, 0) < 0.5 for k in esperados if k != "yo"):
            mixto += fr["t"] - prev
        prev = fr["t"]
    r = lambda v: None if v is None else round(v)  # noqa: E731
    return {"yo_ms": r(yo), "todos_en3D_ms": r(todos), "todos_fundidos_ms": r(fundidos), "mixto_ms": r(mixto), "fotogramas": len(g["f"]), "raf": g["raf"], "dur_ms": r(g["ms"])}


def captura(pag, nombre):
    try:
        # el panel de depuración de los avatares (calidad, «Bajar modelos») tapa la parte de arriba
        pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent.includes('Bajar modelos')) b.parentElement.parentElement.style.visibility = 'hidden'; return 0 }")
        pag.screenshot(path=str(SAL / f"{nombre}.png"), timeout=60000)
        print("foto", SAL / f"{nombre}.png", flush=True)
    except Exception as e:  # noqa: BLE001
        print("sin captura", nombre, e)


def reposo(pag, ms=2500):
    pag.wait_for_function("!window.__sagaMapa.isMoving() && window.__sagaMapa.areTilesLoaded()", timeout=30000)
    esperar(ms)


def esperados_ahora(pag):
    return set(pag.evaluate("""() => { const m = window.__sagaMapa, P = window.__sagaPos(), W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
      const g = new Set(Object.keys(P).filter((k) => k.startsWith('grupo:')).flatMap((k) => k.slice(6).split('|')))
      return Object.keys(P).filter((k) => !k.startsWith('grupo:') && !g.has(k) && P[k].dibujo).filter((k) => { const p = m.project([P[k].dibujo.lon, P[k].dibujo.lat]); return p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H }) }"""))


def cambiar(pag, tres, segundos, mitad=False):
    pag.evaluate(GRABAR, mitad)
    pag.evaluate("(v) => { window.__h.setTresD(v); return 0 }", tres)
    esperar(segundos * 1000)
    return pag.evaluate(PARAR)


MX = os.environ.get("MX", "0")  # 1: todos con su personaje 3D elegido (`parts.mx`); 0: el de serie por su id


def entrada(esc, filas):
    """Como en el móvil: el mapa se abre YA en 3D (su zoom y su inclinación de entrada) y no se toca: 12 s, medida y foto; luego 10 s
    quieto, un zoom lento hasta 19,5 (10 s) y las vistas."""
    with abrir(f"{URL}&nivel=9&tresd=1&esc={esc}&campo=1&mx={MX}", cpu=int(os.environ.get("CPU", "1"))) as pag:
        pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
        pag.evaluate("() => { const y = window.__h.yo(); window.__sagaMapa.setCenter([y.lon, y.lat]); return 0 }")
        esperar(12000)
        k = f"{esc}_mx{MX}_entrada"
        fila = {"vista": k, **pag.evaluate(MEDIR)}
        filas.append(fila)
        print(json.dumps(fila), flush=True)
        if k in FOTOS:
            captura(pag, k)
        fila = {"vista": f"{k}_quieto10s", **pag.evaluate(ESTABLE, [10000, None])}
        filas.append(fila)
        print(json.dumps(fila), flush=True)
        fila = {"vista": f"{k}_zoomLento", **pag.evaluate(ESTABLE, [10000, 19.5])}
        filas.append(fila)
        print(json.dumps(fila), flush=True)
        c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
        # en el suelo: z16 -> z19,5 (el tope) en 8 s, giro de 90° en 6 s, y de vuelta a z16 (los cuerpos vuelven al icono si se agrupan)
        pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: 16, pitch: 55, bearing: 0 }); return 0 }", [c])
        reposo(pag, 4000)
        for nombre, args in (("suelo_z16a19.5", [8000, 19.5, 0]), ("suelo_giro90", [6000, None, 90]), ("suelo_z19.5a16", [8000, 16, 0])):
            fila = {"vista": f"{k}_{nombre}", **pag.evaluate(SUELO, args)}
            filas.append(fila)
            print(json.dumps(fila), flush=True)
        for p in PITCHS:
            for z in ZOOMS:
                pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [z, p, c])
                reposo(pag)
                k = f"{esc}_mx{MX}_z{z:g}_p{p:g}"
                fila = {"vista": k, **pag.evaluate(MEDIR), **pag.evaluate(ESTABLE, [3000, None])}
                filas.append(fila)
                print(json.dumps(fila), flush=True)
                if k in FOTOS:
                    captura(pag, k)


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    filas = []
    if os.environ.get("SOLIDOS") == "1":
        solidos()
        return
    if os.environ.get("DOSD") == "1":
        dos_d()
        return
    if os.environ.get("ENTRADA") == "1":
        for esc in ESCS:
            entrada(esc, filas)
        (SAL / f"medidas-{os.environ.get('ETIQUETA', 'x')}.json").write_text(json.dumps(filas, indent=1, ensure_ascii=False), encoding="utf-8")
        return
    for esc in ESCS:
        with abrir(f"{URL}&nivel=9&tresd=0&esc={esc}&campo=1", cpu=int(os.environ.get("CPU", "1"))) as pag:
            pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
            yo = pag.evaluate("() => window.__h.yo()")
            c = [yo["lon"], yo["lat"]]
            pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: 19, pitch: 0, bearing: 0 }); return 0 }", [c])
            reposo(pag, 3000)
            # 1) 2D -> 3D en frío (los modelos aún no están en memoria)
            g = cambiar(pag, True, 10)
            reposo(pag, 1500)
            esp = esperados_ahora(pag)
            fila = {"vista": f"{esc}_entrada_fria", "esperados": len(esp), **tiempos(g, esp), **pag.evaluate(MEDIR)}
            filas.append(fila)
            print(json.dumps(fila), flush=True)
            # 2) vistas
            for p in PITCHS:
                for z in ZOOMS:
                    pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [z, p, c])
                    reposo(pag)
                    k = f"{esc}_z{z:g}_p{p:g}"
                    fila = {"vista": k, **pag.evaluate(MEDIR), **pag.evaluate(FPS)}
                    filas.append(fila)
                    print(json.dumps(fila), flush=True)
                    if k in FOTOS:
                        captura(pag, k)
            # 3) 3D -> 2D -> 3D en caliente, desde z19 p60
            pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: 19, pitch: 60, bearing: 0 }); return 0 }", [c])
            reposo(pag)
            g = cambiar(pag, False, 4)
            reposo(pag, 1000)
            fila = {"vista": f"{esc}_a_2D", "dur_ms": round(g["ms"]), "ultimo_con_cuerpo_ms": round(max([f["t"] for f in g["f"] if f["vis"]] or [0])), **pag.evaluate(MEDIR)}
            filas.append(fila)
            print(json.dumps(fila), flush=True)
            if f"{esc}_2D_tras_volver" in FOTOS:
                captura(pag, f"{esc}_2D_tras_volver")
            g = cambiar(pag, True, 6, mitad=True)
            reposo(pag, 1500)
            esp = esperados_ahora(pag)
            fila = {"vista": f"{esc}_vuelta_3D", "esperados": len(esp), **tiempos(g, esp), **pag.evaluate(MEDIR)}
            # invisibles al volver: en 3D según la capa y sin cuerpo pintado, en el último segundo grabado
            fin = [f for f in g["f"] if f["t"] > g["ms"] - 1000]
            fila["invisibles_ultimo_s"] = sorted({k for f in fin for k in f["en"] if k not in f["vis"]})
            filas.append(fila)
            print(json.dumps(fila), flush=True)
            if g["cap"] and f"{esc}_transicion_mitad" in FOTOS:
                (SAL / f"{esc}_transicion_mitad.png").write_bytes(base64.b64decode(g["cap"]["url"].split(",")[1]))
                print("foto", SAL / f"{esc}_transicion_mitad.png", "mezcla", g["cap"]["mz"], "t", round(g["cap"]["t"]), flush=True)
    (SAL / f"medidas-{os.environ.get('ETIQUETA', 'x')}.json").write_text(json.dumps(filas, indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
