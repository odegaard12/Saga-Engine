# Lenguaje de diseño de SAGA

Un solo lenguaje para el jugador y para el panel de administración. Este documento recoge lo que existe en el código
(nombres reales de variables y componentes) y las reglas para añadir pantallas sin inventar otro dialecto.

## Principios

1. **Pizarra oscura, curva y colorida.** Superficies azul noche con esquinas suaves; el color lo ponen el acento del
   tema y los estados (hecho, aviso, error), no el fondo.
2. **La estructura manda sobre la piel.** Una pantalla nueva reutiliza las piezas de abajo; si necesita una estructura
   distinta, primero se enseña una maqueta estática y se aprueba.
3. **Aviso breve, discreto y sin repetirse.** Una frase, sin emoji, sin ventana grande para celebrar.
4. **Texto antes que adorno.** Nada de iconos sueltos sin palabra al lado en las acciones importantes.
5. **Legible al sol.** Contraste alto y sin gris sobre gris; lo que se toca, con el dedo, no con la vista.

## Tokens

Todos viven en `frontend/src/mobile-themes.css`. Cada tema (Pizarra = `ria`, Día, Solpor) da sus valores; el código lee
siempre la variable, nunca el número ni el color.

**Color de superficie y texto** (`--s-*`, un juego por tema): `--s-fondo`, `--s-superficie`, `--s-superficie-2`,
`--s-superficie-3`, `--s-campo`, `--s-borde`, `--s-texto`, `--s-texto-2`, `--s-texto-3`, `--s-acento`,
`--s-acento-texto`, `--s-acento-suave`, `--s-ok`, `--s-aviso`, `--s-error`, `--s-info`.

**Alias de siempre** (`--theme-*`): `--theme-primary` y `--theme-on-primary` (acción y texto sobre ella),
`--theme-card`, `--theme-card-inset`, `--theme-card-shadow`, `--theme-hairline`, `--theme-border-w`, `--theme-text`,
`--theme-ok`, `--theme-info`. Y la pizarra de los paneles flotantes: `--saga-pizarra-noche`, `--saga-pizarra-borde`,
`--saga-pizarra-raya`, `--saga-pizarra-tarjeta`.

**Radios.** Los que cambian con el tema (úsalos para tarjetas, hojas y píldoras):
`--theme-radius-card`, `--theme-radius-panel`, `--theme-radius-pill`, y sus gemelos `--saga-radio-tarjeta`,
`--saga-radio-hoja`, `--saga-radio-pildora`. Los fijos para piezas pequeñas: `--saga-radio-chico` (10 px: cruces de
cierre, campos pequeños) y `--saga-radio-control` (12 px: botones y filas). Una hoja inferior redondea 20 px arriba y 0
abajo (`SwipeableSheet`). En código nuevo no se escribe `999px`: una píldora es `--theme-radius-pill` (el test congela
las que quedan). Un círculo de verdad (`50%`) sí se escribe. Los radios y sombras sueltos que aún hay en pantallas
antiguas se van pasando a esta escala al tocarlas; no se sustituyen a ciegas porque los tokens cambian con el tema.

**Sombras:** `--saga-sombra-1` (reposo), `--saga-sombra-2` (tarjeta elevada), `--saga-sombra-3` (hoja);
`--theme-card-shadow` para la tarjeta del tema.

**Letra** (`--saga-texto-*`): xs 11, sm 12,5, md 14, lg 18, xl 24 px. Títulos de hoja en peso 900; texto corrido en 600.

**Tamaño de toque:** `--saga-toque` = 44 px (lado mínimo de lo que se toca; en el panel, `--r7-toque`). La clase
`.saga-tap` lo aplica. Botón primario: 46 px (`data-grande`: 52).

**Movimiento:** `--saga-dur-rapida` 180 ms, `--saga-dur-media` 240 ms, `--saga-dur-larga` 320 ms;
`--saga-curva-entra` `cubic-bezier(.32,.72,0,1)` y `--saga-curva-sale` `cubic-bezier(.32,0,.67,0)`. Para pulsar un botón,
`--saga-dur` y `--saga-curva` (escala 0,98 con la propiedad `scale`).

El panel de administración añade su familia `--r5-*` / `--r7-*` (fondo, bordes, `--r7-radio` 14, `--r7-radio-chico` 10,
`--r7-toque` 44) derivada de los mismos `--s-*`.

## Piezas

**Botones.** Jerarquía: uno primario por pantalla (`.saga-btn-primary`: fondo `--theme-primary`, texto
`--theme-on-primary`), secundarios con borde (`.saga-btn-secondary`) y el peligro (borrar, salir) solo en rojo
`--s-error` y con confirmación. Nunca texto blanco ni `--theme-card` sobre `--theme-primary`: el contraste lo vigila un test.

**Hoja** (`SwipeableSheet`, clase `saga-hoja`): fondo `--theme-card`, sombra `--theme-card-shadow`, título a la
izquierda y la cruz de cierre a la derecha. La cruz es siempre la misma pieza: `botonCerrarHoja`
(`player/ui/estilos.ts`), cuadrado de 44 px, esquina `--saga-radio-chico`, azul noche. Sale y entra con el contrato de
`player/ui/movimiento.ts`.

