# -*- coding: utf-8 -*-
"""Los jugadores del ensayo SIN navegador: lo que hace cada móvil (enviarCodigo.ts, la cola de missionPack.ts, sus
recibos y el latido) por HTTP de verdad, contra el servidor de verdad y a través del proxy de cada uno.

Es la capa por defecto del ensayo (sin navegadores, que cargan mucho la máquina). Lo lanza run.py:

  python sim/ensayo/sin_navegador.py <plan.json>

Escribe <salida>/moviles.json con la misma forma que jugadores.mjs (el informe es el mismo) y <salida>/eventos.jsonl.
Determinista con la semilla. Mismo modelo de móvil que tests/test_ruta_15_jugadores.py, pero por la red.
"""
import json
import math
import random
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import httpx

plan = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
SALIDA = Path(plan["salida"])
T0 = time.time()
FIN = T0 + plan["duracion_ms"] / 1000
_cerrojo = threading.Lock()
_eventos = open(SALIDA / "eventos.jsonl", "a", encoding="utf-8")


def seg():
    return round(time.time() - T0)


def evento(jugador, tipo, **datos):
    linea = {"t": seg(), "jugador": jugador, "tipo": tipo, **datos}
    with _cerrojo:
        _eventos.write(json.dumps(linea, ensure_ascii=False) + "\n")
        _eventos.flush()
    if "fallo" in tipo or "aviso" in tipo:
        print(f"[{linea['t']:>5} s] {jugador} {tipo} {json.dumps(datos, ensure_ascii=False)[:200]}", flush=True)


def _iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


ETAPAS = plan["etapas"]
N = len(ETAPAS)


def codigo_de(e):
    """Lo que manda el móvil al superar el nodo: el código de la pegatina o el «OK» de un juego ganado."""
    if e.get("qr_payload"):
        return e["qr_payload"], False
    return "OK", False


