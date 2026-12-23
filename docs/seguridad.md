# Seguridad

Cómo se protege el panel, cómo entra cada jugador y qué comprueba el servidor por su cuenta. Para informar de un fallo,
ver [SECURITY.md](../SECURITY.md).

## Entrada al panel

Implementación: `backend/app/security/admin_auth.py`.

- El panel usa una cookie de sesión HttpOnly (`saga_admin_session`) creada al entrar. La contraseña no viaja en cada
  petición.
- La contraseña en el cuerpo de la petición (campos `password`, `admin_pass`, `key`…) está desactivada. Sólo se
  reactiva con `SAGA_ALLOW_LEGACY_ADMIN_PASSWORD_PAYLOAD=1`, y no debe usarse en un despliegue público.
- La contraseña inicial sale de `ADMIN_PASS`; después se cambia en Ajustes → «Contraseña del panel»
  (`POST /api/admin/change-password`). Una contraseña débil obliga a cambiarla al entrar.

### Bloqueo por intentos

Los intentos fallidos se cuentan de tres formas:

- **Dispositivo desconocido** (sin la cookie `saga_admin_dev`, o con una falsa): 5 fallos por IP en 10 minutos y
  después un bloqueo creciente (10 min, 20, 40… hasta 24 h).
- **Dispositivo reconocido**: el que ya entró bien lleva una cookie firmada `saga_admin_dev` (90 días). Sus fallos se
  cuentan aparte: 10 por 10 minutos, una espera corta creciente desde el cuarto fallo y un bloqueo de 1 hora como
  mucho. Así, alguien detrás de una IP compartida no se queda fuera por los intentos de otro.
- **Techo por IP**: 60 fallos por 10 minutos y por IP, con cookie o sin ella. La cookie nunca se salta este techo.

Cambiar la contraseña comparte los mismos contadores. Una contraseña mala devuelve `401` con `remaining_attempts` y
`retry_in`; un bloqueo, `429`.

### Sesiones

La sesión se renueva con el uso: 1 h de inactividad (`ADMIN_SESSION_TTL_SECONDS`), 6 h con «Mantener la sesión», y
nunca más de 12 h desde la entrada. `POST /api/admin/session/ping` la renueva y devuelve `session_expires_at`.

### Contraseña perdida: `ADMIN_RESET`

1. Arranca el contenedor con `ADMIN_RESET=1` y `ADMIN_PASS=<una contraseña temporal NUEVA>`.
2. Al arrancar se cambia la contraseña, se cierran todas las sesiones del panel y se borran los bloqueos.
3. Entra con la temporal y cámbiala desde el panel.
4. Quita `ADMIN_RESET=1` del entorno y reinicia.

El restablecimiento se aplica una sola vez por valor de `ADMIN_PASS` (se guarda una marca PBKDF2 con sal del último):
si `ADMIN_RESET=1` se queda puesto, un reinicio no pisa la contraseña elegida después. Para otro restablecimiento,
usa otro valor.

## Entrada de los jugadores

- **Sesión de jugador** (`backend/app/security/player_session.py`): un pase firmado con `SECRET_KEY` o, si no la hay,
  con una clave aleatoria guardada en la carpeta de datos. Es independiente de la contraseña del panel: cambiarla no
  deja a los jugadores sin pase.
- **Clave de misión**: una palabra compartida por el grupo (mínimo 10 caracteres). Con ella puesta, sin su cookie toda
  `/api/*` responde 401, `/api/config` deja de dar la lista de jugadores y las teselas del mapa no dicen dónde está la
  ruta. Se guarda con hash y se cambia en Ajustes; `MISSION_PASS` es sólo la semilla inicial.
- **PIN por jugador** (`backend/app/runtime/pines_jugador.py`): con PIN, la sesión sólo se da en
  `POST /api/jugador/entrar` con el PIN correcto (5 intentos cada 10 min por IP y jugador). Se guardan con hash y el
  panel los enseña una sola vez. Se entra una vez con cobertura y después se juega sin red como siempre. Darle un PIN
  nuevo a un jugador (olvido, móvil perdido) cierra sus sesiones y le borra el bloqueo por intentos.

## IP del cliente detrás de un proxy

Implementación: `backend/app/security/client_ip.py`.