**Aviso breve.** Un toast es una frase corta en el carril de avisos sobre el mapa (`CarrilDeAvisos`, máximo 3 a la vez,
entra y sale con `.saga-aviso`). Sin emoji, sin repetir el mismo aviso, sin bloquear el mapa. Lo importante que exige
decisión va en una hoja, no en un toast.

**Estado vacío** (`.saga-vacio`, `.saga-vacio-titulo`, `.saga-vacio-texto`): un icono de línea de 40 px, un título y
una frase. Sin ilustración y sin recuadro de rayas.

**Tarjeta** (`.saga-card`): fondo `--theme-card`, borde `--theme-hairline`, radio `--theme-radius-card`. Un solo borde
neutro: nada de borde de color a un lado ni barra de acento.

**Listas y tablas:** columnas alineadas, filas de al menos 44 px de alto si se tocan, separador de una raya
(`--saga-pizarra-raya`). El panel usa tablas con cabecera; el jugador, filas.

**Lista de acciones y ajustes** (`player/components/FilaDeLista.tsx`, clases `.saga-fila` y `.saga-ajuste`): sin cajas. Una
acción es una fila de 52 px con su nombre, la explicación debajo y la flecha a la derecha; un ajuste con pocas opciones las
enseña en una línea, la puesta con el subrayado de las pestañas.

**Entrada** (portada, PIN, carga, permisos y espera): la foto de la misión de fondo con un velo, el nombre de la misión
arriba (`MarcaDeBienvenida`) siempre en el mismo sitio, y debajo filas o un solo botón. Los permisos se piden aquí, una vez,
y solo los que faltan: nunca en una tarjeta sobre el mapa.

**Pestañas** (`filaDePestanas`, `pestana` y `pestanaActiva` en `player/ui/estilos.ts`): texto con subrayado de acento en la
activa; sin píldoras de colores. Un enlace dentro de una pantalla va subrayado (`ESTILO_DE_ENLACE`), no como botón.

**Formularios del panel:** etiqueta encima, campo de 44 px, ayuda en `--s-texto-3`, barra de guardar fija abajo con el
primario a la derecha.

**Errores:** frase en cristiano que dice qué pasó y qué hacer, en `--s-error`, junto al campo o en el aviso; nunca el
mensaje técnico.

## Iconografía

Iconos de línea (trazo 1,8 px, sin relleno, `currentColor`): `player/components/PlayerIcons.tsx` (`IconoCamara`,
`IconoMochila`, `IconoTrofeo`, `IconoReloj`, `IconoAdvertencia`, `IconoLinterna`...) y `admin/components/IconosAdmin.tsx`.
Un icono nuevo se dibuja ahí, en la misma cuadrícula de 24. **Nunca un emoji como adorno**: lo dibuja cada sistema a su
manera y no combina. Quedan permitidos los glifos de texto que son marca funcional (`✓` hecho, `×` cerrar, `★` estrellas,
`⚑` meta, `…` pendiente), los gestos de la tienda (son el contenido: la persona elige un gesto) y los emoji que el
organizador elige para un objeto. El test `tests/test_lenguaje_de_diseno.py` congela la cuenta por fichero: puede bajar,
no subir.

## Movimiento y ahorro

Entrar y salir de una hoja o aviso: `--saga-dur-larga` / `--saga-dur-media` con `--saga-curva-entra` y `--saga-curva-sale`.
Con `prefers-reduced-motion` todas las duraciones valen `--saga-dur-reducida` (120 ms) y no hay latido. Con la pantalla
oculta (`html[data-saga-oculta]`) las animaciones infinitas se pausan; con el modo ahorro (`html.saga-ahorro`) se quitan
los destellos. Nada se mueve para adornar: solo para decir qué ha cambiado.

## Contraste y toque

- Texto sobre el acento: `--theme-on-primary` (mínimo 4,5:1 en cada tema; lo vigila el test de contraste).
- Texto secundario: `--s-texto-2`; terciario `--s-texto-3` solo para ayudas, nunca para una acción.
- Lo que se toca mide al menos 44 x 44 px (`--saga-toque`); si el dibujo es menor, el área de toque se amplía con
  `.saga-toque`.
- Sin información solo por color: el estado lleva también texto o forma.

## Prohibido

- Emoji decorativo (en botones, títulos, avisos, listas, menús).
- Tarjetas con borde de color a un lado, barras de acento, chips numerados, insignias con degradado.
- Rayos, destellos, degradados y sombras de color sin función; modales enormes para celebrar.
- Colores escritos a mano (`tests/test_sin_colores_a_mano_nuevos.py`): se usa un token o se marca `no-tema` si el color va
  horneado en una imagen.
- Radios, sombras y duraciones inventados en un componente: se usa la escala de arriba.
- Dos botones de cierre distintos: se importa `botonCerrarHoja`.
- Estructuras nuevas sin maqueta aprobada.
