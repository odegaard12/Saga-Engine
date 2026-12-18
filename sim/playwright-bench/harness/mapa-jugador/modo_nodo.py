# -*- coding: utf-8 -*-
"""15/12 (iPhone, 6.12.58, 13 a 4-12 m del nodo): tú en el nodo en juego y 13 alrededor (`esc=nodo13&yonodo=1&ajeno=1`: el nodo en juego es OTRO, como en la prueba real: de lejos los 13 forman un grupo). Por fotograma, en
pasos finos (zoom 15 -> 19,5 de 0,05 en 3D p60 y en 2D; giro 0 -> 360 de 10° en 3D a z18 y z19,5):
  - modo de cada uno en pantalla (tú incluido): '3d' (cuerpo), 'suelto' (retrato) o 'grupo' (icono con número);
    mezclado = en el mismo fotograma unos con cuerpo y otros sin él (objetivo 0);
  - forma: ángulo de cada uno respecto al centro del corro, dibujado frente a real (<= 25°; una fila lo rompe) y nadie en el abanico;
  - dispersión: lo más lejos que se dibuja alguien de su sitio real (m y px) y del nodo (m; real <= 12).
Capturas nodo13_*.png en SALIDA. Salida: SALIDA/modo-nodo-ETIQUETA.json.
  GPU=1 DPR=1 SALIDA=out/franjas_15_12 python modo_nodo.py
"""
import json
import os
from pathlib import Path

from pw import URL, abrir, esperar

SAL = Path(os.environ.get("SALIDA", "out/franjas_15_12"))
ETIQUETA = os.environ.get("ETIQUETA", "franjas")

CUENTA = r"""() => { const m = window.__sagaMapa, d = window.__sagaAvatares().diagnostico(), P = window.__sagaPos(), g = window.__sagaFuente().enGrupo || new Set(); let retratos = 0, grupos = 0; const otros = window.__h.otros(); for (const o of otros) { if (g.has(o.user)) { grupos++; continue } const fs = m.getFeatureState({ source: 'saga-otros', id: o.user }); if (!((fs && fs.tresD) >= 0.5)) retratos++ } return { calidad: d.calidad, tresD: d.tresD.size, de: otros.length + 1, retratos, grupos, ocultosPorNodo: 0, encimaDeNodos: Object.values(d.respetaNodo).filter((v) => !v).length } }"""
PASO = r"""async ([z, p, g]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: g })
  const raf = () => new Promise((ok) => requestAnimationFrame(() => ok()))
  for (let i = 0; i < 4; i++) await raf()
  await new Promise((ok) => setTimeout(ok, 330))
  const P = window.__sagaPos(), d = window.__sagaAvatares()?.diagnostico(), tres = d ? d.tresD : new Set()
  const enGrupo = window.__sagaFuente().enGrupo || new Set()
  const porNodo = d && d.porNodo ? d.porNodo : {}
  const W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const kLon = 111320 * Math.cos((c.lat * Math.PI) / 180), xy = (q) => [(q.lon - c.lon) * kLon, (q.lat - c.lat) * 111320]
  const modos = {}, mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / 512 / 2 ** z
  let dispM = 0, delNodoM = 0, grupos = 0, retratos = 0
  for (const o of window.__h.otros()) {
    const v = P[o.user]
    if (tres.has(o.user)) modos[o.user] = '3d'
    else modos[o.user] = v && v.dibujo && !enGrupo.has(o.user) ? 'suelto' : 'grupo'
    if (v && v.dibujo && !enGrupo.has(o.user) && z >= 16) { const fs = m.getFeatureState({ source: 'saga-otros', id: o.user }); if (!((fs && fs.tresD) >= 0.5)) retratos++ }
    if (v && v.dibujo) {
      const q = m.project([v.dibujo.lon, v.dibujo.lat])
      if (q.x < 0 || q.y < 0 || q.x > W || q.y > H) delete modos[o.user]
      const a = xy(v.dibujo), r = xy(o)
      dispM = Math.max(dispM, Math.hypot(a[0] - r[0], a[1] - r[1]))
      delNodoM = Math.max(delNodoM, Math.hypot(a[0], a[1]))
    }
  }
  for (const k of Object.keys(P)) if (k.startsWith('grupo:')) grupos++
  const aMedias = Object.values(porNodo).filter((v) => v > 0.05 && v < 0.95).length, ocultosPorNodo = Object.values(porNodo).filter((v) => v >= 0.95).length
  // 15/12: la forma: el ángulo de cada uno respecto al centro del corro, dibujado frente a real (los de >= 1,5 m del centro);
  // una fila o un abanico lo rompen. Y cuántos se van al abanico (no deben: con las franjas todos tienen sitio).
  const ks = Object.keys(P).filter((k) => !k.startsWith('grupo:') && P[k].real && P[k].dibujo)
  const cen = (f) => ks.reduce((s, k) => { const q = xy(P[k][f]); return [s[0] + q[0] / ks.length, s[1] + q[1] / ks.length] }, [0, 0])
  const cr = cen('real'), cd = cen('dibujo')
  let angMax = 0
  for (const k of ks) { const r = xy(P[k].real), d = xy(P[k].dibujo); if (Math.hypot(r[0] - cr[0], r[1] - cr[1]) < 1.5) continue
    let x = Math.abs(Math.atan2(r[1] - cr[1], r[0] - cr[0]) - Math.atan2(d[1] - cd[1], d[0] - cd[0])) * 180 / Math.PI; angMax = Math.max(angMax, x > 180 ? 360 - x : x) }
  // 16/12 (peana sólida): lo más DENTRO de la peana que se dibuja un cuerpo 3D ajeno (m del suelo; negativo = sus pies pisan la peana). El nodo en
  // juego está donde estás tú (yonodo=1): su peana mide `podio` a este zoom y los pies, `pies`.
  const M = window.__h.medidasPeana(z, c.lat)
  let enPeanaM = Infinity
  // 17/12: un cuerpo que aún crece (crece < 0,5, brotando de sus pies tras el grupo) es una mota: no cuenta como pisando la peana
  const crece = window.__sagaAvatares().diagnostico().crece
  for (const o of window.__h.otros()) { const v = P[o.user]; if (!tres.has(o.user) || !v || !v.dibujo || (crece[o.user] ?? 1) < 0.5) continue
    const a = xy(v.dibujo); enPeanaM = Math.min(enPeanaM, Math.hypot(a[0], a[1]) - (M.podio + M.pies)) }
  const abanico = ks.filter((k) => P[k].abanico).length
  modos.yo = tres.has('yo') ? '3d' : 'suelto'
  const vistos = new Set(Object.values(modos))
  return { z: Math.round(m.getZoom() * 100) / 100, g, p, mezclado: vistos.has('3d') && vistos.size > 1, modos: [...vistos].sort().join('+'),
    retratos, sin3d: Object.entries(modos).filter(([, v]) => v !== '3d').map(([k]) => k).length, grupos,
    dispM: Math.round(dispM * 100) / 100, dispPx: Math.round(dispM / mpp), delNodoM: Math.round(delNodoM * 100) / 100, angMax: Math.round(angMax * 10) / 10, abanico, aMedias, ocultosPorNodo, enPeanaM: enPeanaM === Infinity ? null : Math.round(enPeanaM * 100) / 100 }
}"""