Las cabeceras de proxy se ignoran salvo que `TRUST_PROXY_HEADERS=1` y el cliente directo esté en `TRUSTED_PROXY_IPS` o
en `TRUSTED_PROXY_CIDRS`. Entonces se acepta, por este orden, `CF-Connecting-IP`, `X-Forwarded-For` y `X-Real-IP`;
un valor que no sea una IP válida se ignora.

Aparte, con `TRUST_PROXY_HEADERS=0`, se acepta sólo `CF-Connecting-IP` cuando el cliente directo está dentro de
`SAGA_CLOUDFLARED_CIDRS` (por defecto sólo loopback, `127.0.0.0/8,::1/128`): es el caso de un proxy que se conecta a
la app desde la misma máquina. Las redes de Docker (`172.16.0.0/12`) no van por defecto, porque un cliente de la red
local que entre por el puerto publicado aparece con una 172.x y podría mandar su propia cabecera. Vacía, la opción se
apaga.

## Defensas de todas las peticiones

`backend/app/security/peticiones.py`:

- **HTTPS**: con un proxy de confianza se respeta `X-Forwarded-Proto`; `SAGA_FORCE_HTTPS=1` marca siempre las cookies
  `Secure` y manda HSTS.
- **CSRF**: las escrituras (POST/DELETE a `/api/`) desde otro origen se rechazan (`SAGA_ALLOWED_ORIGINS` añade
  orígenes).
- **Tamaño del cuerpo**: 2 MB para el jugador y 64 MB para el panel, también sin `Content-Length`.
- **Ritmo**: escrituras por minuto y por IP, con margen para un grupo detrás de una misma IP.

Además:

- **Imágenes** (`backend/app/security/imagenes.py`): el tipo se decide por el contenido, no por la cabecera. Sólo
  JPEG, PNG y WebP; nada de SVG, GIF ni HTML. Se guardan sin metadatos (EXIF/GPS).
- **Teselas** (`backend/app/runtime/teselas.py`): el proxy sólo sirve la zona de la misión y su caché tiene tope de
  disco, para que nadie pueda llenar el servidor pidiendo teselas de medio planeta.
- `/docs` de FastAPI está apagado salvo `SAGA_ENABLE_API_DOCS=1`.

## Qué comprueba el servidor (y qué no)

Conviene saberlo antes de dar un premio por una partida.

Se comprueba siempre en el servidor:

- la clave de misión, la sesión de cada jugador y, si están puestos, los PIN;
- la sesión del panel en cada ruta de `/api/admin`, con bloqueo por intentos;
- el orden de los nodos, el código de cada nodo, el horario de la misión, el ritmo de peticiones y el tamaño de los
  cuerpos;
- la evidencia de cada minijuego contra la configuración del nodo (lo que no cuadra se anota);
- el tipo real de cada imagen subida.

**No** se exige por defecto:

- **Que el jugador esté físicamente en el nodo.** La proximidad la calcula el servidor con las posiciones que manda el
  móvil y, por defecto, sólo anota «lejos del nodo»: el avance se acepta, para no dejar a nadie atascado con un GPS
  malo. Para que el servidor rechace esos avances hay que encender «Exigir estar cerca» en Ajustes
  (`require_server_proximity`). Ver [juego-y-minijuegos.md](juego-y-minijuegos.md#qué-comprueba-el-servidor).
- La posición la declara el móvil: un GPS simulado en el propio teléfono no se distingue desde el servidor.
- Los minijuegos se juegan en el móvil: el servidor revisa la evidencia, pero no ve la partida.
- El resto del antitrampas (saltos imposibles, tiempos, salidas de la app) anota, no bloquea.
- **La cola sin red es lo que dice el móvil.** Quien fabrique a mano toda su cola (aperturas y horas incluidas) la sube
  y avanza: el servidor sólo puede ponerle suelo al tiempo, cobrar lo que falta de GPS y dejarla marcada como
  sospechosa (`tests/test_auditoria_antitrampas_7_12.py`). Antes de dar un premio, mira en el panel los avances
  sospechosos del ganador.
- **Los códigos de las pegatinas viajan en el paquete como hash con sal** para que no se lean a ojo, no para resistir
  un ataque: con 6 caracteres al azar se pueden sacar por fuerza bruta en un ordenador. Quien quiera más margen puede
  generar códigos de hasta 16 caracteres al azar (`generarPayloadQr(azar, largo)`): siguen siendo un QR de 25x25 y todo
  lo que los comprueba los acepta (`tests/test_codigos_largos_pegatinas_07_12.py`).
