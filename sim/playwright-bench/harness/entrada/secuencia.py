# -*- coding: utf-8 -*-
"""La secuencia de pantallas de la ENTRADA, medida cada 100 ms: abrir la PWA (portada «/» con jugador recordado) en un iPhone
simulado y apuntar, sólo cuando cambia, qué capas se ven (portada de arranque, bienvenida, pantalla de carga, velo, mapa), su
porcentaje, su texto y si el tiempo (la previsión) está a la vista.

Uso (con el servidor del ensayo: sim/playwright-bench/entorno_limpio.ps1, que fija SAGA_ENSAYO):
  python secuencia.py frio|calentar|guardado|sinred [SEGUNDOS]
  `calentar` baja todo a la carpeta PERFIL (primera visita completa); `guardado` y `sinred` la reutilizan (`sinred`: sin cobertura).
Variables: SAGA_BASE_URL (http://127.0.0.1:8790), SAGA_ENSAYO (carpeta del ensayo), RED (kbps de bajada, 1600), PULSAR (segundos
tras los que el jugador pulsa «Seguir jugando» si sale la bienvenida; 0 = no pulsa), JUGADOR (ENS01), SALIDA (capturas).
`frio` = móvil sin nada guardado; `guardado` = móvil que ya lo bajó todo (hay que correr antes `calentar` con el mismo PERFIL)."""
import json
import os
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("SAGA_BASE_URL", "http://127.0.0.1:8790")
DATOS = Path(os.environ.get("SAGA_ENSAYO", str(Path(tempfile.gettempdir()) / "ens2"))) / "ensayo.json"
RED = int(os.environ.get("RED", "1600"))
PULSAR = float(os.environ.get("PULSAR", "0"))
JUGADOR = os.environ.get("JUGADOR", "ENS01")
SALIDA = Path(os.environ.get("SALIDA", "out/secuencia"))
MODO = sys.argv[1] if len(sys.argv) > 1 else "frio"
DURACION = int(sys.argv[2]) if len(sys.argv) > 2 else 60

TIEMPO = {
    "disponible": True, "actualizado": int(time.time() * 1000), "fuente": "ensayo",
    "ahora": {"temp": 14, "viento": 10, "racha": 20, "dir": 200, "cielo": "nubes"},
    "horas": [{"hora": int(time.time() * 1000) + i * 3600000, "temp": 14 - i, "cielo": "nubes", "prob_lluvia": 10, "lluvia_mm": 0, "racha": 18} for i in range(5)],
    "avisos": [],
}

# El muestreador vive en la página (setInterval de 100 ms desde el primer instante): no depende de la latencia de Playwright.
MUESTREO = r"""
(() => {
  const t0 = performance.now();
  window.__seq = [];
  const txt = (e) => (e ? (e.innerText || '').replace(/\s+/g, ' ').trim() : '');
  const q = (s, r = document) => r.querySelector(s);
  const todo = (s) => Array.from(document.querySelectorAll(s));
  const visible = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && Number(c.opacity) > 0.05; };
  function muestra() {
    const m = [];
    if (q('[data-arranque]')) m.push('ARRANQUE');
    const bien = q('[data-saga-bienvenida]');
    if (bien) {
      const op = Number(getComputedStyle(bien).opacity);
      const fila = txt(bien.querySelector('div[style*="space-between"]'));
      m.push('BIENVENIDA' + (op < 0.5 ? '(saliendo)' : '') + '[' + fila + ']');
    }
    todo('[data-saga-anim="pantalla-de-carga"]').forEach((c) => {
      const pct = txt(q('[data-saga-carga-pct]', c)) || txt(q('[data-saga-carga-cuenta]', c));
      const fase = txt(q('[data-saga-carga-fase]', c));
      const hola = txt(q('[data-saga-logo]', c) && q('[data-saga-logo]', c).parentElement && q('[data-saga-logo]', c).parentElement.lastElementChild);
      const barra = q('[data-saga-carga-barra]', c);
      const ancho = barra ? (() => { const r = barra.firstElementChild, w = r.getBoundingClientRect().width, p = barra.getBoundingClientRect().width; return p ? Math.round((w + Math.min(0, r.getBoundingClientRect().left - barra.getBoundingClientRect().left)) / p * 100) : 0; })() : '-';
      m.push('CARGA(' + c.getAttribute('data-modo') + (c.hasAttribute('data-continuar') ? '+continuar' : '') + ')[' + hola + ' | ' + fase + ' | ' + (pct || '-') + ' | barra ' + ancho + ']');
    });
    if (q('[data-saga-anim="velo"]')) m.push('VELO' + (q('[data-saga-anim="velo-negro"]') ? '+negro' : ''));
    if (!m.length) m.push('OTRA[' + txt(document.body).slice(0, 70) + ']');
    const ti = todo('[data-saga-tiempo="prevision"]').filter(visible).length;
    m.push('tiempo:' + ti);
    const per = todo('[data-saga-anim="prep-tarjeta"]').filter(visible).length;
    if (per) m.push('permisos:' + per);
    if (q('canvas.maplibregl-canvas')) m.push('mapa');
    const b = todo('button').filter(visible).map(txt).filter((t) => /Seguir jugando|cambiar de jugador|Entrar|Reintentar/i.test(t));
    if (b.length) m.push('botones:' + b.join('/').slice(0, 80));
    const e = m.join(' + ');
    if (e !== window.__ult) { window.__ult = e; if (window.__muestra) window.__muestra(Math.round(performance.now() - t0), e, location.pathname); }
  }
  setInterval(muestra, 100);
})();
"""


