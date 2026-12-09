# Pegatinas QR: tamaño, impresión y colocación

Guía corta para quien imprime y pega los códigos de la ruta. El código de cada pegatina (`SAGA` + 6 caracteres) y su
formato no cambian: aquí sólo se cuenta cómo hacer que se lea siempre.

## Lo que ya hace la tarjeta (`frontend/src/shared/qrCard.tsx`)

- Negro puro sobre blanco puro. Nunca invertido ni de color: el verde de marca ya no se usa en el código.
- Corrección de errores nivel H (aguanta ~30 % de daño: mojado, rayado, polen).
- Zona de silencio de 4 módulos de blanco alrededor. Forma parte del código: no se recorta.
- Versión 2 como mínimo (25×25 módulos): trae patrón de alineación y se lee con la pegatina inclinada.
- Nada encima del código. El nombre del nodo y el código de respaldo van debajo, escritos.

## Tamaño según la distancia de lectura

Medido con el banco de cámara simulada (`node tests/js/banco_lectura_qr.mjs`: móvil de 65° de campo, vídeo de
1280×720, lector de iPhone/jsQR; en Chrome de Android manda además el lector nativo). «Normal de campo» = luz algo
justa, ruido, desenfoque suave, mano temblando y la pegatina inclinada 15°. «Difícil» = además sombra a medias, 35°
de inclinación y movimiento. Porcentaje de pegatinas leídas en menos de dos segundos de cámara (8 pruebas por celda):

| Lado impreso (con margen) | Módulo | Limpio, de frente | Normal de campo | Difícil (35 cm) |
|---|---|---|---|---|
| 45 mm | 1,4 mm | 100 % hasta 80 cm | 100 % a 30-40 cm, 63 % a 50 cm, 0 % a 70 cm | 0 % |
| 60 mm (por defecto) | 1,8 mm | 100 % hasta más de 1 m | 100 % a 30-50 cm, 50 % a 70 cm | 63 % |
| 75 mm | 2,3 mm | 100 % hasta más de 1 m | 100 % a 30-50 cm, 88 % a 70 cm | 88 % |

El lector necesita unos 3 píxeles por módulo en la foto: a 45 mm eso es unos 40 cm. Lo que más pesa es el tamaño,
no el algoritmo.

Recomendación para la ruta de febrero (campo, lluvia, guantes, móviles de gama baja): imprimir a **60 mm**, y a 75 mm
los nodos donde el jugador no pueda acercarse (verja, pared alta, sitio con barro) o donde haya poca luz. La hoja de impresión del panel tiene los tres
tamaños (45, 60 y 75 mm). Por debajo de 40 mm no se recomienda.

## Imprimir al tamaño real

1. Abrir «Imprimir pegatinas» desde el panel y elegir el tamaño (sale en 60 mm).
2. En el diálogo de impresión: escala **100 %** («Tamaño real»), nunca «Ajustar a la página». Papel A4.
3. Comprobar con una regla la línea de 10 cm que sale en la parte de arriba de la hoja. Si no mide 10 cm exactos, la
   impresora ha escalado: repetir con otro navegador o ajustando la escala.
4. Láser o chorro de tinta en negro; mejor papel mate. En blanco y negro puro está bien. Impresión «borrador» o con
   poca tinta no: el negro tiene que ser negro.
5. Cortar por la línea de puntos o por fuera: nunca por dentro del margen blanco del código.

## Plastificar y pegar

- Laminado **mate** (o cinta transparente mate). El brillo hace reflejos que tapan módulos con el sol bajo.
- Que el plástico esté pegado al papel, sin burbujas ni arrugas: una burbuja es un reflejo.
- Pegar sobre superficie lisa, plana y rígida (chapa, madera, panel). Una curva fuerte deforma el código.
- Altura de 1,0 a 1,4 m, de frente al camino, sin contraluz: que el sol no dé de cara a la cámara ni haya una
  sombra de rama cruzando el código.
- Ni pegado en el borde de la pieza ni sobre un fondo de colores o dibujos: dejar libre unos 2 cm alrededor además del
  margen blanco.
- Un código por sitio, sin otro QR cerca (cartel, pegatina de otra cosa) en el mismo encuadre.
- Revisar la víspera: limpiar con un paño y comprobar con un móvil de gama baja y con guantes.

## Si no se lee

- La app avisa de «más luz», «sin mover» o «acércate» según lo que ve. El botón de linterna y el de zoom
  (donde el móvil los tiene) están en la propia pantalla de lectura.
- El código escrito debajo de la pegatina (`SAGA…`) se teclea en la casilla de respaldo de la misma pantalla. Vale en
  mayúsculas o minúsculas, con espacios o guiones (también los guiones largos que mete el teclado del iPhone).