class Movil:
    def __init__(self, j, rnd, recibos=None):
        self.j, self.user, self.averias, self.rnd = j, j["nombre"], set(j["averias"]), rnd
        self.http = httpx.Client(base_url=j["base"], timeout=20, cookies={plan["cookie"]: j["token"]},
                                 headers={"Origin": j["base"]}, trust_env=False)
        self.nivel = 0
        self.cola, self.repuestos, self.quinientos, self.nodos = [], set(), [], []
        self.recibos = recibos if recibos is not None else []
        self.sin_red = False
        self.peticiones = 0
        self.pos = None  # 27/11 (`andar`): dónde va andando; sin andar, el latido sale del propio nodo
        self.muestras = []  # las muestras de GPS de los últimos 15 min (avance/evidencia.ts)

    def _post(self, ruta, cuerpo):
        if self.sin_red:
            return None
        self.peticiones += 1
        try:
            r = self.http.post(ruta, json=cuerpo)
        except httpx.HTTPError:
            return None
        if r.status_code in (502, 503, 520, 522, 524, 429):
            return None  # proxy, servidor reiniciando o límite: el móvil lo reintenta
        if r.status_code >= 500:
            self.quinientos.append((ruta, r.status_code, r.text[:200]))
            return None
        if r.status_code != 200:
            evento(self.user, "aviso_http", ruta=ruta, estado=r.status_code, texto=r.text[:160])
            return None
        try:
            return r.json()
        except ValueError:
            return None

    def entrar(self):
        for _ in range(30):
            try:
                if self.http.get(f"/api/game/{self.user}").status_code == 200:
                    return True
            except httpx.HTTPError:
                pass
            time.sleep(2)
        return False

    # -- recibos y cola (missionPack.ts) -----------------------------------------------------------------------------
    def reponer_recibos(self, nivel_servidor):
        en_cola = {e["client_event_id"] for e in self.cola}
        n = 0
        for rec in self.recibos:
            cid = rec["client_event_id"]
            if rec["payload"]["level_before"] < nivel_servidor or cid in self.repuestos or cid in en_cola:
                continue
            self.repuestos.add(cid)
            self.cola.append(json.loads(json.dumps(rec)))
            n += 1
        return n

    def subir(self):
        if not self.cola:
            return
        tanda = list(self.cola)
        cuerpo = self._post("/api/events/sync", {"user": self.user, "events": tanda, **self._mochila(),
                                                 "client_sent_at_ms": int(time.time() * 1000)})
        if cuerpo is None:
            return
        por_id = {e.get("client_event_id"): e for e in cuerpo.get("events", [])}
        quedan, detras = [], []
        for ev in self.cola:
            r = por_id.get(ev["client_event_id"]) or {}
            estado = r.get("status")
            if estado in ("synced", "ignored", "ok", "applied", "pending"):
                if estado == "synced" and ev["type"] == "node_completed":
                    self.recibos.append(ev)
                continue
            if r.get("error") == "behind":
                detras.append(r.get("server_level"))
            if r.get("error") in ("invalid_completion_code", "missing_required_item", "after_rejected_node", "invalid_code"):
                evento(self.user, "fallo_rechazo_definitivo", detalle=r)
                continue
            quedan.append(ev)
        self.cola = quedan
        niveles = [n for n in detras if isinstance(n, int)]
        if niveles and self.reponer_recibos(min(niveles)):
            self.subir()

    def _mochila(self):
        """La mochila viaja con la cola (cuerpoDeSincronizacion), como estaba ANTES de gastar lo que gastan los nodos que
        suben (reconstruirMochilaAntesDeConsumir). Sin ella, tras volver de una copia vieja el servidor no veía la llave,
        rechazaba para siempre el nodo que la pide y arrastraba a los siguientes: un fallo del ensayo, no del móvil."""
        en_cola = {e["node_id"] for e in self.cola if e["type"] == "node_completed"}
        recogidos = {e["node_id"] for e in self.cola if e["type"] == "inventory_item_collected"}
        items = {}
        for i, e in enumerate(ETAPAS):
            if e.get("physical_item_id") and (i < self.nivel or str(e["id"]) in recogidos):
                it = items.setdefault(e["physical_item_id"], {"item_id": e["physical_item_id"], "label": e.get("physical_item_label", ""),
                                                              "quantity": 0, "state": "collected", "source": "qr", "updated_at": _iso()})
                it["quantity"] += 1
            if e.get("consume_required_item") and i < self.nivel and str(e["id"]) not in en_cola and e["required_item_id"] in items:
                it = items[e["required_item_id"]]
                it["quantity"] = max(0, it["quantity"] - 1)
                it["state"] = "collected" if it["quantity"] else "used"
        return {"inventory_snapshot": {"user": self.user, "updated_at": _iso(), "items": list(items.values())}} if items else {}

    def _recoger(self, e):
        """El objeto de una pegatina (coleccionable/pista/extra) entra en la mochila antes del avance."""
        if not e.get("physical_item_id"):
            return
        self.cola.insert(0, {
            "client_event_id": f"{self.user}:item:{e['id']}", "type": "inventory_item_collected",
            "source": "qr", "node_id": str(e["id"]),
            "payload": {"item_id": e["physical_item_id"], "label": e.get("physical_item_label", ""), "quantity": 1,
                        "grant_id": f"qr-nodo:{e['id']}", "inventory_action": "collected", "local_created_at": _iso()},
        })

    def _encolar(self, e, codigo, manual, tiempo_ms):
        self.cola.append({
            "client_event_id": f"{self.user}:node_completed:{uuid.uuid4().hex[:10]}", "type": "node_completed",
            "source": "offline_queue", "node_id": str(e["id"]),
            "payload": {"code": codigo, "manual": manual, "level_before": self.nivel, "level_after": self.nivel + 1,
                        "time_spent_ms": tiempo_ms, "penalty_ms": 0, "local_created_at": _iso(),
                        "evidence": self._evidencia(e, tiempo_ms)},
        })
        self.nivel += 1

    def _evidencia(self, e, tiempo_ms):
        ev = {"v": 1, "via": "qr" if e.get("qr_payload") else "juego", "abierto_ms": int(time.time() * 1000) - tiempo_ms}
        ahora = time.time() * 1000
        gps = [m for m in self.muestras if ahora - m["t"] < 15 * 60_000][-12:]
        if gps:
            ev["gps"] = gps
        return ev

    def _muestra(self, lat, lon):
        self.pos = (lat, lon)
        self.muestras.append({"lat": round(lat, 6), "lon": round(lon, 6), "acc": 8, "t": int(time.time() * 1000), "src": "gps"})
        del self.muestras[:-60]

    def andar(self, hasta, velocidad, cada_s=15):
        """De donde esté al nodo `hasta`, a `velocidad` m/s, con un latido cada `cada_s` (el móvil late cada 30 s; aquí más
        a menudo para que el antitrampas vea la velocidad de verdad) y ±4 m de ruido de GPS. Para dentro del radio."""
        dlat, dlon = hasta["lat"], hasta["lon"]
        olat, olon = self.pos or (dlat, dlon)
        dist = math.hypot((dlat - olat) * 111_320, (dlon - olon) * 111_320 * math.cos(math.radians(olat)))
        metros = max(0.0, dist - max(5.0, (hasta.get("radius") or 25) * 0.6))
        pasos = max(1, math.ceil(metros / velocidad / cada_s))
        for k in range(1, pasos + 1):
            if time.time() > FIN:
                return
            time.sleep(metros / velocidad / pasos)
            f = (metros / max(dist, 1e-9)) * k / pasos
            ruido = self.rnd.gauss(0, 4) / 111_320
            self._muestra(olat + (dlat - olat) * f + ruido, olon + (dlon - olon) * f + ruido)
            self.latido()

    # -- un nodo (enviarCodigo.ts) -----------------------------------------------------------------------------------
    def completar(self):
        e = ETAPAS[self.nivel]
        codigo, manual = codigo_de(e)
        tiempo_ms = self.rnd.randint(20_000, 120_000)
        self._recoger(e)
        if self.sin_red or any(x["type"] == "node_completed" for x in self.cola):
            self._encolar(e, codigo, manual, tiempo_ms)
            self.subir()
            return "cola"
        if any(x["type"] == "inventory_item_collected" for x in self.cola):
            self.subir()
        cuerpo = {"user": self.user, "code": codigo, "time_spent_ms": tiempo_ms, "penalty_ms": 0, "manual": manual,
                  "level_before": self.nivel, "evidence": self._evidencia(e, tiempo_ms)}
        r = self._post("/api/advance", cuerpo)
        if "eco" in self.averias and r is not None:
            r = self._post("/api/advance", cuerpo)  # la primera respuesta no llegó: reenvía lo mismo
        if r is not None and r.get("status") == "behind":
            self.reponer_recibos(int(r.get("server_level") or 0))
            self.subir()
            r = self._post("/api/advance", cuerpo)
        if r is None or r.get("status") == "behind":
            self._encolar(e, codigo, manual, tiempo_ms)
            return "cola"
        if r.get("status") != "ok":
            # Rechazado (p. ej. un «OK» que el servidor no acepta en ese juego): el código de respaldo, como el jugador.
            evento(self.user, "aviso_rechazo", nodo=self.nivel + 1, juego=e.get("game_id"), motivo=r.get("reason"))
            cuerpo.update(code=e["answer"], manual=True, penalty_ms=120_000)
            r = self._post("/api/advance", cuerpo)
            if not r or r.get("status") != "ok":
                return "fallo"
            codigo, manual = e["answer"], True
        self.recibos.append({
            "client_event_id": f"recibo:{self.user}:{self.nivel}:{uuid.uuid4().hex[:8]}", "type": "node_completed",
            "source": "recibo", "node_id": str(e["id"]),
            "payload": {"code": codigo, "manual": manual, "time_spent_ms": tiempo_ms, "penalty_ms": cuerpo["penalty_ms"],
                        "evidence": cuerpo["evidence"], "level_before": self.nivel, "level_after": self.nivel + 1,
                        "local_created_at": _iso()},
        })
        self.nivel = max(self.nivel + 1, int(r.get("level") or 0))
        return "online"

    def revisar_reinicio(self, nivel_servidor):
        """El organizador lo retrocedió («retroceder»): marca de reinicio nueva en la partida. Como
        reseteoDelServidor.ts: fuera la cola de avances y los recibos, y a repetir desde donde dice el servidor."""
        try:
            snap = (self.http.get(f"/api/game/{self.user}").json() or {}).get("inventory_snapshot") or {}
        except (httpx.HTTPError, ValueError):
            return False
        marca = int(snap.get("progress_reset_at") or snap.get("reset_at") or 0)
        if marca <= getattr(self, "reset_visto", 0):
            return False
        self.reset_visto = marca
        if not getattr(self, "primera_marca", False):
            self.primera_marca = True
            if marca < T0 * 1000:
                return False  # la de antes de empezar (la siembra), no un retroceso
        self.cola = [x for x in self.cola if x["type"] != "node_completed"]
        self.recibos, self.repuestos = [], set()
        self.nivel = nivel_servidor
        evento(self.user, "retrocedido_por_el_organizador", nivel=nivel_servidor + 1)
        return True

    def latido(self):
        e = ETAPAS[min(self.nivel, N - 1)]
        lat, lon = self.pos or (e["lat"], e["lon"])
        r = self._post("/api/heartbeat", {"user": self.user, "lat": lat, "lon": lon, "accuracy": 8,
                                          "gps_status": "ok"})
        if not r:
            return
        nivel = int((r.get("live_status") or {}).get("level") or 0)
        if nivel < self.nivel and self.revisar_reinicio(nivel):
            return
        if nivel < self.nivel and self.reponer_recibos(nivel):
            self.subir()
        elif nivel > self.nivel and not self.cola:
            self.nivel = nivel  # el otro teléfono o el organizador lo adelantó
        elif nivel < self.nivel and not self.cola and not any(r_["payload"]["level_before"] >= nivel for r_ in self.recibos):
            self.nivel = nivel  # el organizador lo retrocedió