# Zoom CONTINUO (easeTo 15 -> 19,5 en 5 s con la vista 3D, página recién abierta: los modelos se cargan en el camino, como en el móvil):
# por fotograma, cuántos van con cuerpo, cuántos con retrato VISIBLE (estado `tresD` < 0,5) y cuántos grupos; y cuánto cambia, entre dos
# fotogramas seguidos, el apartado de cada uno en píxeles (dibujo - real; si el reparto no cambiase con el zoom, 0).
CONTINUO = r"""async ([z0, z1, ms]) => {
  const m = window.__sagaMapa, c = window.__h.yo()
  m.easeTo({ center: [c.lon, c.lat], zoom: z1, pitch: 60, bearing: 0, duration: ms, easing: (t) => t })
  const kLon = 111320 * Math.cos((c.lat * Math.PI) / 180)
  const filas = []
  let antes = null
  const t0 = performance.now()
  while (performance.now() - t0 < ms + 1500) {
    await new Promise((ok) => requestAnimationFrame(() => ok()))
    const z = m.getZoom(), P = window.__sagaPos(), d = window.__sagaAvatares()?.diagnostico(), tres = d ? d.tresD : new Set()
    const enGrupo = window.__sagaFuente().enGrupo || new Set()
    const mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / 512 / 2 ** z
    let nTres = 0, retrato = 0, grupos = 0, salto = 0
    const off = {}
    for (const o of window.__h.otros()) {
      const v = P[o.user]
      if (tres.has(o.user)) nTres++
      // 16/12: retrato visible = su estado `tresD` del mapa < 0,5, AUNQUE la capa lo dé por cuerpo (uno oculto tras el nodo no debe dejar su retrato)
      if (v && v.dibujo && !enGrupo.has(o.user)) {
        const fs = m.getFeatureState({ source: 'saga-otros', id: o.user })
        if (z >= 16 && !((fs && fs.tresD) >= 0.5)) retrato++
      }
      if (v && v.dibujo && tres.has(o.user)) off[o.user] = [((v.dibujo.lon - o.lon) * kLon) / mpp, ((v.dibujo.lat - o.lat) * 111320) / mpp]
    }
    for (const k of Object.keys(P)) if (k.startsWith('grupo:')) grupos++
    if (enGrupo.size) grupos = Math.max(grupos, 1)
    if (antes) for (const k of Object.keys(off)) if (antes[k]) salto = Math.max(salto, Math.hypot(off[k][0] - antes[k][0], off[k][1] - antes[k][1]))
    antes = off
    filas.push({ z: Math.round(z * 1000) / 1000, t: Math.round(performance.now() - t0), nTres, retrato, grupos, salto: Math.round(salto * 10) / 10 })
  }
  return filas
}"""
SALTO_MAX_PX = 50  # px de apartado por fotograma desde z17,2 (continuidad con el zoom; ~44 px a z19,3 ya estaban antes)


