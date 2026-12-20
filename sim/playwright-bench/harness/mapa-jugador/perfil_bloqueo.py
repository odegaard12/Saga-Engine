# -*- coding: utf-8 -*-
"""20/12: perfil de CPU de la PRIMERA ampliacion z14 -> z19,5 sobre el nodo con 13 (donde sale la tarea de ~1,4 s).
Saca las funciones con mas tiempo propio y la memoria de GPU estimada (texturas y renderbuffers por tamano).
  GPU=1 DPR=3 ARNES=... python perfil_bloqueo.py"""
import json, os
from collections import Counter
from pw import URL, abrir, esperar
from sonda_bloqueo import CONTAR

BYTES = r"""
(() => {
  const tam = new WeakMap(); let atado = null, total = 0
  window.__gpuMB = () => Math.round(total / 1e6)
  for (const P of [WebGL2RenderingContext.prototype]) {
    const bt = P.bindTexture, ti = P.texImage2D, ts = P.texStorage2D, rs = P.renderbufferStorage, rsm = P.renderbufferStorageMultisample, br = P.bindRenderbuffer, dt = P.deleteTexture, dr = P.deleteRenderbuffer
    let rbAtado = null
    P.bindTexture = function (t, o) { atado = o; return bt.call(this, t, o) }
    P.bindRenderbuffer = function (t, o) { rbAtado = o; return br.call(this, t, o) }
    const poner = (o, b) => { if (!o) return; total += b - (tam.get(o) || 0); tam.set(o, b) }
    P.texImage2D = function (...a) { if (a.length >= 9 && a[1] === 0) poner(atado, a[3] * a[4] * 4); else if (a.length === 6 && a[1] === 0 && a[5]) poner(atado, (a[5].width || 0) * (a[5].height || 0) * 4); return ti.apply(this, a) }
    P.texStorage2D = function (t, l, f, w, h) { poner(atado, w * h * 4 * 1.33); return ts.apply(this, arguments) }
    P.renderbufferStorage = function (t, f, w, h) { poner(rbAtado, w * h * 4); return rs.apply(this, arguments) }
    P.renderbufferStorageMultisample = function (t, s, f, w, h) { poner(rbAtado, w * h * 4 * s); return rsm.apply(this, arguments) }
    P.deleteTexture = function (o) { poner(o, 0); return dt.call(this, o) }
    P.deleteRenderbuffer = function (o) { poner(o, 0); return dr.call(this, o) }
    // que programa espera el hilo: nombre de su shader (three pone SHADER_NAME; MapLibre no) y ms del getProgramInfoLog
    const fuente = new WeakMap(), nombre = new WeakMap(), ss = P.shaderSource, at = P.attachShader, gl = P.getProgramInfoLog, ue = P.useProgram
    window.__esperas = []
    P.shaderSource = function (s, src) { fuente.set(s, src); return ss.call(this, s, src) }
    P.attachShader = function (p, s) { const m = /SHADER_NAME (\S+)/.exec(fuente.get(s) || ''); if (m) nombre.set(p, m[1]); else if (!nombre.has(p)) nombre.set(p, (fuente.get(s) || '').length + 'c'); return at.call(this, p, s) }
    P.getProgramInfoLog = function (p) { const t = performance.now(); const r = gl.call(this, p); const d = performance.now() - t; if (d > 5) window.__esperas.push([nombre.get(p), Math.round(d), d > 100 ? new Error().stack.split('\n').slice(2, 9).map((x) => x.trim().replace(/\(.*\/assets\//, '(')).join(' | ') : '']); return r }
  }
})()
"""

with abrir(f"{URL}&esc={os.environ.get('ESC','nodo13')}&yonodo=1&ajeno=1&tresd=1", cpu=int(os.environ.get("CPU", "1")), init=CONTAR + ";" + BYTES) as pag:
    esperar(8000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 14, pitch: 60, bearing: 0 }); return 0 }", [c])
    esperar(8000)
    print("gpuMB z14", pag.evaluate("window.__gpuMB()"))
    cdp = pag.context.new_cdp_session(pag)
    cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 500}); cdp.send("Profiler.start")
    pag.evaluate("([c]) => { window.__largas.length = 0; window.__sagaMapa.easeTo({ center: [c.lon, c.lat], zoom: 19.5, pitch: 60, bearing: 0, duration: 2500 }); return 0 }", [c])
    esperar(6000)
    perfil = cdp.send("Profiler.stop")["profile"]
    print("largas", pag.evaluate("window.__largas"), "gpuMB z19.5", pag.evaluate("window.__gpuMB()"))
    print("esperas de compilar", pag.evaluate("window.__esperas"))
    nodos = {n["id"]: n for n in perfil["nodes"]}
    dt = perfil["timeDeltas"]; propio = Counter()
    for sid, d in zip(perfil["samples"], dt):
        f = nodos[sid]["callFrame"]
        propio[(f["functionName"] or "(anon)", f["url"].rsplit("/", 1)[-1], f["lineNumber"])] += d / 1000
    for (fn, u, ln), ms in propio.most_common(25):
        print(f"{ms:8.0f} ms  {fn}  {u}:{ln}")
    # quién llama a lo más caro (cadena de padres de las muestras de la función más cara)
    padre = {ch: n["id"] for n in perfil["nodes"] for ch in n.get("children", [])}
    top = propio.most_common(1)[0][0][0] if os.environ.get("TOP") is None else os.environ["TOP"]
    cadenas = Counter()
    for sid, d in zip(perfil["samples"], dt):
        if nodos[sid]["callFrame"]["functionName"] != top: continue
        c, x = [], padre.get(sid)
        while x and len(c) < 10:
            f = nodos[x]["callFrame"]; c.append(f"{f['functionName'] or '(anon)'}:{f['lineNumber']}"); x = padre.get(x)
        cadenas[" < ".join(c)] += d / 1000
    for k, ms in cadenas.most_common(4): print(f"{ms:6.0f} ms  {top} < {k}")
