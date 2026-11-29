# Despliegue

Una sola imagen Docker: Python 3.13 con el frontend ya compilado dentro. Funciona en cualquier servidor Linux,
también arm64 (con 4 GB de RAM o más).

## Construir y arrancar

```bash
docker build -t saga_engine:X.Y.Z .
docker run -d --name saga_engine_app --restart unless-stopped \
  -p 8096:5000 \
  --env-file .env \
  -v /ruta/a/datos:/app/data \
  -v /ruta/a/avatares:/app/avatares:ro \
  saga_engine:X.Y.Z
```

- El `Dockerfile` compila el frontend en una primera etapa (Node) y copia `frontend/dist`, `backend/`, `shared/`,
  `scripts/`, `main.py`, `VERSION` y `config.json` en la segunda.
- Dentro del contenedor la app escucha en el puerto 5000 con el usuario `app` (uid 10001): la carpeta de datos
  montada tiene que poder escribirla ese usuario.
- La imagen fija `TZ=Europe/Madrid`; cámbiala con `-e TZ=...` si la misión es en otra zona horaria.
- El `HEALTHCHECK` llama a `/api/salud`, que da 503 con la base caída, el disco lleno o una escritura del almacén
  fallida.
- La línea de avatares es opcional (ver [arquitectura.md](arquitectura.md#avatares-3d-con-activos-privados)).

### Reglas

- **El código se sirve desde la imagen.** No montes nunca una carpeta de código del host sobre `/app`: pisaría la
  imagen con lo que haya en esa carpeta.
- **Los datos viven fuera de la imagen**, en el volumen de `/app/data` (misión, partida, fotos, cachés de teselas).
  Ver [almacenamiento.md](almacenamiento.md).
- **No metas secretos en la imagen**: `.env`, bases de datos, copias y registros están en `.dockerignore`.
- Para actualizar: construir la imagen nueva, parar y borrar el contenedor viejo y arrancar el nuevo con el mismo
  volumen. Haz antes una copia de la carpeta de datos.

Comprobaciones tras arrancar:

```bash
docker inspect saga_engine_app --format '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}'
curl -fsS http://127.0.0.1:8096/api/version
curl -fsS http://127.0.0.1:8096/api/salud
curl -fsS http://127.0.0.1:8096/admin-react >/dev/null
```

## Proxy inverso y HTTPS

El service worker (y con él el modo sin cobertura) exige HTTPS, así que en producción la app va detrás de un proxy
inverso que termina TLS y apunta al puerto publicado (8096 en el ejemplo). El puerto 5173 de Vite es sólo para
desarrollo.

- `TRUST_PROXY_HEADERS=1` y la IP del proxy en `TRUSTED_PROXY_IPS` (o su red en `TRUSTED_PROXY_CIDRS`). Sin esto,
  todas las peticiones parecen venir del proxy y los bloqueos por intentos fallidos y los límites por IP son uno solo
  para todo el mundo. Ver [seguridad.md](seguridad.md#ip-del-cliente-detrás-de-un-proxy).
- `SAGA_FORCE_HTTPS=1` marca siempre las cookies como `Secure` y manda HSTS, aunque el proxy hable HTTP con la app.

## Variables de entorno

`.env.example` es la referencia comentada; el servidor lee el entorno.

| Variable | Para qué | Por defecto |
|---|---|---|
| `SECRET_KEY` | Firma de las sesiones de jugador y panel (recomendada) | una generada y guardada en la carpeta de datos |
| `ADMIN_PASS` | Contraseña inicial del panel; después se cambia desde el panel | — |
| `ALLOW_DEFAULT_ADMIN` | `1` permite el respaldo de desarrollo sin `ADMIN_PASS` | `0` |
| `ADMIN_RESET` | `1` + `ADMIN_PASS` nuevo: restablece la contraseña del panel una vez por valor (ver [seguridad.md](seguridad.md#contraseña-perdida-admin_reset)) | `0` |
| `ADMIN_SESSION_TTL_SECONDS` | Inactividad máxima de la sesión del panel | `3600` |
| `MISSION_PASS` | Semilla de la clave de misión compartida por el grupo; vacía = sin puerta | vacía |
| `SAGA_AVATARS_REQUIRE_SESSION` | `1` exige sesión para ver las fotos de perfil aunque no haya clave de misión | `0` |
| `SAGA_DATA_DIR` | Carpeta de datos | `./data` |
| `SAGA_STORAGE_BACKEND` | `sqlite` o `json` (heredado) | `sqlite` |
| `SAGA_SQLITE_DB` | Ruta de la base SQLite | `<datos>/saga.sqlite3` |
| `SAGA_AVATAR_DIR` | Carpeta de los activos de avatares | la primera que exista: `<app>/avatares`, `<datos>/avatares`, `assets_privados/avatares` |
| `SAGA_CADUCAR_RASTROS` | `1` hace caducar también los rastros GPS (ver [privacidad.md](privacidad.md)) | `0` |
| `TRUST_PROXY_HEADERS` | `1` si hay un proxy de confianza delante | `0` |
| `TRUSTED_PROXY_IPS` / `TRUSTED_PROXY_CIDRS` | Proxies de confianza | vacías |
| `SAGA_CLOUDFLARED_CIDRS` | Rangos desde los que se acepta `CF-Connecting-IP` aunque `TRUST_PROXY_HEADERS=0` | `127.0.0.0/8,::1/128` |
| `SAGA_FORCE_HTTPS` | `1` fuerza cookies `Secure` y HSTS | `0` |
| `SAGA_CORS_ALLOW_ORIGINS` | Orígenes CORS permitidos | vacía |
| `SAGA_ALLOWED_ORIGINS` / `SAGA_CSRF_CHECK` | Orígenes extra para escribir y comprobación CSRF (`0` la apaga) | vacía / `1` |
| `SAGA_MAX_BODY_BYTES` / `SAGA_MAX_ADMIN_BODY_BYTES` | Tamaño máximo del cuerpo (jugador / panel) | 2 MB / 64 MB |
| `SAGA_WRITE_RATE_PER_MINUTE` | Escrituras por minuto y IP | `600` |
| `TESELAS_LOTE_RATE_LIMIT_MAX` | Lotes de teselas por minuto y IP | `1000` |
| `SAGA_ENABLE_API_DOCS` | `1` publica `/docs` de FastAPI | `0` |
| `SAGA_TIEMPO` | `0` apaga el tiempo de la zona | `1` |
| `SAGA_TIEMPO_URL`, `SAGA_TIEMPO_ESTACION_LATLON` | Estación propia (un `/api/weather` compatible) y su posición | vacías |
| `SAGA_TIEMPO_OPENMETEO`, `SAGA_TIEMPO_OPENMETEO_URL` | Previsión de Open-Meteo (o un servicio compatible) | `1`, API pública |
| `SAGA_NTFY_URL`, `SAGA_NTFY_TOPIC`, `SAGA_NTFY_TOKEN` | Servidor y tema de los avisos al organizador | vacías |
| `SAGA_ALLOW_LEGACY_ADMIN_PASSWORD_PAYLOAD` | `1` reactiva la contraseña del panel en el cuerpo de cada petición (no usar en público) | `0` |

Sin `MISSION_PASS` ni `SAGA_AVATARS_REQUIRE_SESSION=1`, la lista de jugadores y sus fotos de perfil son públicas (la
pantalla de entrada las enseña antes de que nadie tenga sesión). En una misión con menores o datos reales conviene
poner una de las dos.

## Integración continua

Los flujos de `.github/workflows/`:

| Flujo | Qué hace |
|---|---|
| `smoke.yml` | Instala, compila el frontend, pasa las guardas, `scripts/contract_check.py` y la suite completa (`pytest -m ""`), arranca la app y prueba las páginas y rutas públicas |
| `lint.yml` | `eslint` del frontend |
| `privacy-audit-guard.yml` | `scripts/check_audit_guards.py` (privacidad y ficheros protegidos) |
| `protected-files.yml` | `scripts/check_protected_files.py` |
| `secret-scan.yml` | gitleaks sobre todo el historial |
| `codeql.yml` | Análisis estático |
| `limpiar-releases.yml` | Poda de releases viejas |
