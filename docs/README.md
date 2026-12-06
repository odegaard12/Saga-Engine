# Documentación de SAGA Engine

Todo lo de esta carpeta describe cómo funciona el código hoy. Lo que cambió en cada versión, y por qué, está en
[CHANGELOG.md](../CHANGELOG.md).

| Documento | Qué cubre |
|---|---|
| [arquitectura.md](arquitectura.md) | Piezas del servidor y del cliente, rutas de la API, mapa, avatares e integraciones. |
| [juego-y-minijuegos.md](juego-y-minijuegos.md) | Nodos, familias y juegos, niveles, mochila, tiempos, antitrampas, equipos y tienda. |
| [como-anadir-un-minijuego.md](como-anadir-un-minijuego.md) | Los pasos para añadir un juego nuevo al registro común. |
| [modo-sin-conexion.md](modo-sin-conexion.md) | Pantalla de carga, service worker, cola de eventos y sincronización. |
| [PLAN-DE-CAIDAS.md](PLAN-DE-CAIDAS.md) | Para el organizador: qué hacer si el servidor cae en plena ruta (jugadores, equipos, panel, clasificación). |
| [panel-de-administracion.md](panel-de-administracion.md) | Qué hay en el panel (`/admin-react`) y para qué sirve cada sección. |
| [almacenamiento.md](almacenamiento.md) | SQLite, el modo JSON heredado, la carpeta de datos y las copias de seguridad. |
| [despliegue.md](despliegue.md) | Imagen Docker, variables de entorno, proxy inverso, HTTPS e integración continua. |
| [seguridad.md](seguridad.md) | Entrada al panel, clave de misión, PIN, sesiones, IP del cliente y qué comprueba el servidor. |
| [privacidad.md](privacidad.md) | Datos personales de una partida (caducidad y purga) y la guarda del repositorio público. |
| [banco-de-simulacion.md](banco-de-simulacion.md) | Jugar la ruta sin caminarla: banco del panel, consola del navegador, carga y Playwright. |

Otros documentos del repositorio:

- [README.md](../README.md): qué es, cómo arrancarlo y cómo probarlo.
- [CONTRIBUTING.md](../CONTRIBUTING.md): tests, commits y versiones.
- [SECURITY.md](../SECURITY.md): cómo informar de un fallo de seguridad.
- [frontend/README.md](../frontend/README.md): las tres aplicaciones del frontend.
- [sim/playwright-bench/README.md](../sim/playwright-bench/README.md): el banco con navegadores de verdad.

Las imágenes de `capturas/` son las del README.
