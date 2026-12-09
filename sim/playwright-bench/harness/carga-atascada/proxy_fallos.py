# -*- coding: utf-8 -*-
"""Proxy que rompe la red a propósito, delante del servidor de verdad (servidor.py de ../entrada).

Uso: python proxy_fallos.py PUERTO_PROXY PUERTO_SERVIDOR
Variables:
  CUELGA=regex    las rutas que casan mandan las cabeceras y la MITAD del cuerpo, y se quedan colgadas (iPhone con
                  cobertura mala: la conexión no se corta, se para). CUELGA_VECES=n (por defecto siempre) las n primeras
                  veces de cada ruta; después contesta bien (la conexión se arregla).
  INTERMITENTE=regex  de cada dos peticiones a esa ruta, una se corta en seco (error intermitente).
  /__estado devuelve cuántas peticiones vio cada ruta rota (para medir reintentos)."""
import http.client
import json
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PROXY, SERVIDOR = int(sys.argv[1]), int(sys.argv[2])
CUELGA = re.compile(os.environ["CUELGA"]) if os.environ.get("CUELGA") else None
CUELGA_VECES = int(os.environ.get("CUELGA_VECES", "0"))
INTERMITENTE = re.compile(os.environ["INTERMITENTE"]) if os.environ.get("INTERMITENTE") else None
vistas: dict[str, int] = {}
cerrojo = threading.Lock()


class Manejador(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, *args):  # silencio
        pass

    def _contar(self, ruta):
        with cerrojo:
            vistas[ruta] = vistas.get(ruta, 0) + 1
            return vistas[ruta]

    def do_GET(self):
        self._pasar()

    def do_POST(self):
        self._pasar()

    def do_HEAD(self):
        self._pasar()

    def _pasar(self):
        ruta = self.path.split("?")[0]
        if ruta == "/__estado":
            cuerpo = json.dumps(vistas).encode()
            self.send_response(200)
            self.send_header("content-length", str(len(cuerpo)))
            self.end_headers()
            self.wfile.write(cuerpo)
            return
        veces = None
        colgar = bool(CUELGA and CUELGA.search(ruta))
        corte = bool(INTERMITENTE and INTERMITENTE.search(ruta))
        if colgar or corte:
            veces = self._contar(ruta)
        largo = int(self.headers.get("content-length") or 0)
        cuerpo_peticion = self.rfile.read(largo) if largo else None
        cabeceras = {k: v for k, v in self.headers.items() if k.lower() not in ("host", "accept-encoding", "connection")}
        cabeceras["Accept-Encoding"] = "identity"
        con = http.client.HTTPConnection("127.0.0.1", SERVIDOR, timeout=60)
        con.request(self.command, self.path, body=cuerpo_peticion, headers=cabeceras)
        r = con.getresponse()
        datos = r.read()
        if corte and veces is not None and veces % 2 == 1:
            self.connection.close()  # primera, tercera... : cortada en seco
            return
        self.send_response(r.status)
        for k, v in r.getheaders():
            if k.lower() not in ("transfer-encoding", "connection", "content-length"):
                self.send_header(k, v)
        self.send_header("content-length", str(len(datos)))
        self.end_headers()
        if self.command == "HEAD":
            return
        if colgar and veces is not None and (CUELGA_VECES == 0 or veces <= CUELGA_VECES):
            self.wfile.write(datos[: max(1, len(datos) // 2)])
            self.wfile.flush()
            fin = time.time() + 900
            while time.time() < fin:  # colgada hasta que el navegador la abandone
                time.sleep(1)
                try:
                    self.connection.send(b"")
                except OSError:
                    return
            return
        try:
            self.wfile.write(datos)
        except OSError:
            pass


ThreadingHTTPServer(("127.0.0.1", PROXY), Manejador).serve_forever()
