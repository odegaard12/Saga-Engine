# Panel de administración

El panel está en `/admin-react` (`/admin` sirve la misma página). Es una aplicación React
(`frontend/src/admin/`) que habla con las rutas `/api/admin/*`; todas exigen la sesión del panel (ver
[seguridad.md](seguridad.md#entrada-al-panel)). Funciona en el ordenador y en el móvil; en el móvil hay además un
**panel de campo** con el mapa, los jugadores y los avisos en directo.

El menú se agrupa así:

| Grupo | Secciones |
|---|---|
| Partida en directo | Panel de campo, Jugadores y equipos, Actividad, Registro de partida, Tiempos, Exportar partida |
| Ruta y nodos | Añadir nodo, Plantillas de misión, ver rastros, trazado por caminos o libre |
| Juegos y objetos | Juegos, Objetos (y recetas) |
| Personajes y tienda | Ropa, accesorios y estrellas: dar, quitar y reglas |
| Historia y textos | Identidad y prólogo |
| Ajustes | Ajustes de la misión, Avisos al organizador, Pocos datos, Simular (pruebas), Copia de respaldo, Importar misión |

## Construir la misión

- **Mapa de la ruta**: los nodos se crean y se mueven sobre el mapa; el trazado entre ellos puede ir por la red de
  caminos o en línea libre.
- **Editor de nodo**: coordenadas y radio, textos, juego y su configuración, requisitos (objetos que pide) y premios.
  El editor guiado enseña primero qué hace el jugador y deja los campos técnicos para el final. Cada juego tiene su
  editor (propio o genérico, según el registro) y avisa si una configuración es injugable.
- **Plantillas de misión**: empezar una ruta entera desde un modelo.
- **Tarjetas QR**: las pegatinas de los nodos QR y de los objetos se generan e imprimen desde el editor.
- **Aviso de nodos cercanos**: el editor avisa si dos nodos quedan tan cerca que sus radios se pisan.
- **Conflictos**: si otra pestaña u otro administrador guardó la misión mientras tanto, el servidor contesta 409 y el
  panel lo dice en vez de pisar el trabajo del otro.
- **Deshacer** los últimos cambios del editor.

## Jugadores y equipos

Altas, nombres, fotos de perfil, equipos y la ficha de cada jugador (progreso, mochila, personaje). Desde aquí se
generan los **PIN** de jugador (se enseñan una sola vez) y se puede dar o quitar objetos y vestuario.

## Ajustes de la misión

Secciones: identidad, prólogo, fecha de inicio (`mission_launch_at`), exigir estar cerca
(`require_server_proximity`), centro del mapa, mapa 3D, red de caminos, precalentar mapa, contraseña (clave de
misión), pantalla de acceso y fotos de las pruebas.

- **Preparar mapa 3D de la zona** baja el relieve y los edificios de la caja de la misión a la carpeta de datos.
- **Preparar red de caminos** construye el grafo de caminos que usa la guía del jugador.
- **Precalentar mapa** llena la caché de teselas del servidor con lo que va a pedir cada móvil, para que la primera
  pantalla de carga no espere al proveedor de teselas.
- **Fotos de las pruebas**: ver y borrar cada foto, y su plazo de caducidad.
- **Pocos datos** (sólo en ese móvil): el panel deja de pedir satélite y fotos.

## Seguimiento de la partida

- **Panel de campo** y **Actividad**: quién está dónde, lo último que ha pasado y los avisos.
- **Tiempos**: clasificación y tiempo por nodo (declarado, observado y aplicado).
- **Antitrampas**: las sospechas por jugador, con su gravedad; se marcan como revisadas.

### Registro de partida e incidencias

El **registro de partida** es la línea de tiempo de cada jugador (latidos, nodos, minijuegos, QR, mochila,
sincronización, sospechas). Sólo se escribe con la misión programada y activa.

La **caja negra** del móvil (cada paso, salidas de la app, cortes de red y de GPS, cierres inesperados, errores) se
convierte en **incidencias** por jugador, con una sugerencia de **tiempo a devolver** cuando el fallo fue de la app o
del servidor. El organizador lo aplica con un botón.

### Exportar partida

Un ZIP para revisar después la clasificación, las trampas o los fallos: resumen, clasificación en CSV, tiempos por
nodo, el registro de partida completo, la cola de eventos, las sospechas, el vestuario, las fotos y un `INFORME.md`
con un primer análisis (`backend/app/runtime/exportar_partida.py`).

## Avisos al organizador

Notificaciones por ntfy al móvil del organizador: quién acaba, quién llega primero, sospechas, jugadores sin señal y
errores del servidor. Hacen falta las dos llaves: el servidor ntfy en el entorno (`SAGA_NTFY_URL`,
`SAGA_NTFY_TOPIC` y, si hace falta, `SAGA_NTFY_TOKEN`) y el interruptor de cada tipo en el panel, apagado por
defecto. Los avisos se agrupan y cada cosa avisa una sola vez.

## Importar una misión

En Ajustes, junto a la copia de respaldo. Sustituye los nodos, los juegos, el trazado y la historia por los de un
archivo JSON: `{"format": "saga-mision", "config": {…}, "stages": […]}`.

- De `config` sólo entran `site_name`, `ui_lang`, `prologue_title`, `prologue_subtitle`, `prologue_body`,
  `map_center` y `map_zoom`. Jugadores, equipos y claves no se tocan.
- Al elegir el archivo se ensaya en el servidor y se ven los nodos que entran y los errores, sin guardar nada.
- Al confirmar baja una copia de respaldo, guarda y compara lo guardado con el archivo. Después lista lo que falta antes
  de jugarla: reiniciar a los jugadores, la portada, la fecha, los caminos y el mapa de la zona nueva.
- La propia copia de respaldo se puede importar: vuelven los nodos y la historia; las partidas, no.
- Un móvil con la app abierta baja la misión nueva si empieza de cero (o si lo reinicias). El mapa de la zona, al abrirla
  con cobertura.
- Los archivos de misión llevan las soluciones: no van al repositorio (`scripts/check_repo_privacy.py` lo impide).

## Copia de respaldo y datos personales

- **Copia de respaldo**: baja a un fichero los nodos, juegos, historia, jugadores y trazado (y el GPX aparte).
- **Datos personales**: el panel cuenta lo que hay guardado de personas y lo borra sólo tras escribir `BORRAR`.
  Ver [privacidad.md](privacidad.md).

## Simular (pruebas)

El banco de pruebas lanza jugadores simulados por la misión real. Ver
[banco-de-simulacion.md](banco-de-simulacion.md#desde-el-panel).