def jugar(j, i):
    rnd = random.Random(f"{plan['semilla']}-{j['nombre']}")
    m = Movil(j, rnd)
    otro = Movil(j, random.Random(f"{plan['semilla']}-{j['nombre']}-2")) if "dos_moviles" in m.averias else None
    res = {"jugador": m.user, "averias": j["averias"], "nodos": [], "consola": [], "errores": [], "muestras": []}
    time.sleep(i * plan.get("escalon_ms", 2000) / 1000)
    if not m.entrar():
        res["fallo"] = "no entra"
        return res
    evento(m.user, "en_el_mapa")
    paso = plan["paso_s"]
    velocidad = rnd.uniform(*plan.get("velocidad_ms", (1.0, 1.5)))  # a paso de persona (m/s)
    res["velocidad_ms"] = round(velocidad, 2)
    while m.nivel < N and time.time() < FIN:
        nodo = m.nivel
        m.sin_red = ("sin_cobertura" in m.averias and 3 <= nodo <= 7) or ("a_saltos" in m.averias and nodo % 2 == 1)
        movil = otro if (otro and nodo % 3 == 2) else m
        if plan.get("andar"):
            if m.pos is None:  # sale del primer nodo
                m._muestra(ETAPAS[0]["lat"], ETAPAS[0]["lon"])
            m.andar(ETAPAS[nodo], velocidad)
            if otro:
                otro.pos, otro.muestras = m.pos, list(m.muestras)
            time.sleep(rnd.uniform(*plan.get("jugar_s", (20, 60))))  # leer el reto y jugarlo
        if movil is otro:
            otro.latido()
            otro.nivel = max(otro.nivel, m.nivel)
        movil.latido()  # ya dentro del radio del nodo: el servidor lo ve llegar (como el latido del móvil al abrirlo)
        modo = movil.completar()
        if movil is otro:
            m.latido()
            m.nivel = max(m.nivel, otro.nivel)
        res["nodos"].append({"nodo": nodo + 1, "juego": ETAPAS[nodo].get("game_id"), "hecho": modo != "fallo",
                             "modo": modo, "t": seg(), "sinRed": m.sin_red})
        evento(m.user, "nodo_hecho" if modo != "fallo" else "fallo_nodo", nodo=nodo + 1, modo=modo)
        if "bolsillo" not in m.averias:
            m.latido()
        if not plan.get("andar"):
            time.sleep(paso * rnd.uniform(0.7, 1.3))
        if m.nivel == nodo and modo == "fallo":
            res["fallo"] = f"atascado en el nodo {nodo + 1}"
            break
    # Sesión larga comprimida: el móvil sigue abierto y late cada 2,1 s (el mínimo del servidor) en vez de cada 30 s,
    # con sus lecturas de cambios y de la partida: ~14x, 2 h de móvil en ~9 min de prueba. Mide lo que crece en el servidor.
    k = 0
    while plan.get("largo") and time.time() < FIN - 20:
        m.sin_red = False
        m.latido()
        k += 1
        try:
            if k % 10 == 0:
                m.http.get("/api/jugador/cambios", params={"user": m.user, "desde": "0"})
            if k % 30 == 0:
                m.http.get(f"/api/game/{m.user}")
        except httpx.HTTPError:
            pass
        time.sleep(2.1)
    res["latidos_largos"] = k
    # Al final, con red: varias vueltas del ciclo de 30 s del móvil (latido + cola).
    m.sin_red = False
    for _ in range(8):
        for x in (m, otro):
            if x:
                x.subir()
                x.latido()
        time.sleep(2)
    if m.nivel < N and not res.get("fallo"):
        res["agotado"] = f"se acabó el tiempo de la prueba en el nodo {m.nivel + 1}"
    pend = [e for x in (m, otro) if x for e in x.cola]
    res["cola"] = {"total": len(pend), "pendientes": len(pend),
                   "tipos": [[e["type"], "pending", e["payload"].get("level_before"), "", 0] for e in pend[:20]]}
    res["quinientos"] = m.quinientos + (otro.quinientos if otro else [])
    for ruta, estado, texto in res["quinientos"]:
        evento(m.user, "fallo_5xx", ruta=ruta, estado=estado, texto=texto)
    res["peticiones"] = m.peticiones + (otro.peticiones if otro else 0)
    # La clasificación que vería este móvil (la de su partida).
    try:
        g = m.http.get(f"/api/game/{m.user}").json()
        filas = m.http.get(f"/api/team/{m.user}").json().get("profiles") or []  # de aquí pinta el móvil la clasificación
        res["clasificacion_cruda"] = [{"user": f.get("user"), "total_time_ms": f.get("total_time_ms")} for f in filas
                                      if isinstance(f, dict)]
        res["final_movil"] = {"level": g.get("level"), "finished": g.get("finished"),
                              "total_time_ms": (g.get("live_status") or {}).get("total_time_ms")}
    except Exception as exc:  # noqa: BLE001
        res["final_movil"] = {"error": repr(exc)}
    return res