def continuo(pag):
    filas = pag.evaluate(CONTINUO, [15, 19.5, 5000])
    sub = [f for f in filas if f["z"] >= 15.9]
    tras = [f for f in filas if f["z"] >= 17.2 and f["z"] < 19.45]  # el último paso (19,5) es el final del movimiento
    return filas, {
        "barrido": "3d zoom continuo 15 -> 19,5", "fotogramas": len(filas),
        "retratos_desde_z16": sum(1 for f in sub if f["retrato"] > 0),
        # frames desde z16 sin nadie a la vista (ni grupo, ni retrato, ni cuerpo): el hueco hasta que llegan los cuerpos
        "huecos_desde_z16": sum(1 for f in sub if not f["nTres"] and not f["grupos"] and not f["retrato"]),
        # 16/12: cuándo (ms desde que empieza el zoom, y a qué zoom) están todos los cuerpos y ya no queda grupo ni retrato; y si en algún momento hubo cuerpos y retratos a la vez
        "ms_hasta_todos": next((f["t"] for f in sub if f["nTres"] >= 13 and not f["retrato"] and not f["grupos"]), None),
        "z_todos": next((f["z"] for f in sub if f["nTres"] >= 13 and not f["retrato"] and not f["grupos"]), None),
        "frames_cuerpos_y_retratos": sum(1 for f in sub if f["nTres"] and f["retrato"]),
        "frames_cuerpos_y_grupo": sum(1 for f in sub if f["nTres"] and f["grupos"]),
        "z_primer_cuerpo": next((f["z"] for f in filas if f["nTres"]), None),
        "z_ultimo_grupo": max((f["z"] for f in filas if f["grupos"]), default=None),
        "salto_max_px": max((f["salto"] for f in tras), default=0),
        "salto_max_z16_17_px": max((f["salto"] for f in sub if f["z"] < 17.2), default=0),
    }


def barrido(pag, pasos):
    filas = [pag.evaluate(PASO, list(x)) for x in pasos]
    return filas


