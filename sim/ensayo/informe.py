# -*- coding: utf-8 -*-
"""El informe del ensayo: invariantes, fallos ordenados por gravedad y números (datos, memoria, batería).

`construir(...)` devuelve un dict (va tal cual a ensayo.json); `escribir(carpeta, datos)` deja ensayo.json, .md y .html.
"""
import html
import json
import re
from collections import Counter, defaultdict

GRAVEDAD = {"crítico": 0, "alto": 1, "medio": 2, "bajo": 3}

# Errores de consola que no son fallos de la app: el navegador avisa de cada petición que no llega estando sin red o
# con el servidor caído a propósito (reinicio, conmutación por fallo, 52x inyectados).
RUIDO_DE_RED = re.compile(
    r"Failed to load resource|net::ERR_|status of 5(02|20|22|24)|ERR_INTERNET_DISCONNECTED|Failed to fetch|NetworkError"
    r"|Load failed|AJAXError: [^(]*\((0|50[234]|52[0-4])\)|Could not load image"  # MapLibre con la tesela caída o sin red
)


def _ms_de_texto(t):
    """Los tiempos tal como los pinta el móvil: «1:02:03», «12:34», «1 h 2 min», «2 min 3 s»."""
    out = []
    for m in re.finditer(r"\b(\d{1,2}):(\d{2}):(\d{2})\b", t):
        out.append((int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3])) * 1000)
    if not out:
        for m in re.finditer(r"\b(\d{1,3}):(\d{2})\b", t):
            out.append((int(m[1]) * 60 + int(m[2])) * 1000)
    if not out:
        for m in re.finditer(r"(?:(\d+)\s*h)?\s*(\d+)\s*min(?:\s*(\d+)\s*s)?", t):
            out.append(((int(m[1] or 0) * 60 + int(m[2])) * 60 + int(m[3] or 0)) * 1000)
    return out


def _pendiente(muestras, campo, desde_s=300):
    """MB (o lo que sea) por hora, por mínimos cuadrados, sin los primeros minutos de carga."""
    pts = [(m["t"], m[campo]) for m in muestras if m.get(campo) is not None and m["t"] >= desde_s]
    if len(pts) < 4:
        return None
    n = len(pts)
    mx = sum(x for x, _ in pts) / n
    my = sum(y for _, y in pts) / n
    den = sum((x - mx) ** 2 for x, _ in pts)
    return round(sum((x - mx) * (y - my) for x, y in pts) / den * 3600, 2) if den else None


