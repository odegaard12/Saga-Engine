# -*- coding: utf-8 -*-
"""El «proxy inverso» del ensayo: un proxy inverso por jugador delante del servidor.

Cada jugador entra por SU puerto, con su perfil de red: latencia, ancho de bajada y de subida (también el service
worker, que el throttling de Chromium no frena) y errores 52x como los del proxy: antes de llegar al servidor (502/520/522)
o DESPUÉS de que el servidor ya lo hizo (524: el servidor guardó el avance y la respuesta se perdió, lo peor para la cola).
Pone `CF-Connecting-IP` con una IP inventada por jugador, como el proxy, para que los límites por IP cuenten como en
producción. Con el servidor caído (reinicio, conmutación por fallo) contesta 502, que es lo que ve el móvil de verdad.

Lleva la cuenta por puerto: bytes de bajada y subida, peticiones por minuto, 5xx DEL SERVIDOR (no los inyectados) y los
inyectados por separado.
"""
import http.client
import random
import threading
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SALTO = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers",
         "transfer-encoding", "upgrade", "content-length"}


class Perfil:
    def __init__(self, latencia_ms=30, bajada_kbps=0, subida_kbps=0, p52x=0.0, ip="10.9.0.1"):
        self.latencia_ms, self.bajada_kbps, self.subida_kbps, self.p52x, self.ip = (
            latencia_ms, bajada_kbps, subida_kbps, p52x, ip)


class Cuenta:
    def __init__(self):
        self.lock = threading.Lock()
        self.bajada = 0
        self.subida = 0
        self.por_minuto = Counter()
        self.bytes_por_minuto = Counter()
        self.estados = Counter()
        self.cinco_de_la_pi = []  # (t, método, ruta, estado)
        self.inyectados = Counter()
        self.origen_caido = 0
        self.rutas = Counter()

    def resumen(self):
        with self.lock:
            return {
                "bajada_bytes": self.bajada, "subida_bytes": self.subida,
                "peticiones": sum(self.por_minuto.values()),
                "por_minuto": dict(sorted(self.por_minuto.items())),
                "bytes_por_minuto": dict(sorted(self.bytes_por_minuto.items())),
                "estados": dict(self.estados), "cinco_de_la_pi": self.cinco_de_la_pi[:50],
                "inyectados": dict(self.inyectados), "origen_caido": self.origen_caido,
                "rutas_top": self.rutas.most_common(25),
            }


def _dormir_por_bytes(n, kbps):
    if kbps and n:
        time.sleep(n * 8 / (kbps * 1000))


