# -*- coding: utf-8 -*-
"""Proxy contador para medir datos por acción del jugador.

  python sim/datos-por-accion/contador.py --origen 18790 --puerto 18791

Reenvía todo al servidor y apunta, por petición: etiqueta actual, método, ruta, bytes subidos y bajados (cabeceras
más cuerpo, tal como viajan: el cuerpo ya comprimido si el servidor lo comprime). La etiqueta se cambia con
`GET /__etiqueta?x=nombre` y el registro se lee con `GET /__registro` (JSON) y se vacía con `GET /__vaciar`.
Sin dependencias. Sólo para 127.0.0.1.
"""
import argparse
import http.client
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

REGISTRO = []
LOCK = threading.Lock()
ETIQUETA = ["(sin etiqueta)"]
SALTO = {"connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection"}


def hacer(origen):
    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def _paso(self):
            u = urlparse(self.path)
            if u.path == "/__etiqueta":
                ETIQUETA[0] = parse_qs(u.query).get("x", [""])[0]
                return self._json({"ok": True})
            if u.path == "/__registro":
                with LOCK:
                    return self._json(REGISTRO)
            if u.path == "/__vaciar":
                with LOCK:
                    REGISTRO.clear()
                return self._json({"ok": True})
            n = int(self.headers.get("Content-Length") or 0)
            cuerpo = self.rfile.read(n) if n else None
            cab = {k: v for k, v in self.headers.items() if k.lower() not in SALTO}
            subida = len(self.requestline) + sum(len(k) + len(v) + 4 for k, v in self.headers.items()) + 2 + (n or 0)
            etiqueta = ETIQUETA[0]
            t0 = time.time()
            c = http.client.HTTPConnection("127.0.0.1", origen, timeout=120)
            try:
                c.request(self.command, self.path, body=cuerpo, headers=cab)
                r = c.getresponse()
                datos = r.read()
                estado = r.status
                cabs = [(k, v) for k, v in r.getheaders() if k.lower() not in SALTO]
            except Exception:  # noqa: BLE001
                self.send_response(502)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            finally:
                c.close()
            bajada = 12 + sum(len(k) + len(v) + 4 for k, v in cabs) + 2 + len(datos)
            with LOCK:
                REGISTRO.append({"t": round(t0, 2), "etiqueta": etiqueta, "metodo": self.command, "ruta": self.path[:160],
                                 "estado": estado, "subida": subida, "bajada": bajada, "cuerpo": len(datos),
                                 "ms": round((time.time() - t0) * 1000)})
            self.send_response(estado)
            for k, v in cabs:
                if k.lower() != "content-length":
                    self.send_header(k, v)
            self.send_header("Content-Length", str(len(datos)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(datos)

        def _json(self, obj):
            b = json.dumps(obj).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = do_OPTIONS = _paso

    return H


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--origen", type=int, default=18790)
    p.add_argument("--puerto", type=int, default=18791)
    a = p.parse_args()
    s = ThreadingHTTPServer(("127.0.0.1", a.puerto), hacer(a.origen))
    s.daemon_threads = True
    s.serve_forever()