def resumen(nombre, filas, tresd):
    zs = [f for f in filas if f["z"] >= 17.05] if tresd else filas
    return {
        "barrido": nombre, "fotogramas": len(filas),
        "mezclados": sum(1 for f in filas if f["mezclado"]),
        "con_cuerpo_y_sin_el_z": sorted({f["z"] for f in filas if f["mezclado"]})[:12],
        "sin_cuerpo_desde_z16": sum(1 for f in zs if tresd and f["sin3d"]) if tresd else None,
        "cuerpos_en_2d": sum(1 for f in filas if not tresd and "3d" in f["modos"]),
        # 16/12: lo que cambia el apartado (m) entre dos zooms seguidos a z >= 16 (continuo: sin saltos) y su rango entre z16 y z17,5 (metros fijos: casi constante)
        "salto_disp_max_m": max((abs(b["dispM"] - a["dispM"]) for a, b in zip(filas, filas[1:]) if min(a["z"], b["z"]) >= 16), default=0),
        "disp_z16_17_5_m": [min((f["dispM"] for f in filas if 16 <= f["z"] <= 17.5), default=None), max((f["dispM"] for f in filas if 16 <= f["z"] <= 17.5), default=None)],
        "disp_max_m": max(f["dispM"] for f in filas), "disp_max_px": max(f["dispPx"] for f in filas),
        "del_nodo_max_m": max(f["delNodoM"] for f in filas),
        "modos": sorted({f["modos"] for f in filas}),
        # a z < 17 la separación entre cuerpos (62 -> 36 m) es mayor que la peana y el corro se estira (informativo: angulo_max_z16_17)
        "angulo_max": max((f["angMax"] for f in filas if f["z"] >= 17.0), default=0), "angulo_max_z16_17": max((f["angMax"] for f in filas if f["z"] < 17.0), default=0), "en_abanico": max(f["abanico"] for f in filas),
        # cuerpos con los pies sobre la peana (frames) y lo más dentro que llega a estar (m; < 0 = pisa)
        # 16/12: cuerpos a medias ocultos por un nodo (fundiéndose con el fotograma ya asentado) y cuántos hay ocultos enteros
        "frames_con_retrato": sum(1 for f in filas if f["retratos"]) if tresd else None,
        "a_medias_por_nodo": sum(f["aMedias"] for f in filas), "max_ocultos_por_nodo": max(f["ocultosPorNodo"] for f in filas),
        "frames_en_peana": sum(1 for f in filas if f["enPeanaM"] is not None and f["enPeanaM"] < 0),
        "z_en_peana": [f["z"] for f in filas if f["enPeanaM"] is not None and f["enPeanaM"] < 0],
        "mas_dentro_peana_m": min((f["enPeanaM"] for f in filas if f["enPeanaM"] is not None), default=None),
    }


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    out = {}
    zooms = [round(15 + 0.05 * i, 2) for i in range(91)]
    for tresd in os.environ.get("TRESDS", "1,0").split(","):
        with abrir(f"{URL}&esc=nodo13&yonodo=1&ajeno=1&tresd={tresd}", cpu=1) as pag:
            esperar(6000)
            c = pag.evaluate("() => window.__h.yo()")
            if tresd == "1":  # lo primero, con los modelos sin cargar (como la primera vez en el móvil)
                pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 15, pitch: 60, bearing: 0 }); return 0 }", [c])
                esperar(4000)
                fc, rc = continuo(pag)
                out["3d_continuo"] = rc
                out["filas_continuo"] = fc
            pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 18.5, pitch: 60, bearing: 0 }); return 0 }", [c])
            # los cuerpos tardan en cargar la primera vez
            esperar(25000 if tresd == "1" else 6000)
            pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
            if tresd == "1":
                filas = barrido(pag, [(z, 60, 0) for z in zooms])
                out["3d_zoom"] = resumen("3d zoom 15-19,5 p60", filas, True)
                out["3d_zoom_vuelta"] = resumen("3d zoom 19,5-15 p60", barrido(pag, [(z, 60, 0) for z in reversed(zooms)]), True)
                for z in (18, 19.5):
                    f2 = barrido(pag, [(z, 60, g) for g in range(0, 361, 10)])
                    out[f"3d_giro_z{z:g}"] = resumen(f"3d giro 0-360 z{z:g} p60", f2, True)
                    filas += f2
                for z, p in ((19, 60), (17.5, 45)):
                    pag.evaluate(PASO, [z, p, 0])
                    esperar(2500)
                    pag.screenshot(path=str(SAL / f"nodo13_3d_z{z:g}_p{p}.png"), timeout=60000)
                # 16/12: tras bajar la calidad (menos animación, no retratos): cuerpos y retratos a la vista a cada zoom
                cal = {}
                for q in ("media", "baja"):
                    pag.evaluate("(q) => { window.__sagaAvatares().fijarCalidad(q); return 0 }", q)
                    for z in (16.5, 17.5, 19.5):
                        pag.evaluate(PASO, [z, 60, 0])
                        esperar(2500)
                        cal[f"{q}_z{z:g}"] = pag.evaluate(CUENTA)
                pag.evaluate("() => { window.__sagaAvatares().fijarCalidad('alta'); return 0 }")
                out["3d_tras_bajar_calidad"] = cal
            else:
                filas = barrido(pag, [(z, 0, 0) for z in zooms])
                out["2d_zoom"] = resumen("2d zoom 15-19,5", filas, False)
                for z in (18.5, 19.5):
                    pag.evaluate(PASO, [z, 0, 0])
                    esperar(2500)
                    pag.screenshot(path=str(SAL / f"nodo13_2d_z{z:g}.png"), timeout=60000)
            out["filas_" + tresd] = filas
            print(json.dumps({k: v for k, v in out.items() if not k.startswith("filas")}), flush=True)
    (SAL / f"modo-nodo-{ETIQUETA}.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    res = {k: v for k, v in out.items() if not k.startswith("filas")}
    print("RESUMEN", json.dumps(res), flush=True)
    # falla con modos mezclados, una fila (ángulo > 25°) o alguien en el abanico
    malos = [k for k, v in res.items() if k.startswith("filas") is False and (v.get("mezclados") or v.get("angulo_max", 0) > 30 or v.get("en_abanico") or v.get("frames_en_peana") or v.get("retratos_desde_z16") or v.get("huecos_desde_z16") or v.get("a_medias_por_nodo") or v.get("frames_con_retrato") or v.get("salto_max_px", 0) > SALTO_MAX_PX)]
    if malos:
        raise SystemExit(f"FALLA: {malos}")


if __name__ == "__main__":
    main()