def _hacer_manejador(upstream, perfil, cuenta, rnd, t0, mute):
    host, puerto = upstream

    class Manejador(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def _responder(self, estado, cuerpo=b"", cabeceras=()):
            self.send_response(estado)
            for k, v in cabeceras:
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(cuerpo)))
            self.end_headers()
            if self.command != "HEAD" and cuerpo:
                trozo = 16384
                for i in range(0, len(cuerpo), trozo):
                    _dormir_por_bytes(min(trozo, len(cuerpo) - i), perfil.bajada_kbps)
                    self.wfile.write(cuerpo[i:i + trozo])
            return len(cuerpo)

        def _todo(self):
            minuto = int((time.time() - t0) // 60)
            largo = int(self.headers.get("Content-Length") or 0)
            cuerpo = self.rfile.read(largo) if largo else b""
            ruta = self.path.split("?")[0]
            with cuenta.lock:
                cuenta.por_minuto[minuto] += 1
                cuenta.subida += len(cuerpo) + 400
                cuenta.rutas[f"{self.command} {ruta if not ruta.startswith(('/map-tiles', '/dem-tiles', '/assets')) else ruta.split('/')[1]}"] += 1
            if mute.get("caido"):
                with cuenta.lock:
                    cuenta.origen_caido += 1
                return self._responder(502, b"origin down", [("Content-Type", "text/plain")])
            time.sleep(perfil.latencia_ms / 2000)
            _dormir_por_bytes(len(cuerpo), perfil.subida_kbps)
            api = ruta.startswith("/api/") and ruta not in ("/api/version",)
            p = perfil.p52x * (1.0 if self.command == "POST" else 0.3) if api else 0
            fallo = rnd.random() < p
            if fallo and rnd.random() < 0.5:
                estado = rnd.choice([502, 520, 522])
                with cuenta.lock:
                    cuenta.inyectados[f"{estado} antes"] += 1
                time.sleep(rnd.uniform(0.2, 2.0))
                return self._responder(estado, b"error code: %d" % estado, [("Content-Type", "text/plain")])
            cab = {k: v for k, v in self.headers.items() if k.lower() not in SALTO}
            cab["CF-Connecting-IP"] = perfil.ip
            try:
                con = http.client.HTTPConnection(host, puerto, timeout=120)
                con.request(self.command, self.path, body=cuerpo or None, headers=cab)
                r = con.getresponse()
                datos = r.read()
                cab_resp = [(k, v) for k, v in r.getheaders() if k.lower() not in SALTO]
                estado = r.status
                con.close()
            except (ConnectionError, OSError, http.client.HTTPException):
                with cuenta.lock:
                    cuenta.origen_caido += 1
                return self._responder(502, b"origin unreachable", [("Content-Type", "text/plain")])
            with cuenta.lock:
                cuenta.estados[estado] += 1
                if estado >= 500:
                    cuenta.cinco_de_la_pi.append((round(time.time() - t0, 1), self.command, ruta, estado))
            if fallo:  # 524: el servidor ya lo hizo y la respuesta no llega
                with cuenta.lock:
                    cuenta.inyectados["524 despues"] += 1
                return self._responder(524, b"error code: 524", [("Content-Type", "text/plain")])
            time.sleep(perfil.latencia_ms / 2000)
            n = self._responder(estado, datos, cab_resp)
            with cuenta.lock:
                cuenta.bajada += n + 300
                cuenta.bytes_por_minuto[minuto] += n + 300

        def do_GET(self):
            try:
                self._todo()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

        do_POST = do_PUT = do_DELETE = do_HEAD = do_PATCH = do_OPTIONS = do_GET

    return Manejador


class Proxies:
    """Un proxy por puerto, todos hacia el mismo servidor. `caer()`/`levantar()` simulan el origen caído."""

    def __init__(self, upstream, semilla):
        self.upstream = upstream
        self.semilla = semilla
        self.t0 = time.time()
        self.mute = {"caido": False}
        self.cuentas = {}
        self.perfiles = {}
        self.servidores = []

    def abrir(self, nombre, perfil, puerto=0):
        cuenta = Cuenta()
        rnd = random.Random(f"{self.semilla}-{nombre}")
        manejador = _hacer_manejador(self.upstream, perfil, cuenta, rnd, self.t0, self.mute)
        # Puerto alto a mano: el que da el sistema puede ser uno que Chromium bloquea (ERR_UNSAFE_PORT, p. ej. 1723).
        for candidato in ([puerto] if puerto else range(23000 + len(self.servidores) * 7, 40000, 97)):
            try:
                srv = ThreadingHTTPServer(("127.0.0.1", candidato), manejador)
                break
            except OSError:
                continue
        srv.daemon_threads = True
        srv.handle_error = lambda *a: None  # un móvil que corta la conexión a medias no es un fallo
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.servidores.append(srv)
        self.cuentas[nombre] = cuenta
        self.perfiles[nombre] = perfil
        return srv.server_address[1]

    def caer(self):
        self.mute["caido"] = True

    def levantar(self):
        self.mute["caido"] = False

    def cerrar(self):
        for s in self.servidores:
            s.shutdown()
            s.server_close()

    def resumen(self):
        return {n: c.resumen() for n, c in self.cuentas.items()}
