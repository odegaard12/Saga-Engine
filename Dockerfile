# Stage 1: Build React Frontend
# Fijadas por digest (índice multiarquitectura) para que una etiqueta movida no cambie la imagen sin avisar
# (revisión 22/10); la etiqueta queda delante del @ para leerla. Las sube Dependabot (docker).
FROM node:26-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
# `ci` y no `install`: instala exactamente lo que dice package-lock.json.
# Sin fichero de bloqueo, cada construccion traia lo ultimo que hubiera ese dia
# y dos imagenes de la misma version podian llevar dependencias distintas.
# El techo de memoria de Node, y no es un capricho.
#
# Esta imagen se construye en un servidor pequeño con 1,8 GB de RAM, y el build
# la tumbo DOS veces el 17 de agosto: se llevo por delante la web publica
# las dos. Sin techo, Node crece hasta que el sistema entra en panico.
#
# 640 MB deja sitio al resto de la maquina y basta para este proyecto.
# La solucion buena es compilar fuera del servidor; esto es el parche que
# evita tirar produccion mientras tanto.
ENV NODE_OPTIONS=--max-old-space-size=640

RUN npm ci --no-audit --no-fund
# VERSION entra en esta etapa porque vite.config.ts la inyecta en el bundle.
COPY VERSION /app/VERSION
# Registro unico de minijuegos: el frontend lo importa como JSON en tiempo de
# compilacion (frontend/src/shared/gameRegistry.ts -> ../../../shared).
COPY shared /app/shared
COPY frontend/ ./
# Aqui habia una puerta que abortaba la construccion si faltaba
# frontend/public/opencv.js: 11 MB que no estaban en git y habia que copiar a
# mano en cada maquina, asi que un clon limpio del repositorio no compilaba.
# El motor de vision ya no existe; el lector de QR va dentro del paquete.
RUN npm run build

# Stage 2: Python Application Server
FROM python:3.13-slim@sha256:57b29a7c050c4e679e4bea572e14b3965cf4b5839de2da49d55e49ffc4024f39
# La hora del contenedor es la de la misión, no UTC. Sin esto, una fecha de
# salida escrita en el panel (sin zona) se leía como UTC en el servidor y como
# hora local en el móvil: la cortina se levantaba a la hora y el servidor
# seguía rechazando avanzar durante una o dos horas más.
ENV TZ=Europe/Madrid
WORKDIR /app

# pyosmium (red de caminos desde el extracto de OpenStreetMap) carga
# libexpat en tiempo de ejecución y la imagen slim no la trae: sin esto,
# `import osmium` muere con "libexpat.so.1: cannot open shared object file".
RUN apt-get update \
    && apt-get install -y --no-install-recommends libexpat1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend /app/backend
COPY frontend /app/frontend
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist
COPY scripts /app/scripts
# El backend lee el mismo registro (backend/app/runtime/game_registry.py).
COPY shared /app/shared
COPY main.py /app/main.py
COPY VERSION /app/VERSION
COPY config.json /app/config.json

RUN useradd --create-home --uid 10001 app \
    && mkdir -p /app/data \
    && chown -R app:app /app

USER app

EXPOSE 5000

# Salud del contenedor contra /api/salud (auditoría 23/10): 503 con la base
# caída, el disco lleno o una escritura del almacén fallida. La imagen slim no
# trae curl, así que con el propio Python (urlopen lanza con un 503 y sale con 1).
# Intervalos holgados para el servidor: medio minuto, y un minuto de gracia al
# arrancar (importar main y montar el estado tarda en una SD).
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:5000/api/salud', timeout=4)"]

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "5000", "--no-server-header"]

