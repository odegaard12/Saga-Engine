# Privacidad

Dos cosas distintas: los datos personales que guarda una partida y lo que nunca debe llegar al repositorio público.

## Datos personales de una partida

Lo que SAGA guarda de personas: nombres, fotos de perfil, fotos de campo, posiciones GPS (latido y rastros), el
registro de partida y los errores del móvil.

- **Fotos de perfil y lista de jugadores**: sin clave de misión ni `SAGA_AVATARS_REQUIRE_SESSION=1` son públicas,
  porque la pantalla de entrada las enseña antes de que nadie tenga sesión. Con menores o datos reales, pon una de las
  dos (ver [seguridad.md](seguridad.md#entrada-de-los-jugadores)).
- **Fotos de campo**: se guardan sin metadatos (EXIF/GPS) y caducan a los 30 días (el plazo se cambia en Ajustes →
  Fotos de las pruebas). Cada jugador puede borrar las suyas y el organizador cada una desde el panel.
- **Rastros GPS**: los eventos de posición y las coordenadas de otros eventos pueden caducar con el mismo plazo que las
  fotos (`backend/app/runtime/caducidad_de_rastros.py`). Está **apagado por defecto**, porque alcanza datos ya
  guardados: se enciende con `SAGA_CADUCAR_RASTROS=1` o desde el panel, que antes enseña cuánto se borraría y pide
  escribir `BORRAR`. No toca la misión, los tiempos ni el progreso.
- **Errores del móvil** (`backend/app/runtime/registro_analisis.py`): tipo, mensaje recortado, ruta sin parámetros,
  versión y un resumen del dispositivo («iOS 17 · Safari»). Nunca el agente de usuario entero ni la IP.
- **Auditoría del panel**: qué acción, sobre qué y con qué sesión (una huella corta de la cookie, que no permite
  reconstruirla).

### Purga

El panel cuenta lo que hay guardado de personas y, sólo tras escribir `BORRAR`, lo borra de verdad
(`backend/app/runtime/purga_datos.py`): fotos y miniaturas, retratos de las fichas, rastros GPS, el registro de
partida, las posiciones de los eventos y las coordenadas de las sospechas del antitrampas. Al final compacta las bases
SQLite para que los bytes borrados no queden dentro del fichero. No toca la misión, la configuración ni los tiempos.

## Guarda del repositorio

El repositorio es público y el motor no lleva datos de ninguna partida real. No se sube:

- datos personales, nombres de jugadores ni capturas donde salgan;
- coordenadas reales de una ruta, ficheros `.gpx`, `stages.json` ni fotos de campo;
- claves, `.env`, bases de datos locales, copias, registros ni el guion de una misión;
- los activos de los personajes 3D (licencia de terceros).

`python scripts/check_repo_privacy.py` revisa los ficheros rastreados y bloquea lo más habitual: ficheros de entorno,
bases SQLite, registros y copias, claves privadas y certificados, formatos de token conocidos y ficheros de estado
(`gamestate.json`, `positions.json`, `events.json`, `admin_auth.json`). Corre solo antes
de cada push (`git config core.hooksPath .githooks`, una vez por clon) y en la integración continua, en cada subida a
`main` y en cada PR (`scripts/check_audit_guards.py`, que además pasa la guarda de ficheros protegidos).

**Fechas, rutas, textos y códigos de una misión van sólo en el panel, nunca en el repositorio.** Por eso marca también la
fecha de una partida («la ruta de» y un mes), las coordenadas y teselas de la zona donde se juega (los ejemplos usan
longitudes -3.x) y cualquier foto que nadie haya mirado (`FOTOS_MIRADAS`). La foto de la entrada de una misión va en
`data/login-fondo.jpg` del servidor.

También marca la infraestructura de un despliegue concreto, que no pinta nada en un repositorio público: direcciones de máquinas acabadas en 101-108 o 200-206 (enteras o en la forma corta de una nota), la IP flotante y su demonio de conmutación, el nombre del ordenador de alguien, rutas personales de Windows (`C:` + `Users`) y el topónimo del despliegue (permitido sólo en `LICENSE`). El propio guardián guarda esas palabras en rot13 para no llevarlas escritas en claro.

### Lista privada de palabras

Los nombres de jugadores, lugares y códigos de nodo de una misión real se comprueban contra una lista que nunca se
sube. La guarda la lee de dos sitios y las junta:

- `.saga-privacidad-local.txt` en la raíz del repositorio (ignorado por git), una palabra por línea;
- la variable `SAGA_PRIVACIDAD_PALABRAS`, separadas por saltos de línea o comas. En GitHub Actions sale del secreto
  del repositorio con el mismo nombre; sin el secreto, el resto de comprobaciones se hace igual.

Las palabras encontradas nunca se imprimen, sólo el fichero y la línea. Si algo es un falso positivo, mejor una
excepción estrecha en el código y explicada en el PR que saltarse el aviso.

`.env.example` es la única excepción por nombre de fichero: su contenido se revisa igual.

### Ficheros protegidos

`scripts/check_protected_files.py --base origin/main` impide cambiar `data/stages.json` (contenido de una misión) en
un PR que no sea de contenido. Para uno que sí lo sea: `SAGA_ALLOW_PROTECTED_STAGES_CHANGE=1`.