def organizador():
    base = plan["admin_base"]
    res = {"acciones": [], "errores": [], "consola": [], "muestras": []}
    with httpx.Client(base_url=base, timeout=30, headers={"Origin": base}, trust_env=False) as c:
        c.post("/api/admin/login", json={"password": plan["clave_admin"]})
        for a in plan["acciones_admin"]:
            espera = T0 + a["t_ms"] / 1000 - time.time()
            if espera > 0:
                time.sleep(espera)
            if time.time() > FIN:
                break
            op = f"ensayo-{plan['semilla']}-{a['que']}-{a['jugador']}-{a['t_ms']}"
            if a["que"] in ("mas_minuto", "penalizar"):
                ruta, cuerpo = "/api/admin/jugador/tiempo", {"profile_id": a["jugador"], "op_id": op,
                                                            "segundos": 60 if a["que"] == "mas_minuto" else 120,
                                                            "motivo": f"ensayo {a['que']}"}
            else:
                ruta = "/api/admin/profile-action"
                cuerpo = {"profile_id": a["jugador"], "op_id": op,
                          "action": "level_prev" if a["que"] == "retroceder" else "level_next"}
                if a["que"] == "mas_nodo":
                    cuerpo.update(tiempo_modo="cifra", tiempo_ms=90000)

            def mandar():
                try:
                    r = c.post(ruta, json=cuerpo)
                    return r.status_code, (r.json() if r.headers.get("content-type", "").startswith("application/json") else None)
                except httpx.HTTPError as exc:
                    return 0, {"error": repr(exc)}

            estado, j = mandar()
            for _ in range(24):  # la cola del panel: mismo op_id hasta que llegue
                if estado in (200, 400, 403, 404):
                    break
                time.sleep(5)
                if estado in (0, 401):
                    c.post("/api/admin/login", json={"password": plan["clave_admin"]})
                estado, j = mandar()
            e2, j2 = mandar()  # reintento con el mismo op_id: no debe aplicarse dos veces
            res["acciones"].append({"t": seg(), **a, "estado": estado, "respuesta": j,
                                    "repeticion": {"estado": e2, "repetida": (j2 or {}).get("repetida")}})
            evento("ADMIN", "accion_admin" if estado == 200 else "fallo_accion_admin", que=a["que"], a_quien=a["jugador"],
                   estado=estado)
    return res


