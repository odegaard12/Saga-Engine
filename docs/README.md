# Documentación de SAGA Engine

Todo lo de esta carpeta describe cómo funciona el código hoy. Lo que cambió en cada versión, y por qué, está en
[CHANGELOG.md](../CHANGELOG.md). Para una visión general del proyecto, el [README](../README.md).

## Para jugadores y organizadores

| Documento | Qué cubre |
|---|---|
| [juego-y-minijuegos.md](juego-y-minijuegos.md) | Nodos, familias y juegos, niveles, mochila, tiempos, antitrampas, equipos y tienda. |
| [modo-sin-conexion.md](modo-sin-conexion.md) | Pantalla de carga, service worker, cola de eventos y sincronización. |
| [PLAN-DE-CAIDAS.md](PLAN-DE-CAIDAS.md) | Qué hacer si el servidor deja de contestar en plena ruta: antes de salir, en ruta y clasificación. |
| [panel-de-administracion.md](panel-de-administracion.md) | Qué hay en el panel (`/admin-react`) y para qué sirve cada sección. |
| [pegatinas-qr.md](pegatinas-qr.md) | Tamaño, impresión, plastificado y colocación de las pegatinas QR de los nodos. |

## Desarrollo

| Documento | Qué cubre |
|---|---|
| [arquitectura.md](arquitectura.md) | Piezas del servidor y del cliente, rutas de la API, mapa, avatares e integraciones. |
| [lenguaje-de-diseno.md](lenguaje-de-diseno.md) | Tokens, piezas y reglas visuales comunes al jugador y al panel. |
| [como-anadir-un-minijuego.md](como-anadir-un-minijuego.md) | Los pasos para añadir un juego nuevo al registro común. |
| [banco-de-simulacion.md](banco-de-simulacion.md) | Jugar la ruta sin caminarla: banco del panel, consola del navegador, carga y Playwright. |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | Tests, commits y versiones. |
| [../frontend/README.md](../frontend/README.md) | Las tres aplicaciones del frontend. |
| [../sim/playwright-bench/README.md](../sim/playwright-bench/README.md) | El banco con navegadores de verdad. |

## Operaciones

| Documento | Qué cubre |
|---|---|
| [despliegue.md](despliegue.md) | Imagen Docker, variables de entorno, proxy inverso, HTTPS e integración continua. |
| [almacenamiento.md](almacenamiento.md) | SQLite, el modo JSON heredado, la carpeta de datos y las copias de seguridad. |
| [seguridad.md](seguridad.md) | Entrada al panel, clave de misión, PIN, sesiones, IP del cliente y qué comprueba el servidor. |
| [privacidad.md](privacidad.md) | Datos personales de una partida (caducidad y purga) y la guarda del repositorio público. |
| [../SECURITY.md](../SECURITY.md) | Cómo informar de un fallo de seguridad. |

## Historia

- [CHANGELOG.md](../CHANGELOG.md): cada versión y su porqué, con un resumen por series al principio.

Las imágenes de `capturas/` son las del README.
