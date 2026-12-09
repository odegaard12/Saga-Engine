# -*- coding: utf-8 -*-
"""Auditoría de animaciones y de trabajo en reposo del jugador, con un navegador de verdad (perfil iPhone).

Mide (no opina): temporizadores y cuadros que se ejecutan por segundo en reposo y con la app oculta, animaciones CSS
infinitas vivas (y cuántas fuera de pantalla), intervalos que quedan vivos tras abrir y cerrar hojas, y qué sigue
moviéndose con prefers-reduced-motion. Mismo servidor que fiabilidad_offline.py.

  SAGA_ENSAYO=DIR python animaciones_audit.py
"""
import json
import sys

from fiabilidad_offline import check, listo, FALLOS
from movil import Movil, jugar

CONTADORES = r"""
(() => {
  const c = (window.__aud = { t: 0, i: 0, raf: 0, vivosI: new Set(), vivosT: 0, origen: {} })
  const marco = () => ((new Error().stack || '').split('\n')[3] || '').replace(/.*\//, '').slice(0, 60)
  const st = window.setTimeout, si = window.setInterval, ci = window.clearInterval, ra = window.requestAnimationFrame
  window.setTimeout = function (f, ...a) { return st.call(this, typeof f === 'function' ? function (...x) { c.t++; return f.apply(this, x) } : f, ...a) }
  window.setInterval = function (f, ...a) {
    const o = marco()
    const id = si.call(this, typeof f === 'function' ? function (...x) { c.i++; c.origen[o] = (c.origen[o] || 0) + 1; return f.apply(this, x) } : f, ...a)
    c.vivosI.add(id); c.origen['vivo ' + o] = (c.origen['vivo ' + o] || 0) + 1
    return id
  }
  window.clearInterval = function (id) { c.vivosI.delete(id); return ci.call(this, id) }
  window.requestAnimationFrame = function (f) { const o = 'raf ' + marco(); return ra.call(this, function (x) { c.raf++; c.origen[o] = (c.origen[o] || 0) + 1; return f(x) }) }
})()
"""

LEER_ANIMACIONES = r"""
() => {
  const vh = innerHeight, vw = innerWidth
  const out = []
  for (const a of document.getAnimations()) {
    const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {}
    const el = a.effect && a.effect.target
    const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null
    const fuera = !r || r.width === 0 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw
    const cs = el ? getComputedStyle(el) : null
    const oculto = !el || !el.isConnected || (cs && (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0))
    out.push({ nombre: a.animationName || a.transitionProperty || a.constructor.name, infinita: t.iterations === Infinity, fuera, oculto, clase: el ? (el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className)).slice(0, 50) : '' })
  }
  return out
}
"""


def resumen(anims):
    inf = [a for a in anims if a["infinita"]]
    return {
        "total": len(anims),
        "infinitas": len(inf),
        "infinitas_fuera_o_ocultas": len([a for a in inf if a["fuera"] or a["oculto"]]),
        "lista_infinitas": sorted({f'{a["nombre"]}:{a["clase"]}' + (" (fuera/oculta)" if a["fuera"] or a["oculto"] else "") for a in inf})[:14],
    }


def medir(m, seg, oculto=False):
    m.page.evaluate("() => { const c = window.__aud; c.t = c.i = c.raf = 0; c.origen = {} }")
    if oculto:
        m.page.evaluate(
            """() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) }"""
        )
    m.esperar(seg * 1000)
    r = m.page.evaluate("() => ({ t: window.__aud.t, i: window.__aud.i, raf: window.__aud.raf, origen: window.__aud.origen })")
    if oculto:
        m.page.evaluate(
            """() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')) }"""
        )
    top = sorted(r["origen"].items(), key=lambda kv: -kv[1])[:6]
    return {"timeouts_s": round(r["t"] / seg, 1), "intervals_s": round(r["i"] / seg, 1), "raf_s": round(r["raf"] / seg, 1), "top": top}


def main(pw):
    res = {}
    m = Movil(pw, "ENS04")
    m.ctx.add_init_script(CONTADORES)
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        e = m.etapas[0]
        m.mover(e["lat"], e["lon"])
        m.esperar(4000)
        res["reposo_mapa"] = medir(m, 12)
        res["reposo_mapa"].update(resumen(m.page.evaluate(LEER_ANIMACIONES)))
        res["oculta"] = medir(m, 12, oculto=True)
        # hojas: abrir y cerrar 5 veces; los intervalos vivos deben volver al nivel de antes
        antes = m.page.evaluate("() => window.__aud.vivosI.size")
        for _ in range(5):
            for nombre in (r"^Mochila$", r"^Herramientas$", r"^Trofeo$", r"^Tienda de ropa$"):
                if m.pulsar(nombre):
                    m.esperar(900)
                    m.pulsar(r"^Cerrar$|^✕$|^×$")
                    m.esperar(500)
        m.esperar(1500)
        despues = m.page.evaluate("() => window.__aud.vivosI.size")
        res["intervalos_vivos"] = {"antes": antes, "despues": despues}
        check(despues <= antes + 1, "abrir/cerrar hojas no acumula intervalos", f"{antes} -> {despues}")
        m.foto("anim-reposo")
        # hoja abierta: coste
        m.pulsar(r"^Mochila$")
        m.esperar(1200)
        res["mochila_abierta"] = medir(m, 8)
        m.pulsar(r"^Cerrar$|^✕$|^×$")
        # reduced motion
    finally:
        m.cerrar()
    r = Movil(pw, "ENS04", reduced_motion="reduce")
    r.ctx.add_init_script(CONTADORES)
    try:
        r.entrar(60)
        listo(r)
        r.esperar(3000)
        a = r.page.evaluate(LEER_ANIMACIONES)
        res["reduced_motion"] = resumen(a)
        res["reduced_motion"]["raf_s"] = medir(r, 8)["raf_s"]
        r.foto("anim-reducido")
    finally:
        r.cerrar()
    # batería baja simulada (10 %, sin cargar): debe activarse el ahorro y quedar menos movimiento
    b = Movil(pw, "ENS04")
    b.ctx.add_init_script(CONTADORES)
    b.ctx.add_init_script("navigator.getBattery = () => Promise.resolve({ level: 0.1, charging: false, addEventListener() {}, removeEventListener() {} })")
    try:
        b.entrar(60)
        listo(b)
        b.esperar(4000)
        res["bateria_baja"] = medir(b, 10)
        res["bateria_baja"].update(resumen(b.page.evaluate(LEER_ANIMACIONES)))
        res["bateria_baja"]["clase_ahorro"] = b.page.evaluate("() => document.documentElement.classList.contains('saga-ahorro')")
        b.foto("anim-bateria-baja")
    finally:
        b.cerrar()
    print(json.dumps(res, indent=1, ensure_ascii=False))
    sys.exit(1 if FALLOS else 0)


if __name__ == "__main__":
    jugar(main)