def construir(plan, moviles, eventos, verdad, red, cronologia, etapas, duracion_real_s, salida_node, log_servidor):
    N = len(etapas)
    fallos = []

    def fallo(gravedad, que, quien="", detalle="", donde=""):
        fallos.append({"gravedad": gravedad, "que": que, "quien": quien, "detalle": str(detalle)[:600], "donde": donde})

    servidor = {j.get("user"): j for j in (verdad.get("tiempos") or {}).get("jugadores", [])}
    jugadores = moviles.get("jugadores", [])
    horas = max(duracion_real_s, 1) / 3600

    if salida_node:
        fallo("alto", "el banco de navegadores terminó con error", "", f"código {salida_node}", "banco")
    trazas = [l for l in log_servidor.splitlines() if "Traceback" in l or "ERROR" in l]
    if trazas:
        fallo("crítico", "excepciones en el registro del servidor", "", " | ".join(trazas[:5]), "servidor")

    filas = []
    clasificaciones = {}
    t_replica = next((c["t"] for c in cronologia if "copia al servidor de respaldo" in c.get("que", "")), None)
    t_salto = next((c["t"] for c in cronologia if "conmutación por fallo" in c.get("que", "")), None)
    en_la_ventana, cola_conocida = {}, set()
    for a in (moviles.get("admin") or {}).get("acciones", []):
        if t_replica is not None and t_salto is not None and a.get("que") == "mas_nodo" and t_replica <= a.get("t", -1) <= t_salto:
            en_la_ventana[a.get("jugador")] = f"«+1 nodo» a los {a['t']} s; copia a los {t_replica} s, salto a los {t_salto} s"
    # Quien fue retrocedido por el organizador repite nodos: su segundo avance del mismo nivel es legítimo.
    retrocedidos = {a.get("jugador") for a in (moviles.get("admin") or {}).get("acciones", []) if a.get("que") == "retroceder"}
    for j in jugadores:
        n = j.get("jugador")
        s = servidor.get(n, {})
        hechos = [x for x in j.get("nodos", []) if x.get("hecho")]
        fila = {
            "jugador": n, "averias": "+".join([j.get("averias") and "/".join(j["averias"]) or "—"]),
            "nodos_movil": len(hechos), "nivel_servidor": s.get("level"), "terminado": s.get("finished"),
            "total_servidor_ms": s.get("total_time_ms"), "sospechas": s.get("suspicion_count"),
            "modos": dict(Counter(x.get("modo") for x in hechos)),
        }
        if j.get("fallo"):
            fallo("crítico", f"el jugador no pudo seguir: {j['fallo']}", n, (j.get("texto_final") or "")[:300], "juego")
        if j.get("agotado"):
            fallo("alto", f"no le dio tiempo a terminar: {j['agotado']} (alarga --duracion o acorta --nodos)", n, "", "banco")
        if j.get("agotado") and (n in retrocedidos or (s.get("level") or 0) >= len([x for x in j.get("nodos", []) if x.get("hecho")])):
            pass  # el servidor tiene lo que el móvil hizo: no es un avance perdido
        elif (s.get("level") != N or not s.get("finished")) and n in en_la_ventana:
            # Conocido: el «+1 nodo» del organizador entre la última copia y la conmutación por fallo no está en la de respaldo,
            # y el móvil no tiene recibo de ese paso (no lo hizo él): se queda «Sincronizando…» hasta que el organizador
            # lo repita. Ver «Riesgos» del informe y el aviso al panel.
            fallo("alto", "acción del organizador perdida en la conmutación por fallo: el jugador espera a que la repita", n,
                  f"nivel {s.get('level')}/{N}; {en_la_ventana[n]}", "panel/copia")
            cola_conocida.add(n)
        elif s.get("level") != N or not s.get("finished"):
            fallo("crítico", "el servidor no lo tiene terminado (avances perdidos o atasco)", n,
                  f"nivel {s.get('level')}/{N}, terminado={s.get('finished')}", "servidor/cola")
        cola = j.get("cola") or {}
        if cola.get("pendientes") and n not in cola_conocida:
            fallo("crítico", "la cola del móvil se quedó con eventos sin subir", n, json.dumps(cola, ensure_ascii=False), "cola sin red")
        for x in j.get("nodos", []):
            if not x.get("hecho"):
                fallo("alto", f"nodo {x['nodo']} ({x.get('juego')}) no avanzó por la vía normal", n, x.get("fallo", ""), "juego")
        for e in j.get("errores", []):
            fallo("crítico", "error de JavaScript sin capturar", n, f"[{e['t']} s] {e['texto']}", "app")
        propios = [c for c in j.get("consola", []) if not RUIDO_DE_RED.search(c["texto"])]
        for texto, veces in Counter(c["texto"][:160] for c in propios).most_common(5):
            fallo("medio", f"error en consola ×{veces}", n, texto, "app")
        ruido = [c for c in j.get("consola", []) if RUIDO_DE_RED.search(c["texto"])]
        fila["consola_red"] = len(ruido)
        # Eventos de avance aceptados por nivel: ninguno repetido.
        ev = ((verdad.get("eventos") or {}).get(n) or {}).get("events") or []
        aceptados = Counter()
        for e in ev:
            if str(e.get("status") or "").lower() in ("accepted", "applied", "ok", "synced"):
                pl = e.get("payload") or {}
                aceptados[pl.get("level_before", pl.get("stage_id"))] += 1
        dup = {k: v for k, v in aceptados.items() if v > 1}
        if dup and n not in retrocedidos:
            fallo("crítico", "avance aceptado dos veces", n, json.dumps(dup), "servidor")
        # Lo que enseña el móvil al final contra el servidor.
        textos_final = j.get("texto_final") or ""
        clasif = j.get("clasificacion") or []
        clasificaciones[n] = {c["user"]: c["texto"] for c in clasif}
        # La capa sin navegador lee la clasificación de su partida en números (la que pintaría el móvil).
        for c in j.get("clasificacion_cruda") or []:
            clasificaciones[n][c["user"]] = "%d:%02d:%02d" % (
                (c.get("total_time_ms") or 0) // 3600000, (c.get("total_time_ms") or 0) // 60000 % 60,
                (c.get("total_time_ms") or 0) // 1000 % 60)
        fm = j.get("final_movil") or {}
        if fm.get("total_time_ms") is not None and s.get("total_time_ms") is not None and s.get("finished"):
            if abs(int(fm["total_time_ms"]) - int(s["total_time_ms"])) > 2000:
                fallo("crítico", "el tiempo final del móvil no es el del servidor", n,
                      f"móvil {fm['total_time_ms']} ms, servidor {s['total_time_ms']} ms", "tiempos")
        for c in clasif:
            sv = servidor.get(c["user"], {}).get("total_time_ms")
            ms = _ms_de_texto(c["texto"])
            if sv is not None and ms and servidor.get(c["user"], {}).get("finished"):
                if min(abs(m - sv) for m in ms) > 2000:
                    fallo("crítico", "tiempo de la clasificación del móvil distinto del servidor", n,
                          f"{c['user']}: móvil {c['texto']!r}, servidor {sv} ms", "clasificación")
        if not clasificaciones[n] and j.get("nodos"):
            fallo("medio", "no se pudo leer la clasificación en el móvil", n, textos_final[:200], "clasificación")
        foto = j.get("foto")
        if foto is not None and 200 not in (foto.get("intentos") or []):
            fallo("alto", "la foto de campo no subió", n, json.dumps(foto), "fotos")
        # Memoria y batería.
        mu = j.get("muestras") or []
        if mu:
            heap = [m["heapMB"] for m in mu if m.get("heapMB")]
            fila.update(
                heap_ini=heap[0] if heap else None, heap_fin=heap[-1] if heap else None, heap_max=max(heap) if heap else None,
                heap_mb_h=_pendiente(mu, "heapMB"), dom_fin=mu[-1].get("nodosDom"), dom_h=_pendiente(mu, "nodosDom"),
                oyentes_h=_pendiente(mu, "oyentes"), webgl_vivos_max=max((m.get("webglVivos") or 0) for m in mu),
                webgl_creados=mu[-1].get("webglCreados"), almacen_mb=round((mu[-1].get("almacen") or 0) / 1048576, 1),
                ls_kb=round((mu[-1].get("ls") or 0) / 1024, 1),
                cpu_s_min=round((mu[-1].get("cpuS") or 0) / max(mu[-1]["t"] / 60, 1), 2),
                timeouts_min=round((mu[-1].get("timeouts") or 0) / max(mu[-1]["t"] / 60, 1)),
                raf_min=round((mu[-1].get("raf") or 0) / max(mu[-1]["t"] / 60, 1)),
            )
            if fila["heap_mb_h"] and fila["heap_mb_h"] > 40:
                fallo("medio", f"la memoria JS crece {fila['heap_mb_h']} MB/h", n, f"de {fila['heap_ini']} a {fila['heap_fin']} MB", "memoria")
            if fila["webgl_vivos_max"] > 3:
                fallo("medio", f"{fila['webgl_vivos_max']} contextos WebGL vivos a la vez", n, "", "memoria")
            if fila["dom_h"] and fila["dom_h"] > 3000:
                fallo("medio", f"el DOM crece {fila['dom_h']} nodos/h", n, "", "memoria")
        rj = red.get(n) or {}
        if rj:
            fila["datos_mb"] = round((rj["bajada_bytes"] + rj["subida_bytes"]) / 1048576, 1)
            carga = sum(v for k, v in rj.get("bytes_por_minuto", {}).items() if int(k) < 5)
            fila["datos_carga_mb"] = round(carga / 1048576, 1)
            fila["datos_ruta_mb_h"] = round((rj["bajada_bytes"] - carga) / 1048576 / max(horas - 5 / 60, 0.05), 1)
            fila["pet_min"] = round(rj["peticiones"] / max(duracion_real_s / 60, 1), 1)
            for (t, metodo, ruta, estado) in rj.get("cinco_de_la_pi", []):
                fallo("crítico", f"{estado} del servidor", n, f"[{t} s] {metodo} {ruta}", "servidor")
        filas.append(fila)

    # La clasificación, igual en todos los móviles.
    vistas = {}
    for n, c in clasificaciones.items():
        if c:
            clave = json.dumps(sorted((u, tuple(_ms_de_texto(t))) for u, t in c.items()))
            vistas.setdefault(clave, []).append(n)
    if len(vistas) > 1:
        grupos = sorted(vistas.values(), key=len, reverse=True)
        fallo("crítico", f"la clasificación final no es igual en todos los móviles ({len(vistas)} versiones)", "",
              "; ".join(",".join(g) for g in grupos), "clasificación")

    # El organizador.
    admin = moviles.get("admin") or {}
    for a in admin.get("acciones", []):
        if a.get("estado") != 200:
            fallo("alto", f"acción del panel «{a['que']}» falló", a.get("jugador"), json.dumps(a.get("respuesta"))[:300], "panel")
        elif not (a.get("repeticion") or {}).get("repetida") and a["que"] in ("mas_minuto", "penalizar", "mas_nodo", "retroceder"):
            fallo("alto", f"la repetición de «{a['que']}» (mismo op_id) no se reconoció como repetida", a.get("jugador"),
                  json.dumps(a.get("repeticion")), "panel")
    if plan.get("acciones_admin") and len(admin.get("acciones", [])) < len(plan["acciones_admin"]):
        fallo("alto", "el organizador no llegó a hacer todas sus acciones de campo", "ADMIN",
              f"{len(admin.get('acciones', []))} de {len(plan['acciones_admin'])}", "banco")
    for e in admin.get("errores", []):
        fallo("alto", "error de JavaScript en el panel", "ADMIN", e["texto"], "panel")
    for texto, veces in Counter(c["texto"][:160] for c in admin.get("consola", []) if not RUIDO_DE_RED.search(c["texto"])).most_common(5):
        fallo("medio", f"error en consola del panel ×{veces}", "ADMIN", texto, "panel")
    rj = red.get("ADMIN") or {}
    for (t, metodo, ruta, estado) in rj.get("cinco_de_la_pi", []):
        fallo("crítico", f"{estado} del servidor", "ADMIN", f"[{t} s] {metodo} {ruta}", "servidor")

    # Fotos: una por jugador, ni perdida ni repetida.
    fotos = verdad.get("fotos") or {}
    lista = fotos.get("proofs") or fotos.get("items") or fotos.get("field_proofs") or []
    if isinstance(lista, list) and lista:
        por = Counter(str(f.get("user")) for f in lista)
        for n, v in por.items():
            if v > 1:
                fallo("alto", f"foto repetida ×{v}", n, "", "fotos")

    crec = [c for c in (verdad.get("crecimiento") or []) if c.get("servidor_mb")]
    if len(crec) >= 6:
        mitad = crec[len(crec) // 3:]
        sube = mitad[-1]["servidor_mb"] - mitad[0]["servidor_mb"]
        if sube > 60:
            fallo("medio", f"la memoria del servidor sigue creciendo (+{sube:.0f} MB en el último tramo)", "SERVIDOR",
                  f"de {mitad[0]['servidor_mb']} a {mitad[-1]['servidor_mb']} MB", "memoria")
    rep = verdad.get("replica") or {}
    if rep and not rep.get("iguales_a_la_replica"):
        fallo("crítico", "tras la conmutación por fallo la de respaldo NO tiene los datos del servidor principal (copia rota o vieja)", "",
              json.dumps({k: rep.get(k) for k in ("edad_s", "al_replicar", "respaldo")}, ensure_ascii=False), "copia")
    if rep and sum(rep.get("al_replicar", {}).values()) == 0 and sum(rep.get("titular", {}).values()) > 0:
        fallo("crítico", "la copia está vacía aunque el servidor principal tenía partida", "", json.dumps(rep)[:300], "copia")
    sim = verdad.get("simulados") or {}
    if sim.get("error"):
        fallo("alto", "los jugadores sin navegador (banco httpx) no pudieron correr", "SIM", sim["error"], "banco")
    for j in ((sim.get("informe") or {}).get("report") or {}).get("jugadores", []) or []:
        if isinstance(j, dict) and (j.get("errores") or j.get("fallo")):
            fallo("alto", "jugador sin navegador con errores", j.get("nombre") or j.get("jugador") or "SIM",
                  json.dumps(j, ensure_ascii=False)[:400], "servidor")
    # 27/11: por jugador, cuántas veces se quedó atascado (fallos altos o críticos suyos) y su tiempo en min.
    for f in filas:
        f["atascos"] = sum(1 for x in fallos if x["quien"] == f["jugador"] and x["gravedad"] in ("crítico", "alto"))
        f["total_min"] = round((f.get("total_servidor_ms") or 0) / 60000, 1)
    fallos.sort(key=lambda f: (GRAVEDAD[f["gravedad"]], f["que"]))
    listo = not any(f["gravedad"] in ("crítico", "alto") for f in fallos)
    totales = {
        "jugadores": len(jugadores), "terminados_servidor": sum(1 for f in filas if f.get("terminado")),
        "datos_mb_medio": _media([f.get("datos_mb") for f in filas]),
        "datos_ruta_mb_h_medio": _media([f.get("datos_ruta_mb_h") for f in filas]),
        "heap_mb_h_medio": _media([f.get("heap_mb_h") for f in filas]),
        "inyectados_52x": sum(sum((red.get(f["jugador"]) or {}).get("inyectados", {}).values()) for f in filas),
        "origen_caido": sum((red.get(f["jugador"]) or {}).get("origen_caido", 0) for f in filas),
    }
    return {
        "veredicto": "LISTO" if listo else "NO LISTO", "listo": listo, "semilla": plan["semilla"],
        "duracion_s": round(duracion_real_s), "nodos": N, "fallos": fallos, "jugadores": filas, "totales": totales,
        "cronologia": cronologia, "acciones_admin": admin.get("acciones", []), "replica": rep, "carga_pc": verdad.get("carga"),
        "crecimiento": verdad.get("crecimiento") or [],
        "simulados": {k: v for k, v in ((sim.get("informe") or {}).get("report") or {}).items() if k != "jugadores"} or sim,
        "eventos_destacados": [e for e in eventos if re.search(r"fallo|aviso|error", e.get("tipo", ""))][:200],
        "memoria_series": {j.get("jugador"): [(m["t"], m.get("heapMB"), m.get("nodosDom")) for m in j.get("muestras", [])] for j in jugadores},
        "red": {k: {kk: v[kk] for kk in ("bajada_bytes", "subida_bytes", "peticiones", "estados", "inyectados", "origen_caido", "rutas_top")} for k, v in red.items()},
    }


def _media(xs):
    xs = [x for x in xs if isinstance(x, (int, float))]
    return round(sum(xs) / len(xs), 1) if xs else None


COLUMNAS = [("jugador", "Jugador"), ("averias", "Averías"), ("nodos_movil", "Nodos (móvil)"), ("nivel_servidor", "Nivel (servidor)"),
            ("terminado", "Terminó"), ("total_min", "Total (min)"), ("atascos", "Atascos"), ("sospechas", "Sospechas"), ("datos_mb", "Datos MB"), ("datos_carga_mb", "Carga MB"),
            ("datos_ruta_mb_h", "Ruta MB/h"), ("pet_min", "Pet./min"), ("heap_ini", "Heap ini"), ("heap_fin", "Heap fin"),
            ("heap_mb_h", "Heap MB/h"), ("dom_fin", "DOM"), ("webgl_vivos_max", "WebGL vivos"), ("almacen_mb", "Almacén MB"),
            ("cpu_s_min", "CPU s/min"), ("timeouts_min", "Timers/min"), ("consola_red", "Avisos red")]


def escribir(carpeta, d):
    (carpeta / "ensayo.json").write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    md = [f"# Ensayo general — {d['veredicto']}", "",
          f"Semilla {d['semilla']} · {d['totales']['jugadores']} jugadores · {d['nodos']} nodos · {d['duracion_s'] // 60} min · "
          f"terminados en el servidor: {d['totales']['terminados_servidor']}/{d['totales']['jugadores']}", "",
          "## Fallos (de más a menos grave)", ""]
    if not d["fallos"]:
        md.append("Ninguno.")
    md += [f"- **{f['gravedad']}** · {f['que']}" + (f" · {f['quien']}" if f["quien"] else "") + (f" — `{f['detalle']}`" if f["detalle"] else "") for f in d["fallos"]]
    md += ["", "## Lo que pasó en el servidor", ""] + [f"- {c['t']} s: {c['que']}" for c in d["cronologia"]]
    md += ["", "## Acciones del organizador", ""] + [f"- {a['t']} s: {a['que']} a {a['jugador']} → {a.get('estado')}" for a in d["acciones_admin"]]
    md += ["", "## Por jugador", "", "| " + " | ".join(c[1] for c in COLUMNAS) + " |", "|" + "---|" * len(COLUMNAS)]
    md += ["| " + " | ".join(str(f.get(c[0], "")) for c in COLUMNAS) + " |" for f in d["jugadores"]]
    md += ["", "## Totales", "", "```", json.dumps(d["totales"], ensure_ascii=False, indent=1), "```"]
    (carpeta / "ensayo.md").write_text("\n".join(md), encoding="utf-8")

    e = html.escape
    color = {"crítico": "#b42318", "alto": "#c4320a", "medio": "#9a6700", "bajo": "#57606a"}
    filas_f = "".join(
        f"<tr><td style='color:{color[f['gravedad']]};font-weight:700'>{e(f['gravedad'])}</td><td>{e(f['que'])}</td>"
        f"<td>{e(f['quien'])}</td><td>{e(f['donde'])}</td><td><code>{e(f['detalle'])}</code></td></tr>" for f in d["fallos"]
    ) or "<tr><td colspan=5>Ninguno.</td></tr>"
    filas_j = "".join("<tr>" + "".join(f"<td>{e(str(f.get(c[0], '')))}</td>" for c in COLUMNAS) + "</tr>" for f in d["jugadores"])
    series = d["memoria_series"]
    tmax = max([p[0] for s in series.values() for p in s] or [1])
    hmax = max([p[1] or 0 for s in series.values() for p in s] or [1]) or 1
    lineas = "".join(
        f"<polyline fill='none' stroke='hsl({i * 47 % 360},55%,45%)' stroke-width='1.5' points='"
        + " ".join(f"{40 + p[0] / tmax * 640:.0f},{230 - (p[1] or 0) / hmax * 200:.0f}" for p in s) + f"'><title>{e(n)}</title></polyline>"
        for i, (n, s) in enumerate(series.items())
    )
    fotos = sorted((carpeta / "capturas").glob("*.png")) if (carpeta / "capturas").is_dir() else []
    capturas = "".join(
        f"<figure style='margin:0;width:150px'><a href='capturas/{e(f.name)}'><img src='capturas/{e(f.name)}' loading='lazy' "
        f"style='width:150px;border:1px solid var(--linea);border-radius:6px' alt='{e(f.stem)}'></a>"
        f"<figcaption style='font-size:11px'>{e(f.stem)}</figcaption></figure>" for f in fotos
    ) or "<p>Sin capturas.</p>"
    crecimiento = "".join(
        f"<tr><td>{c.get('t')}</td><td>{c.get('servidor_mb')}</td><td>{c.get('.sqlite3', '')}</td><td>{c.get('.sqlite3-wal', '')}</td>"
        f"<td>{c.get('.json', '')}</td><td>{c.get('logs', '')}</td><td>{c.get('proofs', '')}</td></tr>"
        for c in (d.get("crecimiento") or [])[::max(1, len(d.get("crecimiento") or []) // 20)]
    )
    doc = f"""<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ensayo general</title><style>
:root{{--fondo:#fff;--texto:#1f2328;--linea:#d0d7de}}@media (prefers-color-scheme:dark){{:root{{--fondo:#0d1117;--texto:#e6edf3;--linea:#30363d}}}}
body{{background:var(--fondo);color:var(--texto);font:14px/1.45 system-ui,sans-serif;margin:0;padding:16px;max-width:1400px}}
table{{border-collapse:collapse;width:100%;margin:8px 0 24px;font-size:12.5px}}td,th{{border-bottom:1px solid var(--linea);padding:4px 6px;text-align:left;vertical-align:top}}
.v{{font-size:28px;font-weight:800;color:{'#1a7f37' if d['listo'] else '#b42318'}}}.scroll{{overflow-x:auto}}code{{white-space:pre-wrap;word-break:break-word}}
</style></head><body>
<div class="v">{e(d['veredicto'])}</div>
<p>Semilla {d['semilla']} · {d['totales']['jugadores']} jugadores · {d['nodos']} nodos · {d['duracion_s'] // 60} min ·
terminados en el servidor {d['totales']['terminados_servidor']}/{d['totales']['jugadores']} · datos medios {d['totales']['datos_mb_medio']} MB
({d['totales']['datos_ruta_mb_h_medio']} MB/h en ruta) · memoria {d['totales']['heap_mb_h_medio']} MB/h · 52x inyectados {d['totales']['inyectados_52x']}
· peticiones con el servidor caído {d['totales']['origen_caido']}</p>
<p>Carga de la máquina durante la prueba: {e(str(d.get('carga_pc')))}</p>
<h2>Fallos</h2><div class="scroll"><table><tr><th>Gravedad</th><th>Qué</th><th>Quién</th><th>Dónde</th><th>Detalle</th></tr>{filas_f}</table></div>
<h2>Servidor</h2><ul>{''.join(f"<li>{c['t']} s: {e(c['que'])}</li>" for c in d['cronologia'])}</ul>
<h2>Organizador</h2><ul>{''.join(f"<li>{a['t']} s: {e(a['que'])} a {e(a['jugador'])} → {a.get('estado')}</li>" for a in d['acciones_admin'])}</ul>
<h2>Servidor: memoria y disco en el tiempo</h2><div class="scroll"><table><tr><th>s</th><th>Memoria MB</th><th>SQLite KB</th><th>WAL KB</th><th>JSON KB</th><th>Registros KB</th><th>Fotos KB</th></tr>{crecimiento}</table></div>
<h2>Por jugador</h2><div class="scroll"><table><tr>{''.join(f'<th>{e(c[1])}</th>' for c in COLUMNAS)}</tr>{filas_j}</table></div>
<h2>Memoria JS (MB) en el tiempo</h2><svg viewBox="0 0 700 250" width="100%" style="max-width:700px" role="img" aria-label="Memoria por jugador">
<line x1="40" y1="230" x2="680" y2="230" stroke="currentColor" stroke-opacity=".3"/><text x="2" y="34" fill="currentColor" font-size="11">{hmax:.0f}</text>
<text x="640" y="246" fill="currentColor" font-size="11">{tmax // 60} min</text>{lineas}</svg>
<h2>Capturas</h2><div style="display:flex;flex-wrap:wrap;gap:8px">{capturas}</div>
</body></html>"""
    (carpeta / "ensayo.html").write_text(doc, encoding="utf-8")