def fotos(moviles_planes):
    espera = T0 + plan["fotos_t_ms"] / 1000 - time.time()
    if espera > 0:
        time.sleep(espera)
    from io import BytesIO

    from PIL import Image

    img = Image.effect_noise((1280, 960), 60).convert("RGB")
    b = BytesIO()
    img.save(b, "JPEG", quality=80)
    cuerpo = b.getvalue()
    out = {}

    def una(j):
        e = ETAPAS[N // 2]
        q = {"user": j["nombre"], "stage_id": str(e["id"]), "client_proof_id": f"ensayo-foto-{j['nombre']}",
             "calidad": "ligera", "lat": str(e["lat"]), "lon": str(e["lon"])}
        intentos = []
        with httpx.Client(base_url=j["base"], timeout=60, cookies={plan["cookie"]: j["token"]},
                          headers={"Origin": j["base"]}, trust_env=False) as c:
            for _ in range(3):
                try:
                    r = c.post("/api/field-proofs", params=q, content=cuerpo, headers={"Content-Type": "image/jpeg"})
                    intentos.append(r.status_code)
                    if r.status_code == 200:
                        break
                except httpx.HTTPError as exc:
                    intentos.append(repr(exc)[:40])
                time.sleep(3)
        out[j["nombre"]] = {"bytes": len(cuerpo), "intentos": intentos}

    hilos = [threading.Thread(target=una, args=(j,)) for j in moviles_planes]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    evento("TODOS", "rafaga_de_fotos", n=len(out))
    return out


if __name__ == "__main__":
    resultados = [None] * len(plan["jugadores"])

    def hilo(i, j):
        try:
            resultados[i] = jugar(j, i)
        except Exception as exc:  # noqa: BLE001
            evento(j["nombre"], "fallo_excepcion", e=repr(exc)[:300])
            resultados[i] = {"jugador": j["nombre"], "averias": j["averias"], "fallo": f"excepción: {exc!r}"[:200],
                             "nodos": [], "consola": [], "errores": [], "muestras": []}

    hs = [threading.Thread(target=hilo, args=(i, j)) for i, j in enumerate(plan["jugadores"])]
    admin = {}
    def _organizador_seguro():
        try:
            admin.update(organizador())
        except Exception as exc:  # noqa: BLE001 — que se vea en el informe, no que desaparezca con el hilo
            import traceback

            evento("ADMIN", "fallo_organizador", e=traceback.format_exc()[-600:])
            admin.update({"acciones": [], "errores": [{"t": seg(), "texto": repr(exc)[:300]}], "consola": [], "muestras": []})

    ha = threading.Thread(target=_organizador_seguro)
    fo = {}
    hf = threading.Thread(target=lambda: fo.update(fotos(plan["jugadores"])))
    for h in hs + [ha, hf]:
        h.start()
    for h in hs + [ha, hf]:
        h.join()
    for r in resultados:
        if r and r["jugador"] in fo:
            r["foto"] = fo[r["jugador"]]
    # La clasificación de TODOS a la vez, al final y ya con todo subido: la que enseñaría cada móvil en ese momento.
    for i, j in enumerate(plan["jugadores"]):
        with httpx.Client(base_url=j["base"], timeout=20, cookies={plan["cookie"]: j["token"]}, trust_env=False) as c:
            for _ in range(5):
                try:
                    x = c.get(f"/api/team/{j['nombre']}")
                    if x.status_code == 200:
                        resultados[i]["clasificacion_cruda"] = [
                            {"user": f.get("user"), "total_time_ms": f.get("total_time_ms")}
                            for f in x.json().get("profiles") or [] if isinstance(f, dict)]
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(1)
    (SALIDA / "moviles.json").write_text(json.dumps({"jugadores": resultados, "admin": admin, "duracion_s": seg()},
                                                    ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"ensayo: {len(resultados)} jugadores sin navegador en {seg()} s", flush=True)
