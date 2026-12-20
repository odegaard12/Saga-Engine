# -*- coding: utf-8 -*-
"""20/12: cada programa de three que se enlaza (nombre = material.name), con sus #define y si se esperó al usarlo (onFirstUse).
Para ver qué diferencia la variante compilada en segundo plano de la que se compila al pintar (la que congela al ampliar).
  GPU=1 DPR=3 ARNES=... python variantes_shader.py [nombre]"""
import json, os, sys
from pw import URL, abrir, esperar

ESPIA = r"""
(() => { Error.stackTraceLimit = 40;
  const P = WebGL2RenderingContext.prototype
  const fuente = new WeakMap(), info = new WeakMap(), ss = P.shaderSource, at = P.attachShader, gl = P.getProgramInfoLog, lk = P.linkProgram
  window.__progs = []
  P.shaderSource = function (s, src) { fuente.set(s, src); return ss.call(this, s, src) }
  P.attachShader = function (p, s) {
    const src = fuente.get(s) || '', m = /SHADER_NAME (\S+)/.exec(src)
    if (m && /gl_Position/.test(src)) info.set(p, { n: m[1], d: src.split('\n').filter((l) => l.startsWith('#define')).join(';'), t: Math.round(performance.now()), v: src })
    else if (m && info.get(p)) info.get(p).f = src
    return at.call(this, p, s)
  }
  P.linkProgram = function (p) { const i = info.get(p); if (i) { i.pila = new Error().stack.split('\n').map((x) => (/at (\S+)/.exec(x) || [])[1]).filter(Boolean).slice(3, 16).join('<'); window.__progs.push(i) } return lk.call(this, p) }
  const dp = P.deleteProgram
  P.deleteProgram = function (p) { const i = info.get(p); if (i) { i.borrado = Math.round(performance.now()); i.pilaBorrado = new Error().stack.split('\n').map((x) => (/at (\S+)/.exec(x) || [])[1]).filter(Boolean).slice(2, 14).join('<') } return dp.call(this, p) }
  const gp = P.getProgramParameter
  P.getProgramParameter = function (p, k) { const r = gp.call(this, p, k); const i = info.get(p); if (i && k === 0x91B1) { i.sondeos = (i.sondeos || 0) + 1; i.listo = r; if (r && !i.listoEn) i.listoEn = Math.round(performance.now()) } return r }
  P.getProgramInfoLog = function (p) { const i0 = info.get(p); if (i0) i0.usoEn = Math.round(performance.now()); const t = performance.now(); const r = gl.call(this, p); const i = info.get(p); if (i) i.espera = Math.round(performance.now() - t); return r }
})()
"""

NOMBRE = sys.argv[1] if len(sys.argv) > 1 else "Ch28_hair"
with abrir(f"{URL}&esc={os.environ.get('ESC','nodo13')}&yonodo=1&ajeno=1&tresd=1", cpu=1, init=ESPIA) as pag:
    esperar(8000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 14, pitch: 60, bearing: 0 }); return 0 }", [c])
    esperar(8000)
    pag.evaluate("window.__marca = performance.now()")
    pag.evaluate("([c]) => { window.__sagaMapa.easeTo({ center: [c.lon, c.lat], zoom: 19.5, pitch: 60, bearing: 0, duration: 2500 }); return 0 }", [c])
    esperar(8000)
    progs = pag.evaluate("window.__progs")
    for p in progs:
        if (p.get("espera") or 0) > 30:
            print(p["n"], "enlazado", p["t"], "sondeos", p.get("sondeos"), "listoEn", p.get("listoEn"), "usoEn", p.get("usoEn"), "espera", p.get("espera"), "\n   ", p.get("pila"))
    print("--- por material: cada programa frente al primero (enlazado en, desde, espera, #define de mas / de menos)")
    for n in sorted({p["n"] for p in progs if p["n"].startswith("Ch")}):
        mios = [p for p in progs if p["n"] == n]
        base = set(mios[0]["d"].split(";"))
        for p in mios:
            d = set(p["d"].split(";"))
            print(n, p["t"], "borrado", p.get("borrado"), (p.get("pilaBorrado") or "")[:300], "|", (p.get("pila") or "")[:60], p.get("espera"), "+", sorted(d - base), "-", sorted(base - d))
            if p is not mios[0]:
                import difflib
                for k in ("v", "f"):
                    dd = [l for l in difflib.unified_diff((mios[0].get(k) or "").split("\n"), (p.get(k) or "").split("\n"), lineterm="", n=0) if l[:1] in "+-" and l[:3] not in ("+++", "---")]
                    if dd: print("   ", k, dd[:8])