def correr(pw, d):
    """Un iPhone simulado con SU carpeta de perfil: `frio` la estrena vacía; `calentar` la llena (y se queda); `guardado` la reutiliza
    (caché del service worker, IndexedDB, localStorage: lo que tiene un móvil que ya abrió la app)."""
    perfil = os.environ.get("PERFIL") or tempfile.mkdtemp(prefix="saga-perfil-")
    disp = dict(pw.devices["iPhone 14"])
    disp.pop("default_browser_type", None)
    ctx = pw.chromium.launch_persistent_context(perfil, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], **disp,
                                                geolocation={"latitude": 42.6, "longitude": -8.7, "accuracy": 12}, permissions=["geolocation"], locale="es-ES", timezone_id="Europe/Madrid")
    ctx.add_cookies([{"name": d["cookie"], "value": d["tokens"][JUGADOR], "url": BASE}])
    return ctx, ctx


def medir(ctx, tope, red=RED):
    pag = ctx.new_page()
    cdp = ctx.new_cdp_session(pag)
    cdp.send("Network.enable")
    if red:
        cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 150, "downloadThroughput": red * 1024 / 8, "uploadThroughput": red * 1024 / 8})
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    seq = []
    t_ini = time.time()
    pag.expose_function("__muestra", lambda ms, e, ruta: seq.append((round((time.time() - t_ini) * 1000), e + (f"   <{ruta}>" if ruta != "/player/" + JUGADOR else ""))))
    pag.add_init_script(MUESTREO)
    # lo que tarda en llegar el tiempo con esta red (800 ms); el sueño va en la página: dormir aquí frenaría a Playwright
    pag.add_init_script("(()=>{const f=window.fetch.bind(window);window.fetch=(u,o)=>String(u&&u.url||u).includes('/api/tiempo')?new Promise(r=>setTimeout(r,800)).then(()=>f(u,o)):f(u,o)})()")
    pag.on("pageerror", lambda e: print("[pageerror]", str(e)[:200]))

    def tiempo(ruta):
        ruta.fulfill(status=200, content_type="application/json", body=json.dumps(TIEMPO))
    pag.route("**/api/tiempo", tiempo)
    t0 = time.time()
    pag.goto(f"{BASE}/", wait_until="commit")
    pulsado = False
    while time.time() - t0 < tope:
        pag.wait_for_timeout(500)
        if PULSAR and not pulsado and time.time() - t0 >= PULSAR:
            try:
                b = pag.get_by_role("button", name="Seguir jugando").first
                if b.count() and b.is_visible():
                    b.click(timeout=1500)
                    pulsado = True
                    print(f"   [toque] Seguir jugando a los {time.time() - t0:.1f} s")
            except Exception:
                pass
    SALIDA.mkdir(parents=True, exist_ok=True)
    try:
        pag.screenshot(path=str(SALIDA / f"{MODO}-final.png"))
    except Exception:
        pass
    pag.close()
    return seq


def calentar(ctx, tope=420):
    """Primera visita completa y sin límites (red libre, CPU libre) hasta que el mapa pinta y no queda pantalla de carga: deja
    todo guardado en el móvil, como el jugador que ya abrió la app otras veces."""
    pag = ctx.new_page()
    pag.goto(f"{BASE}/player/{JUGADOR}", wait_until="commit")
    t0 = time.time()
    estable = 0
    while time.time() - t0 < tope:
        pag.wait_for_timeout(1000)
        try:
            for nombre in ("Seguir jugando", "Seguir sin eso"):
                b = pag.get_by_role("button", name=nombre).first
                if b.count() and b.is_visible():
                    b.click(timeout=1500)
            en_juego = pag.evaluate("() => Boolean(document.querySelector('canvas.maplibregl-canvas')) && !document.querySelector('[data-saga-anim=\"pantalla-de-carga\"]') && !document.querySelector('[data-saga-anim=\"velo\"]')")
        except Exception:
            en_juego = False
        estable = estable + 1 if en_juego else 0
        if estable >= 5:
            break
    print(f"-- primera visita completa en {time.time() - t0:.0f} s (en juego: {estable >= 5}) --")
    pag.close()


def imprimir(seq):
    ultimo = None
    for ms, estado in seq:
        if estado != ultimo:
            print(f"{ms / 1000:6.1f}s  {estado}")
            ultimo = estado


def main():
    d = json.loads(DATOS.read_text(encoding="utf-8"))
    with sync_playwright() as pw:
        nav, ctx = correr(pw, d)
        # jugador recordado en el móvil (lo escribe LoginApp al entrar en su ruta; aquí se parte de «ya había entrado»)
        ctx.add_init_script(f"try{{localStorage.setItem('saga_remembered_player','{JUGADOR}');localStorage.setItem('saga:personaje:{JUGADOR}','explorador')}}catch(e){{}}")
        if MODO == "calentar":
            calentar(ctx, 900)
        else:
            if MODO == "sinred":
                ctx.set_offline(True)
            imprimir(medir(ctx, DURACION))
        ctx.close()


main()
