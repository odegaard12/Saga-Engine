# Changelog

Lo que cambia en cada versión y por qué. Las entradas nuevas van arriba.

La versión que corre en producción está en `VERSION` y la sirve `/api/version`.

---

## Resumen por serie

Vista rápida; el detalle de cada versión sigue más abajo, sin tocar.

- **3.x** (hasta 3.16): base limpia del motor, anterior a la reconstrucción de 4.0. No tiene secciones propias en este archivo.
- **4.1–4.8**: tampoco tienen sección propia; el detalle conservado de la serie 4 es la 4.0.0 («en curso») y las 4.9.x.
- **4.0 y 4.9**: reconstrucción tras la primera ruta de campo real, con la mala cobertura como enemigo. El móvil y el servidor se reconcilian sobre en qué nodo va cada jugador y la cola de sincronización aguanta reinicios. La 4.9.x (de 4.9.2 a 4.9.30) rehace el tema entero como diseño (no como capa de pintura), saca las fotos del JSON del paquete (~40 KB), añade guardias en el editor de nodos y rediseña la hoja de Mochila y Herramientas.
- **5.0–5.49**: mapa 3D con relieve (motor WebGL junto al antiguo, con interruptor), antitrampas (5.7), nodos y mapa 3D arreglados una y otra vez (5.10–5.13), preparación del mapa 3D con la ruta real y revisiones con el iPhone de prueba (5.47). Las versiones sin sección propia están en el historial de git.
- **5.50–5.99**: auditoría externa del 15/10/2026 por fases (clave de acceso temporal, privacidad, 5.60–5.63), pulido de diseño y animaciones (5.66), revisión del motor entero y del juego sin cobertura (5.82), tienda de ropa y estrellas (5.83–5.85), progreso por nodo que sobrevive a editar la misión (5.90), personajes con peso y HUD de pizarra (5.91), clasificación nueva (5.94), menos datos con poca cobertura (5.97), antitrampas sin pantalla siempre encendida (5.98) y pizarra en toda la app (5.99).
- **6.0–6.11**: juegos nuevos de lógica y niveles 1-5 (6.0), balanza e interrogatorio (6.1), transiciones y batería (6.2), mapa mudo sin red (6.4), jugadores en el mapa: retratos, racimos y 3D de cerca (6.5–6.9), auditoría del 11/11 y offline (6.9), tiempos y clasificación más justos (6.10) y un solo lenguaje de diseño en menús, tienda y minijuegos con Pulso fusionado en Simón (6.11).

---

## 6.21.0

**Avance**
- Un nodo aceptado pasa al siguiente en el momento, sin esperar a que vuelva la partida entera. Con poca cobertura seguía diciendo «Abrir nodo» y, si se cerraba la app entonces, había que repetirlo.

**Mapa**
- Al superar un nodo la cámara enseña el siguiente con su camino y vuelve sola contigo, al zoom que tenías. Antes se quedaba lejos.
- Al ampliar, girar y pasar a 3D el suelo ya no se vuelve a pintar entero en cada fotograma. Al acercarse en 3D se repinta siete veces menos: va más fluido y gasta menos batería.
- El aviso «Te sales del camino» sale por encima de la barra de abajo, mida lo que mida.
- El cartel de un nodo deja ver mejor a quien queda detrás.

**Juegos**
- Contar señales, Laberinto, Mosaico y las portadas de equipo caben enteros en un iPhone con las barras de Safari.
- Contar señales lleva «Responder» dentro del teclado.

**Textos**
- Lejos del nodo, la ayuda dice «Sigue la línea del mapa hasta el nodo N».

## 6.20.0

**Juegos**
- Siete portadas enseñan el gesto del juego con su objeto en movimiento: la bandeja que se inclina, las baquetas que tocan, los símbolos que abren el cofre, el cubilete que se levanta, los brazos, las mitades que encajan y las llaves. Con «reducir movimiento» se ven quietas.
- Las reglas van en tres pasos cortos y con letra de 16 px, en lugar de párrafos.
- En los juegos de equipo el objeto va junto al título: se ve al doble y el botón de empezar queda a la vista con las barras de Safari.
- Chispas: la buena lleva un rayo y la falsa es una mina con pinchos, así que se distinguen sin depender del color. La portada enseña cuál se toca y cada toque dice lo que suma o lo que quita.

**Camino**
- Si ibas por el camino y te desvías más de 50 metros sin acercarte al nodo, el móvil vibra y lo dice a los 25 segundos. Antes no decía nada hasta los 500 metros. No salta con saltos del GPS, ni buscando la pegatina, ni a quien va por otro lado desde el principio.

**Pruebas**
- El ensayo general reconoce el «+1 nodo» que se pierde si el servidor principal cae antes de la copia.

## 6.19.0

**Personajes en el mapa**
- Nadie se mueve al ampliar, alejar, girar o cambiar entre 2D y 3D. Cada uno tiene un sitio fijo en el suelo y crece con el mapa. Antes la gente se corría hasta 74 metros con el zoom.
- El número de un grupo visto de lejos está siempre sobre una persona o un nodo de verdad, y al acercarse no se recoloca.
- Andando juntos ya no hay tirones. El reparto se decidía de cero diez veces por segundo y, si dos se cruzaban un metro, cambiaba de sitio medio grupo. Ahora cada uno guarda su hueco y, si dos quedan al revés, se rodean andando. Quien está parado no se mueve: lo rodea quien pasa.
- Quien va por el camino se dibuja sobre él y sigue las curvas aunque su GPS falle unos metros. Solo es el dibujo: abrir nodos y las distancias siguen con el GPS.
- De los compañeros llega un punto cada medio minuto y se les veía muy por detrás. Ahora van bastante más cerca de donde están.
- Dos que se paran juntos hablan por turnos, el otro asiente y los de al lado vuelven la cabeza. Los cuerpos lejanos también respiran; antes eran estatuas.
- En 3D, la cabeza de quien está delante ya no tapa el borde de abajo de la foto.

**Camino**
- La línea azul sale de tus pies. Salía del vértice más cercano del trazado y hacía un gancho, y con un trazado poco detallado decía que ibas lejos del camino yendo por él.

**Carga**
- La previsión del tiempo se ve siempre. Los permisos ocupaban su sitio y la tapaban. Si el servicio del tiempo falla, vale la de las últimas tres horas.

**Juegos**
- Dinamo nueva: se agita el móvil para darle a la manivela de un farol, que se va encendiendo. Una sola orden en pantalla.

**Cobertura**
- Al volver la red, lo pendiente sale en unos segundos. Si el segundo plano del navegador se quedaba colgado en una petición, retenía la cola hasta 40 segundos.
- Lo pendiente va por delante de las descargas del mapa.
- Si el servidor vuelve a una copia anterior, el móvil repone más nodos ganados (30) y lo intenta más veces.

## 6.18.0

**Juegos de grupo**
- Las estrellas ya no se pierden por jugar bien y rápido. El servidor daba por trampa ganar un tramo de la Cadena en menos de 8 segundos, y se puede en 7,4; en el Semáforo, marcar los gestos sin esperar; y en Código partido, teclear lo que ya te habían dictado.
- Cerradura de tres llaves: tu número ya está puesto al ir a abrir el cofre. Solo se teclean los que te dicen los demás, con su nombre debajo. Desde el teclado se puede volver atrás.
- Si se rehacen los equipos después de ganar la llave, el cofre usa el número del equipo nuevo. Con el viejo no abría nunca.
- En un iPhone con las barras de Safari, «Comprobar» y «Seguir la ruta» quedaban por debajo del borde en la Cerradura, Código partido y la Cadena.
- Rumbo compartido sale del catálogo del panel: pide buen GPS en todos los móviles a la vez. Un nodo que ya lo tenga se sigue jugando.

**Mapa mudo**
- Ya no enseña metros. La distancia iba al centro de la zona, que está movido a propósito, y mandaba a un sitio equivocado. Ahora solo dice si te falta llegar a la zona o si ya puedes buscar dentro.
- Al llegar a un punto de control desaparece el «0 m».

**Personajes**
- Cuando dos se paran juntos, uno le cuenta algo al otro moviendo las manos, con un movimiento grabado de una persona real. Antes solo se encogían de hombros o pensaban.
- La sombra bajo los pies es más marcada y apoya a la gente en el suelo igual que a los nodos.

## 6.17.0

**Juegos de grupo**
- Antes de empezar preguntan «¿Estáis todos?». Se toca a quien falta y sale una palabra que tiene que ser la misma en todos los móviles: si no coincide, alguien marcó a gente distinta. Funciona sin cobertura.
- Si alguien se va a mitad, se le marca y se sigue con los demás. Antes el resto perdía las estrellas, y la Cadena de códigos se partía.
- «Terminar aquí» cierra la partida con lo jugado. Nadie se queda atascado esperando a otro móvil.
- Contrabando ya no da estrellas a quien eligió seguir sin jugar.
- Las pantallas dicen una cosa cada vez: a quién le toca, qué tiene que hacer y el botón.
- El panel avisa antes de salir si hay juegos de grupo y alguien está sin equipo, o solo en el suyo.

**Juegos individuales**
- Todos empiezan igual: el nombre, una explicación corta y «Empezar». Sin píldoras, cajas dentro de cajas ni la misma frase dos veces.
- El Circuito espera a que pulses «Empezar». Arrancaba solo, y quien estaba leyendo perdía el primer destello.
- El Laberinto tiene el tablero más grande, también con la cruceta.
- Chispas enseña la chispa buena y la falsa antes de jugar, y ya no nace una encima de otra: tocar una buena tapada por una falsa contaba como fallo.
- Mastermind baja solo hasta el último intento. Desde el quinto quedaba escondido.
- Con las barras de Safari puestas, los botones de la Balanza, el Interrogatorio y el Eco rítmico quedaban debajo del borde. Ahora se ven siempre, también con 27 bolas.

**Mapa y personajes**
- Cuando un compañero completa un nodo, su personaje lo celebra en tu mapa. Si tienes algo delante, lo hace al cerrarlo.
- Al llegar a un nodo sale de él una onda de su color, una vez.
- Las miniaturas de la tienda no paran la pantalla al hacerse.

## 6.16.0

**Pantalla de carga**
- Enseña una cosa cada vez, siempre en el mismo sitio: los permisos, el tiempo o el botón de entrar. La barra queda debajo y no se mueve. Antes se juntaban avisos, filas, enlaces y notas, y cada momento parecía otra pantalla.
- Los permisos se piden con una frase y un botón. La lista con cada uno sigue en «Prepararse», y si se negó alguno se dice cuál y cómo arreglarlo.
- Poner la foto, cambiar de jugador y el panel del organizador están al tocar tu nombre. Los créditos del mapa, plegados abajo.
- El tiempo va en una curva con las seis horas, la lluvia debajo y el viento al lado.
- La barra y la cifra suben con la misma curva y a la vez. La cifra se quedaba atrás y luego varios segundos clavada en 99.
- Con mala cobertura los minutos que quedan no bailan (7, 21, 30, 16…): a partir de ocho van de cinco en cinco.

**Carga y descarga**
- Abrir con todo guardado tarda unos 3 segundos menos: la configuración se pide una sola vez, lo guardado se lee a la vez y el mapa se comprueba por muestra al entrar y entero ya jugando.
- El relieve pesa menos de la mitad (38 MB a 17 por móvil) y se ve igual.
- Los personajes se leen del móvil de tres en tres, una sola vez, y están puestos cuando se abre el mapa.
- Una versión nueva de la app baja sus ficheros de cuatro en cuatro.
- El panel dice cuánto tardó en abrirse en cada móvil.

## 6.15.2

**Mapa**
- Nadie sale despedido cuando la gente anda junto a un nodo. En 10 cm andados el reparto podía cambiar varios cuerpos de ancho y todos se iban de golpe, tú también estando parado. Ahora tú no te mueves por mucho que pasen a tu lado, y los demás llegan a su sitio andando, rodeando el nodo y sin atravesarse. Al ampliar hay la mitad de saltos.
- El palo de la foto ya no sale de tu cuerpo. La foto se hace donde estás tú, así que quedaba clavada en tus pies; ahora, si hay alguien parado en su punto, se planta en el hueco libre de al lado y ahí se queda. Sin nadie encima, en su punto exacto.
- Un compañero quieto no anda aunque su GPS falle 20 o 30 metros. Su móvil sabe que no se mueve y ahora lo dice; antes a los demás sólo les llegaba la posición bailando. En las simulaciones pasa de andar un tercio del tiempo a nada.

**Carga**
- Con poca cobertura y varios minutos de descarga por delante, siempre se puede entrar. El botón sólo salía si la descarga iba muy lenta, y a 0,3 MB/s no contaba como lenta.
- Las medidas de cada cuerpo se toman durante la pantalla de carga y no con el mapa ya delante, y la de la fase del paso mueve sólo una pierna en vez del esqueleto entero.

## 6.15.1

**Herramientas**
- Vuelven los botones sueltos, con su icono y su sitio, en cuatro bloques: mapa sin cobertura, acciones de campo, ajustes y sesión. En una lista de filas quedaba todo junto y costaba encontrar las cosas.

**Mapa: las personas**
- Quieto en casa, tu muñeco ya no echa a andar solo. El GPS deriva bajo techo y lo movía hasta tres cuartas partes del tiempo; ahora también cuenta si el móvil se está moviendo. En las simulaciones queda por debajo del 6 %. Lo mismo con los compañeros, que necesitan ir a ritmo de paseo para echar a andar.
- El paso va al ritmo del suelo: andando a tirones, los pies iban por su lado.
- Al hablar, primero se miran, giran sólo lo que falta y hablan ya de cara. Se quedan así hasta que echan a andar. Antes daban una vuelta, hablaban girando y daban otra para volver. Fuera el gesto que estiraba el brazo y se lo metía a quien estaba al lado.
- Más sitio entre personas que están juntas: se tapan menos al girar la cámara.
- El número de gente de un nodo va siempre debajo de él, también con los nodos agrupados.
- Los personajes se empiezan a montar con el primer fotograma del mapa. Esperaban a que estuviera pintado entero, hasta ocho segundos con mala cobertura.

**Mapa: las fotos**
- Sin base: sólo el poste y el marco. La sombra de quien pasa por detrás es más suave y la foto se ve limpia.

## 6.15.0

**Mapa: el paso de 2D a 3D**
- Al ampliar, los personajes se piden antes de llegar al 3D, de tres en tres, y salen con su cuerpo. Antes se leían de uno en uno al final: hasta quince segundos con el «+N» en pantalla y luego todos de golpe. En las pruebas, llegar al 3D sin nada cargado baja de unos 12 segundos a 7, y con todo listo, a menos de uno.
- Las piezas se suben a la tarjeta gráfica repartidas en varios fotogramas, sin el parón al aparecer.
- El repaso de todos los zooms del principio se hace una sola vez por ruta, no en cada apertura.

**Mapa: las fotos**
- En 3D, la foto es una pieza con su poste y su base, como los nodos. Está fija en su coordenada, no gira con la cámara y aparece creciendo.
- Los personajes que quedan detrás de una foto se ven difuminados, igual que detrás de un nodo.
- La miniatura plana ya no se queda un momento encima del 3D.
- Si la foto queda detrás del nodo en juego, tocar el nodo abre el nodo.

**Tienda**
- Diseño más limpio: secciones en pestañas de texto y piezas sin caja, con un aro en la que llevas puesta. En el tema Día el título no se leía y la cara elegida no se distinguía.
- Se abre en 3 segundos en vez de 4 y cambiar de personaje cuesta unas décimas en vez de dos o tres segundos.

**Entrada, espera y descarga**
- La descarga sigue sola al volver la cobertura, también si se entró sin terminarla o se cerró la app a medias.
- Los permisos se piden en la pantalla de carga, una vez. La ventana flotante que los repetía ya no existe.
- La pantalla de espera, los botones y las pestañas siguen un mismo diseño. El PIN ocupa toda la pantalla.
- El móvil ya no se queda con una misión anterior si el servidor tiene otra más nueva.

**Juegos y objetos**
- El mensaje que acompaña a un objeto se lee al recibirlo y se guarda en la mochila, también sin cobertura y cuando se pasa el nodo con el código de respaldo.
- El texto de llegada de cada nodo se ve en todos los juegos.
- Corregidos varios juegos de equipo cuando alguien entra tarde o pierde la conexión, y los textos en gallego que faltaban.

**Personajes**
- Dos compañeros que se paran juntos se giran el uno hacia el otro y conversan. A solas, miran el nodo o la foto que tienen delante.

**Panel**
- «Importar misión», en Ajustes: lee un archivo, ensaya antes de guardar, enseña qué entra y qué falla y baja una copia de respaldo.
- Guardar Ajustes solo cambia lo que se ha tocado: dos personas pueden editar a la vez sin pisarse.
- Reiniciar a todos limpia también cofres y grupos.

## 6.14.0

**Panel nuevo**
- Todos los apartados comparten un diseño, en el ordenador y en el móvil: una fila por cosa, el dato a la derecha y el detalle al abrirla. Fuera las tarjetas dentro de tarjetas, las explicaciones siempre a la vista y la veintena de tamaños de letra. Ajustes ocupa la cuarta parte que antes; Objetos de la ruta, la décima.
- El editor de nodo y los editores de cada juego siguen el mismo diseño.
- Un nodo nuevo pregunta «¿Qué va aquí?» en el propio mapa y se crea al tocar una de las cuatro opciones.

**En ruta y con poca cobertura**
- El panel se abre sin conexión con lo último que se vio y avisa de cuánto hace. En las pruebas, en una décima de segundo. La copia se borra al cerrar la sesión.
- Lo que se hace sin red (sumar tiempo, pasar de nodo, dar un objeto) espera y se envía solo al volver. Si mientras tanto el jugador ya avanzó, esa acción no se aplica.
- La ficha del jugador reúne lo que hace falta para desatascarlo: las cuatro acciones rápidas, el objeto que le falta con su botón «Dar», el código de respaldo del nodo en grande para dictárselo, su cobertura y los fallos que registró su móvil, con el botón para devolverle ese tiempo.

**Juegos**
- Dinamo deja cambiar las fases y los segundos de cada una. Los tres números que enseñaba antes no los leía el juego. Lo mismo en Mapa mudo.
- Mastermind y Balanza dejan cambiar los intentos y las rondas, y todos los ajustes tienen nombre y explicación.
- El dibujo fijo del circuito se hace sobre la misma cuadrícula que se juega en los niveles altos (7×7).
- Un número se puede borrar y volver a escribir sin que salte al mínimo.
- El código de respaldo de un coleccionable del mapa es propio de cada nodo.

**Mapa**
- Arreglado un fallo del mapa en iPhone al mover la cámara mientras se dibujaba.

## 6.13.1

**Personajes**
- Quien pone las manos a la espalda se coge la muñeca. Antes las dos manos iban abiertas y cruzadas, con todos los dedos a la vista.
- El recogido de Carme es castaño: de espaldas en el mapa, el rubio se confundía con la piel y parecía una cara sin rasgos. El rubio sigue en la tienda.

**Mapa**
- Muchos menos parones al entrar en 3D: ya no se espera a la tarjeta gráfica para leer retratos, círculos de grupo y texturas del pelo (hasta medio segundo cada vez), ni para revisar cada sombreador.
- La primera carga de los nodos no vuelve a compilar lo mismo por cada imagen, y el volcado de los personajes al mapa cuesta la mitad en cada fotograma.

**Panel**
- En el ordenador, elegir el tipo de un nodo nuevo cabe en su columna: la cuarta opción y el botón de cerrar quedaban debajo del mapa. El aviso de abajo tampoco se corta.
- Los halos y degradados que seguían en azul pasan al verde de SAGA.
- El selector de tipo y las tarjetas QR llevan los iconos del panel en vez de emojis.

## 6.13.0

**Personajes nuevos**
- Los diez personajes son otros, mucho más realistas: caras, piel, manos y ropa con textura de verdad. Parten de Microsoft Rocketbox (licencia MIT). Pesan casi lo mismo que los anteriores y tienen cuatro veces menos triángulos, así que al móvil le cuestan menos.
- Saludar, aplaudir, pensar, festejar, andar y correr son ahora movimiento grabado a personas. Antes el brazo se calculaba desde el codo y salía deforme; ahora se mueve desde el hombro, y los gestos que siguen calculados también suben la clavícula.
- En la tienda y en la ficha tienen cara: parpadean, mueven los ojos a saltitos, cambian de humor y mueven la boca al llamar o al festejar. Con la gaita, soplan.
- Al andar y al correr el pie no patina: la zancada de cada uno está medida.

**Tienda**
- Color «Original» en ropa y pelo: la prenda tal y como es, sin teñir. Es el de serie; quien ya había elegido un color lo conserva.
- Boina, sombrero, casco, monteira y cinta se ajustan a cada cabeza. El pelo voluminoso se aplasta debajo en vez de agrandar el sombrero o atravesarlo, en la tienda y en el mapa.
- Retratos nuevos de los diez.
- Los estampados (franja, número, cremallera, cuadros) ya no dejan manchas en los hombros ni una raya en la espalda.

**Panel**
- El editor de nodos y la ventana de nodo nuevo llevan los iconos del panel en vez de emojis, y los azules sueltos que quedaban pasan al verde de SAGA.
- Con un nodo abierto, el menú ya responde: antes el apartado se abría detrás del editor.
- La tabla de tiempos cabe entera, también en el ordenador, y el detalle de cada jugador se lee en filas.
- Los caminos de ayuda del mapa se pintan más finos: ya no tapan la ruta ni los nodos.

## 6.12.93

**Mapa**
- El paso de 2D a 3D y el acercamiento van mucho más fluidos. El fundido de los nodos obligaba a rehacer todos sus iconos en cada fotograma, y la posición de los símbolos se calculaba hasta tres veces por fotograma; ahora, una.
- Al pasar a 3D, el retrato y el cuerpo se mueven juntos hasta que el retrato desaparece. Antes el retrato se quedaba quieto y el cuerpo crecía a un lado.

**Juegos**
- Los cinco juegos de grupo, Trampa de palabras, el Laberinto, la Cerradura, el punto de control y el mapa mudo tienen su objeto en 3D. En el punto de control, el visto aparece al llegar.
- En los juegos de grupo, «Empezar» queda siempre a la vista aunque las reglas no quepan, y los botones pequeños pasan a 44 px.

**Se lee mejor**
- Ninguna letra por debajo de 12 px en las pantallas del jugador.

## 6.12.92

**Juegos**
- Mastermind, Balanza, Interrogatorio y Eco rítmico reciben al jugador con su objeto en 3D: cofre, balanza de latón, tablón con lupa y tambor. En Mastermind el cofre se abre al ganar.
- Se juega con las piezas de esos objetos: fichas con volumen en Mastermind, balanza de latón, golpeadores sobre el parche del tambor en Eco y contador de ruedas en Cuenta las señales. Son imágenes ligeras (unos 190 KB entre todas) que se descargan con el resto para jugar sin cobertura.
- Se leen mejor al sol: ninguna letra por debajo de 12 px, más contraste en avisos y rótulos en los tres temas, y botones de ayuda y cerrar de 44 px.

**Panel**
- Buscador en la barra de nodos, en Juegos y en Objetos; no hace falta poner tildes. Los nodos por revisar se filtran con un toque.
- Iconos propios en la lista de la ruta y en Juegos, y letra mínima de 12 px en todo el panel.

**Seguridad**
- Una prueba nueva recorre todas las rutas del servidor sin sesión y comprueba que ninguna entrega datos.

## 6.12.91

**Batería**
- En el iPhone el ahorro automático se activa solo al poner el Modo de bajo consumo, y se quita al quitarlo. Safari no deja leer la batería; hasta ahora sólo saltaba si el mapa iba muy lento.
- El ahorro se nota con el mapa ya abierto: menos densidad (en un móvil de densidad 3, 2,25 veces menos píxeles), sin sombreado de laderas y personajes más ligeros. Antes hacía falta cerrar y abrir la app.

**Panel**
- Menú del ordenador nuevo: arriba, cómo está la partida y cuántos tienen señal; cada apartado con su dato (listos, jugadores, avisos sin revisar, nodos con historia); al pie, copia, novedades y salir. Cabe entero en un portátil.
- El panel lleva los verdes del icono de SAGA, en el ordenador y en el móvil.
- En el móvil, la ficha de un nodo con objetos ya no sale cortada en la tira de abajo.

## 6.12.90

**Fotos en el mapa**
- Las fotos hechas cerca unas de otras comparten un solo poste, con la última de portada y cuántas hay; igual en 2D que en 3D. Antes, en 3D salía un poste por foto y en 2D unas iban apiladas y otras sueltas y más pequeñas.
- El poste queda donde se hizo la primera y no se mueve al llegar otra. Al tocarlo se abren todas.
- En 2D los jugadores dejan sitio donde de verdad está el montón de un nodo.

**Panel en el ordenador**
- Abrir un apartado o editar un nodo estrecha el mapa en vez de taparlo, y la ruta se sigue viendo entera. Al cerrar, el mapa vuelve a como estaba.
- La ruta es una lista a la derecha; los datos de distancia, tiempo y desnivel van en la barra de arriba. Mismo fondo liso en todo, sin degradados, y barras de desplazamiento iguales.
- El mapa va más suelto: los caminos de OpenStreetMap se pintan en un solo lienzo (antes, dos o más elementos por camino) y las teselas se piden al soltar.
- El icono del panel es el de la app.

## 6.12.89

**Panel de administración**
- Arreglo importante: Ajustes no recibía la hora de salida puesta y salía «sin fecha»; al guardar cualquier otro ajuste, la borraba. Ahora llega y se conserva.
- Menú más ordenado: cabe entero en un portátil, una sola sección encendida y «‹ Más» para volver en el móvil.
- Registro, Avisos, Tiempos, Familias y Jugadores sin títulos repetidos ni explicaciones largas; los filtros del registro se aplican al momento.

**Fotos en el mapa**
- Cada foto queda donde se hizo. Con varias del mismo sitio, se separan sólo lo justo para no taparse: antes la cuarta salía a 66 m.
- El poste mide lo que la gente que tiene al lado: en un corro salía casi tres cuerpos por encima y se metía bajo la brújula.
- En 2D, el montón de fotos de un nodo va a su lado y ya no tapa el número.

**Juegos**
- En pantallas bajas (Safari con sus barras) «Empezar» y «Responder» se ven sin deslizar en Dinamo, Mosaico, Faros y Cuenta las señales: encoge la imagen, no los botones.
- Visor de fotos: «Eliminar foto» ya no se sale del marco.
- Cerradura de tres llaves: los nombres ya no se salen de su ficha.

## 6.12.88

**Gestos**
- Se hacen siempre, lleve lo que lleve: con las dos manos ocupadas el personaje gesticula con lo que tiene (alza el bordón y la cesta) y el gaitero suelta una mano. Antes, otear, mirar la hora y pensar no hacían nada.
- Mucho más visibles: saluda con el brazo en alto, aplaude de verdad, levanta el pulgar, señala con el brazo estirado y se encoge de hombros con todo el cuerpo.
- Tres nuevos: «¡Arriba!», «¡Venid!» y «Reverencia».
- Manos y ropa: las manos descansan en el muslo en vez de clavarse en el pantalón, y la cintura del pantalón ya no asoma a manchas por debajo de la camiseta.

- El menú de gestos lleva iconos de línea en vez de emoji.

**Descarga del mapa**
- Con varios móviles bajando a la vez un mapa sin preparar, el servidor podía dejar de traer teselas hasta reiniciarlo y la barra se quedaba clavada a medias. Arreglado.
- Quien no tiene foto ya no pide la configuración decenas de veces mientras carga: la pregunta una.

**Juego limpio**
- Estar quieto resolviendo un nodo ya no parece un GPS falso, y una mala posición de antena no cuenta como «lejos» si se entró con el rescate.
- El lector de la pegatina solo se cierra con una posición buena y lejos: bajo los árboles se cerraba solo.
- Los coleccionables no suman tiempo.
- Cerrar la app y atrasar la hora ya no recorta el tiempo del nodo, y queda en el Registro. El reloj de la pegatina tampoco salta con la hora automática.
- También quedan en el Registro los nodos hechos antes de la salida y las pegatinas leídas sin ninguna posición (nota, sin castigo).

**Mapa**
- Si el móvil corta el 3D por falta de memoria, vuelve solo; y la calidad ya no sube y baja sin motivo.
- Menos trabajo al mover el mapa, y una foto que no llegó por la cobertura se vuelve a pedir.

**Servidor**
- Se apaga en unos 3 segundos al actualizar, hace una sola miniatura por foto y nunca espera al servicio del tiempo.
- El contenedor lleva tope de memoria y de procesos.

**Panel**
- «Verificar ganador» tiene su icono.

## 6.12.87

**Mapa**
- La foto en 3D ya no desaparece al girar o ampliar, y va elevada: ni debajo de nadie ni en medio de la gente.
- De lejos, el «+N» de tu retrato solo cuenta a quien está de verdad contigo (menos de 150 m); los demás salen aparte, en su sitio.
- La gente reunida en un nodo se cuenta debajo de él, a distancia fija: no tapa el número ni salta al ampliar.
- Los nodos agrupados se dibujan en uno de ellos, dentro del trazado y sin pisarse, y dicen cuáles son («4–10»).
- Al acercarse, el número da paso directamente a los cuerpos en 3D, sin medio segundo de retratos planos.
- El mapa de cerca y el de lejos ya no se ven de dos tonos con un corte recto.

**Personajes**
- La capa de junco y las correas de mochilas y escudo siguen al cuerpo: el hombro ya no las atraviesa ni quedan cortadas o en el aire.
- Sombrero de peregrino de copa baja y ala ancha; la cinta de deporte rodea también el pelo.
- El estampado «Monte» ya no hace zigzag en los hombros, y las caras tienen un gesto más amable.

## 6.12.86

**Al ganar un juego**

- La hoja se queda en el nodo que acabas de superar hasta que la cierras. En Chispas, Laberinto, Matriz y Mosaico saltaba sola al siguiente, sin «Continuar», y le ponía en marcha el reloj antes de haber ido.
- Si un nodo vuelve atrás, porque el servidor no lo acepta o porque el organizador reinicia, se puede volver a superar sin recargar la app.
- El reloj de la hoja ya no suma dos veces el nodo superado, y su ayuda no ofrece la historia del siguiente.
- El botón Atrás de Android cierra el escáner sin cerrar la hoja, y no la cierra a mitad de un envío.
- Un código de respaldo con una errata no se borra: se corrige.

**Nodos y fotos con mala cobertura**

- Con el móvil lleno, los nodos hechos suben igual. Antes no llegaban a enviarse, y como las fotos esperan detrás, el móvil tampoco se vaciaba.
- Si entra el servidor de respaldo y le falta algún nodo que tu móvil ya vio aceptado, se repone al abrir la app, también los que subió sola con la app cerrada. Antes había que repetirlos.
- Cuando el servidor no acepta un nodo, el jugador vuelve a él sea cual sea el motivo. Con un código o un objeto que no valían, seguía hasta la meta sin que nada contase.
- Una foto borrada mientras subía ya no reaparece, ni en el móvil ni en el mapa de los demás.
- Las fotos que esperan para subir no se quedan enteras en memoria ni se leen cada 30 segundos. Y si una lectura falla, no desaparecen del mapa.
- Si el servidor pierde el fichero de una foto, la original que aún guarda el móvil la recupera.

**Descargas**

- Con un trozo del mapa que falla se reintenta ese trozo, no el mapa entero.
- La red de caminos solo se baja otra vez si ha cambiado, y la de antes sirve hasta tener la nueva entera.
- «Volver a bajar el mapa» sin cobertura ya no deja encerrado en la pantalla de carga. Bloquear el móvil a mitad tampoco la corta.
- Las fotos originales del grupo no van por delante del mapa.

## 6.12.85

**Abrir la app con mala cobertura**

- Tras una actualización, abrir con poca cobertura ya no puede dejar el móvil con la página nueva y el resto a medio bajar: sigue la versión de antes, entera, hasta que la nueva esté completa. Antes, la siguiente vez sin red podía no arrancar.
- Con la ruta empezada, abrir desde el icono tampoco recarga para poner una versión nueva. Hasta ahora solo se respetaba entrando por la dirección del jugador.
- «Limpiar caché», en la pantalla de error, baja la app otra vez sin borrar lo guardado: si no hay internet o se corta, lo que había sigue sirviendo.
- Si falta una parte y no hay señal, se dice en el momento, en vez de dejar un hueco vacío.

**Antes de la ruta**

- En iPhone, la pantalla de espera y la invitación piden prepararse desde el icono de la pantalla de inicio: lo descargado en Safari se borra a los 7 días sin abrirla.
- La pantalla no se apaga mientras se descarga. En iPhone, al apagarse, la descarga se quedaba parada.
- Si el organizador cambia la hora de salida, quien espera la ve al momento, y si la retrasa, la pantalla de espera vuelve.
- La hora de salida es la misma en todos los móviles, aunque uno esté cogiendo una antena de otro país con otra hora.
- «Dar la salida» sin cobertura cuenta desde que se pulsa, no desde que por fin llega. Antes, lo jugado hasta entonces quedaba como anterior a la salida.
- Lo que el móvil apunta de dónde está antes de la salida, en casa y sin red, ya no se guarda en la partida.
- El aviso de que el acceso caduca a los 30 días sale aunque falte algo por descargar.
- Durante la espera, el mapa de debajo no trabaja: menos batería.
- Cerrar «Prepararse» y volver a abrirlo enseguida ya no lo deja parado en cero.

**El panel**

- Al cambiar la contraseña, dice qué le falta a la que has escrito y ya no rechaza algunas que eran buenas.

## 6.12.84

**Los personajes**

- Cada uno tiene su porte: brazos en jarras, manos en los bolsillos, a la espalda, una mano en la cadera. Antes los diez esperaban plantados igual. Se ve en la tienda, en la ficha y en el mapa.
- La ropa que llevan cuenta: con mochila se cogen los tirantes, bajo la capa dejan caer los brazos y la cantimplora no se atraviesa con la mano.
- De cerca, en la tienda y en la ficha, la tela tiene grano y pliegues, la piel poro y calor, y el pelo brillo por mechones, con la sombra de la luz sobre el cuerpo. Sin descargar nada más y sin gasto en el mapa.
- Tres gestos nuevos al tocarte: otear con la mano de visera, mirar la hora y pensar. No se descarga nada, las manos y la cabeza se calculan. En el mapa, al pararse después de andar, cada uno hace alguno por su cuenta; con el mapa en reposo, ninguno, para no gastar batería.
- Pesan un tercio menos (de 7,1 a 4,7 MB los diez) y se ven igual: menos triángulos donde no se notaba. En el mapa se dibujan con el mismo detalle que antes.

**Descargas**

- Al cambiar los personajes, los modelos viejos se borran del móvil. Antes se quedaban ahí para siempre (7 MB cada vez).

---

## 6.12.83

**Panel**

- La contraseña del panel se cambia cuando quieras en Ajustes → «Contraseña del panel». Antes solo salía si el servidor la exigía.
- El panel es más exigente con la contraseña.

**Motor**

- La foto de la entrada la pone cada misión (`data/login-fondo.jpg`); el motor trae un paisaje dibujado.
- El control de privacidad corre en cada subida y busca también fechas de partidas, coordenadas de la zona y fotos sin mirar.
- Imagen base de Python al día, con sus parches de seguridad.

---

## 6.12.82

**Alejar y acercar el mapa**

- Al alejar, el corro se recoge con el dedo: los personajes encogen y se acercan poco a poco hasta el tamaño del icono, y ahí pasan a «+7». Antes seguían casi igual de grandes, resbalando por el mapa, y desaparecían de golpe. Al acercar, salen del icono.
- La gente de un nodo es un solo grupo, puesto en su nodo: «4» y «2» desde lejos, sin el «6» grande en medio de los dos. El icono es más pequeño y no tapa los números.
- El cruce entre personajes e iconos se dibuja seguido: iba a cuatro dibujos por segundo y se veía en dos saltos, con un instante sin nadie.
- El «+7» de tu retrato es un tercio más grande.
- Al alejar deprisa ya no quedan cuadros oscuros: debajo hay siempre una foto lejana que se va afinando. Al inclinar muy cerca, la foto de detalle se funde en vez de cambiar de golpe.

**Las fotos del mapa**

- La foto se queda clavada en su sitio y tú en el tuyo: ya no giráis el uno alrededor del otro al girar el mapa.
- Si hay gente donde se hizo la foto, sube por un poste por encima de las cabezas: ni debajo de los pies ni tapada. En la vista plana se apoya en tu retrato.
- Al alejar desaparece con los personajes, sin quedarse en un puntito.

**El tiempo en la pantalla de carga**

- La lluvia de cada hora la deciden trece modelos por mayoría en el sitio de la ruta (siete globales, cinco regionales y, en Galicia, el WRF de MeteoGalicia), con la misma regla que la web de la estación. Antes bastaba una décima de uno solo.
- La lluvia sale en su hora (iba corrida una) y ya no aparecen horas que han pasado.

**El mapa, cada uno por su lado**

- Junto a un nodo, quien está pegado a ti sigue a tu lado y quien está más lejos se acerca a su sitio real del mapa.
- Con varios nodos juntos y mucha gente, nadie queda encima de nadie.

**Personajes en el mapa**

- La ropa, la piel y el pelo se ven con su textura: antes salían en dos tonos planos con un corte duro, sobre todo de cerca.
- Todos tienen sombra bajo los pies: ya no parecen pegados encima del mapa.
- Vistos desde arriba, ya no salen cortados por la cabeza.
- Tu halo es un borde fino con luz suave hacia dentro, en vez de un aro plano.

**Descarga del mapa: la mitad de datos**

- El mapa completo de una ruta baja de unos 320 MB a unos 165, con el mismo detalle: la foto aérea va en AVIF y el relieve sin los milímetros.
- Menos espera en el punto de encuentro, menos sitio ocupado en el móvil y menos riesgo de que el sistema lo borre.
- Un móvil que no sepa leer AVIF recibe la foto en JPEG, como siempre. Quien ya tiene el mapa no lo vuelve a bajar.

**Pantalla de carga**

- «Misión offline» dice la verdad: comprobando, bajando, lista o a medias. Antes salía en verde desde el principio.
- Al reabrir con parte del mapa ya bajado, la barra sigue donde iba en vez de volver a empezar.
- El aviso de los datos guardados se quita solo.
- De noche, el tiempo por horas enseña la luna y no el sol.

**Posiciones**

- Un móvil al que se le corrige la hora hacia atrás ya no deja de enviar su posición.

---

## 6.12.81

**El mapa, cada uno en su sitio**

- Girar o inclinar la vista ya no mueve a nadie: el sitio de cada jugador depende solo de dónde está y del zoom.
- Los demás jugadores pasan a 3D a la misma altura que tú, y salen más juntos y más cerca de su sitio real.
- El aro del suelo ya no se pinta encima de las fotos.
- Al alejar el mapa, los nodos están todos sueltos o todos en grupo, y los que están pegados se abren sin saltos.

**Pantalla de carga**

- Vuelve el tiempo por horas, debajo de la lluvia y el viento.
- Con todos los permisos dados, el hueco de abajo dice que ya está y cuándo se entra. Todo cabe también en pantallas bajas.

---

## 6.12.80

**Estadísticas de visitas**

- La web admite Cloudflare Web Analytics (solo cuenta visitas, sin guardar IPs): la política de seguridad deja cargar su script y enviar sus datos, y nada más.

---

## 6.12.79

**Abrir el grupo al ampliar, sin tirones**

- **De lejos a cerca en 3D:** el «+N» se abre directamente en los personajes, sin un paso intermedio de retratos, aunque el móvil vaya justo.
- **Menos parones al ampliar:** las fotos de perfil de quien va en el grupo y sus personajes se preparan antes, con el mapa quieto.
- **Reparto comprobado con el mapa real:** en 3D nadie queda sobre la peana de un nodo ni pisa a otro, de z16,5 a z20, con 10 y 15 jugadores.

---

## 6.12.78

**Paso de 2D a 3D sin saltos**

- **Sin grupo de por medio:** al pulsar 3D de cerca ya no se juntan todos en «+N» ni desaparece la foto un par de segundos: cada retrato se queda en su sitio y se funde con su personaje.
- **La foto no parpadea:** la miniatura sigue hasta que entra la foto 3D, a la vez que tu personaje.
- **Más rápido:** los personajes cercanos se preparan mientras miras en 2D (o de lejos), así que el cambio a 3D ya no deja el mapa parado ~1 s.
- **En 2D la foto tampoco queda debajo de nadie:** los retratos (y el tuyo) se colocan fuera de la miniatura.

---

## 6.12.77

**El grupo contigo, en tu retrato; la foto, libre**

- **«+N» en tu retrato:** el grupo que está contigo ya no es un icono aparte que roza tu imagen: va como una chapita «+N» en el borde de tu retrato (o junto a tu personaje). Al tocarla se abre la lista.
- **Número legible de lejos:** el icono de un grupo que no está contigo es mayor al desampliar mucho y se aparta más de ti.
- **La foto no queda debajo de nadie:** nadie se coloca delante de la foto (hacia la cámara) ni justo detrás: los personajes se ponen a sus lados y la foto se toca bien con cualquier giro.

---

## 6.12.76

**La gente junta ya no se recoloca al desampliar**

- **Tope y grupo:** con cuerpos, si para no pisarse alguien tendría que dibujarse más lejos de su sitio que de cerca (más un cuerpo), el corro pasa al icono con su número, junto a ti. Al ampliar se abre en cuerpos.
- **Icono del grupo:** ya no cae debajo de una foto ni sale a decenas de metros de ti.

---

## 6.12.75

**Tu personaje ya no se pone encima de la foto**

- **Fotos en 3D:** si estás donde se hizo una foto, tu personaje se dibuja a su lado (por donde venías), no encima. La foto no se mueve.
- **Corros:** la 6.12.74 apretaba a los personajes entre sí a media y corta distancia del nodo. Vuelven a su separación de siempre; al desampliar, el corro se abre a la vez que crecen.

---

## 6.12.74

**El nodo y los personajes guardan la proporción con el zoom**

- **Tamaño:** al desampliar, los personajes menguaban mucho más deprisa que los nodos (a media distancia eran un tercio del nodo). Ahora crecen y menguan exactamente como el nodo, a cualquier zoom.

---

## 6.12.73

**La foto ya no tapa a nadie**

- **Fotos en 3D:** la tarjeta de una foto se inclinaba con la vista y cortaba los pies de quien estaba justo detrás (tú, si la foto era de tu sitio). Ahora cualquier personaje queda siempre por encima de ella.

---

## 6.12.72

**Ampliar sobre un nodo ya no congela el mapa**

- **Cuerpos 3D:** se compilaban dos veces: antes de enseñarse y otra vez al pintarse, con el mapa parado. Ahora la primera compilación sirve (la primera ampliación con 13 personas pasa de 2,3 s parada a 1 s en el banco).

---

## 6.12.71

**Sin servidor, la app lo dice claro**

- **Aviso:** con datos pero sin respuesta del servidor ya no pone «Sin cobertura», sino «El servidor no responde: entras con lo guardado».
- **Versión:** sin servidor, la etiqueta muestra la versión que lleva la app en vez de «dev».

---

## 6.12.70

**El fantasma sigue al cuerpo al cambiar de detalle**

- **Fantasma:** cuando un cuerpo pasa a su malla ligera (de lejos o con mucha gente), su sombra detrás del nodo pasa con él; antes podía quedarse con la otra malla.

---

## 6.12.69

**Nadie pisa la peana, tampoco tú**

- **Peana:** la zona que nadie pisa es ahora lo que se ve de la peana en el suelo; antes, quien quedaba detrás del nodo (también tú) apoyaba un pie en el aro.

---

## 6.12.68

**Quien está detrás de un nodo se ve como sombra, nunca cortado**

- **Fantasma:** la parte de un jugador que tapa el cubo o el poste del nodo se ve como una sombra oscura translúcida; ya no parece cortado ni con partes borradas.
- **Peana:** el aro del suelo ya no tapa a quien está junto a él (antes le cortaba piernas y cintura).
- **Ajuste fino:** la zona que tapa coincide con el nodo que se ve (antes quedaba unos metros más arriba).

---

## 6.12.67

**Jugadores junto a los nodos: bien colocados por capas**

- **Capas:** el nodo (cubo, poste, peana) tapa ahora exactamente a quien está detrás y no corta a nadie por donde no hay nodo; antes la silueta de profundidad salía comprimida y desplazada y se comía piernas y torsos.
- **Giro y zoom:** los personajes ya no aparecen «por encima» del nodo ni con partes borradas al girar o alejar el mapa.

---

## 6.12.66

**Reparto junto a los nodos: orden real y sin solapes**

- **Orden:** cuando la peana de un nodo empuja a los jugadores, ya no se invierte el norte-sur ni el este-oeste entre ellos (antes ocurría en casi la mitad de las escenas con un nodo cerca).
- **Peana:** nadie, tú incluido, queda dentro de una peana, tampoco entre dos peanas cercanas; los pies del cuerpo entero tampoco la pisan.
- **Solapes:** casi desaparecen los cuerpos solapados junto a un nodo.

---

## 6.12.65

**Personajes más grandes, foto clavada y previsión en la carga**

- **Personajes:** los cuerpos 3D se ven un 30 % más grandes en todo el rango de zoom; la peana, el poste, el nodo y el halo no cambian. Con muchos jugadores en el halo encogen lo justo para que quepan todos, sin pisar la peana.
- **Foto:** el cartel queda clavado en su sitio real sin desplazarse ni girar al alejar.
- **Nodos:** los grupos lejanos se parten por mitades (sin un nodo suelto que aparezca de golpe), un cuerpo ya no se pinta delante de otro nodo más cercano y la lista de jugadores lleva la cabecera fija con el botón de cerrar.
- **Mapa:** las teselas se funden en 450 ms también en la capa base.
- **Carga:** la previsión muestra lluvia y viento en dos casillas y la barra nunca baja del valor ya mostrado.

---

## 6.12.64

**Cuerpos por detrás del nodo, fundidos coordinados y foto opaca**

- **Jugadores:** los cuerpos tapados por el nodo ya no desaparecen: quedan por detrás (oclusión real por profundidad). Todos entran y salen con la misma curva al cruzar el zoom del grupo; el icono de grupo lleva silueta de persona y los números de nodo se funden al agruparse.
- **Ficha de jugadores:** ya no queda bajo la barra inferior.
- **Foto:** la tarjeta sale 100 % opaca en 3D y en 2D (el color se corrigía dos veces); entra y sale con fundido, igual que tu cuerpo. Anclaje con polygonOffset para que el relieve no lo corte.
- **Cámara:** «volver a mi posición» y «ver mapa completo» van en una sola animación continua; la diana conserva tu zoom.
- **Carga:** sin el check de «todo descargado», el porcentaje no retrocede, viento con unidades y crédito con la marca del servidor.

---

## 6.12.63

**La peana es sólida para todos (tú también), cuerpos que se encogen con el mapa y cámara más suave**

- **Peana:** nadie pisa la peana del nodo, tampoco tú: te dibuja justo fuera, en la dirección real, y los demás se reparten alrededor. En 2D la moneda también es sólida.
- **Zoom:** por debajo de z17,5 los cuerpos se encogen con el mapa y mantienen su sitio en metros; bajo z16,15 manda el icono de grupo (más pequeño que la moneda).
- **Cuerpos:** salen antes tras alejar y volver, sin pasar por retratos mezclados.
- **Botones:** la diana anima según la distancia y conserva tu zoom; «ver mapa completo» usa la misma curva.

---

## 6.12.62

**El grupo pasa a cuerpos sin quedarse atascado, y fotos que entran con el personaje**

- **Grupo a cuerpos:** el número del grupo ya no espera indefinidamente a que estén todos los modelos: como mucho 1,5 s, y los que falten salen con un cuerpo de repuesto. Arregla el «13» que se quedaba sin cuerpos tras alejar y volver a ampliar.
- **Foto:** el cartel 3D entra con la misma curva que tu cuerpo (a la vez); la miniatura 2D mide un 90 % de tu retrato.
- **Mapa:** fundido más suave (300 ms) y la capa nítida de cerca entra por opacidad de z18,4 a z19,3 en vez de aparecer de golpe.

---

## 6.12.61

**Cuerpos 3D antes y todos a la vez, posición real, salto en debug y fotos más discretas**

- **Cuerpos 3D:** vuelven a salir desde z16 con la vista inclinada, todos a la vez y del mismo modo: el grupo con número se mantiene entero hasta que están todos y ya no se parte en dos. Nadie queda en retrato entre cuerpos.
- **Posición real:** en fila o en corro cada uno se dibuja lo más cerca posible de su sitio (arreglado un fallo que arrastraba al corro entero), sin inversiones de orden.
- **Detrás de un nodo:** un cuerpo sólo se oculta si el nodo lo tapa casi del todo.
- **Modo debug:** un salto imposible a pie (más de 30 m) coloca al muñeco al instante, sin caminar.
- **Foto:** el cartel 3D es 100 % opaco, no se reubica al girar (la altura se suaviza) y tiene un remate claro en el suelo; las miniaturas 2D sólo desde z16 y mucho más pequeñas de lejos.

---

## 6.12.60

**Peana sólida, cartel de foto como la miniatura y cuerpos sin trozos**

- **Peana:** es un disco sólido para los demás jugadores; nadie se sube a la peana ni se mete en el poste, el cubo o la moneda. Tú no te mueves.
- **Cuerpos 3D:** desde z17, y de lejos se ve el grupo con su número hasta que los modelos están listos: sin hueco ni pasada por 2D. El reparto sigue más suave al ampliar.
- **Detrás de un nodo:** un cuerpo tapado se oculta entero con fundido; ya no quedan botas ni manos sueltas.
- **Cartel de foto:** una tarjeta cuadrada de esquinas redondeadas como la miniatura 2D, sin poste; siempre un poco detrás de tu cuerpo, estable al zoom y al giro, y la 2D no tapa tu retrato.
- **Miniaturas 2D lejanas:** ninguna por debajo de z14 y se funden de z14 a z18.
- **Carga:** el crédito de la previsión («Choiva, ofrecido por…») en una línea, sin cortarse.

---

## 6.12.59

**Jugadores en su sitio real y sólidos, cartel de foto, nodo estable y carga sin saltos**

- **Orden real:** quien está más al norte o al este se ve más al norte o al este, siempre; nadie dentro de otro, tú no te mueves y todos van en el mismo modo (cuerpo 3D o retrato 2D). Con mucha gente junta los cuerpos y retratos encogen (hasta la mitad) para que quepan los 15 en pantalla.
- **Foto:** un cartel clavado en su sitio; los demás pasan alrededor. Al tocar, gana el cuerpo que está delante.
- **Nodo:** su moneda y su poste no salen de su coordenada, el radio no parpadea y tu cuerpo no se ve cortado; en 2D la moneda va por encima de los retratos, que son más pequeños de cerca.
- **Grupos de lejos:** salen del icono al abrirse y se apartan de ti según el zoom.
- **Carga:** porcentaje continuo, tarjeta de permisos desde el primer fotograma y márgenes dentro de la ventana.
- **Revisión de código:** cota 0 sin relieve cargado, carteles lejanos sin dibujar y liberados al salir, y reparto sin recalcularse a cada fotograma.

---

## 6.12.58

**Jugadores sueltos de cerca, carga que arranca en la versión nueva y mapa 2D sin tinte**

- **Jugadores:** desde z17,5 cada jugador va en su sitio, del mismo modo que tú, separado borde con borde según la cámara de ahora; el grupo con número sólo con los que no caben y siempre fuera de ti.
- **Actualización:** el service worker toma el control antes de copiar los paquetes de la página vieja y baja él mismo los de arranque que faltan: la segunda apertura tras un despliegue ya corre la versión nueva.
- **Carga:** previsión y tarjeta de permisos en su sitio desde el primer fotograma, «Entrar igualmente» sólo con la cifra 15 s quieta, y barra y cifra siempre juntas.
- **Mapa 2D:** la tesela de cerca aplazada por un service worker viejo se sustituye por una transparente: sin tinte morado aunque mande el worker anterior.
- **Tiempo en la carga:** una frase con lo importante («Lluvia a las 14h · 3 mm» o «Sin lluvia hasta las 17h») y el viento, seis horas con su cielo y su temperatura, y «Ofrecido por» con la fuente que de verdad contestó (estación propia y/o Open-Meteo); el viento por hora sale ya del servidor.

---

## 6.12.57

**Todos los jugadores del mismo modo que tú y mapa sin tinte morado**

- **Jugadores:** en una vista todos van como tú: cuerpo 3D o retrato a la vez; nadie cede su cuerpo, los modelos cercanos se piden primero y los cuerpos aparecen juntos (espera máxima 2,5 s). El grupo con número se aparta de ti (antes quedaba debajo de tu personaje), tu aro ya no crece sobre el vecino y «visto hace poco» no apaga el retrato.
- **Mapa 2D:** la tesela de cerca que no se pide usaba un píxel azul al 50 % en vez de transparente y teñía de morado la ortofoto desde z18,5; ahora es transparente de verdad (también en el service worker).

---

## 6.12.56

**Foto de campo con brazo, vecino que ya no se pisa contigo y carga más estable**

- **Foto de campo:** la punta sigue clavada en su coordenada y la tarjeta sale por un brazo hacia el lado con menos solape (8 direcciones, estable, sin parpadeo); ya no la tapan retratos, cuerpos ni otras tarjetas (de 76 % tapada de media a 0 %).
- **Jugadores cerca:** quien está a pocos metros de ti ya no queda bajo tu retrato ni tu cuerpo: la separación contigo es la de un retrato o tu aro a ese zoom.
- **Carga:** la previsión del tiempo se queda a la vista con la tarjeta de permisos, «Entrar igualmente» solo sale si la descarga está atascada, y ya no hay hueco ni salto de la barra.

---

## 6.12.55

**Carga sin reinicios ni saltos, foto de campo clavada como una chincheta y jugadores que no se fusionan al alejar**

- **Carga:** la app ya no se recarga a mitad de la carga al detectar una versión nueva (lo hace al pasar a segundo plano), la cifra no retrocede ni se reinicia ni da saltos grandes, y no entra al mapa mientras queden permisos por contestar: la tarjeta se queda hasta que los resuelvas o pulses «Seguir sin eso».
- **Foto de campo:** es una chincheta cuya punta es su coordenada exacta; no se mueve con el zoom ni sigue a ningún jugador (error de 605 m a z12 a menos de 10 m, y 1-2 px en pantalla). Los jugadores van por encima.
- **Zoom mínimo:** se calcula con la ruta (caja + 30 % de margen) para poder alejar hasta ver la ruta entera.
- **Jugadores al alejar:** el cuerpo que pisaría a otro pasa a retrato con fundido de 0,6 s (tu cuerpo no cede), y de cerca los que se taparían forman un grupo con su número; de 804 solapes medidos a 0.

---

## 6.12.54

**Faros, Rumbo doble y Dinamo no pierden la victoria si el servidor rechaza el nodo**

- **Juegos:** al ganar se guarda la partida terminada y solo se borra cuando el servidor acepta; si lo rechaza y cierras la hoja, al reabrir se reenvía la victoria sin volver a jugar (sobrevive a recargas y cortes de red).

---

## 6.12.53

**Juegos que no se quedan muertos si el servidor rechaza la respuesta, y sin panel de permisos sobre un reto**

- **Cuenta las señales:** si el servidor no acepta la última respuesta, el teclado vuelve a servir y se puede reintentar (antes se quedaba muerto).
- **Trampa de palabras:** si el servidor no acepta el nodo, la partida terminada se conserva y al reabrir se manda la victoria sin repetir las rondas.
- **Permisos:** la tarjeta «Antes de salir» ya no sale encima de un reto, de la cámara de campo ni de un envío abiertos.

---

## 6.12.52

**Mapa más fluido, juegos sin dobles toques y textos corregidos**

- **Mapa:** los símbolos se asientan una vez por fuente (de 390 a 60 cálculos por fotograma) y tu personaje carga el primero, luego los más cercanos al centro.
- **Juegos:** Chispas y Matriz de circuitos ya no rehacen la partida con un doble toque; Chispas pierde su emoji y Mosaico deja de tapar la foto con el cartel «Memoriza».
- **Textos:** galego corregido en ajustes, avisos y login; fuera claves de ajustes que nadie pintaba; la historia de cada nodo ya no se llama «prólogo».

---

## 6.12.51

**Carga que no arranca en 97 %, permiso de movimiento una sola vez y fotos de campo que no tapan a los jugadores**

- **Carga:** la barra ya no arranca en 97 % tras cerrar la app a medias; sale de 0 y sube sin retroceder.
- **Permisos:** el aviso de movimiento ya no sale suelto al primer toque tras cargar; si hace falta, se pide una vez en la tarjeta del principio.
- **Mapa:** la tarjeta de la foto de campo es más pequeña, se encoge al alejar y se aparta del retrato; los jugadores van siempre por encima. Varias fotos en el mismo sitio se reparten en abanico fijo en el suelo.

---

## 6.12.50

**Foto de campo clavada en el mapa y arranque que no se queda colgado sin red**

- **Mapa:** la foto hecha con la cámara queda clavada a la coordenada del disparo a cualquier zoom, giro e inclinación, en 2D y en 3D (antes caía en otro punto del suelo según la vista).
- **Sin cobertura:** si el móvil se recargaba sin red tras «Entrar igualmente», podía quedarse en «No se ha podido descargar todo». Ahora los ficheros de arranque se bajan los primeros y «Entrar igualmente» ya no los corta.

---

## 6.12.49

**Fotos clavadas en el mapa, ficha de jugador ordenada y botones sin resaltado**

- **Mapa:** las fotos de los demás ya no se mueven al ampliar, alejar o girar: la separación entre jugadores que se pisan es fija (6 m de suelo) y, dentro del halo del nodo, el reparto usa las medidas del zoom normal de juego y no cambia con la vista.
- **Ficha del jugador:** el sitio del personaje se reserva desde el primer fotograma, con su foto en un aro que se funde cuando carga el 3D.
- **Botones:** Mochila y Ferramentas ya no se ponen azules al tocarlos.
- **Tienda y Dinamo:** el aviso «Toca los iconos» tiene toque de 44 px; Dinamo sin emojis (iconos de línea).

---

## 6.12.48

**Barra de carga continua, fotos clavadas por geometría de cámara y pulido de la app**

- **Carga:** el relleno de la barra se mueve en el compositor (no se para cuando el mapa bloquea el hilo) y el mapa se monta unos fotogramas después de empezar la transición.
- **Mapa:** las fotos de jugadores y las tarjetas de nodo se clavan a su coordenada compensando la perspectiva real de la cámara; con el mapa inclinado las fotos del halo se separan en pantalla y dejan de solaparse.
- **Pulido:** Ferramentas sin cobertura en una sola línea; 8 emojis menos y radios de píldora con variable de tema en 19 sitios.

---

## 6.12.47

**Entrada sin pantalla vieja, mochila pegada a la espalda y fotos clavadas en el mapa**

- **Entrada:** la portada ya no parpadea dos veces; el tiempo de partida está visible desde el primer fotograma de la carga y solo lo releva la tarjeta de permisos.
- **Mapa:** las fotos (la tuya y las de los demás) y las tarjetas de nodo se clavan a su coordenada con el mapa inclinado y al girar; las fotos se separan en pantalla y no en metros.
- **Personajes:** la mochila de día y la de peregrino quedan pegadas a la espalda en los 10 personajes.

---

## 6.12.46

**Entrada en una sola pantalla, tu personaje anclado en el mapa, cordeles asentados y cámara más fluida**

- **Entrada:** una única pantalla de carga (sin bienvenida encima), barra que solo sube, tiempo de partida estable y «Cambiar de jugador» dentro de la carga. Reabrir sin red espera más al paquete guardado.
- **Mapa:** tu cuerpo 3D va siempre en tu posición (ya no se aleja al alejar el zoom); los nodos aparecen y desaparecen en 600 ms con cruce continuo entre 2D y 3D; los nodos completados en 2D miden como el nodo en juego.
- **Personajes:** correa del escudo y cordeles de las mochilas asentados sobre la ropa en los 10 personajes.
- **Cámara:** foto a la mayor resolución del sensor, toque para enfocar, y al disparar se congela el fotograma sin volver al visor en vivo.

---

## 6.12.45

**Mapa más estable, pantalla de carga sin saltos, tienda que responde al instante**

- **Mapa:** tu foto queda anclada a tu posición a cualquier zoom; el aro del nodo mide su radio real en metros; los nodos entran con un fundido breve; los nodos completados son más grandes, con el número centrado y una marca del tipo de nodo.
- **Pantalla de carga:** la barra solo sube (sin el salto de 0 a 97 %), un solo mensaje por fase y el tiempo no aparece y desaparece.
- **Foto:** la copia ligera es más nítida (+14 % de peso). **Herramientas:** la cruz de la hoja ya se ve y el botón de la barra no cambia de texto.
- **Tienda:** el paraguas ya no se corta por arriba; los accesorios se precargan de verdad (de hasta 2 s de espera al tocarlos a casi nada); mochilas pegadas al cuerpo con tirantes que abrazan la ropa y diseño menos básico; sueste con forma de sueste.

---

## 6.12.44

**Escáner, clasificación y fin de misión sin aspecto de plantilla; avance y fotos más fiables con mala cobertura**

- **Escáner QR:** sin caja ámbar, sin botón amarillo ni verde fosforito; el código de respaldo es un desplegable discreto (el mismo en las hojas de minijuego) y el visor no se desborda a 360 px.
- **Clasificación y fin de misión:** podio en oro, plata y bronce marcado en la columna del puesto; tu puesto y tu tiempo primero; el trofeo flotante ya no se pone encima de las hojas.
- **Tienda:** fuera el «✓» de «Listo», menos hueco entre las piezas y el botón.
- **Fiabilidad:** el avance guardado por red lenta sube enseguida, recargar a mitad de nodo no cobra salida y las fotos en cola se adelantan al volver la red (de 242 s a 84 s en la prueba).

---

## 6.12.43

**Un solo lenguaje de diseño: aviso de desbloqueo discreto, cruz de cierre y estados vacíos comunes, menos emojis**

- **Desbloqueo:** el aviso «Desbloqueado» deja de ser una ventana con rayos y pasa a una píldora breve en el carril de avisos del mapa, con el estilo del resto del HUD, que no tapa el mapa ni bloquea toques; varias piezas juntas salen en un solo aviso.
- **Cruz de cierre y estados vacíos:** una sola cruz de cierre de 44 px en las hojas del jugador (antes había 7 variantes) y un estado vacío común en mochila, mesa y clasificación.
- **Emojis:** quitados los emojis decorativos de avisos, guía, entrada, registro de partida y cabeceras del panel (de 284 a 158); en su lugar, iconos de línea. La linterna del escáner marca su estado sin texto ON/OFF.
- **Guía de diseño:** nuevo documento `docs/lenguaje-de-diseno.md` con los tokens reales, las piezas, la iconografía, el movimiento y lo prohibido, y un test que impide que los emojis decorativos y los radios a mano vuelvan a subir.

---

## 6.12.42

**Tienda más viva y fácil de entender, con muñeco plano cuando el móvil no puede mostrar el 3D**

- **Sin 3D:** en vez de solo la cara, se ve un muñeco plano con el pelo, la camiseta, el pantalón y los zapatos en sus colores, que se actualiza al probar piezas.
- **Se entiende:** pestañas con iconos de línea, ayuda breve la primera vez (una sola vez, sin ventana encima), leyenda de las marcas (candado, precio, sin confirmar, puesto, nuevo) en el panel del saldo y botón principal inequívoco («Guardar» si hay cambios, «Listo» si no).
- **Compras:** el aviso «Ya es tuya… te quedan N ★» ya no desaparece al confirmarse y el saldo restante cuenta ya la compra.
- **Se siente viva:** estado pulsado inmediato en los botones y una celebración discreta al comprar (el «−N ★» sale del saldo), sin confeti y respetando el movimiento reducido y el ahorro de batería.
- **360 px:** arreglado un solape de la burbuja de Gestos con las píldoras cuando se prueba una pieza bloqueada; erratas del gallego corregidas.

---

## 6.12.41

**Tienda más clara: cómo conseguiste cada pieza y compras sin duplicar**

- **Compras:** dos toques seguidos en «Comprar» ya no apuntan varias compras a la vez; solo hay una compra en vuelo por jugador.
- **Etiquetas:** las piezas tuyas dicen cómo las conseguiste (Comprada, Ganada en un nodo, Regalo, De serie); un premio secreto dice solo «Ganada». Las piezas gratis ya no ponen «Tienda».
- **Complementos:** «Puesto · toca para quitar» y un aviso breve al quitarlos; las tarjetas sin retrato llevan la inicial en lugar de un cuadro vacío.
- **Diseño:** fuera la barra de color a la izquierda de las tarjetas, y en pantallas bajas (360 px) la fila «Estilo» se compacta para que se vean los zapatos del muñeco.

---

## 6.12.40

**La carga ya no se queda parada, el lector de QR acierta más y la app del jugador queda más limpia**

- **Carga:** si una descarga se cuelga a mitad (red intermitente), se corta a los 20 s sin recibir datos, se reintenta con esperas crecientes y, si ya están la misión, la ruta del mapa y lo esencial de la app, la app entra sola y termina el resto en segundo plano. Antes la barra podía quedarse casi completa para siempre. Si la recarga a la versión nueva no llegaba a ocurrir, la barra tampoco se queda parada.
- **Lector de QR:** dos pasadas nuevas para imágenes desenfocadas y QR pequeños (el acierto medio en escenarios simulados sube del 65 % al 77 %, sin lecturas falsas) y el código escrito a mano se limpia de guiones largos, espacios duros y caracteres invisibles del teclado del iPhone.
- **Pegatinas:** tamaño a elegir al imprimir (45, 60 o 75 mm; 60 mm por defecto), A4 fijo, regla de 10 cm para detectar si la impresora escaló y guía nueva de colocación y plastificado.
- **Nodo superado sin red:** ahora suena y vibra igual que con red, y «Eco rítmico» ya no suena dos veces al ganar.
- **App del jugador:** iconos de línea en lugar de emojis en mochila, clasificación y hojas de nodo, textos de avisos más cortos y más contraste en las etiquetas pequeñas.

---

## 6.12.39

**La entrada ya no se queda parada por los permisos y cada permiso se pide una sola vez**

- **Carga:** la pantalla de carga ya no espera a los permisos; si la ubicación, la cámara o el movimiento están sin contestar o denegados, la barra termina y se entra al juego sin pulsar «Seguir sin eso».
- **Ubicación:** deja de repetirse en silencio al volver a la app, cada 90 s o en reintentos cuando el permiso está sin contestar o denegado; solo se pide cuando el jugador toca.
- **Tarjeta de permisos:** sale una vez, no reaparece dentro del juego si ya se contestó algo en la carga y solo hay un aviso del sistema a la vez (las demás filas quedan deshabilitadas mientras tanto).
- **Portada:** quitada la petición de ubicación al pulsar el nombre.

---

## 6.12.38

**Revisión de diseño del panel de administración en móvil y hoja de QRs que salía sin códigos**

- **Hoja de QRs a imprimir:** salía sin códigos (solo texto) porque las tarjetas se leían como XML; ahora salen con el QR, el nombre y el código de respaldo, con saltos de línea para nombres y códigos largos y textos corregidos («Código interno», «Copiar código»).
- **En directo:** franja de filtros en una sola fila (en ruta, atención, terminó, sin señal, por subir) y cabecera más baja.
- **Avisos:** tarjetas un tono por encima del fondo y con borde suave; los tres filtros caben en una fila.
- **Botones de guardar:** mismo molde a todo el ancho en Ajustes, Jugadores y Equipos («Guardar equipos»).
- **Sin emojis de color** en botones y títulos del panel (los iconos que son datos no se tocan).
- **Pulido:** pestañas de Objetos en dos filas, cabecera del Registro legible con pista de scroll, tabla de Tiempos a todo el ancho, «Editar» de Historia como botón, «Invitar jugadores» sin sangrado, «1 aviso» en singular y plantillas con el título separado de la descripción.

---

## 6.12.37

**Cámara de campo nueva, sin errores 503 con 15 jugadores y panel más claro**

- **Cámara:** visor con barra inferior, previa con nota, pantallas de fallo con un solo botón, borrador recuperable si se cierra la app y protección contra doble toque y cámara que se corta.
- **Cola sin conexión:** las sospechas del antitrampas se escriben una vez por sincronización y un fallo de disco ya no tumba el avance (con 15 móviles y 70 % de pérdida, 0 errores de servidor).
- **PIN de jugador:** darle un PIN nuevo a un jugador bloqueado por intentos le quita el bloqueo.
- **Pegatinas:** el generador admite códigos de hasta 16 caracteres (por defecto siguen en 6).
- **Panel de administración:** «Verificar ganador» antes de dar el premio; «Gente» y «Partida» en Más; «Historia de la ruta» en orden de lectura; avisos con «Lo último»; filtros «sin señal» y «por subir» y cobertura en la ficha; ayudas en «Guardar» y «Guardar ajustes».

---

## 6.12.36

**Objetos y mesa de trabajo más seguros, y «Jugadores y objetos» en el panel**

- **Mesa de trabajo:** lo fabricado ya no se duplica ni reaparece en el móvil tras gastarse en un nodo; el objeto gastado sin red se devuelve si el servidor rechaza el nodo para siempre.
- **Mochila:** desaparece «Usar objeto»; los objetos y coleccionables solo se gastan al fabricar o al abrir el nodo que los pide, y el servidor ignora cualquier uso suelto.
- **«+1 nodo» en pegatinas QR:** ya no duplica el objeto, y las pistas de pegatina se entregan al saltar el nodo.
- **Panel de administración:** un solo sitio, «Jugadores y objetos» (por jugador y por objeto, reglas escritas como frases); el nodo muestra qué pide y qué da, y la ficha de campo permite dar lo que falta; cabecera compacta, «Borrar regla» y texto corto en «Exigir estar cerca».

---

## 6.12.35

**Mapa más claro, entrada con el mapa ya encuadrado y login del panel nuevo**

- **Mapa:** el gesto de dos dedos entre 3D y 2D decide con la inclinación de partida y aplana siempre; el zoom mínimo baja a 10; el terreno aparece con un fundido corto; los grupos lejanos de nodos 2D usan la piel de estación con contador legible; los nodos hechos conservan su número junto a la marca ✓ también con el jugador encima.
- **Fotos:** las fotos y el marcador «×N» cuelgan por debajo de los pies del jugador y por detrás de su retrato, también en las pilas de un nodo.
- **Entrada:** el velo «Preparando el mapa…» espera al primer GPS (hasta 8 s) para que la cámara ya esté encuadrada, y la barra sube con suavidad, sin saltos.
- **Panel de administración en móvil:** login nuevo (una caja sobre fondo liso), editor con la misma piel que el panel de campo, chips de la tienda con palabras y bandeja de nodos sin emojis.
- **Pruebas:** 12 ataques contra el antitrampas como tests y documentación al día sobre sus límites.

---

## 6.12.34

**Entrada sin parpadeos y panel de administración en el móvil**

- **Arranque:** fondo pizarra fijo desde el primer fotograma (también en las pantallas de arranque de iOS); la barra de carga no retrocede ni se para, usa una sola cuenta en bienvenida y carga, y «Entrar ya» / «Seguir jugando» responden al instante con «Preparando el mapa…».
- **Panel de campo:** el porcentaje de descarga de cada jugador usa la misma cuenta que su móvil.
- **Administración en móvil:** barra inferior bien ajustada en iPhone, la tienda y los paneles ya no cargan el mapa y al cerrarlos se vuelve a campo, iconos de línea y zonas táctiles de 44 px, «76 min» en lugar de «76'» y texto claro para «posición puesta a mano».
- **Fotos de perfil:** se ven en la lista, la ficha y el panel de campo; la organización puede cambiarlas o quitarlas, con confirmación y deshacer.

---

## 6.12.33

**Fotos de campo agrupadas al alejar el mapa**

- **Marcador de grupo «×N»:** por debajo del zoom 13, las fotos de sitios distintos a menos de 100 m salen como un solo marcador con su contador, en lugar de pisarse. Tocarlo acerca el mapa hasta abrirlo en las pilas de siempre (zoom 14; con «reducir movimiento», de golpe). No pide datos nuevos.

---

## 6.12.32

**Fotos de campo a máxima calidad y descarga que se retoma**

- **Calidad máxima:** la foto conserva hasta 4608 px y unos 15 Mpx con JPEG q0,92 (antes 2048 px q0,85 y el servidor la recomprimía). El servidor guarda tal cual un JPEG ya limpio, sin ubicación y con la orientación aplicada. El ZIP y el botón de descarga dan siempre la original.
- **Cámara nativa en iPhone** (o sin captura de máxima resolución): resolución completa del sensor; en Chrome Android sigue la captura de foto de máxima resolución.
- **Descarga que se retoma:** la foto entera se baja en trozos de 512 KB con `Range`; si se corta, sigue por donde iba y no mezcla versiones.
- **Perfil más nítido:** avatar de 160 a 384 px; miniatura propia para las fotos pendientes de subir y marcador de posición sin saltos.

---

## 6.12.31

**Menos datos al pulsar: mapa, visor de fotos, clasificación y mensajes**

- **«Volver a bajar el mapa»** ya no borra la red de caminos buena antes de tener la nueva y solo baja lo que falta (antes 7-21 MB por pulsación).
- **Visor de fotos:** enseña la miniatura (5 KB) y la foto grande solo si te quedas mirándola 0,7 s (antes 150-540 KB por foto pasada).
- **Clasificación de equipos y tienda:** una sola petición a la vez y sin repetirla en unos segundos.
- **Mensajes y gestos:** como mucho uno cada 1,5 s.
- **docs/DATOS-POR-ACCION.md:** lo que cuesta cada pantalla y el consumo de una ruta de 3 horas (~2,4 MB sin fotos).

---

## 6.12.30

**Tres juegos de equipo nuevos, caídas del servidor, fotos en dos calidades y una cámara mejor**

- **Juegos de equipo (2-5 jugadores, sin red, solo estrellas):** Código partido, Rumbo compartido y Cadena de códigos. Tiempo fijo en todos los nodos de grupo. Contrabando: un móvil apunta cada duda y los demás confirman. Quien se queda solo sigue la ruta gratis.
- **Limpieza de juegos:** fuera el Relevo de equipo, el Desafío de audio y la Caza de rumbo (las rutas viejas cargan como punto de control, Eco rítmico y Faros). Mosaico desde el nivel 3, Mastermind hasta el 3. Cerrar la app del todo también cobra la salida.
- **Arreglos de la auditoría:** Mapa mudo, Cuenta las señales, Mosaico, Interrogatorio, Semáforo, Contrabando y Cerradura.
- **Caídas del servidor:** «Sin servidor · sigue jugando, se guarda todo» a los ~50 s; «Todo subido» al volver; el panel enseña quién tiene avances por subir; plan de caídas en docs/PLAN-DE-CAIDAS.md.
- **Mapa:** los nodos hechos en 2D llevan su número; paso 2D/3D sin deriva y a mitad del giro en los dos sentidos; doble toque sobre ti.
- **Cámara del móvil:** visor que no se queda negro, se apaga con la foto hecha o la app oculta, avisos de permiso claros y lector QR que ahorra tras 20 s.
- **Fotos de campo en dos calidades:** la ligera de 800 px en la pantalla de carga y la entera después, sola, con buena red y batería.
- **README** rehecho y `docs/` con un índice agrupado.

---

## 6.12.29

**Crear nodo desde el mapa, pantallas que caben en iPhone SE y avisos de carga más claros**

- **Panel:** al pulsar en el mapa se abre una ventanita para elegir el tipo de nodo y crearlo o descartarlo (ya no crea uno al abrir). «Último motivo» de Actividad en palabras, no en códigos. Cabecera en una línea.
- **Jugador:** créditos del mapa legibles, pantalla de carga que cabe en iPhone SE, botones de cerrar del mismo color, reloj del escáner QR fuera del marco y «Jugar sin cobertura» una sola vez en Herramientas.
- **Avances pendientes:** una sola cuenta, la de los nodos que esperan en la cola, desde el primer pintado.
- **Personajes lejanos** a su ritmo con calidad baja (menos batería), aviso claro si el servidor falla en la primera carga y descarga del ZIP sin parones.

---

## 6.12.28

**Batería, fallos de clasificación y entrada, y pasada de pantallas y textos**

- **Batería:** andando, de ~300 a ~55 escrituras por minuto en el móvil; quieto, un 40 % menos de despertares; con la pantalla apagada casi nada. Fuera el registro de ruta local que nadie leía y el vigilante del mapa con la pantalla apagada.
- **Clasificación de equipos:** el tiempo devuelto y los ajustes negativos también restan al equipo; la pestaña pide con límite de 15 s y no se queda en «Calculando…».
- **Cambio de móvil:** ya no vuelve a pedir el personaje antes de que llegue la sesión.
- **Pantallas y textos:** logo oculto en pantallas bajas, esquema oscuro en controles, botones de 44 px, contador redondeado, gallego corregido, coma decimal, puntos suspensivos tipográficos, movimiento reducido en la entrada y el panel, etiquetas del panel en castellano.
- **Tests:** la hora de inicio ya no deja la misión «sin empezar» a los demás tests del proceso.

---

## 6.12.27

**Menos datos en partida, nada de descargas de fondo y avatares del mapa más baratos**

- **Datos en partida:** de ~320 a ~130 KB/h de bajada por jugador; la escucha de cambios contesta 204 con cabeceras cortas y `sw.js` se revalida con 304 (de ~57 KB a ~1,5 KB por apertura).
- **Sin descargas de fondo:** la red de caminos sólo sale de lo guardado en la pantalla de carga; la clasificación de equipos no se pide con la pantalla apagada ni sin red.
- **Avatares del mapa:** la capa 3D pinta sólo el rectángulo donde hay alguien: de 16 a 0,8 ms de GPU por cuadro con uno y de 32 a 7 ms con quince; al volver a la app el personaje ya no se queda congelado a medio paso.

---

## 6.12.26

**Clasificación de equipos sin descargas repetidas y dependencias de desarrollo al día**

- **Clasificación de equipos:** el sondeo de 30 s revalida con ETag; sin cambios llega un 304 sin cuerpo. La hora de los datos la pone el móvil al recibirlos.
- **Dependencias de desarrollo:** cross-spawn 7.1.2 y minimatch 11.0.10 (avisos de Dependabot).

---

## 6.12.25

**Clasificación siempre al día, pantalla final nueva, personajes mates y 2,1 MB menos**

- **Clasificación siempre al día:** un final tardío sin cobertura se refleja solo en todos los móviles y en el panel; si el organizador había adelantado a ese jugador, su avance real cuenta y se quita el cobro del salto.
- **Pantalla final:** tu puesto y tu tiempo arriba, tablas de equipos e individual más grandes, «¡Llegaste!» cuando terminas sin cobertura.
- **Cerrar clasificación** común (individual y equipos) en el panel, reversible; de 2 a 4 equipos.
- **Entrada:** nombres repetidos rechazados (sin mayúsculas, tildes ni espacios); la clave vale en mayúsculas o minúsculas y gasta un solo intento.
- **Sin brillo de mojado:** piel, ropa y pelo mates; el brillo queda en los ojos y el borde de los labios.
- **Manos:** los dedos se relajan al aplaudir; con un objeto en la mano el aplauso pasa a «¡Bien!»; festejo nuevo con los brazos arriba y puños.
- **Zancada por personaje:** el pie ya no patina al andar ni al correr.
- **Descarga de personajes de 8,5 a 6,4 MB:** sólo las animaciones en uso, pelo recomprimido y objetos de mano compartidos.

---

## 6.12.24

**Descarga rápida, entrada nueva, juegos de grupo, final de misión y antitrampas**

- **Descarga:** precalentado automático de la CDN tras cada despliegue, lotes en bloque con concurrencia adaptativa (2-6), barra honesta por bytes con velocidad y tiempo restante, teselas cacheables 6 h en la CDN y 401 sin clave en lugar de esperas.
- **Arranque:** el jugador baja de 108 a 97 KB; el panel carga lo urgente en ~14 KB y el resto perezoso. La misión se guarda en el móvil en cuanto llega.
- **Entrada:** pantalla de clave con casillas y teclado propio (o el del móvil), sin solapes en Android ni iPhone; salida de emergencia, código de salida de 6 cifras, invitaciones desde el panel, «Abrir la entrada a todos» y congelar misión.
- **Panel de admin:** piel pizarra pulida en PC y móvil, cifras de la ficha rotuladas, acciones críticas ligeras con poca cobertura.
- **Juegos de grupo:** carta secreta, Semáforo de brazos y Contrabando «¡dudo!», por equipos de 2 a 5.
- **Minijuegos:** auditoría de los 19: sin animaciones caras, casillas de 44 px, Dinamo más ligero, fotos de ~120 KB, el servidor rehace y revisa cada resultado.
- **Antitrampas:** evidencia de Chispas, Dinamo y Faros; semilla del laberinto del servidor; QR pista/extra exigen escaneo; datos ausentes, juegos retirados y llaves nunca ganadas quedan dudosos (nunca se rechaza a un jugador honrado).
- **Entrada y equipos:** el id exacto gana al nombre, PIN nuevo para un solo jugador, equipos con revisión para no pisar a otro dispositivo.
- **Final de misión:** clasificación de equipos definitiva aunque los móviles no latan, el reinicio reabre el cierre del ensayo, medallas sólo a quien termina, «Salir» avisa si queda algo por subir, equipos en la exportación y aviso antes de adelantar a quien está sin señal.
- **Tiempo:** la tarjeta del login vuelve a decir «Servido por …».

---

## 6.12.23

**Tienda nueva, equipos, juego de grupo, panel «¿Listo para salir?» y halo fluido**

- **Tienda:** 17 estilos de camiseta (rayas, marinera, vichy, leñador, chubasquero, franja, degradado, ola, camuflaje, vikinga, número), calzado en dos tonos, procedencia de cada complemento (tienda, ruta, grupo, secreto), 15 conjuntos con 6 packs con descuento, camino de premios y estrellas que se gastan sin red (se confirman al volver la cobertura).
- **Equipos:** 2 o 3 equipos con clasificación Individual / Equipos (media del equipo; «Peor por nodo» solo con equipos iguales), reparto en el panel y resultados provisionales con cobertura mixta.
- **Cerradura de tres llaves:** juego de grupo sin red. El nodo es el cubo de siempre con una chapa de multijugador; el cofre se ve dentro del juego.
- **Panel de admin:** «¿Listo para salir?» (parte de preparación de cada móvil, con hora y último contacto) y el móvil arranca siempre en el panel de campo, con botón «Editor».
- **Avisos del mapa** más compactos (una línea con icono para «sin espacio» y similares).
- **El halo y el nodo activo laten sin tirones:** la animación sale del hilo del mapa (opacidad por CSS en la GPU); la ruta y la guía quedan fijas.

---

## 6.12.22

**El mapa descargado se ve igual sin red y los avisos ya no se pisan**

- **Offline de verdad:** lo descargado sale siempre de la caché primero, también tras un despliegue (lo viejo sirve hasta tener lo nuevo); con red mala o 52x ya no se espera a la red.
- **La descarga cubre todo lo que se ve:** horizonte del 3D, z18 con el mapa inclinado desde el margen y z19 de cerca donde se descargó (plan 12, corredores en círculo).
- **Tras bajar una versión nueva,** la pantalla de carga abre la nueva una vez para comprobar y bajar su propio mapa; la comprobación mira todas las teselas y se pide almacenamiento persistente en cada apertura.
- **Arreglado:** con red lenta, la descarga podía guardar teselas sencillas bajo la dirección doble.
- **Descarga más ligera sin perder nitidez:** teselas dobles en JPEG progresivo (los mismos píxeles, −4 %).
- **Avisos del mapa en un solo carril** bajo la barra de misión: no se pisan, no tapan la brújula, se juntan los que dicen lo mismo y tienen la misma piel.

---

## 6.12.21

**Entrar y ver el mapa con poca cobertura, nodos 2D nuevos y cuarta pasada de los juegos**

- **Poca cobertura:** las teselas no guardadas salen por una cola con prioridad (zooms bajos primero) y tantas a la vez como aguanta la red; con red lenta se piden sencillas y sin z19. Lo descargado en la pantalla de carga no cambia.
- **Sin huecos:** debajo del mapa va la ortofoto hasta z15, y al volver la red el mapa repinta lo que falló, sin recargar.
- **Arranque robusto:** si un paquete de la app no llega, la portada lo dice y reintenta sola; un 52x sin copia muestra una página propia con «Reintentar».
- **«Entrar igualmente» corta de verdad la descarga del mapa**, para no robar la red al juego.
- **Nodos en 2D de estación:** color del tipo en el nodo en juego, disco blanco con anillo en los pendientes, check verde en los hechos y el radio de entrada pintado a su tamaño real en metros.
- **Juegos:** Mosaico rebaraja de verdad al volver; Matriz no pierde toques rápidos; en Chispas cada fallo cuesta una vez; la victoria se guarda nada más ganar (cerrar o recargar ya no obliga a repetir); el micrófono cortado por una llamada se puede reactivar.
- **Acceso de 30 días**, todas las monedas visibles al ver la ruta y la carga dice qué está haciendo.
- **Documentación** unificada en castellano y comprobación de privacidad ampliada.

---

## 6.12.20

**Panel ordenado por temas, el nodo en 3D limpio y el halo que dice quién está dentro**

- **Panel por temas, igual en el PC y en el móvil:** Partida en directo · Ruta y nodos · Juegos y objetos · Personajes y tienda · Historia y textos · Ajustes, con una línea de ayuda en cada entrada y un solo «＋ Añadir nodo». No se quita nada (comprobado frente a 6.12.16).
- **Textos claros:** «Pocos datos» y «Exigir estar cerca» dicen qué pasa al encenderlos.
- **Arreglos del panel:** la ficha del jugador trae su propio «Guardar jugadores» (antes quedaba tapado) y el selector de tipo de nodo se lee bien en el móvil.
- **El nodo en 3D:** nadie se sube a la peana, tampoco tú; solo tu cuerpo lleva el aro de color; tocar peana, poste o moneda abre el nodo.
- **El halo es la zona de entrada:** quien está dentro del radio se ve dentro del halo y quien está fuera, fuera, en 3D y en 2D; con mucha gente se juntan en el anillo antes que salirse.
- **En 2D** ya no sale el punto de tu sitio real junto a la moneda.

---

## 6.12.19

**Ruta con 15 jugadores sin atascos, avanzar un nodo con su tiempo, mapa sin saltos y panel completo en el PC**

- **Ruta con 15 jugadores:** si el servidor vuelve desde una copia o conmuta a un respaldo, el móvil repone sus últimos avances (recibos) y nadie se queda congelado en la clasificación; respuestas y códigos valen con otra tilde, espacios o guiones. Arnés de 15 jugadores con cortes, 502, dos móviles, reinicio y conmutación por fallo.
- **Avanzar un nodo con su tiempo:** en un nodo con juego el organizador mete el tiempo que hizo (teclado propio, 2:54) y cuenta como si lo hubiera jugado; en un coleccionable entrega el objeto sin tiempo. «Un nodo atrás» lo quita exacto.
- **El jugador se entera al momento:** tras una acción del panel ve el cambio en menos de 1 s (antes 12–48 s) con un aviso discreto, sin gastar más batería.
- **Clasificación ligera:** solo viaja lo que cambia (−57 % jugando, −68 % parado), se abre sin red al instante y tu fila sigue fluida sin cobertura.
- **Mapa:** quien se mueve 5–10 m anda, solo corre a ≥2,5 m/s sostenidos; tu GPS quieto ya no te mueve ni te gira; tras un corte de cobertura los compañeros se ponen al día andando, sin saltos en masa; en 2D nadie tapa la moneda del nodo (tú tampoco); las hojas ya no desenfocan el mapa.
- **Panel:** en el PC se abre el editor completo y en el móvil el de campo; vista a dos columnas en pantalla ancha; abrir una ficha 339 → 80 KB; avisos del antitrampas agrupados por jugador con su confianza y reglas nuevas (velocidad entre nodos, horas imposibles, GPS clavado o congelado); vuelven las capas del mapa del editor y los caminos cercanos en el PC.
- **three.js 0.187** con la misma luz que antes en la tienda y los retratos.

---

## 6.12.18

**Seguridad revisada a fondo, panel de campo para el móvil, jugadores que no se pisan y dependencias al día**

- **Seguridad:** las teselas del mapa también quedan detrás de la clave de la misión, la clave pide al menos 10 caracteres y la sesión firma con una clave aleatoria guardada (hay que volver a entrar una vez). Tras las pruebas de ataque: fotos con tope de píxeles y sin metadatos, avatares validados, contraseñas débiles del panel rechazadas, IP real sólo detrás del proxy de confianza y el servidor ya no dice qué es.
- **Privacidad del repositorio:** fuera coordenadas capturadas y direcciones de la red local; la guarda las detecta (también en `.cjs`/`.mjs`) y en CI puede leer palabras privadas de un secreto.
- **Panel de campo:** vista pensada para el teléfono (Directo, Ficha, Avisos con Revisado/Penalizar, Más) que sigue el tema del juego. Modo pocos datos: abrir 756 → 386 KB (261 KB en modo ligero) y el directo de 6 a 3,5 KB/min (1,2 KB/min en ligero).
- **Entrar al panel:** botón «Admin» en el inicio y «Panel admin» en Herramientas. `/admin` ya no redirige y el formulario viene en la propia página: con 3G lento aparece a los 2,2 s (antes 12,7 s).
- **Proximidad:** el rescate sin GPS de Herramientas y el modo prueba siguen dejando avanzar, pero quedan marcados en Avisos como «Avance sin GPS (rescate)».
- **Jugadores en el mapa:** quietos mantienen su rumbo; dos personas cerca ya no se solapan (se separan lo justo para que se vean, tú nunca te mueves) y el paso 3D ↔ 2D funde cuerpo y retrato en el mismo punto, sin esperar a la cámara ni dar saltos.
- **Mapa:** menos dibujos de personajes y más ligero al girar y desplazar; vista previa del laberinto y Ajustes ordenados en el panel.
- **Dependencias:** fastapi 0.165, starlette 1.10, pydantic 2.14, vite 8.3.8, CodeQL 4.39.4 y Node 24 LTS para construir. three.js se queda en 0.160 hasta ajustar la luz de la versión nueva.

---

## 6.12.17

**Jugadores quietos y siempre en 3D, una sola fuente de posición, carga que termina con poca cobertura y arranque sin pantalla blanca**

- **Posición de los jugadores:** una sola fuente (`fuentePosicion.ts`). Nadie se mueve al girar, inclinar, desplazar o acercar el mapa (0,0 m medidos; antes hasta 99,9 m). Tú nunca te apartas; los demás esquivan el poste de un nodo con tope de 8 m y su hueco depende de su identificador, no de quién más esté. Los compañeros se deslizan sin pasar de 3,2 m/s y el cruce de z16 ya no da saltos.
- **Siempre en 3D:** con 15 jugadores salen 14-15 cuerpos 3D reales a cualquier calidad y ninguno plano. Cuando el móvil va justo se reduce el ritmo de la pose, se congela la quieta o se usa una malla más ligera, pero nunca una imagen.
- **Carga con poca cobertura:** un lote del mapa solo se corta si se queda parado 20 s. En Slow 4G pasa de 623 s a 458 s y de 80,5 a 62,9 MB. La barra es una sola, solo avanza y no marca 100 % hasta terminar.
- **Arranque:** sin los 5 s en blanco con la red colgada (primera imagen de 5,1 s a 0,9 s), imágenes de arranque para iOS y copia local de tu foto en cada móvil, con «Poner mi foto» si no hay ninguna.
- **Pequeños:** el relieve suelto también baja en WebP, «Recoger» no encola el mismo nodo varias veces, la cola sube al desbloquear la misión y el latido ya no deja intervalos sueltos.

---

## 6.12.16

**Dínamo en bici, Eco con punto y raya, ocho minijuegos pulidos, mapa quieto sin gastar batería y arreglos de la auditoría**

- **Dínamo, la luz de la bici:** pedaleas de noche agitando el móvil; cuanto más aguantas el ritmo, más lejos alumbra el faro. Cuesta = lento, bajada = rápido; al acabar cada tramo se enciende la aldea y gira el molino.
- **Eco rítmico:** la secuencia se dibuja en puntos y rayas mientras suena; en tu turno salen huecos iguales y cada golpe aparece al soltar, verde o rojo. La raya se hace dejando el dedo hasta cerrar el aro.
- **Minijuegos pulidos (misma piel):** Balanza rehecha (balanza de verdad, resultado en palabras, huecos en la bandeja, legible en Día), Mastermind, Interrogatorio, Cuenta, Mosaico, Trampa, Audio y Relevo más claros y sin emojis.
- **Mapa quieto:** el halo de los nodos y el modo se pisaban y el mapa se repintaba 6 veces por segundo sin moverse; ahora 0 (CPU del 42 % al 2 % a ×4).
- **Pequeños:** la brújula espera al GPS de esta sesión, salidas fundidas en los minijuegos, relleno al mantener en Relevo, Mosaico sin saltos, toques de 44 px, la ropa ya no cambia el pelo, el nombre del nodo cambia fundido.
- **Auditoría:** el precalentado funciona con clave de misión y dice si el lote salió completo; si falla el WebP va el PNG; solo se cree `CF-Connecting-IP` desde la propia máquina; reintento del GPS limpio; memoria de las fotos de personajes liberada.
- **Prueba:** personajes en un lienzo aparte, apagado; se enciende en un móvil con `?lienzo=1` y se apaga con `?lienzo=0`.

---

## 6.12.15

**Laberinto a oscuras, mini brújula, Faros mirando al mar, textos claros, GPS fino, mapa más ligero con 15 jugadores y mapa listo para la caché de Cloudflare**

- **Laberinto del pozo (A):** de 9×9 a 21–25 casillas; sólo se ve lo que alumbra la bola y lo dejado atrás vuelve a oscuras; llaves en orden con borde, sin brillo; reloj ajustado al recorrido.
- **Mini brújula:** bajo el chip del tiempo, flecha al siguiente nodo y metros; gira con el mapa; se esconde al llegar, sin posición o en Mapa mudo.
- **Faros (B):** el mar de noche de frente, horizonte que gira sin saltos, mirilla con anillo de 3 s, faros con haz y barcos que se mecen; aviso propio si se deniega el permiso del sensor.
- **Textos:** un solo nombre para el código de respaldo y para «la organización», botones del mapa en gallego, sin jerga en Rumbo, «sin cobertura» siempre, fichas «?» con cómo se gana y cuánto cuesta un fallo, faltas del gallego.
- **GPS:** filtro del baile en la fuente (quieto: 102 → 0 cambios), saltos imposibles descartados, histéresis de 10 m en el radio, sin abrir nodos con posición de antena, rearranque a los 30 s.
- **Minijuegos pulidos:** Dínamo y Faros fluidos, Trampa sin dar el nodo con la hoja cerrada, «Reintentar» tras envío a medias, Eco legible en Día, Relevo y Faros sin menú de copiar en iPhone.
- **Rendimiento del mapa:** con 15 jugadores de 6,5 a 12 fps en frío; arranque templado de 27–34 s a 7–10 s; bolas de los nodos guardadas; menos `setData`, menos programas y huesos por fotograma; «sin cobertura» falso y modo ahorro pegado arreglados.
- **Cargas:** primera descarga de 80 a 66 MB (relieve en WebP sin pérdida), sin «Faltan partes de la app» falso, descarga que espera con la pantalla apagada, almacenamiento persistente.
- **Caché del mapa:** lotes sin cookie, 30 días en Cloudflare y `no-store` en el navegador; incompletos nunca se guardan; firma con la versión de los datos; el móvil comprueba cada lote; IP real tras el proxy; una sola conversión WebP por tesela. Botón «Precalentar mapa para la partida» en Ajustes.
- **Además:** segunda pasada de animaciones, un solo sistema de idioma (fuera el puente), relojes de la partida en SQLite, service worker con 3 arreglos, guía de trazos de siempre y fuera la misión demo.

---

## 6.12.14

**Carga en continuidad con la bienvenida, Mesa del tema, iconos fijos por objeto y jugadores quietos al hacer zoom**

- **Pantalla de carga (C1):** misma foto, marca SAGA, círculo y «Hola, …» que la bienvenida; al pulsar «Seguir» sólo se van los botones y entran la barra y la tarjeta. Sin foto, la inicial (fuera el logo SVG con ids genéricos). Permisos en tarjeta translúcida «Todo listo · 4 de 4», filas listas sin apagar.
- **Mesa de trabajo (M1):** tarjeta del tema en vez de madera; dorado sólo cuando se puede fabricar; lo que falta, punteado (sin filtro gris).
- **Iconos (I2):** fichas de dos tonos con tabla exacta objeto → icono (antes «sello_rojo» salía gema por «ojo» y varios caían en una caja gris); Objetos usa las mismas fichas que la Mesa (fuera emojis y el CSS inválido de las casillas).
- **Zoom:** el reparto de jugadores alrededor de los nodos se calcula en metros a un zoom fijo: un jugador quieto ya no se mueve de z15 a z19 (antes hasta 60 m) y el paso 3D → burbuja cae en el mismo punto. Menos repintados durante el zoom (18 → 2 `setData`).

---

## 6.12.13

**Animaciones sin golpes, la Historia se puede cerrar y arreglos de contraste en el tema Día**

- **Historia:** reabierta desde el mapa se cierra con ×, tocando fuera, Escape o Atrás, con su fundido. El prólogo de la primera vez no cambia.
- **Fundidos donde había golpes:** la fila de iconos al abrir un nodo (sin salto), la tienda desde el mapa (sin fotograma de «Preparando tu partida»), «Preparando el vestuario…», Mochila → Mesa (sin hoja vacía), avisos sobre el mapa (tiempo, cobertura, instalar, datos), el cambio de tema y los botones «Centrar» y 🏆.
- **Tema Día:** «Seguir jugando» de la bienvenida con texto legible sobre el azul; los botones apagados (p. ej. «Fabricar» sin piezas) ya no parecen activos.
- **Sello en blanco:** el degradado del icono del Sello lleva un id único por icono; con dos en pantalla y el primero oculto, el segundo salía vacío.

---

## 6.12.12

**Tu foto del login en la carga y la bienvenida, Mesa de trabajo nueva y el mapa en piezas más ligeras**

- **Carga y bienvenida:** el círculo muestra la foto del login del jugador (no la cara del personaje 3D). Entra fundida cuando ya está cargada; sin foto, el logo o la inicial.
- **Mesa de trabajo:** mesa de madera con huecos: piezas que llevas con ✓, las que faltan punteadas con «Te falta… · en el nodo …», resultado que brilla cuando se puede fabricar, «Fabricar» sólo con todo, pestañas si hay varias recetas, animación al fabricar (sólo fundidos con «reducir movimiento»), estado vacío y gallego.
- **Mapa en piezas:** MapSurfaceGL se parte en `mapa/capas.ts`, `guia.ts`, `iconos.ts` y `estilo.ts`; PlayerApp saca `useAvisos` y `usePaneles`. La pantalla del jugador va en su propio paquete: el arranque baja de 444 a 123 KB.
- **Rendimiento:** el cargador de avatares ya no entra con el mapa (−243 KB al abrirlo), `react-dom/server` sólo para imprimir QR en el panel (−78 KB) e iconos recomprimidos sin pérdida.

---

## 6.12.11

**Una sola cola sin red y la misma clasificación en el móvil que en el servidor**

- **Cola sin red:** una sola puerta, `offline/cola.ts` (`encolar`, `subir`, `contarPendientes`). Las subidas van de una en una y las que llegan con otra en marcha comparten la siguiente (antes, una devolvía «ok» sin mandar nada). Fuera las subidas dobles de enviarCodigo y del panel de la misión. La cola vieja de localStorage se muda conservando cada `client_event_id` (el servidor reconoce lo que ya tenía) y sólo se borra lo que se guardó bien. Mismo protocolo con el servidor.
- **Clasificación (decisión del organizador: la regla del servidor):** entre los que han terminado, primero quien hizo más nodos; nombres por punto de código y tiempos en ms enteros, como `clave_de_clasificacion`. Los 16 casos compartidos dan ya el mismo orden en el servidor y en el móvil.

---

## 6.12.10

**El motor del juego, fuera de main.py**

- `backend/app/runtime/avance.py`: `apply_synced_player_event` (aplicar cada avance, 423 líneas), `anotar_tiempo_de_nodo`, `grant_stage_reward` y sus ayudantes exclusivos. `main.py` los reexporta con el mismo nombre (los routers y las pruebas siguen igual) y pierde 686 líneas.
- Lo que las pruebas sustituyen en `main` se sigue respetando: el módulo nuevo lo lee como `main.NOMBRE` en el momento de la llamada, como ya hacen los `*_glue.py`.
- Sin cambios de comportamiento: las mismas 3187 pruebas en verde.

---

## 6.12.9

**Pruebas de comportamiento en lo crítico: clasificación, sincronización con cortes y carga sin red**

- `shared/clasificacion_casos.json`: 16 casos que pasan a la vez por la regla del servidor (`clave_de_clasificacion`) y la del móvil (`ordenarClasificacion`, también la pantalla final). Tres casos en que difieren quedan marcados `diverge` a la espera de decidir la regla buena.
- `test_sincronizacion_con_cortes.py`: respuestas perdidas, reenvíos, tandas desordenadas y la misma tanda tres veces a la vez acaban aplicadas una sola vez y en orden.
- Carga completa: corte a mitad, 502, 401 y sin espacio comprueban el estado final de cada parte y que nunca se enseña el texto técnico.
- Un solo cargador de TypeScript para las pruebas de JS (`tests/js/cargarTs.cjs`, ~650 líneas copiadas menos). Una prueba que dependía del orden queda aislada.
- Sin cambios en el juego.

---

## 6.12.8

**Limpieza: fuera ~1 700 líneas de código muerto**

- Borrados `SplashScreen.tsx` (la pantalla de carga antigua) y `GameTemplateWizardPanel.tsx` (sin usos), 80 exports sin ninguna referencia (comprobado en frontend, pruebas, scripts, banco y backend) y 8 funciones Python sin llamadas.
- `map_engine` fósil fuera: la API pública devuelve siempre `maplibre` y los datos guardados no se tocan.
- Sin cambios visibles en el juego. Queda pendiente de decisión `latidoAdaptativo.ts` (aparcado a propósito).

---

## 6.12.7

**Tiempos de los retos bien contados, panel que ve a quien terminó y transiciones finas**

- **Tiempos (grave, QA de resistencia):** la apertura que cuenta de un reto sube en el acto (`EVENTO_SUBIR_COLA`), no en el siguiente ciclo de 30 s, que jugando seguido no llegaba a saltar: el servidor contaba el nodo desde la llegada (54 s en vez de 11) y, si se cerraba la app al acabar, se quedaba así. La cola sube de una en una (sin subidas a la vez).
- **Panel:** un jugador con todos los nodos sale como terminado (antes `finished: false` en el resumen del panel).
- **Portada → bienvenida:** el fundido empieza cuando ya hay fotogramas libres (antes caía dentro del montaje y no se veía) y dura ~480 ms.
- **Hojas:** ensayo en reposo de cada hoja tras entrar (invisible), para que la primera apertura no arranque a medias.
- **Mapa:** el plan de jugadores se rehace al cruzar el zoom de separar (sin la burbuja «2» fugaz); los nodos 2D y 3D están siempre maquetados y el cambio sólo toca su opacidad (el nodo 1 ya no falta al pasar a 3D).

---

## 6.12.6

**Fundidos de entrada y salida en toda la app, jugadores quietos al hacer zoom y mapa sin huecos blancos**

- **Entrada:** la portada mínima se queda encima y se funde sobre la bienvenida (adiós al negro intermedio). La foto y el tiempo de la bienvenida entran con fundido. Una sola pantalla de carga de principio a fin (mismo título; preparando el mapa, la barra llena late y al terminar sólo pasa a verde); relevos de texto sin huecos; la segunda apertura sin red es la misma pantalla. El velo de transición antes del prólogo se queda.
- **Hojas:** Mochila, Herramientas, Guía, Clasificación, nodo y minijuego entran y salen igual (`movimientoDeHoja` en ui/movimiento.ts): hoja y desenfoque del fondo con la misma duración y curva; con «reducir movimiento», sólo fundido. Al cerrar un nodo superado ya no reaparece el panel viejo. Herramientas y el laberinto reservan su hueco (sin saltos). Tienda: el fondo desde el principio y el personaje entra fundido ya encuadrado. Clasificación sin tiempos corriendo.
- **Mapa:** el apartado de cada jugador se guarda en tamaños de jugador y escala con el zoom: no se mueven al hacer zoom ni se pisan sobre la base del nodo. Al girar, del lado de la cámara (por cuadrantes). Fondo verde bajo las teselas que aún no han llegado (nada de cuñas blancas al alejar). Los nodos no pierden el cartel al pasar a 2D. Un solo aviso de «Sin cobertura» (se borra el duplicado).

---

## 6.12.5

**Urgente: el mapa no cargaba teselas al alejar (6.12.4)**

- **Service worker:** en 6.12.4, cada tesela que faltaba (al alejar) reconstruía a la vez el índice de las ~10 600 guardadas y el mapa se quedaba sin cargar. Ahora las teselas se buscan sólo por su dirección exacta (como se guardan, 1 ms) y el índice, que sólo usan la app y el relieve sin red, se construye una sola vez a la vez y no más de una cada 5 minutos.
- **Permisos que se volvían a pedir:** en el iPhone la cámara se concede por sesión y el navegador responde «preguntar» aunque ya se diese; la app lo tomaba como no concedida y la tarjeta volvía a pedirla en cada entrada. Ahora sólo «denegada» la olvida. La ubicación permitida sale lista desde el principio (antes, «Permitir» hasta la primera posición del GPS).

---

## 6.12.4

**Abrir sin esperas con el mapa guardado, descarga que aguanta los cortes, bienvenida quieta y guía con degradado**

- **Service worker:** las búsquedas en la caché ya no recorren las ~10 600 teselas guardadas (`ignoreSearch` sobre todas las cachés: 7-14 s por búsqueda; abrir la app tardaba 88-138 s). Ahora: dirección exacta, y si no, un índice en memoria por caché. Lo mismo en el cargador de avatares. La foto de la bienvenida se guarda para verse sin red.
- **Cortes de cobertura en la descarga:** un lote que falla sin red espera a que vuelva y se reintenta entero (antes se quemaban todos los lotes y el resto bajaba de una en una, ~10 veces más lento). La pantalla dice «Sin cobertura ahora: la descarga sigue sola cuando vuelva».
- **«Entrar igualmente»:** encima de la tarjeta (debajo quedaba fuera de la pantalla) y entra al momento con red lenta (ya no espera a los lotes en vuelo).
- **Primera apertura con red muy lenta:** portada mínima de SAGA dentro de la página en vez de ~45 s de fondo liso.
- **Bienvenida:** la barra nunca retrocede, nada salta al llegar el tiempo (el tiempo va al final), la cara entra fundida ya cargada.
- **Personaje:** con red lenta, quien ya eligió no vuelve a ver «Elige tu personaje» (la consulta espera 8 s, no 2,5).
- **Fluidez:** el barrido que esconde los mandos del mapa con una hoja abierta va como mucho una vez por fotograma (tirones de hasta 2 s al abrir Mochila nada más entrar).
- **Guía hacia el nodo:** continua con degradado (tenue a tus pies, llena en el nodo) y con sus flechas; idea de ClaraRed, sin animar nada.
- **Foto de campo:** vale la última posición viva (con el móvil quieto se negaba a los 45 s). Textos para el jugador sin «modo debug»; «Confirmando tu llegada con el servidor…» en vez de «tu llegada aún no ha llegado»; botón 2D/3D en gallego; la pestaña ya no dice «Mission editor».

---

## 6.12.3

**Entrada nueva: bienvenida con SAGA y el tiempo, carga sin saltos y jugadores que no parpadean al ampliar**

- **Bienvenida (propuesta A elegida por el organizador):** al abrir el juego con la sesión ya iniciada sale la foto de la portada, el título de la «Pantalla de inicio de sesión» (o SAGA), tu cara, «Hola, …», el tiempo de la estación y «Seguir jugando» / «No soy yo · cambiar de jugador». La partida se prepara por detrás con una barra fina.
- **Pantalla de carga:** una sola pantalla desde el primer instante (antes había otra de «Comprobando…» que cambiaba de golpe), permisos desde el principio y no al 100 %, la tarjeta pegada a la barra y siempre del mismo ancho, «Entrar igualmente» debajo, «Todo listo» sólo con todo comprobado y sin la previsión asomando antes de la tarjeta.
- **Ubicación:** cuenta como dada en cuanto hubo una posición (la «fresca» caducaba a mitad de carga y volvía a «Permitir»). «Misión offline» no sale pendiente mientras la propia carga la baja.
- **Elegir personaje la primera vez:** mientras baja el código de la tienda se ve la pantalla de carga, no una pantalla azul vacía.
- **Clave de la misión:** sin el botón «Pegar la clave» (en el iPhone abría aparte su globo «Pegar» y confundía); se pega manteniendo el dedo sobre las casillas, y la pista lo dice.
- **Mapa:** al ampliar, los jugadores se deslizan a su sitio en 350 ms en vez de saltar (el reparto alrededor del nodo se rehace por cuarto de zoom desde 6.11.3).

---

## 6.12.2

**Ojos y labios con brillo propio en los personajes**

- **Brillo de los personajes:** el mapa de brillo de Mixamo (ojos muy brillantes, labios algo, ropa mate) se conserva en vez de dejar todo a 0,8 mate. Viene invertido (blanco = brillante) y se convierte una vez por textura a rugosidad = 1 - 0,85 · brillo³. El tono de la piel medido es el mismo que antes; la ropa sigue mate.
- **Texturas nítidas de lado:** filtrado anisótropo ×4 en color, relieve y brillo.
- **Complementos nuevos ocultos:** capa de agua, cantimplora, pañuelo al cuello, vieira y farol están en el catálogo pero en revisión (no salen en la tienda ni se pintan) hasta que queden bien.

---

## 6.12.1

**Pulso dorado más largo y visible, sombrero que abraza la cabeza y carga sin saltos**

- **Pulso dorado al completar un nodo:** la moneda va dorada 2,4 s (antes 1,6) y los anillos duran 2 s (antes 1,5). Al volver de un juego, el pulso arranca 450 ms después de destapar el mapa: la hoja aún se estaba yendo y se comía el principio.
- **Sombrero de peregrino:** ajuste nuevo (copa más redonda, banda a la altura de la frente, ala la mitad de ancha y caída en los bordes, cinta y vieira más altas). Comprobado en 3 personajes, de frente y de tres cuartos.
- **Pantalla de carga:** si hay permisos que pedir, la previsión ya no vuelve a asomar tras darlos (era previsión → permisos → previsión). Sin permisos, la previsión se queda siempre.

---

## 6.12.0

**Moneda dorada al completar un nodo, animaciones de ropa y complementos y arreglos de la barrida visual**

- **Moneda dorada al completar un nodo:** la moneda del nodo pasa a dorada con ✓ (en 3D, aro y canto dorados) junto a los anillos dorados, el sello y el aviso que ya existían, con un destello breve sobre la moneda; dura unos 1,6 s y vuelve al aspecto de siempre (gris plata con ✓), así que el aspecto permanente de los nodos hechos no cambia. Es un único cambio de icono al empezar y otro al acabar: sin movimiento continuo y sin `setPaintProperty` (que repinta el terreno). Con «reducir movimiento» y en modo ahorro la moneda dorada se queda fija un segundo, sin destello; los anillos y el sello existentes siguen saliendo en ahorro.
- **Contador N/13 del HUD:** la cifra que cambia rueda en 280 ms (solo transform y opacity); apagado con «reducir movimiento» y en ahorro.
- **Animaciones de ropa y complementos (tienda):** rebote de 220 ms al elegir una tarjeta, muestra o píldora; cruce de color con un destello breve de `emissive` (máximo 0,15) al cambiar de prenda; giro corto (~30°) del muñeco al elegir una pieza, que vuelve a su sitio; los objetos de mano entran con rebote (los accesorios de cabeza se siguen colocando de golpe: es una limitación del motor); ráfaga de 10 estrellas al comprar; candado que se abre (🔓 ~450 ms) al desbloquear una pieza. Todo de un solo uso, sin recrear materiales, y apagado con «reducir movimiento» y con el modo ahorro (comprobado en el navegador contando animaciones activas: 0 en ambos). El latido infinito de «NUEVO» también se para con el ahorro.
- **Tienda, contraste y maquetación:** «Listo» y «Comprar» deshabilitados ya no se pintan con el acento forzado (en Día salían a ~2:1; ahora 9,9:1 en Día y 6,1:1 en Solpor); la etiqueta de pestaña ya no se queda sobre el ala del sombrero (se muestra ~1,7 s y se funde); la barra de la pieza previsualizada solo aparece en Personaje, Ropa y Accesorios; degradado de borde en las pestañas de Accesorios.
- **Mochila, Guía y clasificación:** textos secundarios pasan a `--s-texto-2` (por debajo de 4,5:1 antes: «1 objeto», «0 recetas», «No hay recetas», cabecera de la clasificación, «Tu puesto»); los huecos vacíos de la mochila ya se ven en Día; nombres de objeto de 9 a 10,5 px; pestañas inactivas «Mesa» y «Objetos» de 3,6:1 a entre 6,6:1 y 15,5:1; el «?» de ayuda de la mochila y de la hoja del nodo deja de ser un emoji rosa oscuro (~2:1) y pasa a texto con el color del tema (9,4:1 en Solpor, 15,5:1 en Día).
- **Zonas táctiles de 44 px:** botones de la fila del mapa (38), «Abrir la Guía» (40) y cierres de Mochila, Herramientas y Clasificación (36); medido por DOM a 360 y 390 px sin solapes.
- **Sin comprobar / pendiente:** iPhone real y fotogramas por segundo en móvil; el rodar del contador a mitad de animación; el sobrepaso del accesorio de mano apenas se distingue en las capturas; contraste medido por píxel de los textos de Mochila, Mesa, Guía y clasificación (los números salen de los tokens); «Cómo funciona la mochila» (37×28) y «Distancia al punto · zona de 25 m» de la hoja del nodo sin tocar; la mayoría de los minijuegos no se pudieron capturar en el banco de la barrida.
## 6.11.9

**Clasificación: reordenación en directo con quién sube y quién baja, tu fila sin bordes y más transiciones**

- **Reordenación en directo:** antes las filas solo se deslizaban al abrir la hoja; si alguien cambiaba de puesto con la clasificación abierta, saltaban sin animar. Ahora cada vez que cambia el orden se animan con FLIP (550 ms; 700 ms al abrir). Quien sube lleva un destello verde y un chip ▲ N; quien baja, un tono ámbar apagado y ▼ N; los chips duran 6 s y se desvanecen. Tu fila da un pulso del número de puesto, y el número de «Tu puesto» rueda al cambiar. El refresco por latido sin cambio de orden no anima nada, y un reorden nuevo cancela el anterior y arranca desde donde se ve la fila.
- **Tu fila:** el rectángulo redondeado con la barra izquierda dura (los «bordes feos») pasa a un degradado del acento que nace a la izquierda y se desvanece sin escalón, con las rayas entre filas intactas, el número de puesto en el acento y el aro del acento en la cara. En Solpor, donde el coral sobre el verde azulado salía gris, el degradado es crema neutro. Igual en la pantalla del final de misión, donde además se quitan unos bordes laterales que dibujaban una raya vertical.
- **Entrada y tiempos:** la lista entra escalonada (35 ms entre filas, tope de 360 ms), los tiempos suben contando (700 ms) solo la primera vez que se abre en la sesión, y las barras de nodos crecen. Todo se apaga con «reducir movimiento» y en modo ahorro; sin animaciones infinitas.
- **Tienda:** fundido de 0,22 s al cambiar de pestaña.
- **Bugs de la clasificación arreglados:** un nombre largo ensanchaba la pantalla del final hasta 473 px a 360 px de ancho y cortaba el título y los botones; la hoja no releía lo guardado al cambiar de jugador; un usuario duplicado daba filas duplicadas; se repintaba la hoja cada segundo sin que nada lo leyera; el chip de «desde la última vez» reaparecía tras caducar el de en directo; y `localStorage` roto ya no da errores.
- **Sin comprobar / pendiente:** iPhone real; cargas con muchos jugadores reales; el «rodar» del contador de nodos del HUD y el fundido de las pestañas de la mochila (van en `PlayerHud.tsx`); la reordenación en la pantalla del final.
## 6.11.8

**Modo prueba visible para todos, panel de desarrollador oculto, cartel plano orientado al mundo y ahorro «Auto» que funciona en iPhone**

- **Modo prueba (simular ubicación):** vuelve a ser un botón normal de Ferramentas, de 44 px y visible para todos los jugadores, con una línea de ayuda: «Si falla el GPS: toca el mapa para colocar tu ubicación. En modo prueba no se gana vestuario.» (en gallego igual). Estaba plegado en «Avanzado» desde la 6.2.2. Se coloca tocando el mapa; el servidor marca esa sesión como modo prueba y no cobra la penalización de «sin GPS».
- **Panel de desarrollador del mapa:** ya no sale a un jugador normal. Antes se instalaba también cuando había algún conmutador del mapa activo, y el modo ahorro activa tres (`pr2`, `sinedificios`, `sinsombra`): por eso salía solo con el ahorro puesto. Ahora solo aparece con el modo organizador (7 toques seguidos sobre la insignia de versión de Ferramentas, solo en ese móvil, con botón «Salir del modo organizador») o con `?depurar-mapa` en la dirección; lleva un «×» que lo cierra y quita el parámetro. Los conmutadores guardados sin organizador ni parámetro se limpian al arrancar. El modo organizador no controla el modo prueba.
- **Cartel plano fuera del tope de cuerpos 3D:** ya no mira siempre a la cámara: usa el mismo rumbo que los cuerpos 3D (brújula si está quieto, GPS si anda) y se ve según ese rumbo menos el giro de la cámara (de cara dentro de ±60° del frente, en espejo si mira de espaldas). Con el jugador mirando al suroeste: de cara a cámara 0° y 90°, de espaldas a 180° y 270°; el cruce 359° a 1° no da la vuelta.
- **Ahorro de batería «Auto» en iPhone:** Safari no expone el nivel de batería ni el modo de bajo consumo, así que «Auto» no se activaba nunca. Ahora vigila los fotogramas: se activa tras 30 s seguidos con la calidad ya en «baja» y menos de 14 fps de media (con algo moviéndose), y dura 30 min; la elección manual (Sí o No) manda siempre. Donde existe `getBattery` se mantiene el criterio de batería < 20 %. El indicador de Ferramentas dice qué criterio aplica de verdad en cada móvil.
- **CHANGELOG:** la entrada de la 6.11.7 estaba mal codificada y describía código que esa versión no llevaba; se reescribe en UTF-8 limpio con la nota de que solo llevó versión, README y CHANGELOG.
- **Sin comprobar:** iPhone real (lectura de fps, cartel plano con más de 3 compañeros, los 7 toques con el dedo); los umbrales de fps son conservadores y no están medidos en un iPhone.
## 6.11.7

**Personajes: el cartel plano fuera del tope de cuerpos 3D debía orientarse según el mundo y no girar con la cámara; el ahorro «Auto» debía funcionar en iPhone**

- **Cartel plano (billboard) fuera del tope de cuerpos 3D:** cuando hay más jugadores que el límite 3D activo, la imagen plana de apoyo debía conservar una orientación coherente con el marco del mapa en lugar de mirar siempre a la cámara.
- **Ahorro de batería «Auto» en iOS/WebKit:** Safari no expone el nivel de batería ni `navigator.getBattery()`, así que «Auto» debía evaluar el rendimiento de fotogramas real para activar el ahorro sin depender de APIs ausentes en iPhone.
- **Nota veraz:** esta versión solo llevó VERSION, README y CHANGELOG: el código descrito llegó en 6.11.8.

## 6.11.6

**Personajes: ya no dan vueltas alrededor de un nodo al girar la cámara; el ahorro de batería ya no recorta tanto los cuerpos 3D**

- **Cuerpos que daban vueltas alrededor del poste de un nodo:** cuando un jugador estaba a menos de 40 px de un nodo, el apartado para no taparlo se colocaba a la derecha y delante *de la cámara*, así que al girar el mapa el cuerpo parecía orbitar el poste. Ahora el apartado es geográfico (al este y al sur del poste) y solo gira con el mapa, como cualquier objeto anclado.
- **Ahorro de batería:** el modo ahorro limitaba a 3 los cuerpos 3D (el cuarto jugador y los siguientes pasaban a una imagen plana que mira a la cámara); ahora el ahorro sigue bajando fotogramas y la cadencia de animación pero conserva el tope de 6 cuerpos. En un móvil lento, sin ahorro, no cambia nada.
- **Comprobado:** con el jugador quieto y la brújula simulada al suroeste, la orientación dibujada de un personaje coincide con la dirección del suroeste del mapa en cámara a 0°, 90°, 180° y 270° (148°/35°/331°/205° medidos frente a 147°/33°/334°/206° esperados): en modo normal el marco es el del mundo, no el de la cámara.
- **Sin comprobar / pendiente:** el cartel plano de los jugadores fuera del tope sigue mirando a la cámara; en un iPhone el ahorro «Auto» no se activa nunca (WebKit no expone el nivel de batería ni el modo de bajo consumo), solo con el valor «Sí» a mano.
## 6.11.5

**Personajes que ya no andan al mover la cámara, orientados según el teléfono; número del nodo legible a vista de región**

- **Andar sin moverse:** la velocidad de cada personaje se calculaba con la escala métrica del punto apartado del reparto, que cambia con el zoom, y se inventaban metros: durante un pellizco «yo» llegaba a 4,38 m/s y andaba el 46 % de los fotogramas con el jugador quieto (un compañero, a 3,33 m/s). Ahora la velocidad sale de la posición real: con el jugador quieto, 0 m/s y 0 % de fotogramas andando aunque se pellizque, se rote o se aleje; con GPS en movimiento anda y gira hacia su rumbo.
- **Orientación:** el personaje ya no toma el rumbo de la cámara. Si anda de verdad, mira al rumbo del GPS; si está quieto, a la brújula del móvil (`webkitCompassHeading` en iOS, `deviceorientationabsolute` en Android, suavizada por el lado corto y con zona muerta de 4°); sin brújula, el último rumbo conocido y, sin nada, el norte. Tu móvil manda al latido el mismo rumbo que dibuja tu cuerpo, así que tus compañeros te ven mirar donde mira tu teléfono. Probado con rotación de dos dedos de 74° con el jugador quieto y la brújula al suroeste: orientación constante y 0 % andando. En iPhone la brújula solo llega si se concedió el permiso de orientación.
- **Número del nodo legible:** a vista de región la moneda mide unos 25 px y su número unos 12 px (disco del grupo con número, unos 31 px con 14 px), con tamaño acotado: no vuelve a ocupar una ría. Verificado por aritmética y una captura parcial.
- **Pins 3D de nodos lejanos:** la capa three de nodos arrancaba activada antes de montarse la capa de avatares; ahora arranca apagada y los pins 3D lejanos no se dibujan nunca (el contador de piezas fue 0 en todos los fotogramas medidos).
- **Ferramentas, botón cortado:** la fila «Tema de la pantalla» tenía cuatro botones en una sola fila y en móviles estrechos «De la misión» / «Da misión» se recortaba por el lado; ahora es una rejilla de dos columnas con botones de 44 px de alto y el texto se ajusta (medido a 360 y 390 px, en castellano y gallego, sin desbordes).
- **Brújula en iPhone:** no se añade ningún aviso nuevo: el permiso de orientación lo pide el flujo de permisos que ya existía (con un gesto, recordando la respuesta). Sin comprobar en un iPhone real.
- **Sin resolver:** que los nodos de la ruta se vean un instante al alejar un poco desde lejos de ella con el pellizco activo, y desaparezcan al soltar, no se ha podido reproducir en el banco de pruebas.
## 6.11.4

**Mapa: nodos y jugadores quietos al hacer y soltar el pellizco (medido con gestos reales y mapa real)**

- **Banco fiel al móvil:** móvil emulado (390×844, ×3, táctil, GPU), satélite y relieve reales sobre una zona de prueba, gestos de dos dedos con soltar de verdad (pellizco, rotar, arrastrar) y medida por fotograma de cada marcador. El banco anterior tenía el mapa negro y no ejercitaba el terreno ni el soltar, y por eso daba por buenos arreglos que en el móvil no lo eran.
- **Nodos «encadenados» que desaparecían al soltar:** durante el pellizco los nodos lejanos se dibujaban hasta 800 px fuera de su coordenada, apilados en fila, y al soltar se sustituían por un clúster en su sitio. El reparto dependía de la cámara (inclinación, rumbo, proyección) y solo se rehacía al soltar. Ahora el reparto es una función pura del zoom, escalonada por cuartos, sin depender de la cámara ni del gesto: cambios del conjunto de nodos con el mapa quieto, de 6 a 0.
- **Personajes que aparecían lejos y se pegaban a la ubicación al ampliar:** el apartado se mantenía constante en píxeles y se deslizaba; ahora solo se aparta desde el zoom 16 (antes 15), con aparición progresiva entre 16 y 16,5, en metros fijos. Por debajo de 16 los grupos con número se forman con un margen de peor caso de perspectiva (inclinación máxima de 60°), para que no se tapen con ninguna inclinación ni rumbo. Desvío respecto a la coordenada real por debajo de 16: de 75–117 px a 0 px, durante el gesto y tras soltar.
- **Personajes que se movían o giraban al soltar:** rotando en zoom 17,56 mi marcador saltaba unos 200 px al soltar; ahora gira en trayectoria continua y el compañero se queda a 0 px. El salto máximo por fotograma baja de 91 a 40 px.
- **Sin reproducir en el banco (sin tocar):** nodos muy ampliados a vista de Galicia y la ubicación propia en el agua a vista de región. Con el banco fiel, a zoom 8, 10 y 5,9 los nodos son puntos de pocos píxeles y la ubicación propia está a 0 px; hace falta el móvil real (WebKit, modo 2D o 3D, datos de la misión real).
## 6.11.3

**Mapa: nodos y jugadores se quedan en su sitio al hacer zoom**

- **Nodos desplazados a vista de región:** el reparto anti-solape de nodos (6.7.0) separaba en píxeles y lo convertía a metros: a zoom 8 un píxel son 225 m, así que los nodos se iban «a otros concellos». Por debajo del zoom 15 cada nodo queda ahora en su coordenada exacta (medido: 0 px de desvío a zoom 6, 8, 11 y 14).
- **Tu marcador lejos de tu sitio:** desde 6.7.1 (reparto) y 6.9.0 (racimo) tu marcador recibía el desplazamiento del grupo y a vista de Galicia aparecía a 40–335 px de tu posición; ahora está a 0 px a zoom bajo, igual que el de un compañero.
- **Compañero que se movía al ampliar y desampliar:** el plan de posiciones se rehacía durante el gesto con un desplazamiento en metros ya obsoleto. Ahora no se rehace durante el zoom: el desplazamiento se reescala por fotograma y se funde a 0 entre zoom 15,2 y 14. Saltos de más de 2 px por fotograma en un barrido: de 69 a 14 (el máximo baja de 172 px a 54 px). Queda un salto único al soltar el zoom con solape real.
- **Tamaño de los nodos:** por debajo del zoom 12 quedaban fijos (curva con la primera parada en 12, desde el mapa MapLibre); ahora se encogen de forma continua hasta un punto pequeño a zoom 8, y los nodos 3D hasta un 20 %.
- **Nodos amontonados a vista de región:** los que se taparían se agrupan en un único marcador con número, en el centroide real de sus miembros; al tocarlo se acerca el mapa a sus límites. Histéresis en el cambio de modo a zoom 15 (entra a 14,8, sale a 15,2) para que no haya saltos al cruzarlo.
- **Parpadeo de nodos 3D lejanos:** no se pudo reproducir con medidas en el banco de pruebas (0 cambios de visible a oculto en el barrido de zoom), así que esta versión no cambia esa parte; queda por medir en un móvil real.
## 6.11.2

**Diseño más limpio en Día, menos batería, dos fallos del ensayo de caos cerrados y el repositorio ordenado**

- **Día, Pizarra y Solpor:** Circuito con casillas y bordes que se ven; Eco rítmico con símbolos y botón de sonido legibles (icono propio); contador «N/13» limpio en todos los temas; discos de Mastermind legibles; ondas de Faros sobre el mar con colores propios; «Validar» del panel de herramientas con el acento del tema (antes texto verde pálido).
- **Batería y animaciones:** los pulsos decorativos (estado, trofeo, halo y sacudida de «usar objeto») pasan de infinitos a 3 repeticiones; todas las animaciones se pausan con la pantalla oculta; `transition: all` sustituido por propiedades concretas en cuatro sitios y sin desenfoque en los botones pequeños del laberinto de inclinación.
- **Avisos de cobertura:** sin anuncio doble para lectores de pantalla, el chip largo se corta con puntos suspensivos y el radio sale del tema.
- **Reloj del móvil (ensayo de caos, B1):** cada evento se corrige con su propio desfase (sello de creación) en vez de uno por tanda: un salto del reloj entre abrir un nodo y subirlo ya no suma hasta 25 minutos. Los móviles con el cliente viejo siguen como antes.
- **Mochila (ensayo de caos, B2):** al avanzar en línea, el móvil descuenta el objeto que el servidor ya gastó (era la causa del 100 % de las mochilas desajustadas: 50 de 96 en el ensayo reducido, 0 después).
- **Repositorio:** CONTRIBUTING.md, plantillas de issue y de PR, índice `docs/README.md` con los documentos offline antiguos archivados en `docs/historico/offline/`, resumen por serie en el CHANGELOG y notas de la 6.9.0 completadas.
## 6.11.1

**Arreglos del tema Día tras comprobar el diseño común a ojo**

- **Día:** el texto de «Abrir nodo» y de los botones «Comprar» y «Listo» de la tienda salía oscuro sobre azul (unos 2,9:1); ahora es blanco, como el resto del tema. El botón «Hacer foto y validar» del escáner QR pasa de 2,3:1 a blanco sobre verde.
- **Radar de chispas en Día:** el velo del panel de inicio era marrón y no dejaba leer el texto; ahora usa el fondo del tablero.
- **Código de respaldo:** el botón «Validar» pasa de naranja con texto pálido (contraste bajo en los cuatro temas) al acento del tema con su texto oscuro, y mide 44 px.
## 6.11.0

**Un solo lenguaje de diseño en menús, tienda y minijuegos; Pulso de hierro se fusiona con Simón**

- **Texto sobre el acento:** nueva variable `--theme-on-primary` (y `--theme-on-primary-soft`) en los siete temas, con contraste de 5,3:1 a 8,6:1. «Abrir nodo» y «Responder» pasan de 2,9:1 a 8,6:1 en Pizarra. Un test vigila que ningún tema lo pierda.
- **Componentes comunes:** `saga-lenguaje.css` con botón principal y secundario, chip, tarjeta y objetivo táctil de 44 px, y el contrato de qué variable usar para qué.
- **Pantallas migradas:** HUD, historia, preparación, crafteo, paquete de misión, aviso de instalar, fin de partida, ranking, hoja de minijuegos y tienda (el botón «Comprar» deja de ser amarillo fijo). Se quitan los parches de Día que ya no hacen falta.
- **Minijuegos:** los colores escritos a mano pasan a variables del tema (`--mg-*` en `mg-tokens.css`, derivadas del tema), con contraste comprobado en Pizarra, Brasa y Día. «Bien» y «mal» ya no se confunden con «aviso» en Brasa. Los colores que son parte del dibujo (mar de Faros, bombilla de Dinamo, confeti, fichas de Mastermind) quedan en una lista cerrada. Se corrige el color roto de la pieza de demostración del Mosaico.
- **Pulso de hierro:** se fusiona con Simón (Eco rítmico). Los nodos ya guardados se abren y se validan como Simón sin reescribir datos; ya no se puede crear uno nuevo. La evidencia antigua de Pulso se sigue aceptando. Un jugador a medias en Pulso reinicia ese nodo como Simón.
## 6.10.0

**Tiempos y clasificación más justos, juegos más llevaderos, tienda y fotos corregidas**

- **Tiempo de cada nodo:** cuenta desde que el jugador entra en el radio del nodo (la hora que manda el móvil), no desde que el latido lo ve a unos 90 m. Coleccionable, QR, mapa mudo y punto de control. La hora de victoria y el desfase del reloj viajan con el avance.
- **Clasificación:** «Dar por terminada» desde el panel ya no deja a nadie primero sin haber jugado: queda detrás de quien terminó jugando y no es apta para premio. El export añade las columnas `ajuste_admin_ms` y `terminada_por_panel`.
- **Sin GPS:** pagan todos los tipos de nodo (punto de control, QR, coleccionable, mapa mudo), no solo el punto de control.
- **Código de respaldo:** el precio queda fijo por nodo (1–3 min) en vez de moverse entre 60 y 100 s. Retroceder tras un salto con respaldo devuelve solo el cobro del nodo que se rehace.
- **Topes:** declarado y observado valen lo mismo, 30 min por nodo.
- **Juegos:** niveles altos de Simón, Circuito, Laberinto, Pulso, Radar, Trampa, Mosaico y Dinamo ajustados para que los complete gente normal; penalización común de 10 s por fallo; «sin sensor» baja a +25 s en Faros y Pulso (el servidor lo cobra igual). Pulso avisa cuándo fallas y Faros usa Frente/Derecha/Atrás/Izquierda. Laberinto con paredes a 8:1 o más con los colores del tema. Circuito dice «fallos» y «+5 s por celda». Cuenta las señales ya no repite la pista.
- **Tienda:** recomprar una pieza retirada por el admin ahora la da y la cobra una vez (antes decía «Ya es tuya»); botón «Comprar» de 44 px; precio sin duplicar; gallego «vexo»; retratos de Accesorios por tandas.
- **Fotos:** el servidor quita el EXIF y el GPS al guardar; la foto ligera sube también con 2G o ahorro de datos; el visor mantiene la foto que se está viendo; la linterna ya no marca encendida si falla.
- **Mapa:** miniaturas de unos 200 px (antes 720).
## 6.9.9

**Dar a mano el objeto de un nodo posterior entrega también lo de los nodos que se saltan**

- Al añadir desde la ficha el objeto de un nodo más adelante, el jugador pasa a ese nodo y ahora recibe también los objetos y premios de los nodos intermedios (una sola vez, sin duplicar lo ya recogido y sin tiempo), igual que con «+1 nodo». Antes solo se avisaba de que no se entregaban.

## 6.9.8

**«+1 nodo» entrega lo del nodo, tarjeta de campo del jugador, posiciones más honestas y juegos con mejor diseño**

### Admin: saltar, terminar y dar objetos
- **«+1 nodo» se comporta como si el jugador hubiera completado el nodo, salvo el tiempo:** entrega el objeto del coleccionable (en las 4 variantes que admite el editor), el premio de minijuegos y puntos de control, y evalúa los accesorios («N nodos» y «final de misión»), sin duplicar lo que el móvil ya había recogido. Antes, saltar un nodo con premio podía dejar al jugador bloqueado en el siguiente que exigía ese objeto.
- **Sin 5 minutos automáticos:** el tiempo lo elige el organizador en la confirmación (ninguno por defecto, el del código de respaldo, o una cifra). «← 1 nodo» y «Restaurar» devuelven lo cobrado por un salto anterior.
- **«Dar por terminada»** entrega lo de todos los nodos saltados, una sola vez, y concede los accesorios de final de misión.
- **«Dar objeto» de otro nodo** avisa de que mueve el nivel («pasa del nodo 2 al 5 sin tiempo…»).
- **Desbloqueables y estrellas** llevan id de operación (un reintento con la respuesta perdida no suma dos veces) y van por la cola local; cada acción de admin deja huella en el registro de partida; errores en español.
- **Cola local arreglada:** una operación guardada que se recargaba durante los reintentos ya no queda huérfana.

### Admin: tarjeta de campo y lista con prioridad
- **Ficha del jugador en tarjeta de campo:** chips de estado (presencia, minutos en el nodo, tiempo total), «+1 min» y «+30 s» con «Deshacer» 6 s, «Un nodo atrás / adelante» con la hoja de lo que se entregará y el selector de tiempo, «Dar objeto o accesorio…» con buscador (mochila, accesorios y estrellas en un solo sitio) y «Más».
- **Lista con prioridad:** resumen (jugando, necesitan atención, sin conexión, terminados), orden por atención, nodo con nombre, «+1 min» y «Ficha». Mensajes del panel con nombre en vez de id, y popup al tocar un jugador en el mapa.

### Equipo en poca cobertura
- **Compañero con hueco de cobertura:** el servidor lo marca «señal vieja» a 2,5 veces el intervalo de su latido y el mapa lo pinta atenuado (antes salía «en línea» en su último sitio). El popup dice «hace N s/min» con la hora real de la posición.
- **Latidos:** solo se salta uno tras 2 fallos seguidos; con 30 % de pérdida la frescura media baja de 62,8 a 53,6 s.
- **«Visto hace N min»** no se muestra con el compañero en vivo y es exacto.

### Juegos y diseño
- **Faros:** un barco señuelo ya no puede coincidir con el rumbo de salida (sumaba 15 s sin girar).
- **Punto de control sin GPS:** el simple también cobra y marca la penalización del respaldo.
- **Legibilidad:** contraste de «Abrir nodo»/«Ya casi» y de varios textos de juegos, toques de 44 px en los botones de cierre y las pestañas de la Tienda, y el aviso de cobertura ya no se solapa con otros chips.

## 6.9.7

**Admin con poca cobertura: sumar tiempo, cola de acciones y entrada más rápida**
- **Sumar o restar tiempo a un jugador** desde su ficha (+30 s, +1 min, +2 min, −30 s, −1 min o la cifra que quieras, con motivo opcional). Pide confirmación, no mueve al jugador de nodo, entra en el total del móvil y en la clasificación, y se puede quitar si fue un error. Pensado para «hizo el juego en 30 s, lo verifiqué y le falló algo».
- **Acciones del panel que no se pierden ni se duplican:** avanzar, retroceder, reiniciar, estrellas, inventario y tiempo llevan un id de operación; un reintento con la respuesta perdida no repite la acción. Si no hay cobertura, el cambio se guarda en el panel (sobrevive a recargar) y se envía solo, en orden, al volver la red, con el aviso «1 cambio sin enviar», «Reintentar ahora» y «Descartar». Con la sesión caducada se pausa sin perderse.
- **Panel más ligero:** la vista general baja de 93,5 a 14,4 KB (las fotos se piden aparte y se guardan en caché) y ya no se vuelve a pedir tras cada acción. A 3G el panel está listo en 1,7 s (antes 3,3 s).
- **Entrada en una sola ronda:** al entrar, el servidor devuelve la vista, los nodos, la configuración y el estado en vivo en una respuesta (`POST /api/admin/arranque`, con huellas para no repetir lo que no cambió); con red mala, de 6 a 4 rondas en frío y de 4 a 2 en caliente. Un panel viejo en una pestaña abierta sigue funcionando.
- **Vista en vivo adaptativa:** 15 s con buena red, 25 s con 3G, 45 s con 2G o ahorro de datos, sin apilar peticiones y parada con la pestaña oculta. En el mapa del admin, el tooltip dice «hace X s» y, pasados 90 s sin señal, el círculo se apaga y va a trazos.
- **Tests:** los de la lista de precarga ya no exigen un fichero que sirve una ruta del servidor.

## 6.9.6

**Offline y poca cobertura, ajustes y arranque más rápido**

### Offline y poca cobertura
- **Respuesta cortada a la mitad al abrir la app:** antes dejaba la pantalla en blanco aunque la app estuviera guardada; ahora cae a la copia guardada (jugable en ~1 s).
- **PWA instalada sin red, abrir `/`:** entra directo en tu perfil (la comprobación de datos guardados siempre decía que no).
- **Chip de cobertura** que parpadeaba con la red muerta: ahora se mantiene hasta el primer éxito. Los reportes de error de la propia caída ya no se disparan.
- **Portada vieja en caché tras una actualización:** al guardar una navegación se borran las copias de la misma ruta con otra dirección.
- **Textos:** cuota llena con un mensaje útil; la página sin caché sale en castellano o gallego con botón de reintentar (antes, en inglés); chip y tarjeta del nodo cuentan igual los avances pendientes.

### Ajustes
- **Login:** los textos que el organizador escribe (título, subtítulo, instrucciones) llegan al jugador. Un solo campo de subtítulo.
- **Idioma en caliente:** el botón «Acércate más · 71 m» cambia a gallego al momento.
- **Campos numéricos del panel:** vacío o con letras ya no se guarda como 0 (poner 0 en las fotos pide confirmación); radio, estrellas y precios se pueden vaciar al teclear y se validan al salir.
- **Modo ahorro:** una batería baja de otro día ya no cuenta (solo 30 min); si no se puede guardar, el botón lo dice; en iPhone no sale «Auto»; texto claro de lo que apaga.
- **Panel:** se quitan los campos de Mapbox, estilo, zoom e imagen de prólogo, que no hacían nada (el zoom además forzaba una recarga pesada a todos los jugadores); idioma de la misión; avisos de «se aplica al recargar»; valores por defecto de una sola fuente; cabecera de Ajustes a 320 px.
- **Contraste:** todos los textos medidos de Herramientas llegan a 4,5:1 en los tres temas (en Día, «Avanzado: guardar y sincronizar» pasa de 1,1:1 a 8,1:1). Botones de 44 px en Herramientas y panel.
- **El ajuste de un jugador no se hereda** al siguiente en el mismo móvil (posición y panel de preparar). Fecha de salida con basura da 400.

### Arranque y recursos
- **Orden de la precarga:** motor del mapa y tu personaje primero, luego el resto: el mapa con teselas sale unos 5 s antes a 4G.
- **Modelos 3D comprimidos** (−33 %, ~4 MB menos) con una sola compresión por modelo y arranque, servida desde memoria.
- **`react-dom/server` fuera del camino crítico** (−20 KB comprimidos en el arranque) y **datos de los gorros 3D empaquetados sin pérdida** (−45 KB comprimidos).
- **Iconos grandes** fuera del arranque, tras «Todo listo».
- **Fuga arreglada:** las fotos pendientes abrían conexiones de IndexedDB que no se cerraban; temporizadores del mapa y del chip se paran con la pantalla oculta.

## 6.9.5

**«Cambiar de jugador» vuelve a cambiar de jugador**
- **Arreglo del fallo de la 6.9.4:** el botón de Herramientas no cambiaba de jugador, porque al cerrar la hoja se cancelaba la navegación y la app volvía a recordar al jugador al repintar. Ahora olvida al jugador recordado, navega a la lista de nombres y no lo vuelve a escribir hasta recargar.
- **Pantalla final:** la salida ya no devuelve a tu perfil por la entrada directa; olvida al jugador y lleva a la lista.

## 6.9.4

**Salir de la app, puntos de control sin GPS, «Mezclar» y abrir la PWA en tu perfil**
- **Salir de la app durante un juego:** el umbral sube de 1,5 a 6 s, así que una llamada corta no cuenta. La primera salida larga de un nodo no se manda como sospecha de trampa (desde la segunda, sí). Los juegos de patrón rehacen el reto con la misma regla, y Caza-Señales devuelve al reloj el tiempo de una salida corta.
- **Punto de control sin GPS** (denegado o roto): «He llegado» sigue disponible, pero suma lo mismo que el código de respaldo del nodo (1 min por defecto), queda marcado como modo alternativo, el jugador ve el coste antes de pulsar y el servidor impone el precio aunque el cliente mande otra cosa.
- **Mosaico:** «Mezclar» y el reintento tras quedarse sin movimientos suman la penalización por fallo del juego (30 s por defecto) y se ve en pantalla.
- **Abrir la PWA instalada** entra directo en tu perfil si el servidor confirma la sesión de este móvil (`GET /api/jugador/sesion`). Sin sesión, con `?pin=` o con `?cambiar`, la lista de siempre. «Cambiar de jugador» olvida al recordado. No se enseñan nombres ajenos a quien ya tiene sesión.
- **Tests:** el del reloj del nodo ya no depende del reloj real (fallaba a ratos bajo carga).

## 6.9.3

**Integridad, antifallos, juegos y batería**

### Integridad y antifallos del servidor
- **Un corte de luz ya no deshace un avance confirmado:** antes de contestar «ok» a un avance, una compra o una foto, se confirma en disco (+1,3 ms por escritura en un PC).
- **Base de datos corrupta:** `quick_check` al arrancar; si falla, aviso claro y `/api/salud` en 503, sin tumbar el servidor. La salud mira ahora todas las bases, los ficheros clave y los hilos de fondo.
- **Cambiar la misión sin niveles desalineados:** una marca de «reindexado pendiente» se repite al arrancar si algo se corta entre dos escrituras, y un fallo al escribir `stages.json` ya no lo impide.
- **El premio no se pierde** si el móvil reintenta un avance interrumpido: el reintento completa el premio y `finished_at`.
- **Ficheros compartidos:** copia `.bak` al escribir y recuperación automática si el principal está ilegible o vacío. El registro de partida ya no puede tumbar un avance guardado.
- **Caducidad con guarda de reloj:** no borra fotos ni rastros en los primeros 10 minutos tras arrancar ni con la hora imposible o atrasada. Fotos de campo con fsync, y un barrido al arrancar que marca como perdidas las filas sin fichero.
- **Configuración:** si falta en la base se importa de `config.json` al arrancar. Comprobación de coherencia al arrancar y en `POST /api/admin/coherencia` (corrige solo un nivel mayor que los nodos).
- **Sesiones de admin:** candado al crear la sesión.

### Juegos, partidas y entrada
- **Jugador sin PIN asignado:** el login dice «pídele el PIN a la organización» en vez de «PIN incorrecto», sin gastar intentos.
- **Jugador borrado o renombrado a mitad:** `/api/advance` y `/api/game` rechazan con «unknown player» y el móvil dice «tu perfil ya no existe, avisa a la organización».
- **Si falla una pantalla:** «Cerrar y volver al mapa» y, tras el segundo fallo seguido, borrar las partidas de minijuego guardadas (con BORRAR). Las piezas de la app que no bajan dicen «No se pudo cargar esta parte» con botón Recargar.
- **Mosaico:** una imagen demasiado grande o de tipo no admitido da error al guardar la misión; la memorización inicial ya no se salta al salir y volver.
- **Faros, Trampa de palabras y reloj del nodo:** sin encendido solo al volver, sin repetir la última ronda ni castigo doble tras una llamada, y el reloj sigue con el almacenamiento lleno.
- **Entrada:** el permiso de movimiento se pide en un gesto que iOS acepta, un enlace directo lleva al PIN aunque no esté en caché, y una respuesta con otra forma ya no sobrescribe el paquete guardado.

### Batería y animaciones (se ve igual)
- **Portada «Misión cerrada»:** sombra fija y solo se anima la opacidad (−97 % de trabajo de la GPU).
- **Tu aro que late:** a 12 pasos por ciclo, −69 % de fotogramas de composición con el mapa quieto.
- **3D:** se salta la segunda pasada de dibujo si no hay carteles de nodos (−8 a −13 % de GPU por fotograma).
- **Modo ahorro:** pausa los latidos de adorno y apaga todos los desenfoques de cristal. Sondeos que paran con la pantalla oculta y reloj de la hoja a 1 despertar por segundo.

## 6.9.2

**Limpieza del repositorio: privacidad, README, tests estables y organización**
- **Privacidad:** se retira el documento de relevo de octubre (llevaba datos de la instalación) y se limpian del código, los scripts, los documentos y el registro de cambios el dominio de producción, el usuario del servidor, las IP enmascaradas y la referencia a la contraseña. El banco de pruebas del mapa usa un parque inventado. El script de avatares recibe el usuario y las IP por parámetro o variable de entorno; el simulador de carga recibe el servidor por `--base` o `SAGA_PUBLICO`.
- **`data/rechazos_de_avance.json`**, un fichero de estado que se generaba solo, deja de estar versionado y pasa al `.gitignore`.
- **Tests estables:** la prueba de sincronización deja de depender de esperas cortas (con muchos procesos a la vez se quedaban cortas), y las de PIN y hora de inicio dejan de depender del estado que otro test del mismo proceso dejara en el almacén.
- **README al día:** idiomas (solo castellano y gallego), tres temas, vista 2D y 3D con el gesto de inclinar, caducidad de fotos y rastros, entrada al panel y recuperar la contraseña, requisitos, cómo pasar los tests de JS y enlace a la guía de producción. Licencias y créditos del mapa en un solo sitio, sin TanStack Query, que ya no se usa.
- **Organización:** los documentos históricos (`TESTS.md`, `DECISIONS.md`, la auditoría de octubre y el plan de división de rutas) pasan a `docs/historico/` con su cabecera; las dos guías de jugador sueltas, a `docs/gameplay/`. `.gitignore` ordenado por secciones y sin duplicados.
- **Dependencias:** se quitan `husky` y `lint-staged` del frontend (el gancho llamaba a un script de tests que no existe y no había configuración), `Jinja2` (la app no lo usa) y el `httpx` repetido de los requisitos de desarrollo. La versión del frontend se alinea con la de la app.

## 6.9.1

**Personajes más finos y ligeros, entrada al admin, offline y ahorro, sin inglés**

### Mapa
- **Aro del suelo en 3D más discreto:** más fino y semitransparente, sin canto blanco (una malla menos por jugador). El tuyo es algo más ancho y casi opaco; el de quien está sin conexión, más tenue (antes no se atenuaba en 3D).
- **Racimo de retratos en 2D menos geométrico:** va algo girado (8°-22°, fijo para cada grupo) para evitar filas de regla. Sigue sin solaparse.
- **Reparto más ligero:** no se rehace si no cambia nada de lo que lo decide, y con el mapa en movimiento se rehace como mucho cada 0,4 s. Con 10 juntos en 3D baja de ~52 a ~34 ms (z16,5) y de ~82 a ~52 ms (z19).

### Temas, textos y accesibilidad
- **Tema Día:** el prólogo, el uso de objetos, la brújula sin mapa y la pantalla de bloqueo usaban blanco sobre blanco; ahora usan los colores del tema.
- **Pantalla de error de carga** con texto humano y botón «Reintentar» (también en el login). Los textos técnicos («Load failed», «HTTP 502») ya no se ven.
- **Textos fijos en castellano** de la mochila, la cámara, el escáner, las cargas y los botones del mapa, ahora en castellano y gallego.
- **Hojas** (mochila, herramientas, clasificación): nombre accesible, foco al abrir y al cerrar, y Escape. Botones de cámara, visor de fotos y escáner QR a 44 px.
- **Sin inglés:** el servidor y la app solo admiten castellano y gallego. Quien tuviera inglés guardado cae al castellano.
- **Prólogo vacío** (o con «PUT …») ya no se abre.

### Entrada y panel de administración
- **Entra solo** si la sesión sigue abierta. La sesión se renueva con el uso (tope de 12 h), con casilla «Mantener la sesión» y aviso 5 minutos antes de caducar.
- **Bloqueo más justo:** un dispositivo reconocido (cookie firmada de 90 días) tiene 10 intentos con espera creciente y como mucho 1 h de bloqueo; un desconocido sigue con 5 por IP y hasta 24 h, y hay un techo por IP que la cookie no se salta. El login dice «te quedan N intentos».
- **Mensajes correctos** para contraseña incorrecta, servidor reiniciando (502/503/504), servidor ocupado, origen rechazado y sesión caducada. Ver u ocultar la contraseña y campo de usuario para el gestor de contraseñas.
- **Cambiar la contraseña** cuenta los intentos fallidos. Recuperar una contraseña perdida (`ADMIN_RESET`) queda documentado y ya no se repite en cada arranque.
- **Abrir `/admin` en el mismo móvil ya no borra** la cola de envíos ni el paquete del jugador (`Clear-Site-Data` solo limpia la caché).
- **Panel más ligero** (el paquete principal baja de 608 a 138 KB), registro de partida en páginas de 200 filas, y avisos cuando el servidor descarta perfiles o fotos, o cuando OSRM/Overpass no responden. El servidor valida coordenadas, radios y zoom, y reset o restaurar nodo dan error con un id que no es de un jugador.

### Offline y poca cobertura
- **Clave de misión caducada:** la cola de envíos se queda guardada y el chip dice «Tu acceso ha caducado · entra de nuevo desde la portada» en vez de «Sincronizando…» para siempre.
- **Almacenamiento lleno:** guardar en caché ya no hace fallar una petición que sí llegó. Fotos de nodo, relieve y edificios tienen tiempo límite.
- **Rechazo `not_opened`:** el móvil baja al nivel del servidor en el siguiente refresco y el texto «ábrelo y vuelve a superarlo» pasa a ser cierto.
- **Tienda:** una compra cuya respuesta se pierde ya no acaba diciendo «ya no se puede comprar».
- **La cola sube también con la hoja del nodo abierta**, y corta las demás tandas ante un error de red o de estado.
- Aviso de coste en datos móviles en la pantalla de carga, aviso de «sin espacio» para mochila y fotos, y el paquete de misión reintenta con tiempos más largos.

### Ahorro de recursos
- **Servidor:** no comprime los modelos 3D ni los lotes de mapa (ya vienen comprimidos) y usa nivel 6 para el resto. `/api/game` reutiliza la huella de nodos.
- **Móvil:** en la guía sin red cuenta solo la cola (no lee la misión entera cada 5 s); el puente de idioma usa un índice con memoria; el almacén local no reescribe si no cambió; mochila y mesa no se repintan sin cambios. Animaciones infinitas respetan «reducir movimiento».
- **Modo ahorro:** apaga también el desenfoque de cristal. En iPhone, Herramientas avisa de que el automático no existe (Safari no da la batería).

### Datos
- **Rastros GPS:** caducan a los 30 días como las fotos de campo, con el interruptor apagado hasta que el organizador escriba BORRAR (`SAGA_CADUCAR_RASTROS=1` o ajuste con confirmación). Hay un recuento de lo que se borraría.

## 6.9.0

**Retratos solo con su foto, el tuyo late, y juntos en racimo (no en fila)**

### Mapa: jugadores
- **Retratos (2D y 3D de lejos):** cada jugador es solo su círculo con su foto, centrado en su punto, sin punta, sin aro ni flecha en el suelo y sin aura (solo queda la naranja del modo prueba).
- **El tuyo late:** un aro de tu color parpadea alrededor de tu retrato para distinguirte. Es animación CSS de un marcador: no repinta el mapa. Cambia con el zoom y la perspectiva, y se esconde cuando llevas cuerpo 3D.
- **Juntos en racimo:** los que se taparían, tú incluido, se colocan en triángulo, rombo o panal, nunca en fila. Sin solaparse, pegados a su sitio y sin tapar nodos. También los cuerpos en 3D de cerca.
- **Hasta 10 juntos se ven todos.** Solo con más de 10 sale el icono con el número.
- **Si el racimo entero no cabe** (encima de una moneda o entre dos nodos), se aparta lo justo.
- **Las anclas siguen cada fix al andar:** tu muñeco ya no se queda atrás.
- **Las líneas finas solo desde z19 de verdad.** Antes salían desde 18,75.
- **Abanico:** los que van en él no gastan plaza de cuerpo animado. Tocar una foto no cierra el carrusel, y la tira se desliza sin mover el mapa. Antes de mandar a alguien al abanico se busca sitio hasta 8 cuerpos (antes 14).
- **Calidad del móvil:** un móvil que no aguanta el escalón de arriba ya no lo reintenta sin parar; la espera se duplica con cada bajada.
- **Reparto más ligero:** la perspectiva se guarda por celdas y solo se miran los nodos y jugadores cercanos. Con 10-15 juntos entre nodos baja de unos 250 ms a 50-150 ms en el PC.
- **Teselas:** la tesela en blanco que da el servidor fuera de la zona de la misión ya no se guarda en caché.

### Auditoría 11/11 y decisiones del organizador
- **Clave de misión de 7 días:** la cookie caduca de verdad en el servidor tras 7 días sin usarla (antes 24 h, y solo en el navegador). Las cookies del formato viejo valen solo durante un plazo de gracia.
- **«OK» con apertura:** el aviso «OK» solo supera un nodo si el jugador lo abrió, llegó a él o juega en modo prueba. Cualquier apertura, también la de la hoja, deja constancia. Desde la consola ya no vale. Sin red va por la cola con el mismo criterio.
- **GPS en zona rural:** lejos del nodo se usa la ubicación barata (wifi o antena). Si una lectura fiable te deja a 250 m o menos del nodo, el seguimiento pasa a preciso al momento.
- **Mapa mudo:** los nodos de «mapa mudo» no se pasan al filtro de casas, porque el hueco sin casas alrededor del nodo delataba dónde estaba.
- **Entrada:** «PIN incorrecto» solo si el servidor dice que el PIN no es ese. Sin red o con el tiempo agotado se dice lo que pasa, y si hay demasiados intentos se dice cuánto esperar.
- **Acceso perdido:** cuando el servidor dice que el móvil ya no tiene acceso (401 por la clave, 403 por la sesión), las fotos y la cola lo tratan como tal.
- **Laberinto:** los niveles 4 y 5 ya son de verdad de 15×15 y 17×17 (antes el tope era 13), y la bola no se desliza al volver al inicio.
- **Caza-Señales:** el dedo ya no cae en el hueco cuando se retira la señal, y se admite «sin señales falsas» (0).
- **Destello y cuenta atrás:** esperan con la app oculta, también si arrancan ya ocultos.
- **Modo ahorro:** el latido se reprograma al cambiarlo (desde Herramientas o con la batería por debajo del 20 %).

### Por dentro
- **Apertura del nodo con el avance:** el móvil recuerda cuándo se abrió cada nodo (`abierto_ms`) y lo manda con el propio avance, por red o por la cola, porque el evento `node_opened` sube cada ~30 s y un juego rápido se supera antes de que llegue. El servidor lo guarda junto a aperturas y llegadas para decidir si vale el «OK».
- **Caza-Señales:** sus reglas pasan a un módulo sin React que prueba `tests/js/auditoria_11_11.cjs`; el 0 vale como valor de `echo_ratio` y `echo_penalty_s`.
- **Pruebas nuevas:** `test_auditoria_11_11`, `test_ok_exige_entrada_11_11`, `test_cookie_de_mision_caduca_11_11`, `test_racimo_11_11` y sus equivalentes en `tests/js`.

## 6.8.1

**Jugadores en el mismo sitio sin taparse y gesto 2D/3D**
- **Mismo sitio con el GPS bailando:** cada jugador (tú incluido) tiene un ancla que solo se mueve con un salto mayor que el doble de su ruido de GPS o con dos fixes seguidos fuera de él (andando). Antes, parados juntos, cada latido rehacía el reparto y los marcadores se cruzaban y tapaban (3 compañeros en 2D z19: solapes en 24 de 24 muestras; ahora 0).
- **Retratos en 2D de cerca:** la separación se mide también con el alto de la chincheta, para que la de abajo no tape la punta de la de arriba.
- **Gesto de inclinar:** al soltar, el modo sigue a la cámara: en 3D por debajo de 20° pasa a 2D, en 2D por encima de 15° pasa a 3D, y el botón cambia con él. El 2D queda siempre plano del todo.

## 6.8.0

**En 3D se ve a todos como personaje**
- **Todos como personaje en 3D (z≥16):** el tope de cuerpos animados por calidad del móvil (3/6/10) ya no deja a nadie en retrato redondo. Los que pasan del tope se pintan con una imagen fija de su propio personaje (horneada una vez por aspecto, dos triángulos), del mismo alto y con su aro, y entran en el reparto como un cuerpo más: no tapan nodos ni a otros jugadores.
- **Carrusel solo si no hay sitio:** quien no tiene hueco cerca de su sitio sin tapar un nodo u otro jugador va a un abanico de fotos apiladas («+N») en un hueco libre; al tocarlo se abre como carrusel que se desliza con el dedo. Tú nunca vas al abanico. En 2D y por debajo de z16 no cambia nada.
- **La calidad vuelve a subir:** tras 12 s seguidos con buen ritmo (y nunca antes de 30 s desde la última bajada) sube un escalón, hasta la calidad de partida o la fijada a mano.

## 6.7.1

**Jugadores en 3D de cerca, separados y sin tapar nodos**
- **3D a z≥16:** los jugadores ya no se reparten en un corro de 2,2 m en el suelo (mucho menor que un cuerpo en pantalla), que apilaba cuerpos y retratos sobre los nodos. Ahora cuerpos 3D y retratos (de quien no tiene cuerpo) se colocan en pantalla uno a uno, en el sitio libre más cercano al suyo, sin taparse ni tapar ningún nodo, y sin agrupar nunca: se ven todos.
- Medido con 10 casos a 3D z16,5: con 6 compañeros, retratos sobre nodo 93 → 3, retratos sobre retrato 30 → 0, cuerpos montados 29 → 0; con 10, 187 → 21, 150 → 1 y 30 → 0. A z<16 nada cambia.
- **Conocido:** los cuerpos quedan algo más lejos de su sitio (unos 4,5-4,9 cuerpos) porque los nodos ocupan el centro; con 10 jugadores, algún retrato puede quedar medio cortado en el borde de la pantalla.

## 6.7.0

**Nodos como monedas en 2D, nodos 3D adaptados al inclinar y nodos juntos en arco**
- **2D (mapa sin inclinar):** el nodo es una moneda sin poste ni peana, centrada en su punto, con su número: el actual más grande y con halo, el siguiente normal, los pendientes más pequeños y apagados y los hechos grises con un ✓ verde. Con el mapa inclinado (desde unos 13°) vuelven los nodos 3D con poste, con un solo cambio de diseño, sin fundidos ni repintar el terreno.
- **Nodos juntos:** los que se taparían se abren en arco compacto alrededor de su punto, como mucho ~1 moneda de su sitio real; los de menos de 3 m, que antes se escondían, se ven todos. Los de Mapa mudo no se mueven, para no delatar su punto.
- **Retratos:** esquivan la moneda (2D) o el poste (3D) de los nodos, y el propio se aparta de la moneda; el plan de nodos y retratos se rehace junto al soltar el mapa.
- **Seguridad:** `minimatch` (sólo herramientas de desarrollo) pasa a 11.0.5 por un aviso de denegación de servicio.
- **Pendiente conocido:** con el mapa muy inclinado y alejado (z15,5) y muchos nodos apilados, algún retrato aún puede quedar sobre un poste; y el retrato propio puede rozar la moneda en 2D.

## 6.6.0

**Retratos en arco compacto sin líneas, limpieza de textos y del catálogo, y temas Día y Solpor pulidos en los juegos**
- **Retratos:** cada grupo se queda pegado a su sitio en una corona compacta (casi tocándose); si tapa su propio nodo, se abre en arco hacia el lado libre, con como mucho un paso pequeño de desplazamiento. Evita los bordes, el HUD y la tarjeta de abajo; tapar un poco la moneda de un nodo vecino se tolera. Sin líneas finas salvo desde z19. Al cambiar la vista, los retratos saltan a su sitio sin cruzarse.
- **Catálogo:** fuera del panel Desafío de audio y Relevo de equipo (con aviso «cámbialo por…»; siguen funcionando en nodos viejos). Un nombre por juego en todas partes (Chispas, Dinamo, Faros, Punto de control, Pegatina QR); las cuatro fichas QR son una «Pegatina QR» con tipo, conservando sus ids.
- **Textos sin repetir:** una regla corta por juego que también lee la Guía (la de Dinamo ya explica sus 3 fases); «+1 min» sólo en el botón; «¿Atascado?» una vez; sin leyenda fija en Mastermind; estrellas sólo en la tienda; Misión completada sólo con la cifra; el «?» abre la Guía y la Mochila tiene Objetos y Mesa; el personaje se cambia en la tienda.
- **Código muerto fuera:** los modos antiguos del reto de movimiento (unas 900 líneas; un nodo viejo se juega como Dinamo), fichas planificadas sin pantalla, el id `shake_antenna_charge` del registro (con desvío para nodos viejos), los textos de Simón y la librería `@tanstack/react-query`. jszip ya no va en la caché del jugador: se pide al descargar las pruebas de campo.
- **Temas:** en Día se leen el título del Desafío de audio, el «BUSCANDO» de Caza de rumbo, el marcador de Chispas y la esfera de Dinamo; Solpor revisado en los 17 juegos.

## 6.5.1

**Retratos que se tapan menos**
- **Dos corros cercanos se juntan:** tras colocar las coronas se comprueba en pantalla si un retrato de un grupo tapa a uno de otro; si es así, se juntan y se recolocan (con más de 6, un icono con el número).
- **Los retratos se apartan del nodo:** si caen a menos de un ancho del punto de un nodo, el grupo se aparta y la línea fina sigue llevando a cada uno a su sitio (los de Mapa mudo no cuentan, para no delatar dónde están).
- **La corona se recoloca al girar o inclinar el mapa.**
- Medido en el mapa real (100 casos): retratos que se tapan, de 7 a 3; retrato sobre el punto del nodo, de 72 a 3. En simulación, 0 solapes con dos corros cercanos (antes, 10 %).

## 6.5.0

**Tres temas (Pizarra, Día y Solpor) para toda la app, retratos en corona, tienda al instante y pantalla de carga ordenada**
- **Temas:** un solo juego de colores (`--s-*`) con tres temas completos: Pizarra (el de siempre, por defecto e idéntico), Día (claro, para pleno sol) y Solpor (atardecer na ría). Lo elige el organizador en Ajustes y cada jugador puede cambiarlo en Herramientas («Tema de la pantalla», guardado en su móvil). Lo siguen la app del jugador, los juegos, el mapa (ruta, guía, radio y chinchetas, sin repintar el terreno) y el panel de admin. Unos 2.000 colores escritos a mano pasan al tema, y un test impide añadir nuevos.
- **Retratos en 2D:** los compañeros juntos se abren en corona alrededor de su punto, con una línea fina a su sitio real, para que se vean las fotos.
- **Tienda:** el muñeco ya no gira ni se balancea solo; el estudio 3D se guarda al cerrar (reabrir pasa de ~0,4 s a ~0,1 s; no se guarda en modo ahorro ni en móviles de 2 GB o menos, y se suelta tras un minuto en segundo plano) y la primera apertura compila en paralelo (de 3,3 s a 1,4 s).
- **Mochila:** el primer toque ya no se congela creando el sonido (de 0,8 s a ~0,15 s).
- **Pantalla de carga:** fuera la pastilla suelta: la barra se llena en verde con «Todo descargado ✓ · N MB» (y la cuenta atrás, si hay hora de inicio); «Preparando el mapa…» se ve avanzar; logo, orden y créditos pequeños; funciona en los tres temas.
- **Aviso falso tras actualizar:** con la página vieja corriendo y la versión nueva ya bajada, la comprobación final decía «Falta por bajar: app N»; ahora decide con la página guardada. Los avatares ya no cuentan como «app» que falta y, si de verdad falta algo con red, se baja en la propia pantalla de carga.

## 6.4.2

**Panel de admin más claro y sin fallos de maquetación**
- **Claridad (con el color de siempre):** barra lateral en una columna con icono y texto y la sección activa marcada; el panel abierto ocupa toda la altura (se oculta la barra de nodos); tablas y rellenos más apretados.
- **Arreglos:** Novedades muestra la versión publicada (de /api/version); «nunca conectado» en vez de «visto hace 20763 d»; «Nodo N de M» ya no se corta en Jugadores; los botones de guardar de Jugadores y Ajustes son un pie sólido; la etiqueta de versión no pisa los botones; la barra de la ruta no corta «Desnivel» en el móvil; filas de Actividad normales a 390; «Jugadores» va directo en el móvil; título y subtítulo por defecto «Control de misión» y «Panel de la misión»; «chincheta/chinchetas» según el número.
- **Mapa del constructor:** usa el mismo satélite que el jugador; fuera las etiquetas de Carto que pedían clave («API KEY REQUIRED»).

## 6.4.1

**Mapa mudo con pista sin red, sin manchas negras y paquetes de la app en la caché de Cloudflare**
- **Mapa mudo:** la pista frío/templado/caliente la calcula el móvil con el GPS, también sin red (el paquete del nodo lleva las celdas de cada banda en hash con sal; el punto real no viaja), y sale por defecto si el nodo no tiene pista de texto ni foto. Se ve como un termómetro de tres tramos con una frase corta (elegido por el organizador) y sólo mientras se busca: con «Abrir nodo» desaparece.
- **Nodos apilados:** de cada grupo de nodos a menos de 3 m se pinta uno (el que toca, si no el siguiente pendiente, si no el último hecho); en Mapa mudo se pintaban todos y sus sombras sumadas daban una mancha negra. La sombra de la peana es más pequeña y suave.
- **Caché de Cloudflare:** los paquetes de la app con huella en el nombre (`*.js|css` de `/assets`) salen con `Cache-Control: public, max-age=31536000, immutable`.

## 6.4.0

**Retratos con la foto del jugador, juegos mejorados, descarga cacheable y la app abre aunque caigan los servidores**
- **Retratos:** en el mapa, la ficha y la clasificación sale la foto de perfil del jugador; sin foto, una silueta en su color (nunca la cara del personaje 3D). Ya no se bajan las 10 caras de personaje.
- **Juegos:** Cuenta las señales encadena de 1 a 3 preguntas por jugador (2 en N2, 3 en N3, configurable); Dinamo N3 en 3 fases de 18 s (lento, rápido, lento) con la fase en pantalla; en Pulso cada fallo suma 5 s; Mosaico N3 enseña cómo girar y soltar; Interrogatorio con un ejemplo resuelto en las reglas; Balanza N3 con las 18 bolas en 6 columnas; Mastermind N2-N3 en 1 ronda de 5 símbolos con resultado tras cada intento; Matriz N3 al revés con destello de 420 ms y respuesta por casilla.
- **Antitrampas:** un salto único de más de 1 km a velocidad imposible con GPS preciso se anota a la primera (el GPS manual o de depuración sigue sin contar).
- **Descarga en el punto de encuentro:** el lote de teselas se pide por GET versionado (`/api/teselas/lote/<versión>`) y sale inmutable cuando está completo, para que lo guarde la caché de Cloudflare (con un lote incompleto, `no-store`). Sigue el POST para servidores viejos.
- **Si caen los servidores:** quien ya descargó abre la app guardada (también con la página 530 de Cloudflare), juega y sube todo al volver; con el servidor colgado o lento, entra con lo guardado a los 16-21 s en vez de 34; la puerta de la clave no deja la pantalla vacía más de 3 s; un 502-599 de la pasarela cuenta como «sin cobertura».

## 6.3.0

**Guía inteligente, guiado más claro, ahorro que ahorra y juegos más pulidos**
- **Guía inteligente:** la línea bajo el botón grande dice qué hacer ahora según el estado (camino al nodo, dentro del radio, reglas, sin red, terminada…) con un «?» que abre la Guía; la Guía de la mochila muestra «Ahora», «Después» y los pasos del nodo; el «?» de cada juego abre su ficha sin cerrar el juego ni tocar el reloj. Textos en es/gl/en.
- **Guiado:** la línea de guía ya no vuelve hacia atrás (hasta 56 m) al seguir la ruta por calles; flechas también en la línea a trazos y con el mapa alejado; el tramo sin camino conocido va punteado y lo avisa sólo si de verdad no hay camino cerca; por calles desde 60 m. Flecha de rumbo nueva: un cono suave del color de cada jugador, y chevrones blancos translúcidos.
- **Modo ahorro:** nodos 3D a 10 fps, avatares en calidad baja y latido cada 60 s (andando, unos 18 % de CPU frente a 32 %, y la mitad de datos).
- **Juegos:** el reloj ya no corre en las reglas de Dinamo y Faros; N3 más difícil (Mosaico con piezas giradas y «Soltar la pieza», Chispas con 40 señales y dobles, Matriz al revés, Dinamo en 4 fases de 20 s); las reglas avisan de que sin sensor se juega con botones por +1 min; Cuenta las señales da pista al tercer fallo; Faros dice los segundos de su nivel; el «+1 ★» no sale en modo prueba.
- **Diseño:** Herramientas no salta al abrirse; sin aviso falso de «Sin cobertura» cuando sólo tarda el servidor; sacudida al fallar en Trampa; las hojas ya no desplazan la pantalla; el título del juego no se repite; «Pelayo» en la tienda; sombra y peana de los nodos más asentadas.
- **Textos:** mayúsculas respetadas por el puente de idioma, gallego corregido («Achégate», «sen conexión», «caselas», «preme»…) y «travesía» pasa a «ruta».

## 6.2.4

**Transiciones sin golpes, reloj quieto en las reglas de Dinamo y Faros, y menos batería andando**
- **Batería:** con el GPS en modo seguir, cada posición (1 por segundo andando) lanzaba un vuelo de cámara a zoom 17 que repintaba el mapa sin parar y te devolvía a ese zoom aunque te hubieras alejado; ahora el encuadre forzado vale sólo para la primera posición. Además, cada `styledata` reaplicaba 9 propiedades de diseño de los nodos (unas 13 llamadas por segundo, cada una repintando); ahora sólo se cambian si son distintas.
- **Dinamo y Faros:** el reloj del nodo ya no corre en la pantalla de reglas (como ya pasaba con Pulso, Mastermind y Eco).
- **Transiciones:** la tienda y la ficha de un compañero se cierran con su animación también con Atrás; el muñeco de la tienda ya no cambia de tamaño al cambiar de pestaña (panel de alto fijo); el pulso dorado espera a que la hoja del nodo termine de irse.
- **Herramientas:** los dos «Avanzado» pasan a «Avanzado: guardar y sincronizar» y «Avanzado: modo prueba».

## 6.2.3

**Ropa desbloqueable más clara, precios más justos y un vocabulario más ordenado**
- **Tienda:** las muestras de color bloqueadas llevan candado grande y el precio escrito; la tarjeta de cada conjunto dice «✓ Completo» o «🔒 Te falta: N ★» según lo que ya tengas; el calzado se puede bloquear (claves `calzado:1` a `calzado:8`; por defecto todo libre, y quien lo lleva puesto o lo ganó no pierde nada).
- **Precios por defecto:** ropa, pelo, calzado y gestos a 2; objetos a 4; casco, hacha y gaita a 6; monteira y maza a 5 (un conjunto caro cuesta unas 12 de las 13 estrellas de una partida). Los precios que ponga el organizador mandan siempre, y desde ahora el panel ya no congela los de serie al guardar. Botón «Precios de serie» en Estrellas para volver a los nuevos (los precios ya guardados no se pisan solos).
- **Panel de admin:** sección «Colores de calzado» en Catálogo y Estrellas; el catálogo oculta lo que la tienda no muestra (gafas, buff, gorra y gorro); «Ajustes de la misión» pasa a «Ajustes» y «Simular» a Ajustes como «Simular (pruebas)».
- **Vocabulario:** «checkpoint» y «punto de control» pasan a «Llegada» o «Nodo» y «etapa» sale de la pantalla del jugador (sin tocar ids ni datos guardados).
- **Registro que sobrevive a los despliegues:** `logs/saga-eventos.log` en los datos (512 KB x 4) con los rechazos del antitrampas, excepciones y respuestas 401/403/409/422/429/5xx o de más de 3 s, sin evidencia ni coordenadas. Un zoom o centro del mapa inválido ya no dice «guardado» (400 con mensaje).
- **Mantenimiento:** 66 errores de eslint de scripts arreglados y una prueba intermitente estabilizada.

## 6.2.2

**Estrellas claras y menos cosas liosas**
- **Estrellas:** «★ N» sobre el botón de la tienda en el mapa; en la tienda, texto fijo «Ganas ★ al superar cada nodo. Gástalas en lo bloqueado 🔒» (con saldo 0: «Aún no tienes estrellas: supera nodos»); candado y precio en las muestras de color bloqueadas; «Ya es tuya: X · te quedan N ★» tras comprar; «+1 ★» en el «¡Superado!» de la hoja. Ya no depende de un `title` que no se ve con el dedo.
- **Un solo «Permitir»** cuando falta un permiso; «Seguir sin eso» ya no queda fuera de la pantalla a 360x740 (el resumen de descarga se esconde mientras haya permisos pendientes).
- **Respaldo discreto:** «¿Atascado? Escribe el código…» pasa de barra amarilla a una línea pequeña y apagada.
- **Herramientas:** «Guardar progreso», «Sincronizar» y «Modo Prueba GPS» van en «Avanzado», plegado.
- **Elección de personaje:** «Cámbialo cuando quieras en «Tienda de ropa»»; el contador de uso pasa a «👥 3».
- **Tienda:** colores agrupados (neutros, azules, verde, cálidos, tartanes); «A la carrera» pasa a «Naranja y negro» y los conjuntos casi iguales se juntan (19 a 16).

## 6.2.1

**Primera entrada tras actualizar y salir de la tienda**
- **Pantalla gris tras actualizar:** al pasar de una versión a otra, la pantalla de carga borraba los paquetes viejos mientras la página vieja seguía abierta y los necesitaba (mapa, clasificación, mochila, ficha…), que daban 404: todo en gris y sin botones hasta salir y volver a entrar. Ahora no se poda con una página de otra versión abierta (se hace en la carga siguiente) y el service worker nuevo guarda una copia temporal de los paquetes viejos (~7 MB), que también protege a quien salta desde la 6.1.3.
- **Salir de la tienda llevaba al login:** el menú de gestos y la tienda se abrían y cerraban a la vez y el `history.back()` de uno se llevaba la entrada del otro; ahora los saltos hacia atrás se juntan y la tienda conserva su entrada (× y Atrás vuelven al jugador).
- **Mapa:** si el calentamiento de zoom se cortaba a mitad, el lienzo se quedaba transparente; ahora se restablece siempre.

## 6.2.0

**Tienda con el personaje grande, «¡Superado!» en la hoja, pulso dorado y mucho más mapa sin red**
- **Tienda (versión 2 elegida por el organizador):** sin peana, el personaje ocupa todo el ancho y sigue por detrás de un único panel de pizarra ordenado por uso (categoría, lo elegido, cartas, precio, «Listo»); la compra va en una fila y desaparece el aviso rojo repetido.
- **«¡Superado!» dentro de la hoja** para todos los minijuegos: sello, anillo dorado, confeti, tiempo del nodo y penalización (1,7 s, se cierra al tocar).
- **Pulso dorado al completar un nodo:** al cerrar el «¡Superado!», tres anillos dorados a ras de suelo desde la base del poste. La celebración que había no se veía (se dibujaba con más retraso del que duraba).
- **Mapa sin red:** z18 en todo el corredor de la ruta (no sólo junto a los nodos) y más margen en z13-z17; el mapa nunca pide z19 (amplía z18). Las teselas que no están se cortan a los 8 s para no bloquear a las guardadas.
- **Carga:** «Preparando el mapa…» con el tiempo de la estación visible; al final «Todo descargado ✓ · N MB» comprobado en la caché y cuenta atrás hasta el inicio si hay hora; la comprobación va por tandas (de casi 2 min a ~1,5 s) y nunca retiene más de 6 s.
- **Login:** botón «Pegar el PIN».
- **Retoques:** «Buscando señal…» con GPS viejo; Trampa marca la buena en verde y el «+30 s» sólo en la ronda fallada; medallas más grandes en Misión completada; ficha de editar jugador del panel que se salía; foto de la ficha del jugador que pisaba la × a 360.

## 6.1.3

**Revisión de mapa, gestos, offline y web app**
- **Chinchetas tras completar:** al superar un nodo, el hecho y el nuevo en juego a veces se quedaban sin chincheta hasta recargar (MapLibre avisa de las imágenes que faltan después de pintar). Ahora se resuelven con `setMissingStyleImageResolver`.
- **Atrás de Android:** con la tienda, el menú de gestos o la ficha de un compañero abiertos sacaba de la partida; ahora los cierra, igual que su ×.
- **GPS sin posición fiable:** el botón decía «Abrir nodo» y debajo «Acércate»; ahora explica que se puede abrir igual por falta de posición fiable.
- **Versión nueva a media ruta:** el móvil se bajaba la versión nueva en segundo plano al arrancar porque el vigilante miraba la ruta antes de cargar la partida; ahora espera a saberlo y sólo comprueba `/api/version`.
- **Sin red al abrir la app instalada:** cada service worker nuevo pisaba la página guardada con el HTML de la versión nueva sin sus paquetes (podía abrir en blanco sin red); ahora `/` sólo se baja si no hay ninguna guardada.

## 6.1.2

- **Chispas:** al acabarse el tiempo las chispas se apagan; antes se quedaban dibujadas detrás del cartel «Tiempo agotado».

## 6.1.1

- **Pegar la clave de misión:** el botón «Pegar la clave» sólo salía si el navegador permitía leer el portapapeles, y en algunos móviles no aparecía. Ahora sale siempre; si el navegador no deja pegar con el botón, explica cómo pegar a mano (mantener el dedo sobre las casillas y elegir «Pegar»).

## 6.1.0

**Balanza e Interrogatorio animados y segunda revisión de los juegos antiguos**
- **Balanza:** el astil se balancea y se asienta con los platos colgando rectos; las bolas vuelan a su plato con rebote y vuelven a la bandeja; cada pesada entra deslizando; al acertar la bola pesada brilla con confeti y al fallar la bandeja tiembla. Platos con volumen, pivote con aguja, signo central grande y bolas como fichas de color (apagadas cuando ya están en un plato).
- **Interrogatorio:** la llave vuela al hueco del sospechoso señalado y salta entre huecos al cambiar; acierto con giro, sello «CULPABLE» y confeti; fallo con temblor en rojo; filas escalonadas entre casos y frases en bocadillo. Todo se apaga con «reducir movimiento».
- **Mosaico:** con pregunta final, cerrar la hoja o recargar ya no borra la penalización de los fallos.
- **Pulso de hierro:** el reloj del nodo ya no corre en la pantalla de reglas.
- **Chispas y Matriz:** tras salir o reintentar, el resultado enseña los fallos de todos los intentos (antes decía «sin penalización» y luego se cobraban).

## 6.0.0

**Juegos nuevos, rediseño de los antiguos, niveles, web app mejor integrada y tiempos que ya no se pierden al recargar**
- **Juegos nuevos de lógica:** Mastermind (clavijas animadas), Interrogatorio «Careo» (una fila por sospechoso, se señala y se confirma con «Acusar a…»; casos propios desde el panel) y Balanza «Platos» (astil que se inclina, platos con fichas e historial de pesadas). Semilla distinta para cada jugador.
- **Dinamo y Faros rehechos:** Dinamo (agita para cargar) es un generador de luz con dial y zona verde en fases; Faros (rumbo doble) es un radar del cabo: faros de uno en uno sosteniendo el haz 3 s y barcos rojos que suman 15 s. Mismos ids, modo sin sensor y evidencia antitrampas.
- **Eco rítmico** sustituye a Simón (mismo id `sequence_code`): repetir secuencias de golpes cortos y largos. **Audio y Caza de rumbo** dejan de poder elegirse en el panel (los nodos que los tengan siguen funcionando, con aviso «cámbialo por…»).
- **Niveles 1-5 por nodo** con selector en el panel y variantes difíciles en el cliente (niebla del Laberinto, Matriz al revés, Mosaico con piezas giradas, Caza-Señales con doble toque).
- **Juegos antiguos rediseñados** en la pizarra: respaldo siempre visible abajo, vista previa del Laberinto, demostración del Pulso, Matriz «Repite el trazado», Chispas en tarjeta.
- **Tiempos:** recargar la página ya no borra los fallos (la penalización se guarda en el móvil); en Trampa cerrar la hoja a mitad de pregunta ya no devuelve el tiempo; en Mastermind, Eco, Interrogatorio y Balanza el reloj no corre en la pantalla de reglas y salir de la app en las reglas no cuesta 30 s.
- **Web app:** el botón Atrás de Android cierra la hoja abierta, aviso para instalar la app, modo ahorro (batería <20 % o a mano en Herramientas), color de tema y sin rebote al desplazar.
- **Clave de misión:** botón «Pegar la clave» y, al volver a tocar las fichas, se sigue escribiendo tras la última letra.
- **GPS de depuración:** dejar de seguir el GPS real ya no para por error otro temporizador con el mismo número.

## 5.99.0

**Pizarra en toda la app (D1), aviso de nodos pegados y mapa más ligero** (D1 elegida por el organizador entre tres direcciones)
- **D1 · pizarra afinada:** el tema «ría» pasa a la paleta de pizarra, así que el HUD del mapa, la mochila, las herramientas, la hoja de nodo y las tarjetas comparten material con la ficha, la clasificación y la tienda. Escala común de radios, sombras y tamaños de letra, transición de 180 ms y pulsación suave (sin ella con «reducir movimiento»). «Misión completada» pasa del verde a la pizarra (el trofeo sigue verde: el verde queda sólo para «superado»); «Actualizar juego offline» pasa al azul de acción. Barra del navegador a juego.
- **Chip de cobertura:** bajo el del tiempo, sólo cuando hace falta: «Sin cobertura · todo se guarda en tu móvil», «N avances esperando cobertura» y «Sincronizando…». No hace ninguna petición: lee el estado de la red y la cola del móvil. En es/gl/en.
- **Nodos pegados (panel):** aviso en rojo si dos nodos quedan a menos de 3 m y en ámbar a menos de 15 m (con radio de 35 m se abrirían los dos a la vez), con cuáles, a cuántos metros y «Ir al nodo». El servidor no guarda un nodo nuevo o movido encima de otro sin «Guardar igualmente»; una ruta antigua que ya los tuviera se sigue pudiendo guardar con el aviso.
- **Mapa más ligero:** el icono de los jugadores que se mueven se redibuja según el zoom (cada ~175 ms a z17, ~90 ms a z18, igual que antes de cerca), con saltos de 1 px como mucho: con el mapa quieto, la mitad de redibujos. Sin tocar el cuerpo 3D ni las animaciones.

## 5.98.1

- **Nodos con «dos círculos»:** cuando dos nodos están en el mismo punto (un QR y un juego), el que está en juego se dibuja un 8 % más grande y el de debajo asomaba por detrás como una segunda moneda turquesa, con una franja bajo el cubo. Ahora, con otro nodo a menos de 3 m del que toca, sólo se pinta el que toca: una sola moneda, centrada sobre el poste. El halo del nodo en juego también cuenta esa escala. Las animaciones no cambian.

## 5.98.0

**Minijuegos con el diseño de la ficha, tiempos más exactos y antitrampas sin pantalla siempre encendida**
- **Minijuegos (propuesta C elegida por el organizador):** todos se abren en una hoja inferior de pizarra con asa, como la ficha, la clasificación y la tienda: reloj y cruz arriba en el mismo sitio, un solo tamaño de título, el mismo botón azul de empezar y el código de respaldo discreto abajo con su precio. Sin tocar la lógica ni el reloj del nodo. En pantallas bajas (360x740) Agita se desplaza dentro de la hoja para llegar a «Iniciar» y al respaldo.
- **Niveles 1-5 (motor, todavía sin efecto):** el servidor ya normaliza `nivel` por minijuego con una tabla única (`niveles_minijuegos.json`) para 11 juegos; sin `nivel` o con 2 todo se juega exactamente igual que hasta ahora. Faltan el selector del panel y las variantes difíciles del cliente.
- **Tiempo del nodo:** arreglado un fallo en nodos rápidos: si el aviso de apertura del móvil llegaba después del avance, el servidor cobraba también el rato entre llegar al nodo y empezar el reto (un juego de ~40 s salía como 74,6 s). Ahora la apertura del móvil sustituye a la llegada en cuanto llega.
- **Pantalla y antitrampas:** la pantalla sólo se mantiene encendida mientras hay un reto abierto (andando por el mapa se apaga sola, para ahorrar batería); durante un reto cualquier salida de la app cuenta, sin exigir haber tocado la pantalla hace poco (apagar la pantalla con el botón en pleno reto cuenta como salida: reinicia el reto y +30 s); el servidor exige al menos 30 s por cada salida registrada en el nodo, sin cobrarlas dos veces.
- **Menos datos en el latido:** un jugador conectado pero parado ya no cambia su entrada en la tabla del equipo en cada latido (la hora de último aviso se agrupa en cubos de 2 min, el rumbo en pasos de 10° y se ignoran movimientos de menos de 6 m, el ruido del GPS).

## 5.97.0

**Menos datos con poca cobertura, fotos en dos pasos y respaldo adaptado a cada juego**
- **Latido por diferencias:** el servidor manda sólo los jugadores que han cambiado desde el último latido de ese móvil (época + revisión por perfil; tabla completa si cambia el arranque, el servidor o no hay copia; los móviles viejos siguen recibiéndola entera). Con 4 conectados de 30 la respuesta baja un 66 % (1398 → ~470 B); con todos moviéndose queda igual. La clasificación y los muñecos salen idénticos a los de la tabla completa (prueba que fusiona diez rondas).
- **Menos peticiones periódicas:** fotos de campo cada 2 min (antes 1) y no sin cobertura; el tiempo cada 20 min (antes 10) y sólo con la app a la vista; el pie con la versión cada 15 min; la lectura de avisos de datos no corre con la app oculta; con ahorro de datos o 2G el refresco pesado va cada 20 min.
- **Fotos de campo en dos pasos:** primero sube una versión ligera (~1280 px, ~0,7, como imagen binaria: sin el 33 % del base64) que aparece enseguida en el mapa y el álbum; la ORIGINAL (2048 px, 0,85, máxima calidad) se queda en el móvil y sube sola después, con buena red, con reintentos y sobreviviendo a cerrar la app. La descarga entrega siempre la original. Los móviles viejos siguen funcionando.
- **Código de respaldo adaptado:** cuesta lo que tardan los demás en ese nodo (mediana, mínimo 1 min, máximo 3) en vez de 2 min fijos; con pocos datos, 1 min. El botón dice el precio real («Validar (+1m 40s)») y el servidor es quien lo cobra. Con la ruta real los juegos tardan de 27 a 102 s.

## 5.96.0

**Auditoría de seguridad, sin red, sincronización y carga** (informe del 25/10 con pruebas propias para cada punto)
- **Trampas:** el código genérico «OK» ya no supera un nodo QR (sigue valiendo en checkpoint, coleccionable y minijuego); el código de respaldo cobra su penalización aunque llegue como `manual:false`, en línea y por la cola; el servidor anota cuándo ve al jugador dentro del radio del nodo y lo usa como apertura si el móvil no manda `node_opened` (sin ninguna apertura, mínimo de 30 s y marca de sospecha); el GPS falso de `?debug=1` sólo funciona con la sesión del panel abierta (el banco de simulación sigue sirviendo); el panel marca «No apto para premio» a quien tenga nodos en modo prueba o sospechosos.
- **Reordenar con gente jugando:** el nivel nuevo es el primer nodo que el jugador no tiene superado; ya no se da la ruta por terminada ni se regalan nodos.
- **Muchos jugadores a la vez:** cada avance escribe una sola vez los relojes (antes tres); `game_timers.json` se guarda compacto; `synchronous=NORMAL` en las bases WAL; conexión por hilo en el registro de partida; candado en el limitador por jugador (había un fallo de carrera que daba 500); muestras de posición cada 25 s; las fotos de campo se procesan en un hilo y no paran a los demás; el tope de teselas sube a 1000 lotes por minuto y no gasta las escrituras de la IP; `/api/version` no lanza git en cada llamada.
- **Sin red:** el service worker no guarda una página nueva si sus paquetes de arranque no están (antes podía dejar la app en blanco sin red); si cambia el número de nodos en plena partida, el móvil sólo actualiza nivel y terminado y conserva los minijuegos guardados; la versión nueva no se aplica a mitad de ruta (ni se bajan 5,5 MB) y, cuando se aplica, baja antes los paquetes que se cargan después; Background Sync se registra siempre; el reinicio del panel corrige la hora del móvil; el service worker no crea la base vacía y corta a los 15 s lo que no llega.
- **Datos y batería:** `/api/game` en un nodo mosaico baja de 58 KB a 1,7 KB (la foto se rellena desde lo guardado); no se pide refresco pesado en cada latido cuando el móvil va por delante; sin cobertura se intenta un latido de cada cuatro; la cola se lee una vez por ciclo.
- **Clasificación:** tu fila usa el total del servidor cuando coinciden nivel y terminado; la pantalla final ordena igual que la hoja y el servidor, avisa si el fin aún no está confirmado y desempata por nombre igual que el servidor.

## 5.95.3

- **Paraguas:** se lleva un poco inclinado hacia fuera (15°): de frente el mástil ya no pasa por delante de la cara y la tela queda encima del personaje. En los diez personajes.

## 5.95.2

**Paraguas nuevo** (elegido entre tres propuestas: la A)
- **Paraguas:** tela redonda y lisa en gajos azul y crema, forro claro por dentro (antes salía negro), y varillas y tirantes unidos al mástil (antes quedaban sueltos). Mismo mango y mismo agarre en los diez personajes.
- **Tienda:** con el paraguas en la mano la cámara encuadra más alto y ya no corta la tela; en Ropa los colores quedan justo debajo de «Camiseta / Pantalón / Calzado», sin el hueco de antes.

## 5.95.1

- **Clasificación:** tu fila ya no se queda fija abajo, encima de las de los demás, al rodar la lista (se veía mal). Sigue marcada en su sitio, y tu puesto sigue en la tarjeta de arriba.

## 5.95.0

**Tienda Vitrina, muñecos tapados por los nodos, foto en la clasificación y menos datos** (Vitrina elegida entre tres maquetas)
- **Tienda de personajes «Vitrina»:** el muñeco 3D ocupa la pantalla sobre su peana; las secciones (Personaje, Ropa, Accesorios, Conjuntos, Gestos) en burbujas a la izquierda; abajo, subcategorías en píldoras y cartas grandes con «Puesto», precio o candado; botón ancho «✓ Listo». El cronómetro de la pegatina ya no se pinta encima de la tienda.
- **Muñecos y nodos:** un muñeco que está detrás de un nodo queda tapado por él (antes se veía de pie sobre la moneda); el que está delante sigue delante. Tu muñeco ya no se pinta siempre por encima de todo.
- **Clasificación:** sale la foto de perfil de cada jugador; sin foto, la cara de su personaje.
- **Ficha de jugador:** el escenario del muñeco vuelve al azul. Fuera el «Desliza para girar» (ficha y tienda).
- **Fin de ruta:** «Misión completada» espera ~4,5 s para que se vea la cámara enseñando la ruta entera (si se abre ya terminada, sale al momento).
- **Ahorro de datos:** la foto del mosaico del nodo en curso viaja una vez, no dos (~80 KB menos por carga de partida; el paquete offline la sigue llevando). Arrancar el GPS ya no baja la partida entera para mirar el modo depuración (sólo con `?debug=1`).

## 5.94.0

**Clasificación nueva, recuadros de pizarra y efectos al completar, tocar y terminar** (elegido entre propuestas con capturas reales)
- **Clasificación:** arriba tu tarjeta («6.º de 11», ▲ puestos ganados, quién va delante y detrás y a cuánto); debajo la tabla con medalla para los tres primeros, la cara de cada personaje 3D, sus tramos de nodos, ▲/▼ de puestos y la distancia con el de delante. Las filas que cambian de puesto entran deslizadas una vez al abrir. Tu fila queda fija al bajar la lista. En castellano y gallego.
- **Arreglo:** la barra comparaba tu tiempo con el del primero aunque fuerais por nodos distintos (quien iba en el nodo 1 salía casi llena). Ahora la distancia es en tiempo si vais por el mismo nodo y en nodos si no («1 nodo detrás»).
- **Recuadros en pizarra:** hoja del nodo, ficha de jugador (con el muñeco sobre suelo claro), clasificación y avisos. La mochila no cambia. Fuera dos animaciones que no paraban nunca (el punto «en vivo» y la estrella flotante).
- **Nodo hecho:** se sella con un golpe en vez de la insignia verde.
- **Tocar a un rival:** la cámara lo encuadra con un anillo que se abre una vez (el muñeco de la ficha se carga después de la cámara para que no dé tirones).
- **Fin de ruta:** la cámara se aleja para enseñar la ruta entera.
- Todo puntual (2 s como mucho) y sin animación con «reducir movimiento».

Privacidad
- Un test de la 5.93.0 llevaba una coordenada real; ahora es inventada. La guarda de privacidad no revisaba los ficheros nuevos antes del primer commit: corregido en la cadena de publicación.

## 5.93.0

**Rendimiento, ahorro de datos, panel en vivo y la app del jugador ordenada**

Datos de red (lo que más importa con poca cobertura)
- Cada jugador baja ~0,24 MB por hora en vez de ~1,2 MB (−80 %). Con 15 jugadores, el servidor pasa de ~17,8 MB/h a ~3,6 MB/h.
- El latido (cada 30 s) llevaba la foto de perfil del jugador en base64: era el 85 % de la respuesta. Ahora va una referencia.
- Las respuestas JSON llevan cabeceras cortas (antes cada una cargaba la política de seguridad entera, ~1,25 KB), se comprimen desde 512 bytes y responden «no ha cambiado» (304) cuando el móvil ya tiene lo mismo (fotos de campo, desbloqueos). Coordenadas a 6 decimales.

Servidor más rápido
- Una petición del jugador tarda ~30 ms en vez de ~200 ms (medido con 15 jugadores): la base de datos ya no se abre y se cierra ~21 veces por petición, y la configuración y la clave de misión se guardan en memoria. La comprobación de la clave ya no frena al resto de peticiones.

Panel de administración
- Jugadores en vivo: la lista se actualiza sola, con minutos en el nodo, aviso de «atascado» a los 20 min y filtro «Atascados». Tras un «+1 nodo» el contador se reinicia.
- El mapa de rastros pedía la vista entera con las fotos cada 15 s, también con la pestaña oculta: ahora pide un estado ligero (~0,5 KB), se para con la pestaña oculta y espera más si no hay red.
- «+1 nodo» y «Finalizar» piden confirmación y dicen que suman 5 min.
- Aviso al guardar jugadores sin PIN con los PIN activos; el contador de PIN ya no cuenta a los borrados.
- Álbum: hasta 400 fotos con aviso si hay más (y paginación en el servidor); miniaturas que cargan al verse.
- Fuera los textos en inglés que quedaban.

App del jugador (sin cambios visibles)
- `PlayerApp` partido en piezas por área (GPS, latido y cola, carga de misión, permisos): 4124 → 3288 líneas.
- El mapa ya no se recalcula con cada lectura del GPS o cambio del HUD.
- El lector de QR iba dos veces en la app: ~392 KB menos que descargar.
- El vigilante del estilo del mapa ya no serializa el estilo entero cada 4 s.

Comprobado en un navegador real: carga, recarga en modo avión, nodo completado sin red y sincronizado al volver la cobertura.

## 5.92.1

**Nodos otra vez esbeltos**
- En la 5.92.0 el cubo grande había bajado y los postes se veían cortos, como aplastados contra el suelo. Ahora el poste es un 20 % más largo que en la 5.90 y se ve tramo por debajo y por encima del cubo; el cubo sigue grande y legible y la moneda sube en proporción.
- El check de «hecho» pasa al canto de la moneda, a la derecha: abajo pisaba el cubo grande.

## 5.92.0

**Nodos: cubo del tipo más legible y el personaje ya no se mete dentro del nodo**
- **Cubo del tipo** (bandera de punto de control, QR, mando de minijuego, cofre de coleccionable): un 44 % más grande, con la cara a doble resolución y el icono perfilado en el tono oscuro de su color. Antes apenas se distinguía desde el mapa. Los colores por tipo siguen siendo los de siempre. Se dibuja una vez por nodo: sin coste por fotograma.
- **El personaje al llegar al nodo** ya no queda atravesado por el poste con la moneda encima de la cabeza: se pinta al lado del poste, hacia la cámara, y vuelve a su sitio al salir (con margen para que no salte de un lado a otro si el GPS tiembla). Vale para todos los jugadores. Es sólo el dibujo: la posición real, la velocidad y el saludo de llegada no cambian. En el mapa mudo no se aparta, para no delatar dónde está el nodo oculto.
- Revisado el dibujo del personaje junto al nodo (opacidad y orden de capas): se ve sólido, sin velos ni parpadeos.

## 5.91.0

**Diseño: personajes con peso, cámara en vuelo y HUD de pizarra** (elegido entre propuestas con capturas reales)
- **Personajes 3D (variante «con peso»):** pasan de parado a andar y a correr sin saltos aunque el GPS vaya a tirones, se inclinan en las curvas y un poco hacia delante al correr. Saludan una vez al entrar en el radio del nodo (no en el mapa mudo, para no delatar el radio). Al tocar a otro jugador, se gira hacia ti y te hace un gesto. Sin animación continua: después del gesto el mapa vuelve a quedarse quieto.
- **Transiciones (variante «vuelo»):** la cámara viaja al nodo en arco (hasta 1,4 s); el paso 2D/3D dura 700 ms con curva suave en vez de ir a tirones; la hoja entra y sale con la curva de iOS.
- **Reducir movimiento:** con esa opción del móvil la cámara salta sin animar (antes animaba igual en el centrado, el seguimiento y el paso 2D/3D).
- **HUD (variante «pizarra unificada»):** barra del nodo, reloj de la pegatina, chip del tiempo y hoja inferior con la misma piel de pizarra; botones redondos en azul noche con filo fino; «Abrir nodo» algo más redondeado.
- **Arreglos:** el reloj de la pegatina tapaba el chip del tiempo (ahora el chip baja debajo); «Busca a pegatina» salía en gallego también en castellano.

## 5.90.1

**`/api/salud` ya no enseña detalles a internet**
- Desde fuera (por Cloudflare) sólo responde `{"estado": "ok"}` o `"mal"`, con el mismo código 200/503. Antes enseñaba a cualquiera la versión exacta, el espacio en disco y la fecha del mapa.
- Desde el propio servidor o la red local (Docker, la vigilancia) sigue dando el detalle completo.

## 5.90.0

**Progreso por nodo (entrega 1): un nodo jugado sin cobertura ya no se pierde al editar la misión**
- **El fallo:** si el organizador insertaba un nodo con un jugador sin cobertura que ya había jugado el siguiente, al volver la red ese nodo se descartaba («ya avanzado») y volvía a quedar pendiente. Los móviles ya mandaban el id del nodo en cada avance encolado; el servidor lo ignoraba. Ahora, si el id es un nodo vigente, manda él: si es el que toca se acepta (el código se valida contra ese nodo), si ya estaba hecho es un eco, y si se borró se cierra sin atascar la cola. Sin id, todo funciona como antes. No hace falta actualizar ningún móvil.
- **Base para lo siguiente:** tabla nueva `superados` (qué nodos ha pasado cada jugador, por id) que se escribe en la misma transacción que el nivel. El nivel sigue mandando; la tabla es aditiva y reversible. Al guardar la misión, los nodos borrados se archivan (un id reutilizado empieza limpio) y quien ya terminó sigue terminado.
- **Migración automática** al arrancar, una sola vez: copia previa de la base y de los ficheros de datos, una única transacción, comprobación de que cuadra para cada jugador y marcha atrás si no. Si algo falla, el servidor arranca igual en el modo anterior. También con `scripts/migrar_superados.py`.
- La tanda de la cola se ordena por la posición del nodo en la misión actual.
- 35 tests nuevos (caracterización del comportamiento anterior, paridad, ids numéricos, migración, el caso del fallo).
- Interno: el formato de `MapSurfaceGL.tsx` y `localFirst.ts` vuelve al de los tests (el formateador automático lo había reescrito en la 5.89.0 sin cambiar el comportamiento).

## 5.89.0

**Lo urgente de la auditoría de toda la web**

App del jugador
- **«Limpiar caché y recargar» sin red ya no deja la app sin arrancar:** antes borraba también el mapa y la app guardados y quitaba el service worker. Ahora sólo limpia el armazón, y sin cobertura no se ofrece (queda «Recargar»). Los detalles técnicos ya no se enseñan al jugador.
- **Un fallo al pintar ya no tumba la partida:** el mapa (cae a la brújula con «Reintentar el mapa»), el minijuego (aviso con «Reintentar» y el código de respaldo debajo) y las hojas tienen su propia red de seguridad.
- **Batería:** el pulso del nodo en el mapa latía 4 veces por segundo sin parar y obligaba a repintar el terreno y los avatares. Ahora late unos segundos tras cambiar de nodo o tocar el mapa y luego queda fijo, sin repintar.
- Junto a un nodo QR, el reloj de la pegatina ya no recalcula la pantalla entera dos veces por segundo.
- Un oyente se acumulaba con cada reto abierto (el nodo nuevo podía tardar en aparecer).
- **iPhone:** si la base local no contesta al volver de segundo plano, se corta a los 5 s y se reintenta; la cola de nodos ya no se queda parada.

Servidor
- **Un fichero de datos ilegible ya no se pisa:** antes, la siguiente escritura lo reescribía vacío (con los tiempos de todos). Ahora se aparta una copia `.corrupt-…`, se registra y no se escribe.
- **Disco lleno o error de escritura:** el avance ya no responde «ok» sin guardar; responde 503 y el móvil reintenta.
- **Avance repetible:** un reintento tras un fallo a mitad ya no cobra dos veces la penalización ni gasta dos veces el objeto.
- `/api/salud` avisa (503) si hubo escrituras fallidas en los últimos 10 minutos, y la imagen lleva comprobación de salud de Docker.

Seguridad (preparado por el chat de infraestructura)
- Pillow 13.0.0 (35 avisos, 4 críticos; decodifica las fotos de los jugadores) y osmium fijado en 4.3.2.
- `scripts/crear-mision.sh` exige la contraseña de admin (sin clave por defecto) y arranca el contenedor sin privilegios.
- En producción, el contenedor arranca con `--cap-drop ALL`, `no-new-privileges` y confía en el proxy para las cabeceras de proxy (las redirecciones de /admin ya van a https).

## 5.88.0

**Panel, entrada del jugador, fotos y clasificación**

Panel del organizador
- **PIN generados dos veces:** un doble toque en «Generar PIN» daba PIN distintos al servidor y a la pantalla (nadie podía entrar) o los borraba de la vista. Ahora va bajo candado en el servidor, el botón no admite doble toque y los PIN nuevos se suman a los que ya se ven.
- Generar o quitar PIN y borrar fotos ya exigen haber cambiado la contraseña de arranque, como el resto del panel.
- Borrar una foto sin red avisa del error; una ya borrada desaparece de la lista sin «HTTP 404».
- Subir el avatar de un jugador ya no da error y se puede repetir la misma foto.
- El contador de pendientes de Actividad baja al marcar «leído»; los avisos ntfy vuelven atrás si el guardado falla; «Preparado el …» en hora de España.
- **Nodos añadidos al final:** si hay jugadores que ya terminaron, el panel avisa antes de guardar («N jugadores ya terminaron y no tendrán que jugar los nodos nuevos») y pide confirmación. No se reabre a nadie.

Entrada del jugador
- El PIN de la portada ya no se envía dos veces (gastaba dos intentos de cinco).
- Con la sesión caducada, «Atrás» ya no deja atrapado en un bucle; cancelar el PIN lo quita de la dirección.

Clasificación
- **Un solo criterio** en el móvil, el panel de Tiempos y la exportación: quien termina con total 0 (todo devuelto) va detrás de los terminados con tiempo.

Pantalla del jugador
- «Permitir», «Actualizar juego offline» y las pestañas de la mochila miden 44 px de verdad (antes 40, 42 y 35).

## 5.87.0

**Seguridad, tienda y juego justo**

PHP (CVE-2026-109618/109619, «PHP2Shell»): no afectan. SAGA es Python y no hay PHP en ninguno de los servidores. Revisión de seguridad del código y la configuración; aplicado todo lo encontrado:
- **El inicio de sesión del panel podía tumbar el servidor:** sin estar dentro, un cuerpo de decenas de MB se leía y procesaba entero. Las entradas sin sesión (login del panel, clave de misión, entrada de jugador) aceptan como mucho 4 KB, y el resto del panel exige la sesión ANTES de leer el cuerpo.
- **Cuerpos sin longitud declarada:** todas las lecturas del servidor quedan acotadas.
- **/player/<nombre> sin la clave:** ya no da pase ni deja saber qué nombres juegan.
- **Clave de misión con IP compartida:** los fallos cuentan por móvil (un chaval que se equivoca no deja fuera a todo el grupo en la misma wifi), con un techo alto por IP contra robots.
- La política de seguridad del contenido ya no permite scripts en línea (la hoja de impresión de QR se monta sin ellos).
- CI: acciones fijadas por huella, permisos mínimos en CodeQL, `npm ci`; Dependabot también para las imágenes de Docker. Imágenes base fijadas por huella y `.env` excluidos en cualquier carpeta.

Tienda y estrellas
- Quitar estrellas ya no deja deuda; los regalos sólo admiten enteros y se acotan.
- Lo retirado (gafas, buff, gorras) ya no se vende ni dice «Cuesta».
- Las pistas de la tienda, también en gallego («Custa N estrelas»).
- El panel ya no pierde lo que no has guardado de otra sección al guardar una.

Juego justo (premio al primero)
- Un «+1 nodo» del panel deshecho devuelve sus minutos.
- Editar la misión recoloca los tiempos de cada jugador (antes, borrar un nodo dejaba sumando su tiempo y perdía el del siguiente).
- Quien termina porque se borran sus nodos pendientes tiene hora de fin para el desempate; la exportación ya no da dos «1.º» con el mismo tiempo.

Interfaz
- Zonas de toque de al menos 44 px en lo que más se pulsa andando (burbujas del mapa, cerrar mochila, herramientas y clasificación, pestañas) sin cambiar el dibujo.
- «Cambiar de jugador» salía en gallego en castellano; textos del radio de nodo, mochila vacía y recetas ya salen en gallego.
- Créditos de la pantalla de carga legibles.

## 5.86.0

**Revisión de minijuegos y del juego sin cobertura**
Comprobado en un navegador real: cargada con wifi, en modo avión la app recarga entera, se completa un nodo y, al volver la cobertura, el servidor lo recibe.

Sin cobertura
- **«Vaciar mochila» ya no borra nodos hechos sin red:** antes, cualquier cambio del organizador tiraba la cola entera y bajaba el nivel. Ahora sólo sale lo anterior a su marca (avances contra la de avances, mochila contra la de mochila) y el nivel sólo baja con un reinicio de progreso.
- **Sin espacio en el móvil:** el objeto que consume un nodo se gasta sólo después de guardar el avance (antes quedaba gastado y el jugador bloqueado con «falta objeto»), y el aviso dice «sin espacio» en vez de «comprueba tu conexión».
- **Código QR escrito a mano sin red:** «SAGA-01» o «saga 01» valen igual que con red.
- **Fotos borradas:** una foto borrada mientras subía ya no reaparece (se borra también en el servidor) y un borrado apuntado durante otro ya no se pierde; el borrado tiene tiempo límite.
- **Límite de peticiones:** un 429 del limitador general ya no marca la foto como «cupo lleno» para siempre: se reintenta tras el tiempo que pide el servidor.
- **Versiones mezcladas tras un despliegue:** sin red, si a la copia guardada le faltan piezas de la versión que corre, la carga ya no dice «todo listo».
- La caché de la app borra los ficheros de versiones viejas; la cola borra lo ya subido también cuando sube el service worker.
- Al volver la cobertura, la cola de avances va primero: caras, modelos y red de caminos esperan a que la red responda de verdad (también en iPhone, que a menudo no avisa de que vuelve la red).

Minijuegos y QR
- **Mosaico «No configurado»:** ya no pasa al bajar el paquete estando en su nodo (faltaba su foto en el nodo actual).
- **Escáner QR al volver de segundo plano:** validaba con el nodo anterior («¡Nodo superado!» sin avanzar). Ahora usa el nodo actual.
- **Código de respaldo del escáner:** no se borra ni cierra la cámara hasta saber si vale.
- **Laberinto en horizontal:** la inclinación sigue a la pantalla girada (90°/270°/180°) y se recalibra al girar.
- **Circuito:** si el móvil se bloquea durante la memorización, la ronda vuelve a empezar sin penalización.
- Tocar fuera del juego ya no lo cierra a mitad de partida (sólo la ×); textos del escáner en castellano y gallego sin mezclar; el código de respaldo sin autocorrector.

## 5.85.1

**Precios por defecto en la tienda**
- Toda pieza bloqueada tiene precio de serie, así que ya se puede comprar sin tocar el panel: colores de ropa y gestos, 3 estrellas; colores de pelo, 2; objetos, 5; monteira y maza, 6; casco vikingo, hacha y gaita, 8.
- El organizador lo cambia en Desbloqueables → «Estrellas». Un 0 puesto a mano se respeta: esa pieza no se vende y sólo se gana por reglas o se regala.

## 5.85.0

**La tienda con la piel del juego, cámara por accesorio y botón 3D legible**
- **Colores de la tienda:** pasan de azul marino saturado a los del resto de la app, medidos sobre el HUD del mapa: escenario claro como el suelo del mapa, hoja y riel en pizarra gris azulada con borde fino y esquina de panel, tarjetas como las interiores del HUD, nombre y cruz en azul noche. Todo sale de las variables del tema.
- **Accesorios:** atajos fijos arriba (Cabeza · Espalda · Cintura · Manos) que llevan la lista a su sección y la cámara a lo que se mira: la cabeza de cerca y de frente, la mochila por detrás, la cintura a medio cuerpo y lo de las manos de cuerpo entero, de tres cuartos. Al elegir un accesorio, el personaje se queda mirando hacia ese lado en vez de girar solo. El aviso «sin cobertura» ocupa una línea discreta.
- **Botón «3D» del mapa:** en ese estado era azul claro sobre celeste translúcido y no se leía. Ahora, igual que los otros botones activos (ranking, vista de ruta), es azul sólido con la letra o el icono oscuros.

## 5.84.2

**Gafas y buff retirados**
- Las gafas de sol, las de montaña y el buff no encajaban bien en la cara y el cuello de los personajes: la tienda no los enseña y el motor no los pinta, hasta rehacerlos. Siguen siendo válidos para que nadie pierda un aspecto guardado.
- Se mantiene el ajuste de la tienda (personaje más grande, riel estrecho).

## 5.84.1

**Gafas y buff reajustados**
- Las gafas se pegaban demasiado delante de la cara y los ojos quedaban sin cubrir: ahora se colocan a la altura de los ojos medida en cada personaje y a poca distancia de la piel.
- El buff dejaba de parecer una braga de cuello (se veía como un cuenco): ahora va de lo ancho del cuello de la camiseta a lo estrecho del cuello, con arrugas suaves y el borde enrollado.

## 5.84.0

**Gafas y buff, y la tienda más ancha para el personaje**
- **Gafas de sol y gafas de montaña** (hueco nuevo «Gafas»): se miden en la cara de cada personaje (ojos, ancho de sienes y distancia a la piel), así que quedan sobre los ojos y sin tapar nada en los diez. Las de montaña llevan marco rojo, lente espejada y pantallas de cuero en las sienes.
- **Buff de cuello** (hueco nuevo «Cuello»): un tubo de punto que envuelve el cuello medido en cada personaje, con un pliegue arriba.
- Las tres piezas se ganan (no son libres de serie): se pueden bloquear, ponerles precio en estrellas y darles reglas por nodo desde el admin, como el resto.
- **Tienda:** el riel de categorías se estrecha (52 → 42 px) y la columna del personaje sube al 46 % con un encuadre más cerrado: el personaje sale mucho más grande y ya no se ve cortado contra el borde.

## 5.83.0

**Tienda de ropa «lado a lado» y estrellas**
- **Tienda rediseñada** (propuesta A, elegida): el personaje fijo a la izquierda, a su lado la lista con desplazamiento vertical y las categorías en un riel vertical pegado al borde derecho, al alcance del pulgar. Los accesorios van en filas compactas (miniatura, nombre y estado) y los colores se enrollan en vez de deslizarse en horizontal. Ajustada para móviles de 360 y 390 px de ancho; el botón «Listo» siempre a la vista.
- **Sin franja clara por abajo:** mientras la tienda o la pantalla de la clave están abiertas, la página de detrás también es oscura, así que si el área visible no llega al borde (barras del navegador, zona segura del iPhone) no asoma nada claro. La hoja de la tienda llega hasta el borde.
- **Estrellas:** se ganan por cada nodo superado (no por rapidez: ir deprisa no da ventaja; el modo prueba no da estrellas) y se gastan en la tienda. Lo que llevas puesto, aún no es tuyo y tiene precio se compra ahí mismo («Comprar · ★ 2»): se prueba antes de pagar. Cada pieza bloqueada dice cuánto cuesta. Las estrellas viven en el servidor (no se gastan dos veces ni en dos móviles), así que **para comprar hace falta cobertura**; sin ella la tienda lo dice. Retirar una pieza comprada devuelve sus estrellas.
- **Todo ajustable desde el admin** (Desbloqueables → pestaña «Estrellas»): estrellas por nodo, el precio de cada pieza bloqueada (0 = no se compra) y el monedero de cada jugador (saldo, ganadas, regalo, gastadas), con botones para dar o quitar estrellas a uno o a todos. Todo con revisión y auditoría.
- Pruebas nuevas: ganar y gastar, compras simultáneas (sólo una gana), regalo, devolución al retirar, precios saneados.

## 5.82.2

- **Teclado que tapaba la pantalla:** en la clave de la misión (la primera pantalla), en el PIN del login y en la casilla del código de respaldo de un nodo, el teclado del móvil dejaba la parte de abajo —las fichas, «Abrir la misión», la casilla— DEBAJO, sin poder alcanzarla. Ahora, con el teclado abierto, la pantalla ocupa sólo lo que se ve (la parte de arriba se pliega), todo queda encima del teclado y la casilla se trae a la vista. Con el teclado cerrado, el diseño de siempre.
- **«Algo en la cara» de los personajes:** era el **nasal del casco vikingo**, una tira de metal que caía sobre la nariz y un ojo en todos los personajes. Quitado: el casco queda con cúpula, aro, remaches y cuernos y la cara despejada.
- **Sueste:** ala más corta y levantada por delante (antes tapaba frente y cejas); detrás sigue larga.
- Revisados los 9 tocados en los 10 personajes con capturas cercanas: boina, sombrero, monteira, pañuelo y cinta encajan bien. Las gorras siguen ocultas hasta rehacerlas.

## 5.82.1

Comprobado con navegadores de verdad que el juego es JUSTO y jugable con cualquier red, y arreglado lo que salió:
- **Prueba de partida justa** (`sim/playwright-bench`, escenario `partida-justa`): tres jugadores hacen la misma partida, uno con red buena, otro en modo avión de verdad y otro con cobertura mala y cortes. Resultado: los tres terminan, el servidor les da el mismo tiempo (3 s de diferencia en toda la partida, del propio bot), sin sospechas y con todo en el registro.
- **La app ya no se cae sin red** si se entró con «Entrar igualmente» antes de bajar todas sus piezas: la pieza que falta (clasificación, una hoja, un minijuego) se queda en blanco y se reintenta sola al volver la cobertura, en vez de «SAGA Engine no pudo cargarse».
- **GPS en el monte en modo avión:** el ahorro de batería de 5.82.0 podía dejar sin posición a quien está lejos de un nodo sin wifi ni antena. Si la ubicación barata no da posiciones buenas, se vuelve a pedir una lectura precisa cada 90 s, como antes.
- **Caja negra:** un avance guardado sin red ya no se anota además como «Error al avanzar».

## 5.82.0

Revisión del motor entero (sincronización, batería, minijuegos y servidor) y los pendientes cerrados.

**Mala cobertura y datos**
- Un evento de tipo desconocido ya no tumba la tanda entera: se rechaza solo y lo demás entra.
- La cola del móvil borra lo ya subido (antes crecía toda la ruta y se leía entera cada 30 s).
- La cola sube comprimida (gzip) y en tandas de 100; la página y el service worker ya no suben la misma cola a la vez (candado común) y la subida en segundo plano sólo se pide sin cobertura o tras un fallo.
- Todas las lecturas tienen límite de tiempo también para el cuerpo de la respuesta: una barra que se queda colgada ya no bloquea el refresco ni la cola.
- Con avances en cola, un nodo nuevo se guarda directamente en el móvil (no espera minutos en «Avanzando…»), y la pantalla de éxito ya no espera a releer la partida.
- Fotos de campo: se guardan en el móvil ANTES de subirlas (no se pierden si el sistema congela la app), más ligeras (1600 px) y detrás de los avances; los borrados de fotos esperan cada vez más si fallan.
- Al volver la red sale primero la cola y después lo demás (caja negra, desbloqueos), en vez de todo a la vez; la caja negra y los errores suben tras un latido bueno, con espera creciente y límite de tiempo.

**Batería**
- La pantalla sólo se mantiene encendida cerca del siguiente nodo (<250 m), con un reto abierto o si se ha tocado hace menos de 2 minutos.
- El mapa en reposo se repinta unas 4 veces por segundo (eran 20-25); los avatares quietos dejan de pintarse a los 5 s.
- La cámara ya no sigue al jugador a 60 fps: recentra cuando sale de la zona central, y nada mientras una hoja tapa el mapa o está abierta la tienda.
- GPS de precisión sólo cerca de los nodos (lejos ya no se enciende cada 90 s); la app ya no se repinta entera con cada lectura del GPS.
- Capa 3D con menos multimuestreo y a resolución razonable en pantallas muy densas; se liberan los recursos de los avatares al quitar la capa.

**Minijuegos**
- Simón y Pulso de hierro: patrón nuevo al rearmar el juego tras salir de la app (la captura de pantalla ya no sirve).
- Pulso de hierro enseñaba la secuencia de la ronda anterior y podía quedarse bloqueado tras una salida corta.
- Trampa de palabras, Cuenta señales, Circuito y Spark radar: cerrar y reabrir la hoja o «Reiniciar» ya no borra los fallos ni la penalización.
- Laberinto: la cruceta táctil sólo si el sensor falla, y con la penalización del modo alternativo.
- Rumbo: en Android ya no mezcla el rumbo relativo y el absoluto; textos traducidos.
- Mosaico: la pregunta final penaliza cada fallo.
- Punto de control y Cuenta señales: un GPS lento ya no habilita el botón desde cualquier sitio.
- Salir de la app mientras se espera (relevo, «acércate», ya ganado) ya no se castiga.
- Desafío de audio: un doble toque ya no deja el micrófono abierto.

**Servidor**
- Una apertura de nodo anterior al reinicio o a la hora de salida ya no infla el tiempo del primer nodo.
- Retroceder a un jugador desde el panel devuelve también las penalizaciones de los nodos deshechos.
- La posición guarda su propia hora: un latido sin GPS ya no hace que la siguiente lectura parezca velocidad imposible.
- Las muestras de GPS marcadas «manual» sólo valen en modo prueba; fuera, se descartan y quedan como sospecha.
- «Finalizar» desde el panel anota la hora de fin; bajar de nivel la quita.
- Quitar un objeto desde el panel ya no deja el recuento en negativo.
- Clasificación: un total de 0 ya no manda al final.
- Guardar la misión toma los candados de todos los jugadores al reajustar niveles.
- El latido lee la configuración y los tiempos una sola vez.
- Caja negra: no cuenta la partida anterior al reinicio, abrir la hoja de un juego con «Comenzar» no cuenta como reloj en marcha y un lote roto no puede tumbar el panel; consulta por índice.

## 5.81.0

Pendientes de la revisión, cerrados, y la caja negra revisada a fondo:
- **Paquete en plena partida:** si se cambia la misión en el panel durante la ruta, los móviles ya NO bajan nodos ni fotos de fondo. Siguen con lo que tenían guardado (con el progreso al día) y la siguiente pantalla de carga lo pone al día.
- **Mochila tras un reinicio con el reloj del móvil atrasado:** se vaciaba en cada refresco lo recogido después del reinicio, y el servidor descartaba la mochila que subía ese móvil. Ahora el móvil la vacía una sola vez por reinicio y el servidor corrige su hora como la de los eventos.
- **Reloj del nodo:** ya no salta si el móvil corrige su hora al recuperar cobertura, y sigue contando con la pantalla bloqueada. En los juegos con «Comenzar», el servidor empieza a observar el nodo en el mismo instante que el móvil, no al abrir la hoja: antes sumaba el rato de leer las instrucciones.
- **Minijuegos:**
  - Trampa de palabras: si el tiempo se agotaba mientras se comprobaba la respuesta, contaban las dos y se saltaba una ronda. Ya no.
  - Un juego ganado justo mientras otro envío estaba en marcha se quedaba en «Avanzando…»: ahora se manda solo al terminar aquél, si el nodo sigue abierto.
  - Relevo de equipo: avisa de que necesita cobertura, se suelta si el compañero se va mientras se mantiene pulsado y responde a la cancelación del toque.
  - Desafío de audio: en iPhone el micrófono se quedaba sin escuchar (audio suspendido); ahora se activa en el propio toque y se reanuda al volver a la app.
- **Panel:** las acciones sobre un jugador (+1/−1 nodo, restaurar, reiniciar, objetos) toman su candado, el mismo que su avance: ya no se pisan con un avance del móvil en curso.
- **Tienda:** una pieza aún sin ganar ya no borra el personaje elegido, y un rechazo definitivo deja de reintentarse en cada arranque.
- **Caja negra, revisada:**
  - Cada paso se guarda al momento (si la app muere, no se pierde lo último).
  - Tras un cierre inesperado se devuelve la caída real (el móvil deja una señal de vida cada 15 s con un nodo abierto), no desde el último paso anotado.
  - La sospecha de hora cambiada ya no salta porque el móvil durmiera, y sí detecta la hora atrasada mientras se estaba fuera de la app.
  - Tras un tramo largo sin red la cola se vacía en lotes seguidos, no uno por minuto.
  - El panel calcula las incidencias de todos con una sola consulta.
- Pruebas nuevas que ejecutan la lógica real del móvil (caja negra, reloj del nodo, mochila, tienda, paquete en partida).

## 5.80.1

Repositorio ordenado:
- **Capturas en el README** (pantalla de carga, mapa 3D, clasificación, tienda y panel), hechas con una misión de demostración de datos inventados en un parque público, en `docs/capturas/`.
- README al día: caja negra de la partida, tiempo a devolver y antitrampas.
- Fuera lo que sobraba: un `missionPack.ts` vacío en la raíz y `TODO.md` y `PROGRESS.md`, que se habían quedado en 5.5.0 (septiembre) y contaban cosas que ya no son verdad. Lo que cambia en cada versión está en este CHANGELOG.

## 5.80.0

**Caja negra de cada jugador** y otra pasada al motor sin cobertura.

- **Caja negra:** el móvil apunta cada paso de la partida aunque no haya red: abrir la app (y si la anterior se cerró sola), salir y volver, perder y recuperar la red o el GPS, abrir un nodo, «Comenzar», cada fallo dentro del reto, reinicios del reto, avances aceptados, rechazados, con error del servidor o guardados sin red, códigos mal, fallos de cámara o QR, errores de la app y la hora del móvil cambiada a mano. Sube con cobertura en lotes pequeños y comprimidos (como mucho uno por minuto, esperando cada vez más si no hay red), sin duplicarse aunque se reenvíe, y se ve en la línea de tiempo del Registro de partida.
- **Tiempo a devolver:** en el Registro de partida, un bloque nuevo «Fallos de la app y tiempo a devolver» dice, por jugador, cuánto tiempo siguió corriendo el reloj del nodo por culpa de la app (se cerró sola con el nodo abierto) o del servidor (falló al avanzar), con un botón para devolverlo. Salir de la app no cuenta. Lo devuelto se resta del total, se puede quitar, sale en la exportación y queda anotado.
- **Antitrampas:** cambiar la hora del móvil durante la partida queda como sospecha.
- **Arreglado: la subida en segundo plano no subía ningún nodo** (fallo de 5.79.0: todo nodo lleva la marca de requisito aunque no pida objeto). Ahora sólo se para en los que piden uno, y los rechazos que cierra avisan al jugador como en la app.
- **La red de caminos se borraba en cada arranque** (también en modo avión): se queda.
- **La subida de la cola tenía tiempo ilimitado** y con una barra dejaba al jugador en «Avanzando…» minutos después de ganar: ahora corta a los 25 s.
- **Un error del servidor al subir la cola ponía el móvil en «sin red»** 45 s y los nodos dejaban de probar el servidor: ya no.
- **Último nodo hecho sin cobertura:** al volver la red desaparecía la pantalla final y el latido volvía a mandar la posición. Ya no.
- **Volver la red ya no fuerza dos descargas completas** de la partida: sube la cola y sólo baja la partida si cambió algo.
- **El rastro de posiciones sin red** se guarda al bloquear el móvil, no se pierde si el sistema congela la app.

## 5.79.0

Lo que está mal se quita hasta que se corrija, y más arreglos de la revisión de sin cobertura:
- **Gorra y gorro de lana, retirados de la tienda** mientras se rehacen: no encajaban sobre las caras. Ya no salen en la tienda ni en los conjuntos, y quien los llevase puestos deja de verlos (el aspecto guardado no se toca: volverán solos al corregirlos).
- **Cola atascada tras un nodo rechazado:** si un nodo hecho sin cobertura se rechazaba para siempre (código que no cuadra, objeto que falta, lejos del nodo), los avances de detrás se reenviaban cada ciclo sin fin y el jugador se quedaba clavado en el servidor y en la clasificación. Ahora se cierran como rechazo («un nodo anterior no se aceptó: hay que repetirlo»), el móvil deja de insistir y avisa.
- **Un reenvío ya no tapa un rechazo:** el servidor contesta los duplicados con el estado con que se guardaron, y el móvil contaba cualquier duplicado como subido aunque aquella vez se hubiese rechazado. Ahora manda el estado.
- **Sincronización en segundo plano sin mochila:** el service worker subía también nodos que piden un objeto, sin la mochila del móvil (no la ve), y el servidor los rechazaba para siempre. Ahora, desde el primer nodo con objeto, la cola la sube la aplicación, que sí la manda.
- **Avance aceptado y la red se cae justo después:** si fallaba la lectura de la partida tras un avance ya anotado, el nodo se guardaba otra vez como avance sin cobertura. Ya no; el avance trae además si la misión ha terminado.
- **Menos datos y batería:** la lista de fotos de campo se pide cada minuto (era cada 15 s) y no se pide sin red; los desbloqueos, cada cinco minutos (era cada minuto) y al cambiar de nodo.

## 5.78.0

Revisión de funcionamiento (dos repasos de admin, juegos y sin cobertura). Lo grave, arreglado:
- **Jugadores con punto, apóstrofo o coma en su id** («Ana.G», «O'Neill») entraban pero no podían jugar: la sesión guardaba el id «limpio» y el servidor les rechazaba latido, avance y sincronización (403) sin que nadie lo viese. Ahora la sesión lleva el id tal cual (sólo se quitan caracteres invisibles).
- **La clave de misión caducaba a las 24 h de teclearla** aunque se estuviese jugando: quien la metió la víspera o llevaba más de un día en ruta dejaba de subir el avance. Ahora cada petición la renueva: caduca a las 24 h sin usarla.
- **«Se ha renovado el pase» era mentira** cuando el servidor seguía rechazando: ahora se dice la verdad (guardado en el móvil; hay que volver a entrar desde la portada).
- **Código de pegatina «SAGA01» por «SAGA_01»:** el móvil lo aceptaba sin cobertura y el servidor no, y el nodo se perdía al subir. El servidor perdona ahora los mismos espacios, guiones y guiones bajos.
- **Banco de pruebas:** al acabar restauraba una copia vieja de la configuración y se perdía lo guardado mientras corría (ajustes, jugadores, desbloqueables). Ahora sólo quita sus jugadores SIM_.
- **Gorra y gorro de lana modelados en Blender** (copa de seis paneles con pespunte, visera con grosor, botón; gorro con canalé y vuelta) y encajados también al volumen del pelo (afro, melena). Aún en ajuste.

## 5.77.0

- **Pantalla de la clave de misión, rehecha como de juego** (diseño «La torre», elegido entre tres maquetas): la foto de la portada a pantalla completa, el emblema que late con su anillo girando, «Una misión te espera» y cada letra de la clave en su propia ficha, que cae al escribirla. Si la clave no vale, las fichas se ponen rojas y tiemblan; si vale, se ponen verdes una a una y se entra. Por debajo sigue siendo un campo de texto normal (teclado del móvil, pegar y lectores de pantalla) y con «reducir movimiento» no se anima nada. Antes era una tarjeta oscura con un campo y un botón, como un formulario.

## 5.76.0

- **Tienda ordenada:** Personaje (cara y pelo) · Ropa (camiseta, pantalón y calzado) · Accesorios (cabeza, espalda, cintura y manos) · Conjuntos · Gestos. Dentro de cada hueco, primero lo de ruta de hoy; lo tradicional y lo vikingo, detrás.
- **Calzado:** fuera los zapatos hechos por código (zocas, zapatillas de monte): quedaban hinchados y no se ajustaban al pie. Ahora el calzado es el del propio personaje y se elige su color (o como viene). Quien llevaba zocas o zapatillas las pierde sin perder el resto de su aspecto (el servidor descarta ese hueco al leer y al guardar).
- **Escudo vikingo** en vez del zurrón (que era la misma mochila con otros colores): escudo redondo pintado en gajos con umbo de hierro y correa por el hombro. Mismo id, así que quien lo tenía lo sigue teniendo.
- **Accesorios nuevos de ruta, libres:** gorro de lana, cinta de deporte, mochila de día, riñonera, bastón de trekking y linterna. Cuatro conjuntos nuevos al principio: Senderista, Día de lluvia, Ruta de madrugada y A la carrera.
- **Pelo bajo los gorros:** sin mechones sueltos en frente y sienes y sin pelo asomando por encima; el que cae por debajo del ala, detrás y a los lados, se sigue viendo.
- **Gorra** más baja, con la visera sólo delante y curvada (antes rodeaba media cabeza como un ala plana). Aún pendiente de sustituir por un modelo mejor.

## 5.75.0

- **iPhone, franja lisa arriba en la portada** (junto a la isla dinámica): Safari pinta esa zona con un color plano y la foto no le daba ninguno, así que salía el azul del tema encima del cielo. Ahora se mide el color de arriba de la foto al cargarla y se le da a la barra (`theme-color`, fondo de la página y de la capa de la foto): se funde con el cielo. Al salir de la portada todo vuelve a como estaba.
- **«Desliza para girar» ya no pisa el nombre** cuando el color tiene nombre largo («Uxía · Amarelo chuvasqueiro»): va al pie del escenario.
- **Miniaturas de los objetos largos** (bordón, sacho, hacha, maza): salían como un palito pegado al borde de arriba y en las tarjetas de conjuntos ni se veían. Ahora cruzan la foto en diagonal y salen enteros.

## 5.74.0

- **Tienda: la cara se ve.** En el iPhone el escenario medía ~180 px y la cara que se está eligiendo salía del tamaño de un botón. Ahora en «Personaje» la cámara se acerca al busto y el personaje deja de girar solo y se queda mirando de frente (con el dedo se le sigue girando); en Ropa, Conjuntos, Objetos y Gestos vuelve al cuerpo entero, con una transición suave (directa con «reducir movimiento»). Además el escenario es algo más alto y la hoja de opciones algo más baja (ya se desplazaba por dentro).
- **Admin, tiempos de la clasificación en el móvil:** la tabla tenía 7 columnas y se cortaba por la derecha. En pantallas estrechas «Penalización» y «Acabó» pasan al detalle que se abre al tocar al jugador, y las tarjetas tienen menos relleno: caben #, jugador, nodos, total y sospechas.

## 5.73.0

- **Pantalla de entrada, repasada con la skill de diseño** (su inspector en un navegador real a 1440, 768 y 390 px: de 6 fallos y 6 avisos a 3 y 5). La descripción de la misión iba a 12,5 px y en gris sobre la foto: ahora a tamaño de leer y en blanco. Fuera las mayúsculas pequeñas espaciadas («MISIÓN DE CAMPO», el nombre de la misión, el distintivo de equipo), el filete a la izquierda de la descripción, las rayas entre jugadores (los separa el aire) y el degradado de los círculos de iniciales (color plano). El sello de versión deja la letra de máquina de escribir. Se quedan, a propósito: el velo oscuro sobre la foto (para leer encima) y la sombra del título (va sobre un cielo de claridad cambiante).

## 5.72.0

- **iPhone: el personaje desaparecía de la tienda** en cuanto se abría Ropa, Conjuntos, Objetos o Gestos (el escenario se quedaba vacío). Las fotos de los complementos se hacían encogiendo el lienzo de la tienda a 160×160 y volviéndolo a agrandar, y Safari no se recuperaba. Ahora se pintan aparte (fuera de pantalla) con el mismo tono y color que antes; el lienzo de la tienda ya no se toca. Probado con el perfil de iPhone (WebKit) y en Chrome.
- **Rótulos legibles:** en la tienda, los gestos y la ficha, los títulos de sección dejan las mayúsculas pequeñas espaciadas y apagadas por la frase normal, algo mayor («Color de camiseta / chaqueta»).
- **Panel de admin:** fuera la etiqueta que repetía el nombre del panel encima del título (Actividad, Registro de partida, Ajustes, Banco de pruebas, Vestuario, Clasificación); se queda la de aviso de datos personales. Las cabeceras de sección con descripción larga ya no dejan el título en una columna estrecha en el móvil.

## 5.71.0

- **Sonrisa leve.** Como el párpado, se fabrica sobre la piel de cada personaje (sin huesos de boca): las comisuras suben un poco y se van hacia atrás, y la mejilla las acompaña. En la tienda, la ficha y los retratos redondos, que están rehechos con ella. También sonríen los dos que no parpadean.
- **Párpado sin mancha oscura.** Al cerrar, la piel del párpado giraba pero su normal seguía mirando dentro de la cuenca: la luz la pintaba como sombra (sobre todo en el calvo). Ahora la normal gira con la piel, y el párpado se aclara hacia el color de la mejilla de debajo del ojo, porque en la textura la cuenca ya viene pintada oscura.

## 5.70.1

- **Párpados revisados uno a uno en los 10 personajes.** Al de barba se le bajaba también la ceja y el ojo cerrado quedaba con una mancha oscura. Ahora baja sólo la piel pegada al ojo, y el borde del párpado se mide en el canto que se ve (antes en la piel de dentro de la cuenca, y a algunos no les llegaba a tapar el ojo). A quien no le cierra limpio (dos de los diez) se le deja sin parpadeo: mejor eso que un ojo a medio tapar.

## 5.70.0

- **Los personajes parpadean, con su propia piel.** Los modelos de Mixamo no traen párpados: ahora se le fabrica uno a cada personaje al cargarlo (lo que sería una shape key de Blender), girando la piel de encima del ojo hasta taparlo y subiendo un poco la de debajo. Baja la piel de verdad, con su textura y la raya de las pestañas, así que el ojo cerrado parece un ojo cerrado y no una pieza lisa. Parpadean cada 2,5-6 s (a veces dos seguidos) en la tienda y la ficha; con el ojo cerrado se apaga el brillo de la córnea.

## 5.69.0

- **Manchas de brillo encima de los ojos:** el brillo de la córnea asomaba por encima de la abertura del ojo y se pintaba sobre el párpado. Ahora sólo cubre el centro del ojo.
- **Mirada viva:** en la tienda y la ficha la cabeza cambia un poco hacia dónde mira cada pocos segundos en vez de quedarse clavada en la cámara.
- Probado un párpado postizo para parpadear: con los ojos cerrados la cara quedaba lisa y daba más miedo, así que va apagado (sólo en el banco de pruebas).

## 5.68.0

- **Entrar antes con poca cobertura.** El 99 % de la primera carga es el mapa (~42 MB), y se bajaba del continente al nodo: lo último en llegar era justo donde se camina. Ahora va de cerca a lejos (corredor y nodos primero; el contexto lejano al final) y, en cuanto lo de la ruta está guardado, la pantalla ofrece **«Entrar ya»** con «Tu ruta ya está guardada. Lo de alrededor sólo se verá con cobertura.» Medido con red 3G lenta: se puede entrar a los **115 s** en vez de esperar **487 s**. El mapa guardado es el mismo; sólo cambia el orden (el plan del servidor, también).
- **Caras de los personajes:** retratos rehechos con las luces cálidas de la tienda, fondo crema, ojos con brillo, mirando a cámara y pintados al doble (el borde del pelo ya no sale dentado). Antes: una luz blanca plana, fondo gris frío y la mirada perdida hacia abajo.
- **Tienda y ficha:** luz de relleno neutra en vez de azul y luz de cara más cálida: la piel ya no sale pálida.
- El script de hornear retratos abre la tienda antes de llamar a la herramienta (se quedaba esperando).

## 5.67.0

- **Gestos de la tienda en tarjetas con icono** (los mismos del menú de gestos del mapa); el que suena se marca unos segundos.
- **Ficha de jugador:** el botón «Ir a él» pasa a «Ver en el mapa» (lo centra; «él» no valía para ellas ni para grupos).
- **Sin cobertura:** al quedarse sin red sale una vez «Sin cobertura · se guarda todo», con la piel del chip del tiempo y en su propia fila; se va solo a los 5 s y no se repite antes de 10 minutos aunque la cobertura vaya y venga. Al volver la red, nada. Comprobado: la app se abre y se juega sin red, y al volver sigue normal.
- **Portada:** el título ya no pisa al subtítulo (interlineado) y el subtítulo se lee sobre la foto (etiqueta con fondo oscuro discreto, sin sombra borrosa).

## 5.66.0

Pulido de diseño y animaciones, revisado con capturas en Chromium y WebKit (iPhone).

- **Conjuntos en tarjetas:** cada conjunto de la tienda enseña sus dos colores de ropa y las miniaturas de sus objetos, y el que llevas puesto sale marcado (antes eran píldoras sólo con el nombre).
- **Clasificación:** quien aún no ha empezado dice «Sin empezar» (no «Nodo 0 · 0m 00s») y sin barra vacía; en el podio, «—». Las filas entran escalonadas al abrir la hoja.
- **Letra de los botones:** «Permitir», «Seguir sin eso» y el resto de controles del juego y del panel heredan la letra de SAGA (salían con la del navegador; en WebKit, con serifa).
- **Panel:** la hoja de cada grupo de la barra de abajo sube y su velo se funde, y los paneles aparecen con una entrada corta (antes, de golpe). Con «reducir movimiento», sin animación.
- **Tiempos (panel):** la tabla no parte «0m 00s» en dos líneas en el móvil; se desliza de lado si no cabe.

## 5.65.0

- **Menos datos con poca cobertura.** El móvil pedía la partida entera (~200 KB) cada 90 s «por si acaso»: unos 8 MB por hora y jugador. Ahora el latido trae la huella de la misión (unas decenas de bytes) y la partida sólo se pide cuando cambian la misión o el nivel; la red de seguridad pasa a 10 minutos. Con «ahorro de datos» o conexión 2G, el latido va cada 60 s en vez de 30.
- **Barra inferior del panel (móvil):** la letra del panel en todos los botones (en el iPhone salían con serifa), «Guardar» sólo se ilumina cuando hay algo que guardar, la pestaña abierta con una raya arriba en vez de otra caja, iconos un poco más grandes y respuesta al tocar.
- Probado en Chromium y WebKit (iPhone): portada, mapa, tienda, panel y banco de pruebas sin errores.

## 5.64.0

Auditoría externa del 15/10/2026, **fase 4: el resto.** Probado en Chromium y en WebKit (el motor del iPhone): portada, mapa, tienda y panel con el banco de pruebas, sin ningún bloqueo de la CSP.

- **CSP más estricta:** fuera `'unsafe-eval'` (sólo `'wasm-unsafe-eval'`, que deja compilar el WebAssembly de los personajes 3D y nada más), e imágenes y conexiones limitadas a los servicios que de verdad usa el mapa (antes, cualquier `https:` y `ws:`).
- `/robots.txt` con `Disallow: /`, cabecera `X-Robots-Tag: noindex, nofollow` y `<meta name="robots">`.
- `/login-fondo.jpg` ya se sirve (daba 404): la portada sale con su foto.
- `<html lang>` y `<title>` salen de la misión (su idioma y su título).
- El zoom de página sigue bloqueado sólo en el juego, a propósito (pellizcar es del mapa); el panel sí deja ampliar.
- `/api/version`: la versión exacta sólo para quien tiene la clave, el panel y la propia red; un anónimo desde internet ve `status: ok`.
- El centro del mapa, si sigue el de fábrica (Madrid), sale de la caja de los nodos.

## 5.63.0

Auditoría externa del 15/10/2026, **fase 3: privacidad.**

- **Quien termina la ruta deja de dejar rastro:** al completar el último nodo se borra su posición, y sus latidos siguientes sólo dicen que está conectado, sin coordenadas.
- **Las fotos de las pruebas caducan.** Con su foto, miniatura, coordenadas y nota, se borran solas pasados N días (30 por defecto; 7 recomendado con menores; 0 = nunca). Se ajusta en Ajustes del panel, «Fotos de las pruebas». El servidor lo revisa cada hora.
- **El panel borra una prueba concreta:** «Ver las fotos guardadas» lista cada foto con su botón «Borrar». El borrado del jugador, el del panel y la caducidad usan la misma función.
- Revisado el historial del repo público: sin claves reales (todas las de los ejemplos son de muestra), sin fotos de personas, sin coordenadas de la ruta real. Quedan en commits viejos datos de red local de un servidor; la versión actual ya no los tiene.

## 5.62.1

- **Personaje con gaita (fallo crítico): la cabeza se torcía 40-55° y daba vueltas en la tienda y en la ficha.** La gaita sujeta la cabeza en una pose fija y three.js no reescribe un hueso cuyo valor no cambia, así que el giro de «mirar a la cámara» se sumaba en cada fotograma. Ahora la mirada parte siempre de la pose de la animación. Medido en los 10 personajes: 10-16°, igual que sin gaita.
- La barra de arriba del juego baja 8 px (rozaba el degradado de la barra de estado del iPhone) y el chip del tiempo baja con ella.

## 5.62.0

Auditoría externa del 15/10/2026, **fase 2: entrar como un jugador exige su PIN.**

- **PIN por jugador (6 cifras).** Se generan en Ajustes del panel («Generar PIN para los que faltan» / «Rehacer todos» / «Quitar PINs») y se ven UNA vez para repartirlos; el servidor sólo guarda su hash PBKDF2.
- Con PINs puestos, tocar un nombre en la portada abre «Tu PIN»; la sesión sale sólo de `POST /api/jugador/entrar` con el PIN bueno (tiempo constante, **5 fallos cada 10 min por IP y jugador → 429**). `/player/{nombre}` y `/api/game/{nombre}` dejan de regalar la sesión, y las emitidas antes de poner el PIN dejan de valer.
- **Sin cobertura se sigue jugando:** se entra una vez con red y la sesión (7 días) y el paquete guardado sirven offline. Si al tocar «Entrar» no hay red, se entra igual con lo que ya tenga el móvil. Si el servidor rechaza la sesión, el móvil vuelve a la portada a pedir el PIN.
- Topes por IP en `/api/client-errors` (60/min) y `/api/teselas/lote` (240/min).
- Test que recorre TODAS las rutas que cambian algo: sin sesión de jugador ni de admin, todas dan 400/401/403 salvo entrar, login/logout del panel, errores del cliente y teselas.
- Sin PINs puestos, todo sigue como antes.

## 5.61.1

- Fase 1 de la auditoría, remate: comprobado en producción, el código de la pegatina aún iba en claro en tres campos para imprimir la tarjeta (`physical_qr.label`, `physical_qr.card_text`) y en el nombre del objeto cuando era el propio código (`physical_item_label`). Ya no llegan al móvil; un nombre de objeto de verdad («Llave de hierro») se queda.

## 5.61.0

Auditoría externa del 15/10/2026, **fase 1**, manteniendo que todo funcione sin cobertura.

- **El código de las pegatinas QR («SAGA_01»…) ya no llega en claro al móvil.** Va su hash salado en `qr_hashes` (también la variante sin espacios ni guiones, que el escáner perdona). El móvil compara el hash de lo que escanea sin red y el servidor lo vuelve a comprobar al sincronizar. El panel de admin sigue viendo los códigos para imprimir.
- Las etapas futuras siguen en el móvil (sin ellas no se juega sin cobertura); lo que se quita son sus secretos.
- Se mantienen a propósito: las posiciones de los compañeros en el mapa (sólo con la clave y la sesión del jugador, nunca al terminar) y el modo prueba (`allow_debug_bypass`), que debe estar siempre disponible.

## 5.60.0

Auditoría externa del 15/10/2026, **fase 0: clave de acceso temporal para toda la web y la API.**

- Con la clave puesta, **toda `/api/*` exige la cookie de la clave y contesta 401 sin ella.** Sólo quedan fuera `/api/acceso`, `/api/mission/unlock`, `/api/admin/login`, `/api/version` y `/api/salud` (monitores). El panel de admin entra con su propia sesión, sin la clave.
- `POST /api/acceso` (alias de `/api/mission/unlock`): comparación en tiempo constante (PBKDF2 + `compare_digest`), **5 intentos cada 10 minutos por IP** (antes 10) y cookie firmada `HttpOnly` + `Secure` + `SameSite=Lax` de **24 h** (antes 180 días), atada al hash de la clave: cambiarla tira todas las sesiones.
- La clave sale de la variable de entorno `SAGA_CLAVE_TEMPORAL` (nunca del repo) y manda en cada arranque.
- La pantalla «Clave de acceso» sale antes de elegir jugador y también en el enlace directo de un jugador: un 401 de la API se toma como «pide la clave». El panel de admin enseña su login aunque `/api/config` dé 401, y la vuelve a pedir al entrar.
- El pase de jugador solo ya no abre la API: hace falta la clave.

## 5.59.6

- **El degradado de arriba, como estuvo de 5.44 a 5.58,** pero siempre en el verde casi negro de Musgo y algo más suave: se funde con el mapa. Era del color más oscuro del tema y con Ría (5.59) se volvió azul; 5.59.5 lo había quitado del todo.
- **El chip del tiempo con la piel del servicio del tiempo:** más pequeño (30 px en vez de 38), translúcido con un degradado del azul marino de la estación, la temperatura en crema y los iconos en celeste, con un filo celeste suave. Antes era una pastilla sólida del color del tema que pesaba mucho en el mapa.

## 5.59.5

- **Nada encima del mapa por arriba:** fuera la franja de 5.59.4 y cualquier sombra; el mapa llega hasta el borde.
- **El color que recibe el iPhone mientras se juega es siempre el verde casi negro de antes** (`#16211a`), sea cual sea el tema. iOS 26 funde ese color bajo la hora y la batería por encima de la página; con el azul del tema Ría se veía un degradado azul sobre el mapa y la barra. Con un color tan oscuro, como antes de 5.59, casi no se nota. En la pantalla de elegir jugador y en la carga sigue el color del tema.

## 5.59.4

- **Arriba, sin degradado.** Se deshace lo de 5.59.3 (quitarle el color al iPhone fue peor) y, en su lugar, una franja lisa del color de la página justo detrás de la hora y la batería. iOS 26 funde ese color bajo la barra de estado por su cuenta y no se puede apagar desde una web; cayendo sobre una franja de su mismo color no se nota, y el mapa empieza limpio debajo, sin nada encima de la barra.

## 5.59.3

- **Fuera el degradado azul de arriba en el iPhone.** No lo pintaba la página: iOS 26 coge el `theme-color` (con el tema Ría, azul) y lo funde bajo la barra de estado por encima del contenido, tapando el mapa y difuminando la barra de arriba. Mientras se juega en un iPhone ya no se le da ese color; al salir del juego vuelve.
- **Menú de gestos:** cruz para cerrar arriba a la derecha (además de «Cerrar» y Esc), y con el menú abierto se puede mover el mapa alrededor de tu muñeco: ya no hay velo que atrape los toques ni se cierra tocando fuera.

## 5.59.2

- **Al tocar tu personaje, ya no se sube.** El menú de gestos dejaba de cambiar el margen del mapa y recentrarte (con la cámara inclinada y la cabeza del muñeco, acababas casi fuera por arriba). Ahora, sólo si la hoja te tapa los pies, el mapa se desliza lo justo para que asomen encima; al cerrar vuelve exactamente donde estaba.

## 5.59.1

- **Los permisos se piden al llegar al 100 %**, en la misma pantalla de carga. Antes había que esperar a que se montase el juego entero y la barra se quedaba unos segundos llena sin pasar nada.
- **Fuera el degradado de arriba del mapa.** Eran 120 px del color del tema al 88 % tapando el mapa; queda sólo una sombra gris muy fina detrás de la barra de estado del iPhone (para que se lea la hora). La niebla del horizonte, también sólo en el horizonte.
- **El menú de gestos ya no mueve la cámara** si tu muñeco se ve encima de la hoja (lo normal): antes te subía hacia la barra de arriba y te dejaba descentrado.
- **Tienda:** la pista «↔ Desliza para girar» va arriba, entre el nombre y la cruz; abajo quedaba sobre la peana y medio tapada por la hoja.
- Tema Ría: los botones («Listo», «Tienda de ropa») con el azul de siempre; el celeste dejaba el texto blanco sin contraste.

## 5.59.0

- **Mensajes rápidos que ve tu grupo.** El menú que sale al tocarte tiene ahora dos filas que se deslizan: los gestos y ocho frases cortas («¡Hola!», «¡Vamos!», «¡Espérame!», «¡Estoy aquí!», «¿Me ayudas?», «¡Bien hecho!», «Vale», «Paro un momento»). Salen unos segundos en un bocadillo encima de tu muñeco y, por `POST /api/reaccion`, también encima del tuyo en el mapa de los demás (les llega con el siguiente latido, ≤ 30 s), junto con tu gesto. Sólo frases del catálogo, nunca texto libre (hay menores), y una cada 1,5 s como mucho. Cada móvil la pinta en su idioma.
- **«Saludar» en la ficha de un compañero se ve:** la cámara vuelve a ti, tu muñeco saluda con «¡Hola!» encima, y el otro lo ve. Antes saludabas con la cámara puesta en él y no veías nada.
- **Ficha de jugador rediseñada:** su personaje 3D y su foto, grandes y lado a lado, con su nombre y su conexión debajo de la foto.
- **Tema nuevo «Ría (azul claro)»** en Admin → Ajustes, mucho más claro que los otros tres. Y la pantalla de elegir jugador ya no se cierra a negro: tenía un velo al 95 % pensado para una foto de fondo que no existe.
- **Pantalla de carga:** un corte de datos de un momento se reintenta solo antes de decir «No se ha podido completar» (salía el fallo y de golpe «Todo preparado»), y el fallo ya no se anuncia mientras el mapa sigue bajando. «Todo listo» con los permisos sube: el hueco del botón «Entrar igualmente» se pliega en vez de quedarse.
- **Al entrar al mapa ya no se mueve:** abre en el zoom al que se centra en ti y la primera vez que llega tu GPS se centra sin animación.
- **La tarjeta del tiempo sólo dice «servido por MeteoLocal».** Open-Meteo (que pide que se le cite) pasa al pie, con los créditos del mapa, donde también vuelven los del Catastro.
- La píldora «Fuera del trazado» baja encima de los botones redondos: en medio de la pantalla tapaba la cabeza de tu muñeco.

## 5.58.0

- **Casas del Catastro hasta 3 km alrededor de la ruta** (antes 1 km): con la cámara inclinada se ve lejos y las casas se acababan en mitad del pueblo. Salen desde el zoom 14 apareciendo poco a poco, en vez de aparecer de golpe en el 15.
- **Tienda de ropa: el personaje entero a la vista.** El lienzo 3D empieza debajo de la fila del nombre y la cruz, no sólo de la muesca: la cabeza quedaba detrás de la etiqueta y, en un iPhone con isla, pegada a la barra de estado. La peana, más pequeña y gris azulada (la crema se veía como un foco blanco cortado).
- **Menú de gestos compacto.** Una rejilla de cuatro sin títulos de grupo: la hoja pasa del 60 % de la pantalla a un tercio, y tu muñeco queda a la vista encima mientras pruebas gestos (antes el mapa lo subía hasta debajo de la barra de arriba).
- **Ficha de jugador más baja** (el escenario 3D hasta el 30 % y 260 px, antes 40 % y 340 px).
- **Pantalla de carga sin saltos:** el hueco de «Entrar igualmente» está desde el principio; al aparecer ya no empuja la tarjeta del tiempo hacia abajo.
- **Textos del botón del juego en castellano.** Una misión en castellano enseñaba «Achégate máis · 1,2 km», «Segue buscando», «Agardando nodo»… El puente de idioma ya los traduce, con la distancia detrás. La píldora «Fuera del trazado» usa coma decimal (1,2 km).

## 5.57.0

- **Las casas en 3D, otra vez.** 5.55 las apagó buscando el fondo borroso del iPhone; la causa era el proxy de teselas (5.56.3), no las casas. Vuelven a pintarse (calidad media y alta; en baja no). Sólo existen dentro de la zona de la misión más 1 km, que es lo que prepara `mapa3d.py` del Catastro: fuera de ella no hay ninguna que mostrar.

## 5.56.4

- **«Fuera del trazado» también en gallego.** La píldora del mapa 3D que avisa de la distancia al trazado salía siempre en castellano; el puente de idioma ya la traduce («Fóra do trazado · 312 m»).
- Comprobado desde un Chromium sin ventana contra producción, situado lejos de la ruta, a decenas de km: con la 5.56.3 la foto llega nítida hasta zoom 19 y ninguna tesela sale «fuera de zona».

## 5.56.3

- **El fondo borroso en el iPhone, de verdad.** Los logs del servidor enseñaron que el móvil pedía las teselas de alrededor del jugador y el servidor contestaba 404: el proxy sólo sirve foto detallada hasta 10 km de la ruta, y el organizador probaba a decenas de km de la ruta de prueba. Alrededor del jugador sólo llegaban teselas de zoom 12 (margen de 60 km), estiradas: fondo borroso y muñeco nítido. Además, con el relieve activo, un 404 a la vista hace que MapLibre degrade toda la capa de foto ([maplibre #4692](https://github.com/maplibre/maplibre-gl-js/issues/4692)). Ahora el detalle se sirve hasta 60 km de la ruta (120 km para zoom medio) y, más allá, una tesela en blanco con 200 en vez de un 404. Ni el código del mapa ni MapLibre ni iOS tenían la culpa.

- **Causa del mapa borroso en el iPhone: la caché de Cloudflare.** Cloudflare guardó las teselas de la foto del IGN (24 h) y del relieve del IGN (7 días) cuando estuvieron activas, y siguió sirviéndolas a los móviles aunque el servidor ya diese Esri y Terrarium: por eso el fondo salía borroso con cualquier versión, incluida la 5.51.1. Las teselas llevan ahora `CDN-Cache-Control: no-store`: Cloudflare no las guarda y el móvil recibe siempre lo que sirve el servidor. Hace falta vaciar la caché de Cloudflare una vez.

## 5.56.1

- **MapLibre fijado en 6.10.0**, la versión de la 5.51.1 (la última en la que el fondo del mapa se veía nítido en el iPhone). Desde la 5.52.2 iba la 6.13; con el estilo del mapa ya igual que en 5.51.1, el fondo seguía borroso en el iPhone, y la librería que lo pinta era la diferencia que quedaba.

## 5.56.0

- Créditos del mapa al día: solo Esri y Terrain Tiles (el relieve del IGN y las casas del Catastro están apagados).


- **El tiempo, servido por MeteoLocal.** La tarjeta «Tiempo para la partida» lleva debajo «servido por MeteoLocal» con su marca («Meteo» en el color del tema), y «datos de Open-Meteo» en pequeño. Rediseñada con la piel de SAGA: iconos de trazo propios (nada de emoji), la misma tarjeta que la de permisos (rótulo en el color del tema, filo fino) y, por hora, icono, temperatura, viento y la lluvia cuando la hay; los avisos, como etiqueta. El chip del mapa es ahora como los botones redondos (sólido, mismo halo, 38 px) y se alinea con la barra del nodo; el aviso de lluvia/tormenta/viento, con su icono y el botón como los demás. Fuera de la zona de la estación (`SAGA_TIEMPO_ESTACION_LATLON`, a más de 25 km; por ejemplo fuera de Galicia) ya no se mezcla lo medido en la estación: se sirve la previsión de la zona de la misión, igual con la marca de la estación. En castellano, gallego e inglés.
- **Pantalla de carga que dice qué prepara.** Fuera «Mapa · ≈ 30 s»: debajo de la barra va «Preparando la app y los personajes…», «Guardando los retos de la misión…», «Bajando el mapa de la ruta…», «Casi listo…» y «Todo preparado». El tiempo sólo si la espera es larga, y en minutos («Quedan unos 3 minutos»). Los cambios de texto entran fundiendo.
- **Transición de la carga a los permisos.** Al terminar ya no se cambia a otra pantalla: sigue la misma, la barra llega al 100 % desde donde iba, el título pasa a «Todo listo», la previsión se apaga en su sitio y en ese hueco sube la tarjeta de permisos. Logo, título y barra no se mueven (la pantalla va anclada arriba). Arreglado además un apagón de medio segundo en ese relevo: el velo de la carga estaba dentro del marco del juego, que entra fundiendo desde transparente; ahora va aparte. Con «reducir movimiento», sólo fundidos cortos.

## 5.55.0

- **Fondo del mapa como en 5.51.1.** En el iPhone el jugador salía nítido pero el terreno de fondo borroso desde la 5.52. Vuelven el relieve de Terrarium (el del IGN queda apagado en el servidor, `RELIEVE_IGN_EN_EL_MAPA`), el sombreado de antes y el mapa sin casas en 3D (apagadas, no borradas). Cambia el nombre de la caché del mapa para que los móviles dejen de usar el relieve del IGN guardado: la primera vez vuelve a bajar el mapa.

## 5.54.0

- **Mapa del iPhone como en la 5.51.1: satélite de Esri otra vez y relieve hasta z12.** Probado en WebKit (el motor de Safari) con perfil de iPhone (390×844, densidad 3), cámara quieta y siguiendo a un jugador con fixes de GPS cada 1,5 s, z16-z19, en 3D y 2D, contra la 5.51.1 y con cada conmutador: WebKit de escritorio NO deja el mapa más borroso que la 5.51.1 (misma nitidez quieto y en marcha, mismas teselas cargadas, hasta z19). Lo que sí se mide es la foto: a z18-z19, donde se juega, la PNOA de la zona sale más blanda y lavada que Esri (varianza del laplaciano 45/41 contra 66/53; energía de bordes 4,6/2,3 contra 5,4/2,8): sin tejados ni coches nítidos, «otro mapa». Por eso el satélite vuelve a Esri en todo el mapa (`PNOA_EN_EL_MAPA = False` en `runtime/teselas.py`; el camino de la PNOA sigue ahí y probado), sin el contraste/saturación que se le ponía a la PNOA, y la caché de teselas del móvil cambia de nombre (`…-v5.54-esri`, plan 7): quien tenía la PNOA guardada vuelve a bajar el mapa en la pantalla de carga. La forma del terreno vuelve a z12 (como en 5.51.1); el sombreado sigue con el MDT05 a z14, así que los taludes se siguen leyendo. Los créditos ya no citan la PNOA.
- **Casas en el iPhone.** Safari no da la memoria y da pocos núcleos, así que todo iPhone arrancaba en calidad «baja» y nunca veía las casas. Ahora un iPhone con muesca o isla (iOS, densidad 3 y lado largo de 812 px o más: del X en adelante) arranca en «media»: casas del Catastro y hasta seis cuerpos 3D. Los Plus viejos (736 px) siguen en «baja». Si el medidor de fotogramas de los avatares baja a «baja» jugando, el mapa apaga también las casas.

## 5.53.2

- **Pantalla de carga sin textos de sobra.** Una sola barra para todo (app, misión y mapa juntos; el mapa pesa más porque es lo que más tarda), con el porcentaje y, debajo, sólo el nombre de lo que baja ahora («Mapa») y el tiempo que queda cuando se sabe («Mapa · ≈ 2 min»). Fuera la explicación de arriba, las tres barras con sus detalles, los MB y la lista larga de lo que falta. La barra nunca retrocede. «Entrar igualmente» sigue igual de a mano, con una sola línea debajo («Sin cobertura no tendrás el mapa.»). «Reintentar» sólo sale si algo falló, y el error se sigue diciendo («Mapa: Faltan 45 teselas del mapa»). Los créditos del mapa, en letra pequeña al pie.
- **«Tiempo para la partida» con el diseño de la app.** Tarjeta como las del jugador (mismo fondo, borde, radio y sombra del tema), las próximas horas en una fila compacta (hora, cielo, temperatura y la probabilidad de lluvia sólo cuando pasa del 20 %), el viento de ahora arriba a la derecha y los avisos de lluvia, tormenta o viento como etiquetas pequeñas. Al pie, «por la estación configurada y Open-Meteo» (la previsión por horas es de Open-Meteo). Va debajo de la barra, y si no hay datos no sale. En español, gallego e inglés.
- **El chip del tiempo del mapa, a juego:** tarjeta sólida del tema en vez de cristal, temperatura más visible y el viento separado con una línea fina. El aviso grande (lluvia, tormenta, viento) usa también la tarjeta y el radio del tema.
- **Diagnóstico del mapa borroso en iPhone.** Conmutadores del estilo SÓLO por la dirección: `?mapa=esri,terreno12,sinterreno,sinsombra,sincontraste,fade,pr2,sinedificios` (satélite de Esri, relieve hasta z12 como en 5.51.1, sin terreno 3D, sin sombreado, sin contraste/saturación/brillo, fundido por defecto, pixelRatio con tope 2, sin casas). Se guardan en la sesión (sobreviven a la recarga de la PWA) y, mientras haya alguno, sale el panel con el botón «Normal» para quitarlos. `?depurar-mapa=1` suma una sección «Mapa» (zoom, inclinación, pixelRatio del mapa y del móvil, tamaño del lienzo, GPU y `maxTextureSize`, terreno y sus teselas, teselas cargadas/pendientes y su zoom máximo por fuente, versión de MapLibre) que también copia «Copiar», un botón por conmutador y «Ocultar» para ver el mapa sin el panel. Ruta nueva `/map-tiles/esri/{z}/{x}/{y}.png` (siempre Esri, misma zona y tope; el service worker no la guarda). Sin parámetros no cambia nada.

## 5.53.1

- **El porcentaje de la descarga avanza poco a poco.** Las teselas se piden en lotes de 30 (4 a la vez) en vez de 120 (3 a la vez): el porcentaje sólo sube al cerrar un lote, y con lotes grandes se quedaba minutos en 0 % y luego saltaba a 4 %, 7 %…

## 5.53.0

Arreglo del mapa de la 5.52 (borroso en el iPhone y carga eterna) y todas las mejoras pendientes.

- **Mapa nítido otra vez en el iPhone.** Fuera el tope de fotogramas que la 5.52 metía en calidad baja (la del iPhone) tocando una pieza interna de MapLibre; el relieve vuelve a z14.
- **Carga mucho más rápida con la caché del servidor vacía.** Al preparar el mapa 3D, el servidor baja y guarda también la foto aérea de toda la zona (mismo plan que el móvil); los lotes aguantan más y ya no se cae a pedir miles de teselas sueltas.


- **El relieve rehecho en el panel llega a los móviles.** «Preparar mapa 3D de la zona» deja una versión (`mapa3d_version` en `/api/config`, huella de `mapa3d.json`) que va en la URL del relieve y de los edificios (`/dem-tiles/…png?v=…`, `/api/edificios?v=…`) y en la firma del mapa guardado: si cambia, la pantalla de carga vuelve a bajar SOLO el relieve y los edificios, y quita los de la versión vieja cuando el nuevo está entero. El service worker sirve primero la copia de esa versión; sin red, la de otra versión antes que un monte plano. El lote de teselas acepta y devuelve el `?v=`. Los edificios guardados ya no piden red mientras se juega.
- **Paquete offline más ligero: de ~3000 a ~1950 teselas y de 86 a 54 MB de mapa** (102 → 71 MB con la app; ruta de prueba de ~10 km). El relieve lejano (z11-z12) iba en toda la comarca (±110 km) y el entorno (±60 km): 41 MB. Ahora z11 llega a 40 km de la ruta (lo que pide el horizonte con la cámara inclinada) y z12 a 15 km: 7,4 MB. Región, comarca y entorno de imagen con menos lado (z8-z12: ~900 → 285 teselas), suficiente para desampliar sin huecos. La ruta, sus alrededores y el detalle de los nodos no cambian.
- **Pantalla de carga más clara.** Cada parte enseña los MB bajados y, en cuanto hay con qué estimarlo, el tiempo que falta («12,3 MB · ≈ 2 min para terminar»). «Entrar igualmente» dice qué falta de cada parte y qué pasará sin cobertura (el mapa en blanco o plano donde falte, los nodos sin poder jugarse…).
- **«Preparar mapa 3D de la zona» calienta también la caché de satélite del servidor** (fase «satélite», o sola con `--solo satelite`): baja de antemano las teselas que pedirá la pantalla de carga de cada móvil, con el mismo plan que el cliente (`runtime/plan_teselas.py`, copia de `planificarTeselas` comprobada contra él en los tests), a la misma carpeta y con el mismo tope de caché que el proxy. 5 peticiones a la vez con pausa y reintentos; lo que ya está en disco no se pide. Calentar sólo el satélite no cambia la versión del mapa 3D: los móviles no vuelven a bajar el relieve.
- **Lotes de teselas que aguantan la caché fría:** el servidor atiende 16 teselas a la vez por lote (eran 8) y el móvil espera 0,75 s por tesela (90 s para un lote de 120; eran 30 s fijos). Con el IGN a ~3,7 s por tesela los lotes caducaban y el móvil repetía cientos de teselas de una en una.
- **Los nodos 3D ya no dan un salto al superar uno.** Al cambiar de nodo se rehacían todos con una fase al azar y el ritmo de cada uno dependía del reloj global: todas las bolas saltaban a la vez justo en la celebración. Ahora la fase sale del id del nodo y cada uno lleva su propio reloj.

- **El tiempo en el juego.** `/api/tiempo` da el tiempo en el centro de la zona de la misión: lo medido por una estación propia si se configura (`SAGA_TIEMPO_URL`, formato /api/weather compatible) y la previsión por horas y por cuartos de hora de Open-Meteo. Caché de 12 min, 4 s de límite por fuente y, tras un fallo, 2 min sin volver a preguntar; si no contesta nadie se sirve lo último bueno con su hora. En el móvil: un chip discreto en el mapa (cielo, temperatura, viento y rachas), un aviso de lluvia fuerte, tormenta o viento fuerte en las próximas 2 h («Lluvia en 30 min: busca refugio», «Viento fuerte: cuidado en zonas altas») y la previsión de las próximas horas en la pantalla de carga. Sin red se enseña lo último guardado con su hora. En castellano, gallego e inglés.
- **Avisos al organizador por ntfy** (apagados por defecto; Ajustes → Avisos): jugador que termina, primer jugador en cada nodo, sospecha fuerte del antitrampas (3 en 15 min), jugador sin señal más de 30 min en plena partida y errores del servidor repetidos. Se agrupan en una notificación por minuto, cada cosa avisa una vez y hay un tope de 10 por hora. Servidor, tema y token sólo por entorno (`SAGA_NTFY_URL`, `SAGA_NTFY_TOPIC`, `SAGA_NTFY_TOKEN`). Botón «Enviar aviso de prueba».
- **Personajes con mirada.** En la tienda y en la ficha de un compañero la cabeza busca la cámara (giro suave del cuello y la cabeza, con tope; si la cámara queda detrás, vuelve al frente) y los ojos llevan córnea: un casquete que sólo suma el reflejo, así la luz deja su puntito de brillo en el ojo. Los ojos se localizan solos en la malla de cada personaje (los modelos no traen huesos ni morphs de ojos o párpados: parpadear no es posible). Luz de relleno suave a la altura de la cara.
- **Gestos: fuera los que no se veían.** Quedan siete: Saludar, Aplaudir, ¡Bien!, Por ahí, Encoger los hombros, Asentir y Negar (estos dos, con el giro de la cabeza exagerado para que se note en el mapa). Se quitan De acuerdo, Mirar, ¡Uf!, Pensar y Esperar: lo ya ganado pasa al gesto más parecido (De acuerdo → Asentir, Mirar → Por ahí, ¡Uf! y Esperar → Encoger los hombros, Pensar → Negar), una regla guardada que daba uno quitado da su sustituto y la regla de la primera foto da «Por ahí». Encoger los hombros pasa a ser libre.
- **Menú de gestos sin taparte.** Al abrirlo, el mapa sube lo que mide la hoja y tu muñeco se ve encima mientras eliges; al cerrarlo vuelve donde estaba.
- **Pies que ya no patinan.** El ritmo del paso se ajusta a lo que avanza de verdad cada animación (andar 1,55 m/s, correr 3,1 m/s): antes el pie apoyado se deslizaba hacia atrás andando y hacia delante corriendo.
- **Panel: el personaje de cada jugador** junto a su foto en la lista y en la ficha de Jugadores.
- **`/api/salud` para la monitorización:** versión, si la base de datos responde, disco libre del volumen de datos y si el mapa 3D está preparado. 200 si va bien, 503 si la base no responde o queda poco disco. Sin datos de jugadores.

## 5.52.2

Mantenimiento.

- **Dependencias al día (las seguras):** FastAPI 0.142.2, Starlette 1.7.0, Pydantic 2.13.5, Uvicorn 0.54.0, osmium 4.3.1; MapLibre 6.12, TanStack Query 5.104, JSZip 3.10.2, Zustand 5.0.15, Vite 8.3.2 y herramientas. Quedan para más adelante, porque piden revisar código, three 0.186, meshoptimizer 1.3 y ESLint 10.

## 5.52.1

Arreglos de la preparación del mapa 3D, encontrados al lanzarla en el servidor con la ruta real.

- **La zona de la misión ya no llega hasta Madrid.** El centro del mapa de la configuración, que suele quedarse en el valor de serie (Madrid), se sumaba a los nodos y estiraba la zona de una ruta gallega a media España. Ahora sólo cuenta si la misión no tiene nodos. También afecta al proxy de teselas, que servía esa zona enorme.
- **Relieve del IGN:** el servicio devuelve a veces la rejilla con `dx`/`dy` (celdas no cuadradas) en vez de `cellsize`; ya se lee bien.
- **Edificios del Catastro:** si en lugar del zip llega una página web, ya no se guarda como si fuera el zip ni rompe toda la preparación: ese municipio se salta y se avisa.

## 5.52.0

Jugadores, fotos, gestos y el vikingo (ronda 12).

- **Los demás ya no van «asociados» a ti.** El corro de 5.49 se abría en PANTALLA alrededor de TU icono, con un umbral
  del tamaño del muñeco (unos 20 m a z18), y el cuerpo 3D se recolocaba cada fotograma con `unproject` de ese punto
  de pantalla. Como la cámara te sigue, al andar tú cambiaba el sitio del compañero. Ahora tu posición no interviene:
  solo se abren en corro los compañeros que coinciden entre ellos (a menos de 3 m, y siguen juntos hasta 4,5 m). El
  apartado es de 2,2 m en el suelo, fijo por jugador, y a z19,5 baja al 70 %. Medido en el navegador: andando 50 m, el
  cuerpo de un compañero quieto no se mueve ni un centímetro, a z18 y a z19,5.
- **Cada compañero mira hacia donde apunta SU móvil.** El latido manda `heading`, que es el rumbo de tus fixes de GPS.
  El servidor lo guarda solo en memoria y caduca a los 20 s. Si no llega, el compañero mira hacia donde anda.
- **Las fotos de campo, encima de los jugadores.** Se suben por encima de los retratos y de los cuerpos 3D, y por
  debajo solo de la celebración. El toque que abre una foto ya no abre también la ficha del jugador que hay debajo.
- **Menú de gestos nuevo.** Tres grupos, un icono por gesto y fichas grandes en tres columnas. Tocar un gesto no
  cierra el menú: tu muñeco lo hace en el mapa, y su ficha se marca mientras dura. Los gestos bloqueados enseñan cómo
  se ganan.
- **El vikingo.** Llega con un zurrón vikingo (cuero y piel de oveja) y un hacha barbuda. Además hay una
  maza de madera y vuelve el sacho. Los tres objetos de mano se hacen por código y usan el agarre del bordón,
  autorado en Blender. Se ha revisado de cerca, de frente, de lado y andando: la mano cierra sobre el mango.
  `item:sacho` y `item:mochila_vikinga` son libres. `item:hacha` e `item:maza` se ganan: la regla «Completar un nodo
  concreto» del nodo vikingo se pone desde su cajón.

Mapa 3D de la zona y batería.

- **Satélite PNOA del IGN.** Dentro de España, desde z11, la foto aérea es la ortofoto PNOA (IGN / Xunta, CC BY 4.0),
  que sí se puede guardar en el móvil para jugar sin cobertura. Lleva un toque de contraste y saturación, porque llega
  algo lavada. Esri queda solo de respaldo: a zoom bajo, fuera de España o si el IGN falla. Cada origen tiene su
  propia carpeta de caché en el servidor, y el servidor sigue sirviendo solo la zona de la misión.
- **Relieve de 5 m y casas en 3D.** Hay un botón nuevo en Ajustes, «Preparar mapa 3D de la zona», y también la orden
  `python -m backend.app.runtime.mapa3d`. Pide al IGN el MDT05 (y el MDT25 para z11-z13) de la caja de la misión, en
  bloques, con pausas y reintentos, y genera teselas terrain-RGB de z11 a z15 en `data/dem_ign`. También baja del
  Catastro los edificios de los municipios de la zona: los municipios se descubren por la caja, mediante el ATOM de
  INSPIRE. La altura de cada edificio es plantas × 3 m + 0,6. Todo corre en un proceso aparte, con su progreso en el
  panel, y no frena al servidor. `/dem-tiles` sirve primero lo preparado y, si falta, Terrarium. `/api/edificios`
  devuelve las casas recortadas a la misión, sin ninguna encima de un nodo y comprimidas con gzip. Nada de esto entra
  en el repositorio (`.gitignore`).
- **El mapa del jugador.** La forma del terreno llega hasta z14 (antes z12) y el sombreado hasta z15, con exageración
  0,55. Las casas salen desde z15, en color teja suave y con opacidad 0,85, por debajo de la ruta, los nodos y los
  jugadores. En móviles de calidad baja no salen. Los créditos (PNOA, MDT05, Catastro) están al pie de la pantalla de
  carga.
- **Offline.** La pantalla de carga baja también el relieve z15 de la zona de misión y del corredor y los edificios. La caché de teselas es
  nueva (`saga-route-tile-coverage-v5.52-pnoa`) y la firma del plan sube a 6, así que cada móvil vuelve a bajar el
  mapa una vez. El service worker sirve los edificios sin red.
- **Batería.** Las propiedades que laten (pulso del tramo, halo, moneda, guía) ya no llevan la transición de 300 ms:
  con ella, el mapa se repintaba unas 29 veces por segundo con la cámara quieta. En calidad baja, el mapa tiene un tope
  de 30 fps. Con la pestaña oculta, el latido se despierta cada 500 ms en vez de cada 100.

## 5.51.3

Solo CI, sin cambios en el juego.

- **El escaneo semanal de secretos fallaba siempre.** Gitleaks recorre todo el historial y marcaba como clave la
  contraseña de prueba «clave-de-mision-123» de dos tests (commit de 5.43.0). `.gitleaksignore` ignora esas dos
  apariciones concretas; cualquier otra sigue saltando.
- **Dependabot no propone eslint 10.** eslint-plugin-react 7.37.5 solo admite hasta eslint 9 y el grupo
  «frontend-tooling» no se podía instalar (ERESOLVE). Con eslint 9 instala, el lint da 0 errores y el build pasa.

## 5.51.2

El «Smoke Check» fallaba en cada push desde 5.48.0. No era el juego: era el contrato.

- **`scripts/contract_check.py` esperaba la semilla de serie del Simón.** En 5.48.0 («Simón y laberinto: un patrón
  por jugador») el normalizador pasó a vaciar «saga-simon» a propósito, para que el servidor dé una semilla por nodo y
  jugador; el contrato seguía pidiendo que se guardase tal cual y paraba ahí, sin llegar a los tests. Ahora comprueba
  las dos cosas: que una semilla puesta por el organizador se conserva y que la de serie se queda vacía. Sin cambios
  en el juego.

## 5.51.1

Corrección de una compañera que sólo se veía como retrato.

- **Los compañeros sin conexión ya se ven como muñeco 3D.** El mapa quitaba el aspecto a quien llevaba más de 10 minutos sin dar señales y sólo dibujaba su retrato, aunque se ampliara al máximo. Ahora todos los que tienen una posición conocida salen en 3D en su última posición, y su retrato sigue atenuado.

## 5.51.0

- **Los compañeros ya no se quedan en retrato sin avisar.** Si el móvil no tenía el modelo 3D de algún personaje (porque
  se entró «igualmente» o falló la red al bajarlo), el compañero se veía solo como icono por mucho que se ampliara. La
  pantalla de carga ya no da por buena la parte «App» si faltan modelos que el servidor sí tiene: enseña el fallo
  («Faltan N archivos de los personajes por bajar») y deja reintentar. Y si alguien entra igualmente, el mapa muestra un
  aviso pequeño, «Faltan personajes por descargar · Descargar»: al tocarlo se bajan con su barra y los muñecos aparecen
  al terminar. Sin conexión explica que se verán como retratos hasta tener red. Nada se baja solo mientras se juega.
- **Tienda: cada cosa en su pestaña.** El pelo pasa a «Personaje» (junto al personaje); «Ropa» queda con camiseta,
  pantalón y calzado, por ese orden; «Objetos» solo lleva lo que se lleva puesto. Los candados siguen igual.
- **Admin, Jugadores:** nuevo filtro «Sin actividad» (sin latido en más de 30 min y sin terminar) y cada filtro vacío dice
  lo suyo («Nadie ha terminado todavía», «Nadie está en vivo ahora»…) en vez de «Ningún jugador coincide».

---

## 5.50.0

- **Admin: la barra de nodos se lee bien.** Las tarjetas son más altas y enseñan número, nombre, tipo con su icono y un
  estado (completo, con aviso o incompleto); el nodo actual va muy marcado. Ya no hay barra de desplazamiento tapando el
  texto: se mueve con las flechas, la rueda, el arrastre o el dedo. Arriba pone «Nodo 2 de 10», cuántos están incompletos
  o con aviso, y hay botones claros de «Añadir nodo» e «Imprimir QRs». En el ordenador se reordena arrastrando el asa ⠿
  (las flechas ◀ ▶ siguen). La marca de versión ya no se solapa con la barra.
- **Admin: el editor de nodo se ha rehecho por secciones.** En vez de tres pestañas con una pila de campos, hay una
  cabecera fija (nombre, tipo, estado, «cambios sin guardar» y los botones Guardar, Cerrar y ⋯ con Cambiar tipo y
  Eliminar) y secciones que se pliegan y enseñan un resumen cerradas: Identidad y tipo, Dónde y acceso, Cómo se juega,
  Historia y pistas, Recompensas (con la recompensa de vestuario dentro) y Avanzado. Cada campo lleva su ayuda, los
  textos largos un contador, y a la derecha se ve una maqueta del móvil del jugador. Los avisos (falta nombre, posición,
  preguntas, un objeto que nadie entrega) salen en su sección. Ctrl+S guarda y Esc cierra. En el móvil es pantalla
  completa con barra de abajo. Los mismos campos, claves y validaciones de antes: sólo cambia el orden y la piel. Guardar
  sigue cerrando el editor al terminar, como antes.
- **Admin: Jugadores, Minijuegos y Ajustes más ordenados.** Jugadores es una lista con foto, tipo, estado en vivo,
  nodo y progreso, con búsqueda, filtros y un menú ⋯ por jugador; la ficha se abre en un panel lateral. Minijuegos
  muestra una tarjeta por juego agrupada por familia. Ajustes tiene buscador y atajos a cada sección. Todos los paneles
  comparten botones, tarjetas, tablas y avisos, con letra de 15 px, contraste alto, foco visible y objetivos de 44 px.

- **Los compañeros que no han elegido personaje ya se ven en 3D aunque el móvil vaya justo.** En el móvil, quien llegaba
  a «calidad baja» (se queda en 3 muñecos) contaba SU PROPIO cuerpo dentro del tope: tú y dos compañeros ocupabais todo
  y los demás se quedaban con su retrato por mucho zoom que hicieras (le pasó a una compañera sin personaje elegido).
  Ahora tu cuerpo no gasta plaza del tope, el reparto se hace por distancia en PANTALLA al centro del mapa, quien ya va
  en 3D no parpadea por una diferencia pequeña, y quien no tiene relieve cargado en su punto ya no ocupa plaza ni se
  queda sin cuerpo: pasado un segundo usa la cota del centro del mapa.
- **`?depurar-mapa` enseña por qué cada jugador va en 3D o en retrato.** Con ese parámetro sale una tabla pequeña (nombre,
  si eligió personaje, qué modelo usa, 3D o retrato y el motivo: tope de calidad, sin modelo en el móvil, presencia
  antigua, zoom bajo, fuera de pantalla…), la calidad, el tope y los fps, con botón «Copiar» y «Bajar modelos» (pide a
  la red los modelos que falten, sólo cuando lo pulsas). Sin el parámetro no existe.
- **Fuera el botón «i» de créditos del mapa.** Los créditos de las fuentes (Esri, Terrain Tiles de Mapzen/AWS) siguen
  declarados en el mapa y ahora se leen, en pequeño y en es/gl/en, al pie de la pantalla de carga y en el README.

- **Corrige el bloque verde de 5.49.0 en el iPhone.** La 5.49.0 sacó la raíz del jugador del `fixed; inset: 0` de la
  5.48 (`.saga-raiz-movil` con `top`/`bottom`/`height` salidos de `--saga-vista-*` y `100lvh` en la PWA) y dejó el
  marco pintando `--theme-bg` (verde) debajo del contenido: cualquier desfase entre raíz y ventana enseñaba un bloque
  verde abajo. Vuelve el layout de la 5.48; html, body, `#root` y el marco pintan el casi-negro de la barra de abajo;
  `vistaTrasTeclado` ya no compensa con variables ni esconde `#root`, solo devuelve el scroll a (0, 0). Se mantienen la
  hoja de «Añadir nota» con blur explícito y `?depurar-vista`. Test nuevo contra el fondo del tema bajo la raíz.

## 5.49.0

- **Clave de misión con pantalla previa y generador.** El móvil no tenía pantalla para la clave (la API ya cerraba la
  lista de jugadores y las fotos, pero nadie llamaba a `unlockMission`): ahora `PuertaDeMision` envuelve el login y el
  enlace `/player/NOMBRE`, pide el código si `/api/config` dice `mission_unlocked: false` y recarga al acertar. Sin
  red (o si el servidor no contesta) NO pide nada: quien ya cargó la misión juega entera sin cobertura. La cookie
  `saga_mission` dura 180 días y cambiar la clave la invalida. Panel: «Generar clave» (8 caracteres sin ambigüedades),
  mostrar/ocultar y copiar; al guardar sale la clave en un aviso («anótala ahora: no se puede volver a ver») y al
  quitarla otro. La clave se compara sin espacios de los lados.
- **Proximidad en el panel y la exportación.** Casilla «Exigir proximidad en el servidor» en Ajustes
  (`require_server_proximity`, apagada por defecto; ahora `save-config` la guarda); columna «Proximidad» en Tiempos;
  `nodos_por_jugador.csv` con `proximidad` y `prueba` y una sección del INFORME.md con quién usó modo prueba, sin GPS o
  avanzó lejos del nodo (sólo informativo). Etiquetas es/gl/en de `proximity_*` en Actividad y Registro de partida.
- Imprimir QRs ya no usa `innerHTML` (el SVG se parsea y se importa como nodo).
- **Proximidad al nodo comprobada en el servidor.** `/api/advance` y la cola offline miran ahora si el jugador estaba
  cerca del nodo (sólo nodos con coordenadas y entrada por GPS), con las muestras de GPS de la evidencia y, en línea,
  la última posición del latido de < 5 min; sin cobertura, sólo con las muestras de la cola. Tolerancia: radio +
  precisión declarada (15-100 m, 50 si no la hay) + 40 m, la de «mapa mudo». **Por defecto sólo anota**: «lejos del
  nodo» como sospecha (con la distancia, sin coordenadas). El **modo prueba** y el **rescate sin GPS** pasan
  siempre y dejan una nota neutra por nodo (`proximity_test_mode`, `proximity_no_gps`) que se ve en el panel, en la
  revisión de tiempos (`nodos_modo_prueba`, `nodos_sin_gps`, `proximidad` por nodo) y en la exportación; no
  penalizan. Interruptor de misión `require_server_proximity` (apagado): rechaza **sólo** un avance con GPS real de
  precisión fiable (≤ 100 m) y lejos, con `reason: too_far_from_node` y un mensaje que el móvil enseña; en la cola
  es un rechazo definitivo con motivo. Ver `runtime/proximidad.py`.
- **Seguridad (revisión OWASP).** Escrituras a la API desde otra web rechazadas por `Origin`/`Referer` (CSRF);
  tope de cuerpo por `Content-Length` (2 MB jugador, 64 MB panel) y ritmo de 600 escrituras/min por IP
  (`security/peticiones.py`). Cookies `Secure` y HSTS también detrás del proxy (`X-Forwarded-Proto` de un proxy de
  confianza o `SAGA_FORCE_HTTPS=1`). Login del panel con **bloqueo progresivo** por IP (10 min, 20, 40… hasta 24 h).
  Fotos de campo, foto de nodo y foto de perfil: sólo **JPEG/PNG/WebP de verdad** (firma + Pillow), nunca SVG ni
  HTML con cabecera de imagen; se guardan y sirven con su tipo real. Los **códigos de respaldo** viajan con hash
  salado en `success.conditions` y sin copias en la config (`PROYECCION_VERSION` 4). Base de desbloqueos en WAL.
- **S1**: `/api/advance` y `/api/events/sync` corren en un hilo (antes `async def` con SQLite dentro), con un
  candado por jugador para que dos avances del mismo no se crucen. **T1**: sin latido en 10 min la presencia es
  `offline` también en el servidor. **T2**: `is_self` de la tabla de equipo sale de la sesión, no de la URL.

- **Panel: barras opacas, menú agrupado y barra de nodos (escritorio y móvil).** Las barras (lateral, de arriba,
  cifras de la ruta, paneles) pasan a fondo casi sólido, legible sobre el mapa. La barra lateral ya no repite
  Añadir/Guardar/Recargar (están arriba) y queda un único menú en cuatro grupos —Seguimiento, Contenido, Jugadores,
  Ajustes— que se usa igual en el móvil (barra inferior con Guardar + los grupos, cada uno abre una hoja con sus
  entradas: antes el móvil sólo llegaba a cuatro paneles). «Novedades» y «Copia de respaldo» pasan a Ajustes. La
  lista de nodos (que a 768 px de alto medía 0 px) es ahora una barra horizontal sobre el mapa: rueda del ratón,
  arrastre con inercia, flechas laterales, barra de desplazamiento visible, dedo con `pan-x` sin mover el mapa,
  «Nodo 3 de 6» y el nodo actual resaltado y centrado (también tras cerrar el editor). Los paneles ya no tapan la
  barra de arriba ni la de nodos, no hacen scroll dentro de otro scroll y respetan la zona segura del iPhone; con el
  teclado de iOS se reutiliza `vistaTrasTeclado.ts`. Táctil ≥44 px. CSS nuevo en `admin/styles/admin-r5.css`.
- **Exportar partida (panel y línea de comandos).** Seguimiento → «Exportar partida» baja un ZIP con
  `resumen.json`, `clasificacion.csv` (posición, desglose nodos + penalizaciones, empates), `nodos_por_jugador.csv`
  (declarado/observado/aplicado), `eventos.jsonl` (Registro de partida por orden de ocurrencia), `cola_eventos.jsonl`,
  `sospechas.csv`, `errores.jsonl`, `auditoria_admin.jsonl`, `desbloqueos.csv`, `fotos.csv` (sólo metadatos),
  `config_mision.json` (sin secretos ni imágenes) e `INFORME.md` con un análisis automático (podio, empates,
  declarado≠observado, sospechas, nodos de atasco, rechazos, errores frecuentes, jugadores con mucha cola sin
  cobertura, cambios del panel). Se genera en un fichero temporal, fila a fila, y se borra al enviarlo; siempre
  `Cache-Control: no-store`. «Anonimizar» cambia nombres por J01, J02… (también dentro de los textos), redondea
  posiciones a ~1 km y quita las fotos. `GET /api/admin/partida/exportar?anonimizar=0|1` con la cookie de admin
  para `curl` (el comando está en el propio INFORME.md, sin contraseña). Ver `runtime/exportar_partida.py`.
- **Registro para analizar: errores y auditoría.** Nuevo `registro_analisis.sqlite3` (tope de filas y de tamaño):
  errores del servidor sin capturar y del móvil (`POST /api/client-errors`: JS, promesas, ErrorBoundary, trozos de
  la app que no cargan y peticiones `/api/` con 5xx o sin respuesta teniendo red; ruta sin consulta, versión de la
  app y resumen del dispositivo, nunca el agente entero ni la IP; 20 por envío y por minuto, 120 por hora, 32 KB) y
  auditoría del panel (quién —huella de la sesión—, qué y cuándo: ajustes, nodos con su 409, acciones sobre
  jugadores, purga, simulación, vestuario, login, exportación). El Registro de partida anota ahora también los
  avances rechazados CON red (código mal, falta objeto, «voy por detrás», sin guardar el código tecleado), el
  dispositivo al abrir sesión y la versión de la app (`client_info`). La purga de datos personales borra también
  estos registros.
- **Panel: valores por defecto de los minijuegos = los del servidor.** El registro y el panel proponían números
  que el servidor no aplica (laberinto 9×9/75 s/3 vidas/360 ms → 11×11/90 s/1 vida/290 ms; circuito 5×5 → 6×6,
  2 errores, 420 ms; Caza-Señales 12 → 25; rumbo 270° → 90°; trampa 6 → 8 rondas; mosaico 2,5 s → 5 s), y se
  esconden campos que nadie lee (relevo: radio/umbral/espera; `difficulty` de pulso, circuito y Caza-Señales).
  Los nodos ya guardados no cambian. Test `tests/test_valores_por_defecto_coherentes.py`.
- **iPhone: la franja de abajo tras escribir la nota de la cámara.** Causa probable: iOS (sobre todo 26) deja el
  visual viewport corrido o ~24 px corto al cerrar el teclado, y en la PWA la ventana entera encoge con el primer
  teclado y no vuelve; lo `fixed` se queda descolocado y asoma el fondo de `html` (verde del tema). Además quitar
  del DOM un campo enfocado no lanza `focusout`. Cambios:
  - `vistaTrasTeclado.ts` ya no repone a 120/450/900 ms: al irse el teclado (salir del campo, campo quitado del
    DOM —con un MutationObserver mientras hay foco—, cierre pedido) VIGILA hasta 2,5 s en cada fotograma y en cada
    `resize`/`scroll` del visual viewport, devuelve la página a (0, 0) (`scrollingElement` incluido) hasta que la
    vista es la normal y, si no vuelve sola, la «sana» una vez (otra maquetación de `#root` + empujón de 1 px).
    Si el visual viewport sigue corrido sin teclado, publica `--saga-vista-top/bottom` para que la raíz cubra lo
    que se ve.
  - Raíz móvil `.saga-raiz-movil` (mobile-shell.css): `fixed` con top/bottom, sin vh; en la PWA de iOS `100lvh`
    (no cambia con el teclado). html/body/#root del jugador a `height: 100%` en vez de `100dvh`.
  - Fondo de html/body del jugador: el casi-negro del tema (`--theme-ink-deep`), no el verde de `--theme-bg`.
  - Cámara: la capa usa la raíz móvil (fuera `--saga-area-alto`); la nota va en una hoja ARRIBA que se abre con
    «Añadir nota» (el teclado no la tapa, así que iOS no desplaza la página) y todos sus cierres (Hecho, Intro,
    tocar fuera, X, guardar, cerrar desde fuera, desmontar) quitan el foco antes de reponer.
  - Modo `?depurar-vista`: recuadro con innerHeight/outerHeight/clientHeight, visualViewport, scrollY, raíz,
    safe-area, standalone y userAgent, registro con hora de focos, cambios y reposiciones, y botón «Copiar».
    Sólo con el parámetro (se recuerda en la pestaña; `=0` lo apaga).
  - Tests: `tests/test_vista_teclado_iphone.py` (+ `tests/js/vista_teclado.cjs`).
- **El tiempo de la clasificación lo decide el servidor.** Decide un premio de verdad, así que ya no vale sólo lo
  que declara el móvil: el tiempo de cada nodo es el MAYOR entre lo declarado y lo que el servidor vio pasar desde
  que el jugador abrió el nodo (`node_opened`) hasta el avance aceptado, con lo observado acotado a 30 min.
  Caminar entre nodos sigue sin contar. Sin cobertura se usa la hora del evento (la del móvil, corregida con
  `client_sent_at_ms`), nunca en el futuro ni antes del avance anterior; una apertura que llega en otra tanda
  recalcula el nodo. Las penalizaciones mínimas del servidor (código a mano 2 min, modo alternativo 1 min) se
  suman siempre. Ver `backend/app/runtime/tiempos_de_nodo.py`.
- **Desempate por la hora de fin.** `finished_at` viaja ya en el estado vivo (tabla de equipo y latido) y, si se
  acabó sin cobertura, es la hora en que pasó, no la de la subida. La clasificación y la pantalla final desempatan
  por ella; se quita la lectura de `score`/`points`, que el servidor no mandaba nunca.
- **Panel «Tiempos».** Por jugador y nodo: declarado, observado, aplicado, penalización, si llegó con red o sin
  ella y las sospechas, para revisar antes de dar el premio.
- **Vestuario desbloqueable (servidor y panel).** Interruptor global en la misión, APAGADO por defecto: con él
  apagado no cambia nada. Encendido: las piezas especiales se ganan jugando con reglas de tipos cerrados (primer
  nodo, un nodo por id, N nodos, minijuegos perfectos, rachas, mitad, final, final sin código de emergencia,
  primera foto, km con GPS real y regalo del organizador). Lo ganado es para siempre (tabla `desbloqueos` con
  clave jugador+pieza: la cola offline no duplica); con sospecha se concede igual (⚠) y en modo prueba no se gana
  nada. `GET /api/desbloqueos/{user}`, `POST /api/personaje` contesta 409 «bloqueado» con una pieza no ganada, y
  el estado viaja en el paquete de la misión para la tienda sin cobertura. Al encender, quien lleve algo que pasa a
  ganarse recibe una pieza libre parecida sin repetir la combinación de nadie y un aviso (sin «legado»). Panel
  «Desbloqueables» (catálogo, reglas con «¿quién lo recibiría?», matriz jugador×pieza, historial) y «Recompensa de
  vestuario» en el editor del nodo. Falta la UI de candados de la tienda y los cofres (fase 5).
- La purga de datos personales se lleva también los metros andados del vestuario.
- **Revisión del motor (05/10).** Arreglos de la revisión de offline, pantallas, configuraciones y bugs
  (informe local `2026-10-05-revision-motor.md`):
  - **Pantalla de carga atascada en «Faltan 1 archivos de la aplicación».** `player-precache.json` se escribía
    antes de que Vite quitase los trozos que sólo llevan CSS (`tienda-*.js`) y apuntaba a un fichero que no
    existe. El plugin corre ahora con `order: 'post'`; un test comprueba que cada fichero de la lista existe.
  - **Una posición de ayer ya no abre nodos.** La última posición guardada se sigue pintando al arrancar, pero
    sólo abren las lecturas de esta sesión de menos de 3 min (`posicionValeParaAbrir`), y el «dentro del radio»
    usa la misma posición que el desbloqueo.
  - **Punto de control:** recibe la posición de la app (con la del modo prueba ya se completa), descuenta el
    mismo margen de precisión que el mapa y lee `require_proximity` de `entry`, donde lo manda el servidor.
  - **Mosaico:** la respuesta de la pregunta final viaja con hash y sal, nunca en claro (proyección v3: los
    móviles vuelven a bajar la misión una vez). `validate_minigame_config` rechaza un mosaico sin solución.
  - **Trampa de palabras y Cargar antena:** el avance de ronda, el éxito y la sobrecarga ya no se deciden dentro
    de actualizadores de estado (React puede llamarlos dos veces: rondas saltadas).
  - **Reto de sonido:** el micrófono se suelta al superarlo y si el permiso llega con la hoja ya cerrada; sus
    dos ajustes (umbral y tiempo sostenido) se pueden tocar en el panel.
  - **Radio de nodo con tope** (1000 m) en el servidor y en el panel.
  - **Sin WebGL:** brújula de respaldo con distancia y rumbo al nodo, que el aviso del mapa ya prometía.
  - **Red de caminos:** si no llega a la primera, se reintenta (15 s, 45 s, 2 min y al volver la red) y avisa.
  - **Compañeros:** sin latido en 10 min salen «sin conexión», y la copia guardada del equipo ya no se renueva
    sola en cada latido fallido.
  - **Fotos:** borrar una foto borra también sus coordenadas y su nota (y las ya borradas se limpian); el zip se
    escribe en disco y no en memoria; el service worker sólo guarda miniatura y foto (no el zip), y las fotos
    borradas o purgadas salen de la caché del móvil.
  - **Servidor:** el proxy de teselas reutiliza un cliente HTTP y lee el disco en un hilo; la red de caminos se
    manda en trozos; `clear_live_position` borra sólo la fila del jugador.
  - **Textos:** guía del nodo en gl/es/en y sin el antiguo «captura la señal»; «Comezar a travesía» y
    «Progreso de Equipo» ya siguen el idioma; «Volver a bajar o mapa» → «Volver a bajar el mapa».
  - **Repositorio:** README reescrito para la 5.48 (arquitectura, offline, avatares privados, arranque, tests,
    despliegue genérico, licencias); fuera `create_release.py`, `RELEASE_NOTES.md` y `walkthrough.md` (v3);
    sin IPs ni rutas personales en `docs/`; `.gitignore` y `.dockerignore` ordenados; `.env.example` dice
    `sqlite`; la guarda de privacidad ignora los ficheros borrados pendientes de commit.
- **Pelo y barba sin dientes ni puntitos.** Las tarjetas de pelo de Mixamo se cortaban con un alfa duro a 0,5: lejos,
  los mechones finos se promediaban con el hueco y desaparecían a trozos (rizos y barba «pixelados»; a la escala del
  mapa, Ch08 se quedaba sin barba y Ch21/Ch26 casi sin pelo). Ahora el alfa de los mips lejanos se reescala, y con
  multimuestreo (el mapa pinta con 4-8 muestras; la tienda y la ficha, con antialias) el borde va por cobertura
  (*alpha to coverage*), afilado a un píxel. Sin multimuestreo, corte duro y opaco. El pelo se pinta en la pasada de
  transparentes pero escribe profundidad, sustituye el color y SUMA su alfa: la cara no se ve a través del borde (lo
  que se arregló en 5.47 sigue arreglado). El recorte bajo los tocados ya no es una escalera: se funde en un píxel.
  Pelo, barba, cejas y pestañas. Rejillas antes/después: `r4_pelo_*`.
- **Ficha del jugador.** Tocar a un compañero en el mapa (en 2D, en 3D o su retrato lejano) abre una hoja abajo con su
  muñeco 3D girando (se gira con el dedo; un solo contexto WebGL más, que se suelta al cerrar), su foto con el aro de
  su equipo (por `/api/player-avatar/`, la misma puerta), «En vivo» / «Hace N min» / «Sin conexión · visto hace…»,
  nodos hechos de N y su tiempo de la clasificación (`total_time_ms`). «Ir a él» deja de seguirte y centra el mapa en
  él; «Saludar» hace el gesto con TU avatar. En un grupo lejano, cada nombre de la lista abre su ficha. Sin
  cobertura enseña lo último que llegó y su muñeco sale de la caché (si no está, su retrato grande). Respeta la muesca
  y la barra de gestos; entra y sale con los tokens de movimiento (280/240 ms). Textos en es, gl y en. Tocarte a ti
  sigue abriendo tu menú de gestos. Antes el nivel y el tiempo de los compañeros se perdían camino del mapa
  (`teamMapPresence`): el popup decía «Nodo 1 · 0:00» de todos.
- **Jugadores juntos: nadie se oculta y nada se queda flotando.** El paso de 3D a retrato es sólo cosa del zoom (16) y
  de la inclinación, igual para todos; antes, al alejar, quien caía detrás de ti pasaba a retrato tapado por tu cuerpo
  y su aro asomaba. Los que caen juntos se abren en corro también en 3D (el mismo desplazamiento en pantalla que su
  retrato, con una línea fina a su punto real), y desde z16 ya no se funden en manchas. Cuerpo, retrato, aro y aura
  cambian en el MISMO fotograma: lo decide el estado de cada punto del mapa (`feature-state`), no datos que van por
  el worker y llegaban fotogramas tarde. Medido con eventos `render` del mapa alejando y acercando por z16: 669
  fotogramas, 4 cambios, 0 desajustes, todos a z15,96-16,03. El aro de un retrato abierto en corro ya no se queda en
  el punto real (era el halo sin jugador), y retrato y aro bajan de 3 m a 1 m sobre el suelo. Quien llega aparece
  creciendo; quien se va se encoge (0,2 s); quien pasa de retrato a 3D no salta. Capturas `r4_juntos_*`.
- **Coroza nueva.** Capas de junco en escalera que se abren hacia abajo, hebras onduladas y canto deshilachado, en
  tonos de junco seco; con holgura en la cintura para que la faja y la calabaza no la atraviesen.
- **Faixa pegada al cuerpo.** Sigue el contorno de la cintura arriba y abajo con 5 mm de holgura (antes 1 cm y un 4 %
  de bombeo: de lado parecía un flotador). Rejillas de combinaciones de espalda, cintura y manos: `r4_combos_*`.
- **Calzado nuevo y en «Ropa».** Zocas rehechas (suela de madera con canto de clavos y empeine de cuero cerrado) y
  zapatillas de monte nuevas (`item:zapatillas`: suela de goma, puntera y talonera, cordones). El calzado sale en la
  pestaña Ropa; la clave de catálogo no cambia (`item:zocas`).
- **Vestuario desbloqueable en la tienda.** Candado en lo que aún no es tuyo, con su pista («Se consigue: …») y una
  barra de progreso; se puede probar pero no guardar («Listo» dice qué quitar), y un 409 por candado ya no se
  confunde con «ese aspecto ya lo tiene otro». «Nuevo» en lo recién ganado hasta que se ve en la tienda. Aviso grande
  de «¡Desbloqueado!» (y de sustituciones) que espera a que el mapa esté libre: sin tienda, ficha, menú ni minijuego
  encima. Sin red, con la última copia del móvil. Con los desbloqueos apagados, ni un candado. El aspecto por
  defecto sólo sale del kit libre. El menú de gestos del mapa enseña con candado los que aún no tienes.
- **Barra de pestañas de la tienda pegada abajo.** La zona segura del iPhone va dentro de cada pestaña (tocable y del
  color de la barra), no como una franja vacía debajo.
- **Mapa.** Créditos con una «i» plegable (Esri, Terrain Tiles) que no tapa nada; al recuperar el contexto WebGL (iOS
  al volver de la cámara) la capa 3D de nodos y avatares se vuelve a montar; los reintentos de la red de caminos
  llegan al mapa; el aviso sin WebGL ya no mezcla castellano y gallego.

## 5.48.0

Tercera revisión de los personajes 3D con el iPhone, la cámara y las fotos del mapa.

- **Jugadores bastante más grandes.** El muñeco 3D mide 80 px a z16, 90 a z17, 101 a z18, 113 a z19 y 126 a z20
  (antes 44/50/58/67/77; ahora entre 64 y 136 px): a z18-z19 mide lo que un nodo. El retrato redondo, la zona
  tocable, el aura y el aro del suelo crecen con la misma curva, así que al pasar de retrato a 3D no hay salto.
  Con 15 jugadores juntos siguen saliendo en 3D sólo los que no se pisan; el resto, en retrato y abiertos en corro.
- **Pies que patinan menos.** Como el muñeco se dibuja más grande, el paso se anima más pausado (mínimo 0,6 m/s y
  la velocidad dividida por la raíz del tamaño), y decidir si anda o está quieto lo marca la velocidad real: ya no
  se queda quieto deslizándose ni da el salto de pose al arrancar.
- **La cámara del iPhone ya no deja la barra verde abajo.** La tarjeta de la cámara medía `94vh`, que en Safari es
  la pantalla SIN sus barras: con el teclado (al escribir la nota) la página quedaba corrida y, al cerrar la cámara
  con la nota todavía enfocada, nadie la volvía a su sitio (en iOS quitar un campo con el foco no avisa de que el
  teclado se fue). Lo verde era el fondo de la página (tema salvia) asomando por debajo. Ahora la cámara se
  dimensiona con el área que de verdad se ve, respeta la zona segura, la tecla «Hecho» cierra el teclado y al
  cerrar la cámara (por la X, al guardar o desde fuera) la pantalla se repone a 120, 450 y 900 ms.
- **Fotos de los jugadores también al alejar el mapa.** En 3D, cuando el zoom lejano pasa a retrato, cada jugador
  (tú también) sale con SU foto de perfil —la que sube el admin— y no con la cara del personaje. Antes la foto sólo
  salía en la vista 2D. Sin foto o sin red, la cara del personaje como siempre.
- **Seis gestos nuevos** del paquete de gestos que ya teníamos y no se usaba: «Por ahí», «Encoger los hombros»,
  «¡Uf!», «Pensar», «Negar» y «Esperar» (doce en total). Ninguno es sentarse, saltar ni bailar, y no hay que copiar
  nada nuevo a los servidores: ya estaban dentro del fichero de animaciones.
- **Siete complementos nuevos, gallegos y de ruta**, hechos por código (sin descargas): monteira con vivo rojo y
  borla, pañuelo de cabeza anudado en la nuca, sueste amarillo de marinero, gorra de ruta, coroza de junco
  (esclavina y faldón de paja), faja roja con flecos y calabaza de peregrino colgada del cinto. Hay un hueco nuevo,
  **Cintura**. Ninguno va en la mano, así que no necesitan agarre de Blender. Cinco conjuntos nuevos
  (Mariñeiro, Labrega con coroza, Gaiteiro de monteira, Peregrino con cabaza, De ruta).
  Cada objeto del catálogo lleva un `id` y una `categoria` estables (y un `tema`); no hay nada bloqueado.
- **El pelo ya no atraviesa gorros ni cascos, ni la cabeza el casco.** Cada tocado se encaja en la cabeza de cada
  personaje (se mide su piel y el tocado la envuelve con holgura) y el pelo que quedaría dentro no se pinta; el que
  asoma por debajo del ala (nuca, patillas, coletas) se sigue viendo. El casco ya no deja calvo a nadie.
  Revisado en los diez personajes con los siete tocados.
- **Nunca dos objetos en la misma mano.** Elegir un objeto para una mano ocupada sustituye al anterior (la gaita
  quita el bordón y la cesta; el paraguas, el bordón) y la tarjeta avisa de lo que va a quitar. Al cambiar, el
  objeto nuevo espera a que el anterior se haya guardado. El servidor sigue rechazando el choque al guardar y, al
  leer configuraciones viejas que lo tenían, las sanea (se queda lo de una mano) en vez de descartarlas.
- **Colores bien aplicados en todos.** La sudadera con pantalón corto de Antía es una sola prenda: ahora la parte
  de abajo lleva el color del pantalón. La camisa bajo la americana de Martiño conserva su color. Sin piel teñida.

Arreglos de la auditoría del 04/10 (mochila, avance, fotos y minijuegos):

- **El premio de un minijuego se entrega de verdad.** «¿Entrega algún objeto de regalo al superar el juego?» del
  editor no lo leía nadie (el servidor tiraba `reward_item_*` al normalizar el nodo) y la comprobación de la ruta lo
  daba por entregado: un nodo que lo pidiera dejaba la ruta imposible. Ahora el servidor lo lee del nodo y lo manda
  al móvil (`stage.reward`); el móvil lo mete en la mochila al superar el nodo, con o sin red, y enseña el mensaje
  del organizador; el servidor lo anota al aceptar el avance (`/api/advance` y la cola). Cada entrega lleva una
  clave (`reward:<nodo>`) y la mochila del servidor la cuenta una sola vez aunque llegue por los dos caminos.
- **La mochila no pierde nada por el camino.** Coleccionables, premios y lecturas de QR se entregan una vez por nodo
  o pegatina aunque el avance se reintente. Los eventos de recogida llevan sus unidades (antes, el total: dos
  recogidas de 1 contaban 3). Lo que se fabrica en la mesa de trabajo sube por la cola como gasto y recogida (los
  ingredientes ya no «resucitan»). Con la caché del navegador borrada, la sesión cerrada u otro móvil, el servidor
  devuelve lo recogido sacado de sus eventos. Subir la mochila ya no borra lo que el móvil no menciona. La cola
  numera en el orden en que se pide (la recogida va siempre antes que el avance del nodo que la exige) y, si el
  servidor todavía no ve un objeto que el móvil sí tiene, el nodo no se bloquea: se guarda en local y sube detrás de
  la recogida. Reiniciar a alguien vacía su mochila por eventos; quitarle UN objeto desde el panel ya no tira los
  demás ni sus nodos hechos sin red (marcas `progress_reset_at` e `inventory_reset_at` aparte de `reset_at`).
- **«Dar objeto» del panel.** Da las unidades que entrega el nodo de donde sale el objeto (o las que se pidan),
  conserva las mayúsculas del id, queda como evento (no se pierde cuando el móvil sube su copia) y llega al móvil
  aunque ya tuviera ese objeto. La lista ofrece también los premios de los minijuegos.
- **El validador del panel mira el orden.** Un nodo que pide un objeto que sólo da un nodo POSTERIOR, o más unidades
  de las que dan los anteriores (lo gastado por un requisito ya no cuenta), avisa al guardar. Un coleccionable de
  mapa ya no se cuenta dos veces.
- **Fotos de campo.** Sin GPS la foto ya no se tira: sube sin coordenadas (el servidor usa la última posición en
  vivo) o se guarda en la cola. La subida directa tiene 45 s (no 8) y cada subida de la cola su propio límite, así que
  el candado no se queda cogido. La cola deja de reintentar lo que el servidor no va a aceptar nunca (400/413/429:
  se marca fallida y se avisa al jugador, que puede quitarla del móvil), espera a la sesión renovada ante un 403 y
  reintenta lo demás con espera creciente (15 s… 30 min). Las dos subidas mandan el mismo `client_proof_id`, y en
  el servidor hay un índice único (jugador, `client_id`) con migración que no borra ninguna foto. Una foto sin
  posición conocida contesta 409 (reintentable) en vez de 400.
- **Simón y laberinto: un patrón por jugador.** La semilla de serie era la misma para todos («saga-simon»,
  «saga-maze»). Ahora el servidor da una por nodo y jugador; en el Simón cambia además en cada intento. Sólo una
  semilla escrita a propósito por el organizador fija el patrón para todos.
- **Modo táctil sólo sin sensor, y cuesta un minuto.** En «Carga por pulsos», «Pulso de hierro» y el rumbo (simple y
  doble) el modo táctil/deslizador sólo aparece si el sensor no existe, no manda datos o se deniega el permiso; si se
  usa, +60 s y `modo_alternativo` en la evidencia (el servidor impone el minuto). En la carga por pulsos, al menos
  120 ms entre toques.
- **Desafío de audio configurable.** Umbral de volumen y tiempo SEGUIDO por encima (por defecto 95 y 2,5 s), medido
  con el reloj y no por fotogramas, y llegan por fin a la pantalla: una racha de viento a golpes ya no llena la barra.
- **Relevo de equipo.** «Jugadores necesarios» cuenta a quien juega (2 = él y un compañero; mínimo 2). READMEs de
  teamRelay y sparkRadar al día (los dos están conectados).
- **Rescate del GPS.** Los 45 s sin posición abren el nodo también con el GPS denegado o sin señal (antes sólo con el
  GPS «disponible», que es justo cuando no hacía falta).
- **Avances de la cola por delante del servidor.** Si un nodo hecho sin red llega antes que el anterior, el servidor
  contesta «voy por detrás» y no lo aplica (antes daba por bueno un nodo que nadie había jugado); el móvil lo reenvía.
- **El código de respaldo cuesta siempre 2 minutos.** El servidor impone el mínimo con `manual: true`, por
  `/api/advance` y por la cola; antes bastaba con mandar `penalty_ms: 0`.


Motor de QR: que las pegatinas se generen bien y se lean bien en el móvil, con y sin cobertura.

- **Pegatinas de versión 2 y de 45 mm.** El código sale como mínimo en la versión 2 (25×25 módulos), que trae
  patrón de alineación: con la versión 1 —la que salía con los códigos cortos— jsQR, el lector del iPhone, no leía
  NINGUNA pegatina inclinada 20° o más en el banco; con la 2 lee el 100 % hasta 40°. El lado impreso pasa de 38 a
  45 mm (módulo de ~1,4 mm, el mismo de antes) y la marca «SAGA» sale en negro: en blanco y negro el verde salía gris.
- **Códigos al azar, no deducibles.** El panel proponía `SAGA1:ITEM:<id>:<título del nodo>` (tildes = código más
  denso, y el nombre del sitio legible por cualquiera) y el respaldo `SAGA-01`, `SAGA-02`…, que se adivinaba con el
  número del nodo. Ahora propone `SAGA` + 6 caracteres al azar (sin 0/O/1/I; ~10⁹ combinaciones), y avisa si un
  código existente se puede adivinar, es largo, lleva símbolos o parece llevar datos personales. Los códigos ya
  guardados NO se cambian solos: hay pegatinas impresas con ellos.
- **La hoja de impresión ya no inventa códigos.** Un nodo QR sin código guardado se imprimía con su título como
  código: una pegatina que el servidor no acepta. Ahora no se imprime y se avisa (sólo en pantalla, no en el papel).
- **Lector nuevo, fuera del hilo de la interfaz.** jsQR corre en un worker (va en la precarga: funciona sin red),
  una estrategia por fotograma rotando entre diez (suavizada, a resolución nativa, umbral global y local, contraste
  estirado, recortes completo/central/cerrado, reducida, enfocada e invertida) y el botón 📸 las prueba todas.
  Banco sintético (`frontend/scripts/medir-lectura-qr.mjs`, 12 tomas por caso), lector de antes sobre pegatinas de
  antes → lector nuevo en ~1 s de cámara sobre pegatinas nuevas: inclinada 20-40° 33 → 100 %, poca luz 33/0 → 100 %,
  ruido fuerte 8 → 100 %, impresa sin tóner 0 → 83 %, reflejo parcial 42 → 100 %, total 63 → 91 %. jsQR 1.4
  revienta con `onlyInvert`: se invierte a mano.
- **La cámara se apaga de verdad.** Cerrar el escáner mientras el móvil pedía permiso dejaba la cámara encendida
  detrás del mapa, y dos aperturas seguidas abrían dos cámaras. Ahora cada apertura es una sesión y lo que llega
  tarde se apaga; al cerrar se para cada pista, se suelta el vídeo (en iOS lo retenía) y se para el worker. Al
  volver de otra app la cámara se reabre (iOS la deja congelada) y la pantalla se repone.
- **Si el permiso llegaba antes que el visor, no leía nunca.** Con el permiso ya concedido la cámara contesta en
  milisegundos y el stream se quedaba sin `<video>`. Ahora se espera al visor y se vuelve a enchufar si falta.
- **La pegatina de otro nodo ya no «valida».** Antes cualquier QR que no fuera el del nodo se guardaba como objeto y
  salía «PEGATINA VALIDADA» aunque el nodo no avanzara. Ahora la de otro nodo dice cuál es (o que ya lo superaste),
  un QR que no es de SAGA lo dice, ninguno de los dos guarda nada y la cámara sigue.
- **Mensajes que se ven y que ayudan.** Los avisos del escáner se escribían y no se pintaban en ningún sitio. Ahora
  se ven, y a los 3 s sin leer dicen por qué: falta luz, imagen movida o acércate. Permiso denegado y cámara ocupada
  por otra app tienen su mensaje; el texto que hablaba de «pegatinas con logo» se fue. Linterna, enfoque continuo
  y zoom 2× donde el móvil los ofrece.
- **El estudio de tarjetas del panel lee como el móvil** (mismo worker y ritmo); antes leía la imagen completa en
  cada fotograma sin pausa, y también podía dejar la cámara encendida.
- Pruebas: `tests/test_motor_qr.py` (con `tests/js/lector_qr.mjs`) y la de punta a punta con cámara falsa
  `sim/playwright-bench/escaner_qr.py` (vídeo con `frontend/scripts/video-qr-falso.mjs`): nodo correcto avanza una
  vez, otro nodo no avanza, sin red valida y sincroniza al volver, y la cámara se apaga al cerrar.

## 5.47.0

Revisión de la 5.46.0 con el iPhone de prueba en la mano.

- **Fuera el halo de la cintura.** El aro del equipo y el aura eran símbolos del mapa colocados 3 m por
  encima del suelo; con el zoom cerca (z19) 3 m son más de la mitad del muñeco y el aro le quedaba a la cintura.
  Ahora quien va en 3D no lleva ni aro ni aura de símbolo: su aro de equipo es una pieza dentro de la escena 3D,
  **tumbada en el suelo bajo los pies** (se mide en metros del propio muñeco, así que crece con él). La sombra
  del suelo de los retratos es más suave (el centro oscuro se leía como un halo) y, en la vista 2D y quieto, ya
  no hay suelo bajo el pin (sólo si hay una flecha de rumbo que enseñar).
- **Un poco más grandes (+30 %).** 44 px a z16, 50 a z17, 58 a z18, 67 a z19 y 77 a z20 (antes 34/39/45/52/59;
  mínimo 39, máximo 88; sigue por debajo del nodo, ~92 px). El retrato 2D, el hueco tocable y el aro usan la
  misma curva, así que de retrato a 3D no hay salto.
- **Ya no se ven transparentes.** Ningún material del muñeco es translúcido (se comprobó en el motor); lo que
  daba esa impresión era el aro de símbolo, que quedaba dibujado ENCIMA del cuerpo a la altura de la cintura.
  Además, quien se vio hace poco (`recent`) ya no se pinta al 80 %: sólo se atenúa (al 70 %) al que está sin conexión.
- **Mapa 2D con la foto de cada jugador.** En la vista 2D cada jugador (tú también) se ve con su foto de
  perfil —la que ya tiene en el sistema— dentro del pin, con el aro de su equipo; el popup también la enseña.
  Sin foto, o si no llega, sale la cara de su personaje como antes. En la vista 3D sigue mandando el personaje.
  No hay ninguna dirección pública nueva: la foto se pide al mismo `/api/player-avatar/` de siempre (con su puerta
  de acceso, `Cache-Control: private`) y sólo se acepta esa ruta. Las fotos del grupo se guardan en la **pantalla
  de carga** (parte «App», con barra) y el service worker las sirve sin cobertura; una que falla no deja la carga
  pendiente para siempre (se reintenta a las 6 h).
- **Tienda de ropa.** El lienzo 3D empieza por debajo de la muesca (antes la cabeza podía quedar bajo la barra de
  estado) y el personaje se encuadra en lo que queda. La hoja es compacta: mide lo que mide su contenido (hasta el
  64 % de la pantalla), así que en «Personaje» no hay hueco vacío entre la rejilla y «Listo» y el personaje sale
  más grande; los 10 personajes caben en 2 filas de 5. En «Ropa», las tres paletas (camiseta, pantalón, pelo) son
  filas que se deslizan en horizontal y caben a la vez, sin desplazar la hoja.
- **Girar al personaje con el dedo.** Arrastrar en horizontal sobre el personaje lo gira, con inercia que se
  apaga hasta volver al giro lento de siempre. No interfiere con el scroll de la hoja (el lienzo captura su
  arrastre; el cuerpo de la hoja sigue desplazándose en vertical). Una pista «Desliza para girar» se va sola a los 5 s.
- **Personajes que ya lleva otro jugador.** `GET /api/personaje/{user}` devuelve ahora `en_uso` (`{"Ch01": 2}`):
  cuántos de los DEMÁS llevan cada personaje, sin ids ni nombres. En el selector, un punto con el número marca esos
  personajes; es sólo informativo y no bloquea (lo que no se puede repetir sigue siendo el aspecto entero).
- **iPhone: la pantalla ya vuelve a su sitio al cerrar el teclado.** Nuevo vigilante (`vistaTrasTeclado.ts`): al salir
  de un campo de texto, o cuando el visual viewport vuelve a su altura, si la pantalla se quedó desplazada se
  repone a (0, 0) y se avisa a quien mide (`resize`). La altura del teclado no entra en ningún diseño: la hoja de la
  tienda deja de medirse con `visualViewport` mientras haya teclado, y el marco de la pantalla del jugador en el móvil
  es `fixed; inset: 0` sin `100vw`/`100dvh` añadidos (podían discrepar de la ventana real y dejar una franja abajo).
  No se pudo probar en un iPhone real: ver «Qué no se probó» abajo.
- **Qué no se probó.** Safari/WebKit de verdad (no hay WebKit instalado para Playwright en este equipo): el teclado
  se simuló en Chromium con un `visualViewport` falso que se queda corrido al cerrar, y lo que no se puede saber sin
  el aparato es cuándo termina Safari de animar el teclado (por eso se reintenta a 120, 450 y 900 ms) y si cada
  versión de iOS deja el visual viewport corrido.

## 5.46.0

Revisión de la 5.45.0 con el móvil del organizador en la mano.

- **Dependabot: `brace-expansion` (alerta media) fuera.** `npm audit fix` sólo toca
  `frontend/package-lock.json` (1.1.21 / 5.0.12): `npm audit` da 0 vulnerabilidades y el build sale igual.
- **La tienda de ropa ya no se queda «debajo».** Antes era una capa `inset: 0` (la ventana de diseño, no
  lo que se ve): la barra de navegación de Android, la de direcciones o la pestaña de iOS tapaban «Listo»
  y las pestañas, y arriba el botón de cerrar caía bajo la muesca. Ahora la hoja se mide con el ÁREA
  VISIBLE (`visualViewport`, `areaVisible.ts`, con `100dvh` de repuesto), respeta los márgenes seguros de
  arriba y abajo (el cerrar y la etiqueta bajan de la muesca; las pestañas suben de la barra de gestos, con
  6 px de holgura mínima por si el móvil no declara su barra) y el escenario ya no se come el 40 % + 210 px
  mínimos: `clamp(190px, 36%, 400px)` (31 % en móviles bajos). El cuerpo sigue siendo la única zona que se
  desplaza. Lo mismo para el menú de gestos. Probado a 390×844, 360×800, 412×915, 375×667, apaisado y con
  muesca simulada; en un iPhone SE el cuerpo pasa de 268 a 328 px y caben los diez personajes.
- **Los avatares eran demasiado grandes.** Medían 94 px a z16, 105 a z17, 116 a z18 y 144 a z20 (más que un
  nodo, ~92 px). Ahora el 3D mide **34 px a z16, 39 a z17, 45 a z18, 52 a z19 y 59 a z20** (mínimo 30,
  máximo 84; de z21 en adelante, el tamaño real de 1,75 m si ya es mayor, sin salto) y es el mismo número
  para todas las latitudes (`alturaEnPantallaPx`). El retrato redondo (y el aro del suelo y el aura) usa la
  misma curva: 33 px a z12, 38 a z16, 66 a z20, así que de retrato a 3D no hay salto de tamaño. El 3D recién
  aparecido crece en 0,2 s en vez de aparecer de golpe. El cuerpo conserva el 20 % de los triángulos
  (antes 35 %): a 30-60 px no se nota y cuesta menos.
- **Andar con más naturalidad.**
  - El muñeco se desliza **a ritmo de fixes** (`Deslizador`): dura lo que tarda el siguiente fix (+10 %,
    entre 1 y 8 s, sin pasar de un trote). Antes eran 1,4 s fijos: 5,6 m en 1,4 s eran 4 m/s y luego 2,6 s
    parado. La cámara que te sigue dura lo mismo, así que van a la vez.
  - La **flecha de rumbo del suelo gira suave** (por el lado corto) en vez de saltar.
  - La velocidad de la animación ya no «anda en el sitio»: al llegar al último punto para en <0,8 s (antes
    seguía hasta 3 s), y un móvil quieto con ruido de ±2 m no echa a andar (histéresis 2,2 m para empezar,
    0,8 para seguir).
  - El ciclo del paso se anima a la velocidad que se **ve**, no a la real (`velocidadDePaso`): el muñeco se
    dibuja 2,5-17 veces mayor que una persona y a velocidad real los pies irían 17 veces más deprisa que
    el suelo a z16 (9,8 a z17, 5,6 a z18, 2,5 a z19,5, ya con el tamaño nuevo); con la velocidad de paso
    quedan en 11, 6,3, 3,6 y 1,8 (a z19,5 casi pisa firme). Con el motor (`motor.js` en el banco,
    regenerado): `setSpeed(v, vis)`. A zoom lejano el avatar sigue siendo mucho mayor que una persona: ahí
    se ve un paso lento y legible, no un patinaje exacto.
  - Redibujo de los iconos en 2D más fino de cerca (33 ms desde z18, 50 desde z16,5): a 15 dibujos por
    segundo el icono temblaba ~1 px contra la cámara.
  - Gestos: el mismo gesto mientras suena no se reinicia de golpe, y el ritmo de fotogramas sigue al gesto
    en curso (antes bajaba a los 4 s aunque el clip durara más).
- **Sin modelos no hay bucle.** Si un modelo no estaba en la caché del móvil no contaba como fallo y cada
  fotograma lo volvía a pedir (y a avisar por la consola). Ahora cuenta, y tampoco se reintenta
  sin las animaciones compartidas. Y se reintenta al volver la red y cada 90 s (`olvidarFallos` no se
  llamaba nunca: un fallo al arrancar dejaba al jugador en retratos hasta recargar).
- **Pruebas:** `tests/test_revision_avatares_y_tienda.py` + `tests/js/rev_avatares.cjs` (tamaños,
  deslizamiento, rumbo suave, velocidad de paso, área visible y cableado). Ajustados los tests de 5.45.0
  que fijaban 1,4 s, 46 m y el radio del aura.

---

## 5.45.0

- **Avatares 3D en el mapa (personajes de Mixamo) y tienda de ropa.** Cada jugador se ve como uno
  de los 10 personajes, con sus colores de camiseta, pantalón y pelo y complementos gallegos:
  gaita, bordón, paraguas, cesta (objetos de mano), boina, sombrero, casco, mochilas y zocas.
  Anda, corre o se queda quieto según su velocidad real (desplazamiento neto en 3,5 s, no el
  ruido del GPS), mira hacia donde camina, y el tuyo va siempre encima. Tocándote haces gestos
  (`ge__*`) y festejas los nodos completados. Es un complemento de la capa three.js de los nodos
  (`nodosTresD.ts`): mismo renderizador, escena y objetivo multimuestreado.
- **Motor nuevo (`sim/playwright-bench/harness/mixamo4/`).** Máquina de estados con capas por
  grupos de huesos, giro en el sitio y objetos de mano con clips de agarre **horneados en Blender**
  (`blender/author.py`, uno por personaje y objeto: ya no hay cinemática inversa en el móvil).
  `frontend/scripts/portar-motor-mixamo.mjs` lo porta a `avatares3d/mixamo/motor/` (generado, no se
  edita). Fuera el prototipo procedural (`avatares3d/` antiguo), los bancos viejos (`cc0*`,
  `mixamo`, `avatares3d`), el sacho y la pandeireta (no tienen agarre autorado) y las tablas de ajuste.
- **Se acabaron los muñecos dibujados.** Cuando un jugador no va en 3D (zoom lejano, mapa casi
  cenital, sin WebGL, sin el modelo en el móvil, o porque caería encima de otro cuerpo) se ve su
  **retrato redondo** con el aro del color de su equipo y una punta (`retratoDeMapa.ts`; sin la cara
  sale la inicial). Los grupos siguen agrupándose. Con muchos jugadores en el mismo sitio, los
  retratos se abren en **dos coronas** (16 huecos) y los cuerpos 3D que se pisarían ceden la plaza
  al retrato (`elegirEnTresD` con `solape`); el tuyo nunca cede. Quien eligió uno de los diez
  personajes 2D de la versión 5.44 pasa a su personaje 3D (`MX_DE_LEGACY`, el mismo pase en
  `personajes.py`) y compite con quien elija ese mismo aspecto.
- **Los activos NO van en git** (licencia de Mixamo/Adobe): `assets_privados/avatares/` (ignorada) con
  nombres con huella; en el repo sólo el manifiesto (`manifiesto.json`). El servidor los sirve en
  `/assets/avatares/<nombre>` desde `SAGA_AVATAR_DIR` (por defecto `<app>/avatares`, luego
  `<datos>/avatares`, luego `assets_privados/avatares`); en el servidor se montan con
  `-v /home/<usuario>/saga_avatares:/app/avatares:ro` y se copian con
  `scripts/desplegar_avatares.ps1`. Sin ellos el servidor da 404 y la app sigue con los retratos.
  No hay animaciones de Rokoko ni de Mocap Online.
- **Todo se baja en la pantalla de carga (parte «App»)**, nunca de fondo: 31 ficheros (~12 MB una
  vez) que la barra cuenta aparte («avatares x de 31»). Son opcionales: un 404 no bloquea la carga
  ni se reintenta. Durante la partida el mapa sólo lee de la caché del móvil, y los modelos se
  leen de uno en uno con pausa (diez a la vez dejaban el móvil sin fotogramas).
- **Rendimiento del mapa 3D.** Objetos y complementos con sus piezas fusionadas por material
  (45 → 21 llamadas de dibujo con casco y bastón); el cuerpo en el mapa con 35 % de los triángulos
  (meshopt, mismo esqueleto y texturas; la tienda lo ve entero): 60 000 → 31 000 triángulos por avatar;
  sólo se piden los que están en pantalla; la geometría de objetos se comparte entre avatares.
  Medido en Chromium con GPU, mapa 3D inclinado a zoom 19,3 con 15 jugadores en el mismo sitio:
  sin CPU limitada, mapa quieto 60 fps con y sin avatares, girando 56 (sólo retratos) y 44 (tres cuerpos
  3D + doce retratos) fps; con la CPU 4x más lenta, quieto 38 (sin jugadores) / 34 (retratos) / 24 (tres
  cuerpos) fps y girando 11 / 15 / 10 fps.
- **Tienda de ropa** (`TiendaDeRopa.tsx`): botón redondo de camiseta; sale ANTES de la pantalla de
  carga si aún no tienes avatar. Retratos de los objetos de mano sacados del propio agarre. Se guarda
  en el avatar de siempre: `{ character, parts }` con `mx`, `top`, `pants`, `hair` y un valor por
  hueco (`personajes.py` valida cada parte); la unicidad es el hash de la configuración entera.
- Arreglo: la ficha de los compañeros que traía el latido perdía su `avatar` (`teamMapPresence.ts`),
  así que los demás se veían siempre con el aspecto por defecto.
- Pruebas: `tests/test_avatares_mixamo.py` (catálogo servidor = móvil, manifiesto, servido de
  activos con 404 y rutas peligrosas, nada con licencia en git, motor regenerado).

---

## 5.44.1

- **El selector de personaje sale ANTES de la pantalla de carga.** En la 5.44.0
  se abría solo sobre el mapa, así que se colaba por encima de los permisos. Ahora
  `PlayerApp` pregunta al servidor (2,5 s como mucho, `GET /api/personaje/{user}`)
  si ya elegiste y, si no, enseña el selector a pantalla completa nada más entrar,
  antes de la carga y de los permisos. Quien ya eligió no lo vuelve a ver solo. Se
  puede cambiar después desde Herramientas («Cambiar de personaje») o tocándote en
  el mapa. Sin cobertura en el primer acceso se puede elegir igual (se sube luego)
  y nunca se bloquea la entrada.
- **Dos jugadores no pueden ser el mismo avatar.** El servidor guarda cada avatar
  como configuración (`{"character": ..., "parts": {...}}`, hoy sólo `character`;
  las piezas futuras caben sin tocar el formato) y compara por un hash de su
  forma canónica. `POST /api/personaje` responde 409 con mensaje en castellano si
  otro jugador ya tiene esa configuración; la comprobación y la escritura van en
  el mismo ciclo bloqueado de `update_json`, así que dos móviles eligiendo a la
  vez no pueden ganar los dos. El selector marca como «Ocupado» (y desactiva) lo
  que tienen los demás, sin nombres, y trata el 409 avisando y dejando elegir
  otro. El defecto de quien no ha elegido evita lo ya cogido y los defectos de
  otros. Los duplicados anteriores siguen funcionando: sólo se exige a las
  elecciones nuevas. `personajes.json` lee el formato viejo (el nombre a secas) y
  el nuevo.
- **Zoom extremo en el mapa.** A zoom bajo (< 17) los compañeros se agrupan por
  pantalla (30 px) y no por 120 m fijos: a zoom 11 dos compañeros a 600 m eran dos
  muñecos pegados y apartados de su sitio; ahora son un grupo. El aura de tu GPS
  crece con el avatar en vez de medir 27 px fijos desde zoom 12.

---

## 5.44.0

- **Personajes gallegos en el mapa.** Cada jugador es un muñeco dibujado en el
  propio móvil (explorador/a, vikingo/a, peregrino, bruxa, mariñeira, gaiteiro,
  can y raposo), con el aro del color de su equipo en el suelo y en el mismo estilo
  que los nodos 3D. Se elige en el selector del mapa; el servidor lo guarda en
  `data/personajes.json` (`POST /api/personaje`, con la sesión firmada del propio
  jugador y sólo valores de la lista) y lo devuelve como `character` /
  `character_chosen` en el perfil, el equipo y la configuración. Mientras no
  elige, le toca uno por defecto calculado igual en servidor y móvil (FNV-1a del
  id). Sin cobertura la elección queda pendiente y se reenvía al volver la red.
  Ninguna foto de cara en el mapa ni en el popup: el popup enseña el personaje.
- **Deslizamiento suave y flecha de rumbo.** Tu avatar y los compañeros se
  deslizan entre fixes de GPS (~15 dibujos/s, sólo mientras alguien se mueve), con
  una flecha de rumbo en el suelo que ignora el ruido del GPS. Los saltos de más
  de 150 m no se deslizan.
- **Celebración al completar un nodo (< 2,5 s).** Onda, brillo, chispas e insignia
  sobre el nodo y después vuelo suave al siguiente. Se corta al tocar el mapa,
  respeta «reducir movimiento» (sólo un destello quieto, sin vuelo) y con mapa mudo
  nunca vuela ni descubre la posición secreta.
- **Mapa más bonito.** Luz de relieve multidireccional, cielo y niebla de horizonte,
  y el trazado distingue lo ya andado (verde), el tramo en juego (azul con
  flechas y pulso) y lo pendiente.
- **Un solo sistema de movimiento en las pantallas.** Tokens de duración y curva
  (`--saga-dur-*`, `--saga-curva-*`) y un hook de presencia (`usePresencia`): hojas
  que suben y siguen el dedo para cerrarse, fondo con fundido, avisos que entran y se
  apilan, pantalla de carga que entra con un único fundido, y el minijuego se abre sin
  destello de «Cargando juego…» cuando ya está guardado (esqueleto que sólo se ve
  pasado un momento). Todo con `transform`/`opacity`, sin saltos de maquetación, y
  con `prefers-reduced-motion` sólo hay fundidos. El banco de animaciones suma el
  escenario `transiciones`.
- **Pruebas.** Los guardas de `MapSurfaceGL` apuntan a las nuevas piezas (personajes
  en vez de fotos, volcado por `dibujarMovil`) conservando las garantías: compañeros
  como símbolos WebGL en su posición real, sin marcadores del DOM, tú encima y popup
  oscuro legible. Nuevas: `test_personajes_y_movimiento.py`. Se quitan los
  `@keyframes` duplicados de `mobile-themes.css`.

## 5.43.2

- **La app del jugador ya no se puede ampliar.** Al enfocar «introduce código»
  de Herramientas, iOS Safari ampliaba la página entera: los campos de texto
  tenían 13-15 px y Safari amplía todo lo que baje de 16. Ahora todos los campos
  van a 16 px (en origen y con una regla de respaldo en `mobile-shell.css`), el
  `<meta viewport>` lleva `maximum-scale=1, user-scalable=no` (el panel de admin
  conserva su zoom), el pellizco de página queda apagado (`touch-action` y los
  gestos `gesture*` de Safari) y el mapa mantiene su propio pellizco.
- **Los compañeros, dibujados en el propio mapa como los nodos.** Eran
  marcadores del DOM con un desplazamiento en píxeles que se recalculaba al
  mover el mapa, y al hacer zoom acababan «en otras zonas de Galicia». Ahora son
  una capa de símbolos WebGL (`saga-otros-capa`) con la misma altura, ancla y
  tamaño compuesto que tu avatar: siempre en su posición real, a cualquier zoom.
  Si caen encima de ti o unos de otros se separan en pantalla con `icon-offset`
  (8 huecos), sin tocar sus coordenadas. Tu capa va después: quedas encima.
  Siguen la agrupación con número a zoom bajo y la tarjeta oscura al tocar (ahora
  anclada a la posición real). Fuera el camino de marcadores del DOM.
- **Fotos de campo con más calidad.** Se pide la cámara trasera hasta 4K, se usa
  `ImageCapture.takePhoto()` (foto a resolución completa) cuando el navegador lo
  ofrece, con el fotograma del vídeo como reserva, y se guarda a 2048 px de lado
  mayor, JPEG 0,85 (antes 1600 px, 0,9 sobre un fotograma de ~1080p). Si pasa de
  2,4 MB baja la calidad y luego el tamaño. Sigue reencodificándose en un canvas:
  el EXIF (ubicación, modelo) no viaja. La miniatura sube de 360 px/82 a 720
  px/86 y las antiguas se rehacen solas al pedirlas. El tope del servidor (3 MB)
  y el de 40 Mpx no cambian.

---

## 5.43.1

- **Arreglos tras probar la 5.43.0 en un móvil real.** (1) La pantalla de carga
  se quedaba al 75 % en «Comprobando los otros jugadores de este móvil»: la
  descarga de la misión refrescaba también las misiones de los demás perfiles
  del teléfono, una petición tras otra. Ahora al entrar NO se toca a nadie más;
  sólo «Prepararse» los repasa, con un tope de 8 s y sin lanzar nunca error
  (lo que no llegue se deja para otra vez). (2) El globo de un compañero salía
  blanco con letra clara (el CSS de maplibre-gl carga después del nuestro y
  ganaba): ahora usa las variables del tema y una tarjeta con avatar, nombre,
  estado, nodo, «A 40 m de ti», «Visto hace 2 min» y un botón de cerrar grande.
  (3) Fuera del trazado ya no hay un aro (el del GPS/modo prueba) en tu
  posición: sólo tu marcador y la línea. (4) A cualquier zoom, los compañeros
  que caen encima de tu marcador se apartan en pantalla (medido en píxeles y
  contando que tu avatar flota sobre el suelo). (5) El mapa se abre ya donde
  estás (GPS, modo prueba o última posición) en vez de en el nodo y deslizarse
  después; el modo prueba lanzaba dos animaciones a la vez; y los saltos de zoom
  del calentamiento del mapa ya no se ven aunque el velo de carga se haya ido.
  (6) «Prepararse» dice «Micrófono · No hace falta en esta ruta» cuando ningún
  nodo es un reto de audio (el micrófono sólo se pide ahí, no al entrar).

---

## 5.43.0

- **Arreglos del E2E en navegador de la 5.43.0.** (1) La comprobación del mapa
  guardado usaba `cache.match(..., {ignoreSearch:true})` sobre la caché de
  teselas (~2800 entradas): Chromium recorre toda la caché en cada consulta y la
  «comprobación de 1-2 s» tardaba ~45 s al reabrir sin cambios; ahora se busca la
  URL exacta (las teselas no llevan query) y entra en ~5 s. (2) El vigilante de
  versión, al preparar la página nueva, también refresca las variantes con query
  (`?user=…`) guardadas en la caché del armazón: sin red se servía la primera
  variante (vieja) y salía «Failed to fetch dynamically imported module».

- **Carga inicial más ligera para el jugador (sin cambiar cómo se juega).**
  Antes de ver el mapa el móvil bajaba ~246 KB (gzip) de JavaScript y CSS;
  ahora ~155 KB. El mapa (MapLibre) y el 3D (three.js) siguen bajándose al
  abrir el mapa, pero ya en paquetes propios y estables (`vendor-maplibre`,
  `vendor-three`, `vendor-react`, `vendor-jsqr`): tocar código de la app no
  cambia su hash y no se vuelven a bajar. Cada familia de minijuego, la hoja de
  retos, la clasificación, el visor y la cámara de fotos, la pantalla final, la
  mochila/mesa/herramientas, el lector QR (jsQR, 47 KB) y la pantalla de
  elegir jugador pasan a paquetes que se cargan al usarse. El panel de
  administración (con Leaflet) ya iba aparte y sigue sin llegar nunca al
  móvil del jugador.
- **Todo el juego, guardado antes de salir.** El service worker y la app sólo
  guardaban lo que estaba en el HTML; lo cargado con `import()` (mapa,
  minijuegos, paneles) quedaba en caché únicamente si ya se había usado con
  cobertura. El build escribe ahora `player-precache.json` (servido en
  `/player-precache.json`) con TODOS los paquetes del jugador y ninguno del
  administrador. La pantalla de carga lo baja (parte «App», de 4 en 4,
  reintentando, con su barra) al abrir con cobertura y al pulsar «Prepararse
  antes de saír» — el service worker ya NO lo baja en segundo plano al
  instalarse, ver la entrada de la pantalla de carga—, y la preparación sólo se
  da por lista cuando `verificarPaquetesDelJugador` comprueba en la caché, uno a
  uno, que están todos (si falta alguno, avisa en vez de decir «listo»). Sin red
  se comprueba contra la última copia de la lista. Prueba nueva:
  `tests/test_precache_cubre_los_paquetes_del_jugador.py`.
- **Ficheros gigantes partidos (sin cambios de lógica).** `AdminApp.tsx`
  3 860 → 1 385 líneas (hoja de estilos en `adminStyles*.ts`, funciones y
  tarjetas en `lib/adminHelpers.tsx`); `PlayerApp.tsx` 3 829 → ~3 560
  (`playerAppBase.ts`, `playerAppEstilos.ts`, `components/panelesDiferidos.tsx`);
  `main.py` 2 068 → ~1 430 (cuatro módulos `backend/app/runtime/*_glue.py`
  que leen el estado de `main` como `main.X` en cada llamada, y `main`
  re-exporta los nombres). `apply_synced_player_event` se queda en `main.py`
  a propósito (lo exige `test_os_eventos_viven_en_backend_app.py`).
  `PlayerApp` es un único componente de ~3 200 líneas con estado compartido:
  partirlo más exigiría rediseñar sus hooks y no se ha forzado.
- **El móvil que se apaga solo ya no es «trampa».** El anti-trampas
  (`useAntiTrampas`, `useRegenerarAoOcultar`) contaba +30 s, una «sospecha» y el
  reto reiniciado por CUALQUIER pérdida de visibilidad, también con el
  autobloqueo a los 30 s en pleno laberinto (que se juega inclinando, sin
  tocar) y también con la hoja CERRADA, caminando hacia un nodo con minijuego.
  Ahora sólo cuenta una salida si la hoja del reto está abierta, hay un reto
  delante (no en reglas, «has ganado» ni «has fallado»), el jugador tocó la
  pantalla en los 10 s anteriores, no es la propia app pidiendo un permiso y
  dura al menos 1,5 s. Inclinar el móvil (sensor) no cuenta como tocar. Las
  reglas viven en `hooks/salidasDeLaApp.ts` (sin React, ejecutadas en Node por
  `tests/js/logica_jugador.cjs`); cada juego declara cuándo no hay reto con
  `useSinRetoEnPantalla`. Se sigue detectando el cambio de app y el selector
  de aplicaciones cuando el jugador estaba tocando el móvil.
- **Pantalla siempre encendida mientras se juega (Screen Wake Lock).**
  `hooks/useWakeLock.ts`: un gestor con cuenta (el mapa y la hoja del reto
  piden a la vez), que vuelve a pedirlo al volver a la app, reintenta tras un
  rechazo sin insistir y no hace nada donde no hay soporte. No se usa como
  prueba en el anti-trampas: en iOS 16.4-18.3 con la app instalada acepta la
  petición y el móvil se apaga igual.
- **Los diálogos de permiso de la propia app no cuentan como irse.** El
  laberinto (`DeviceOrientationEvent.requestPermission`) y el reto de audio
  (`getUserMedia`) avisan con `avisarPeticionDePermisoPropia()` antes de pedir.
- **Un reto ganado ya no se queda muerto tras un fallo de envío.** Si
  `onSubmitCode` devuelve `false` (o lanza), la hoja suelta el candado y el
  «Avanzando…» del laberinto, del circuito, del mosaico, de Caza-Señales y del
  punto de control vuelve a ser «Continuar»; para el resto de juegos la hoja
  ofrece «Reintentar» con el mismo tiempo y penalización de cuando se ganó.
- **Mapa más ligero en móviles de gama baja.** Las lecturas `gl.readPixels` de
  diagnóstico de la capa 3D (dos por fotograma) sólo corren con
  `?depurar-mapa` o en `/banco-mapa`; el pulso del trazado, los halos, la
  moneda y la guía se paran mientras algo tapa el mapa (hoja de reto,
  clasificación, mochila, cámara, visor, pantalla final: `useCubreElMapa`); y
  el puente de idioma ya no recorre toda la página en cada mutación: sólo
  revisa el texto, el elemento o el atributo que cambió (el recorrido entero
  queda para el arranque y el cambio de idioma). Se conserva su guarda
  `{source, escrito}` y no se despierta con lo que escribe él mismo.
- **Tiempos del laberinto y de Caza-Señales de todos los intentos.** Mandaban
  el tiempo del ÚLTIMO intento (se reiniciaba en cada «Iniciar»); ahora vale el
  reloj del nodo, que arranca en el primer «Iniciar» y no se reinicia. Simón y
  Pulso de hierro usan un solo `AudioContext` (uno por nota dejaba de sonar a
  mitad de secuencia).
- **Clasificación: el tiempo 0 no gana y los empates no parpadean.**
  `player/components/clasificacion.ts`: en la pantalla final, `total_time_ms`
  0 o ausente va detrás de quien tiene tiempo; en la hoja de clasificación se
  desempata por hora de fin, nombre e id, no por `last_seen` (cambiaba en cada
  latido).
- **Textos del jugador en un solo idioma.** `minigames/core/textos.ts` y
  `components/textosDePantallas.ts` (es, gl, en; `gl` y `en` son del tipo de
  `es`, así que si falta una clave no compila): el aviso de anti-trampas ya no
  mezcla castellano y gallego según el motivo, «CLOSE» de la hoja pasa a
  «CERRAR/PECHAR/CLOSE», Simón (mensajes en gallego dentro de una pantalla en
  castellano), el laberinto, el circuito, el mosaico, el punto de control, el
  reto de movimiento, Pulso de hierro, Caza-Señales (entero en gallego), el
  reto de audio, los avisos del escáner de pegatinas (mezclaban castellano y
  gallego), la clasificación, la pantalla final, «usar el objeto» y las
  ventanas de los compañeros en el mapa. `usePermisos` ofrece además
  `microfono` / `pedirMicrofono` para pedirlo en la preparación (falta que la
  tarjeta «Antes de salir» lo enseñe y que el servidor deje de mandar
  `Permissions-Policy: microphone=()`, que lo bloquea).
  Pruebas nuevas: `tests/test_logica_del_jugador.py` y
  `tests/js/logica_jugador.cjs`.

- **Panel de administración: el guardado de la misión ya no miente, no duplica
  nodos y no borra códigos.** (Caza de fallos A1-A4.) El orden del guardado vive
  ahora en `lib/adminSaveFlow.ts` (una sola función, probada con un servidor
  simulado). Si el servidor guarda pero falla la relectura, los nodos nuevos
  (`local-...`) toman su id guardado EN ESE MOMENTO, así que el segundo «Guardar»
  ya no los duplica. Si no se puede leer lo guardado, no se guarda nada: antes se
  seguía con un payload recortado que borraba `answer` y `rune` (los códigos de
  respaldo) de todos los nodos. El botón de la barra de arriba, el del móvil y
  el aviso de «cambios sin guardar» también pasan por la validación (antes solo
  el lateral); un error de guardado sale como error, con su motivo, y no como
  «✓ Guardado»; editar en el cajón marca «Sin guardar» y el navegador avisa al
  cerrar. Los ajustes se guardan con UNA petición `{config}` (antes tres formas
  distintas: la segunda «triunfaba» sin guardar nada) y se relee y compara lo
  guardado, igual que los jugadores. Las peticiones ya no se repiten quince veces
  con nombres de contraseña distintos.
- **Panel: dos administradores (o una pestaña vieja) ya no se pisan.** (A7.) El
  guardado manda la `stages_revision` con la que se cargaron los nodos; si el
  servidor contesta 409 se avisa en castellano, sin guardar, y se ofrece
  «Descargar mis cambios», «Recargar la misión» o seguir editando.
- **Panel: campos del editor que se «guardaban» y no se guardaban.** (A5.) El
  requisito de mochila (id, nombre, cantidad, consumir) y el código de emergencia
  se escriben ahora donde los lee el servidor (`requirements` manda sobre todo lo
  demás y un `answer` heredado ganaba a `config.success_code`: se reescriben de
  forma coherente y solo los nodos que se tocaron). El código de emergencia ya no
  enseña un `SAGA-NN` inventado que no estaba guardado: enseña el guardado, o vacío
  con la sugerencia aparte. Se quitan dos campos inertes: «Mensaje de éxito»
  (`success_message`) y «Conectar con otro nodo» (`target_node_id`). La
  verificación posterior al guardado también compara requisito y código.
- **Panel: el cajón de edición ya no devuelve coordenadas viejas.** (A6.) Si se
  arrastraba el nodo o se moldeaba el tramo con el cajón abierto, el siguiente
  cambio del cajón devolvía la posición y el moldeado de antes. El cajón toma la
  geometría de la vista viva, y el mapa cambia solo `lat/lon` o `route_*` sobre el
  nodo actual.
- **Panel: avisos antes de tocar la ruta con gente jugando.** (A12, A13.) Al
  reordenar, borrar o insertar un nodo por el que ya han pasado jugadores se
  pide confirmación explícita; al guardar un cambio de orden o de nodos se hace
  primero un ensayo (`dry_run`) y se enseña la lista exacta de jugadores
  afectados con los niveles de ese momento. Poner una fecha de salida futura con
  gente ya en partida pide confirmar, y el panel de Ajustes y el del Registro de
  partida explican que sin fecha de inicio NO se anota el registro ni los rastros
  GPS.
- **Panel: las acciones sobre un jugador ya no dicen «Aplicado».** (A11.) Vaciar
  la mochila, bajar de nivel, reiniciar... dicen «guardado en el servidor; el móvil
  lo aplicará en su próxima conexión». Cada acción tiene su nombre (vaciar la
  mochila salía como «marcar como finalizado») y bajar un nodo pide confirmación.
- **Panel: sesión de administración.** (A15.) Botón «Cerrar sesión». Si la sesión
  caduca (403) en cualquier panel, se vuelve al login guardando antes una copia del
  trabajo sin guardar en `sessionStorage`, que se ofrece recuperar al entrar. Los
  errores de entrada salen en castellano, con los segundos de bloqueo y una cuenta
  atrás. «Recargar» ya no cambia el panel por la pantalla de entrada. Tras cambiar
  la contraseña se entra con la nueva.
- **Panel: borradores de jugadores y ajustes.** (A16, A18.) Recargar la vista, pulsar
  «+1 nodo» o guardar jugadores/ajustes ya no pisa los nodos sin guardar ni los
  borradores. Borrar un jugador o cambiar su ID pide confirmación (su progreso
  queda sin dueño), y los IDs repetidos se avisan en vez de descartarse en
  silencio. Ajustes: centro y zoom vacíos ya no se guardan como `0`, la fecha de
  salida no se borra si no se pudo leer, y el texto de historia (que este panel no
  edita) ya no viaja vacío.
- **Panel: fotos de pista comprimidas.** (A14.) «Cuenta las señales» y «Mapa mudo»
  usan la misma reducción que el mosaico (cuadrado, ≤ 520 000 caracteres) y avisan
  si la foto no cabe. Antes viajaba la foto entera de varios MB y, en «Cuenta las
  señales», el servidor la blanqueaba en silencio pasando de 600 000.
- **Panel: pequeños arreglos.** (A17, A18.) «N pendientes» de Actividad dice
  «200+» cuando la lista está cortada (o el total del servidor si lo manda) y
  ordena por fecha; «Trampa de palabras» ya no rellena con «Pregunta trampa N» y
  avisa si hay menos de 4 preguntas completas; los títulos de nodo y los nombres de
  jugador van escapados en los tooltips del mapa (y en el HTML de impresión de
  QR). Pruebas nuevas: `tests/test_admin_guardado_honesto.py` (con
  `tests/js/admin_frontend.cjs`, que ejecuta la lógica del panel contra un
  servidor simulado).
- **Servidor: latidos sin escribir de más ni bloquear (caza de fallos S1).** Cada
  lectura de SQLite empezaba por «asegurar el esquema» (una escritura con fsync
  más once DDL) y `update_json` reescribía el fichero aunque no cambiase nada:
  un latido con la tabla del equipo hacía 14-15 commits y una reescritura de JSON,
  en el bucle de eventos. Ahora el esquema se crea una vez por fichero y proceso
  (`storage/schema_cache.py`, atento a que el fichero se borre y se recree),
  `update_json`/`save_json` no escriben si el texto resultante es idéntico,
  `verify_admin_session_token` no toca el disco sin cookie ni sin cambios, la racha
  de velocidad y la nota manual miran antes de bloquear, `load_stages` no relee
  `stages.json` cuando los nodos ya están en SQLite y el total de nodos sale de un
  `COUNT(*)` (`count_runtime_stages`). El latido, la tabla del equipo, `/api/game`,
  `/api/state`, `/api/config` y las lecturas del panel se atienden en hilos
  (`def`/`run_in_threadpool`); las rutas que escriben (avance, sincronización,
  guardados del panel) siguen en el bucle. Un latido con `?equipo=1` hace ahora
  como mucho 1-2 escrituras SQLite y ninguna de JSON.
- **Servidor: la cola de posiciones sin cobertura ya no congela nada (S2).**
  Volcar 50 eventos `position_track` tardaba ≈ 80 s con el bucle bloqueado
  (cada muestra abría su conexión, releía la configuración y el «¿ya está
  guardado?» decodificaba todos los eventos del jugador). Todas las muestras de un
  evento van en UNA transacción (`match_log_store.append_entries`), «¿está activo
  el Registro?» se mira una vez por tanda y `client_event_id` es una columna con
  índice `(user, client_event_id)` (las bases viejas la ganan y se rellena al
  abrirlas). Medido: 50 eventos × 60 muestras en ≈ 2,5 s. Prueba:
  `tests/test_a_cola_sen_cobertura_non_conxela_o_servidor.py`.
- **Servidor: la purga «BORRAR» borra de verdad y cuenta lo que borró (S3/A9).**
  Miniaturas (`proofs/thumbs/`), originales en cualquier subcarpeta, retratos
  incrustados en las fichas de jugador, eventos `position_track`, las muestras
  de GPS y la evidencia del resto de eventos (el evento se conserva, su
  `client_event_id` también), las coordenadas de `anti_cheat.json` y, al final,
  checkpoint del WAL + `VACUUM` de las bases SQLite para que los bytes borrados no
  queden dentro del fichero. El informe sale de lo que se quitó (`miniaturas`,
  `avatares`, `eventos_borrados`, `eventos_limpiados`, `sospechas_limpiadas`,
  `sqlite_compactado`) y `ficheros_de_imagen` cuenta todos los niveles. Borrar una
  foto (`DELETE /api/field-proofs/{id}`) borra también su miniatura. Ver
  `runtime/purga_datos.py`.
- **Servidor: el proxy de teselas ya no puede llenar el disco (S4).** `/map-tiles`,
  `/dem-tiles` y `/api/teselas/lote` sólo sirven la zona de la misión (caja de
  nodos + trazado + centro del mapa, con el mismo margen por zoom que el paquete
  offline; 404 fuera, salvo para el panel), la caché tiene tope
  (`SAGA_TILE_CACHE_MAX_MB`, 2048; `SAGA_DEM_CACHE_MAX_MB`, 256; se poda por uso),
  la escritura es atómica (tipo primero, `.tmp` + `os.replace`) y sólo se guarda
  lo que es una imagen no vacía. Ver `runtime/teselas.py`.
- **Servidor: la penalización del organizador ya cuenta (S5/A10).**
  `set_player_progress_level(..., penalty_ms, desde_admin=True)` la guardaba como
  tiempo del nodo y el «borrar tiempos >= nivel» la eliminaba; ahora va a
  `penalties_ms`. «+1 nodo» y «Finalizar» cuestan 5 min
  (`PENALIZACION_SALTAR_NODO_MS`; el `time_limit_ms` del que salía no existe) y
  sólo si de verdad se avanza.
- **Servidor: entradas absurdas dan 400/403, no 500 (S6/S16).** `Infinity`, `NaN`
  y `1e999` se leen como `null` (`runtime/entradas.py`), un cuerpo que no es un
  objeto es un 400, las cookies con tildes se comparan en bytes, `reset_at` con
  basura o `items` que no son una lista ya no abortan `/api/events/sync`
  (`mochila.sanear_mochila`) y `_iso_a_ms` aguanta un año 0001.
- **Servidor: `.lock` huérfanos y errores de escritura (S7).** Al arrancar se
  borran los `.lock` y los temporales viejos (con más de 3 s); en runtime un `.lock`
  con nuestro pid que este proceso no tiene cogido y lleva más de 2 s (el pid se
  repite tras cada reinicio en Docker), o cualquiera de más de 15 s, se recupera; los
  hilos esperan en un cerrojo en
  memoria y no durmiendo sobre el fichero; y el `TimeoutError` se registra
  (`storage_health()`, visible en `react-overview` → `storage`) y sube hasta un 503
  `storage_busy` en vez de tragarse.
- **Servidor: fuerza bruta y CPU (S8).** Los intentos fallidos de login de admin y
  de la clave de misión cuentan por /64 en IPv6, y PBKDF2 (login, cambio de
  contraseña, clave de misión) corre en un hilo.
- **Servidor: el retrato de un jugador tiene puerta (S9).** `/api/player-avatar`
  pasa por la misma puerta que la lista de jugadores de `/api/config` (cookie de
  misión con `MISSION_PASS`, o pase de jugador, o sesión del panel;
  `SAGA_AVATARS_REQUIRE_SESSION=1` exige siempre sesión) y se sirve `private`.
- **Servidor: subida de fotos (S10).** `Image.MAX_IMAGE_PIXELS` = 40 Mpx (además
  se rechaza por cabecera, sin decodificar), tope de bytes antes de leer el
  cuerpo (413), miniatura hecha al subir en un hilo, cuota por jugador
  (`SAGA_MAX_PHOTOS_PER_PLAYER`, 100) y subida idempotente: un reintento con el
  mismo `client_id` (o el mismo contenido) devuelve la foto que ya estaba con
  `duplicate: true`.
- **Servidor: sospecha por tiempo declarado imposible (S11, sólo aviso).** El
  servidor anota cuándo llega cada avance (`last_advance_at_ms`) y, si el
  `time_spent_ms` que declara el móvil no cabe entre el avance anterior y éste
  (holgura de 60 s o el 25 %), deja la sospecha `declared_time_exceeds_observed`.
  No bloquea nada ni cambia cómo se calcula la clasificación.
- **Servidor: Actividad y Registro de partida enseñan lo MÁS RECIENTE (S12/A8).**
  `ORDER BY ... DESC LIMIT n` y luego se reordena; el Registro guarda
  `occurred_at` normalizado (columna con índice) y `desde`/`hasta` filtran por
  cuándo pasó, no por cuándo se subió; «sólo sospechas» se filtra en la consulta;
  al pasar del tope de filas se podan primero las muestras de posición y nunca
  los avances ni las sospechas.
- **Servidor: descargas seguras (S14, S15, A17).** `download_field_proofs` ya
  importa `json`; `Content-Disposition` lleva un `filename` ASCII y un
  `filename*=UTF-8''...` (RFC 5987), así que un nombre con tildes o comillas no da
  500; el CSV del Registro lleva BOM UTF-8 y `;` como separador (Excel en
  castellano lo abre en columnas y con las tildes bien) y sigue escapando las
  fórmulas. **Cambio visible:** ya no empieza por `created_at,`.
- **Servidor: la clave de los pases de jugador es independiente del administrador
  (S18).** Sin `SECRET_KEY` (producción), los pases se firmaban con `sal:hash` de
  la contraseña del administrador: cambiarla cerraba a todos los jugadores. Ahora
  la clave vive en `data/session_key.json`, creada UNA vez con el valor que ya
  estaba en uso (los pases y cookies existentes siguen valiendo) y añadida al
  `.gitignore`.
- **Servidor: contratos con el panel y el jugador.** `stages_revision` (16 hex del
  sha256 del JSON canónico de los nodos) en `react-overview` y en
  `/api/admin/stages` (que ahora devuelve `{status, stages, stages_revision}`);
  `POST /api/admin/save` acepta `stages_revision` (409 `stages_changed` si ya no es
  la actual) y `dry_run: true` (`afectados`: quién cambiaría de nodo, sin
  escribir); `save-config` exige `{"config": {...}}` (400 `missing_config`); la
  ficha de nodo del panel devuelve `required_item_*`, `success_code`,
  `reward_item_*`, `qr_card_*` y demás claves que el normalizador tiraba (política
  `keep_unknown` del registro) y un nodo con `answer` antiguo acepta también
  `config.success_code`; `level_prev`, `restore_node`, quitar/vaciar objetos y una
  reindexación a la baja suben `reset_at` (`inventory_snapshot.reset_at`, ms) para
  que el móvil adopte el estado del servidor; `mission_revision` en `/api/config`
  y `/api/game/{user}`; cada evento de `/api/events/sync` lleva `stage_id` y un
  `motivo` en castellano si no se aplicó; y `client_sent_at_ms` corrige las horas
  del móvil (`stale_before_reset`, orden del Registro) con el desfase respecto al
  reloj del servidor (respuesta: `clock_offset_ms`, `server_time_ms`).
- **Servidor: sesiones y contraseña del administrador (A15).** Cambiar la
  contraseña cierra las demás sesiones abiertas (la propia se conserva) y las
  rutas de exportar, purgar, reiniciar, Registro de partida, eventos, red de
  caminos, etc. respetan `admin_password_change_required` (403).
  Pruebas nuevas de esta tanda: `tests/test_o_latido_non_escribe_de_mais.py`,
  `test_a_purga_borra_de_verdade.py`, `test_o_proxy_de_teselas_ten_limites.py`,
  `test_a_penalizacion_do_organizador_non_se_perde.py`,
  `test_entradas_absurdas_non_dan_500.py`, `test_locks_orfos_e_almacen_ocupado.py`,
  `test_forza_bruta_ipv6_e_pbkdf2.py`, `test_o_retrato_ten_porta.py`,
  `test_a_subida_de_fotos_e_idempotente.py`, `test_listados_devolven_o_mais_recente.py`,
  `test_descargas_seguras.py`, `test_o_reloxo_do_movil_non_manda.py`,
  `test_motivos_de_rexeitamento_e_tempo_declarado.py`,
  `test_a_clave_dos_pases_non_depende_do_admin.py`,
  `test_revision_e_ensaio_do_gardado.py`, `test_gardar_config_e_ficha_do_panel.py`,
  `test_acciones_do_panel_chegan_ao_movil.py`, `test_mission_revision.py` y
  `test_o_cambio_de_contrasinal_e_o_bloqueo_admin.py`.

- **Una sola pantalla de carga que lo baja TODO: App, Misión y Mapa, cada una con su
  barra.** Regla del organizador: «la pantalla de carga era la idea siempre: bajar todo
  offline en ella, no de fondo mientras se jugaba». Al abrir la aplicación con
  cobertura hay UNA comprobación de lo que tiene el móvil frente a lo último
  publicado: (a) la app, si cada paquete de `/player-precache.json` está en la
  caché; (b) la misión, comparando `mission_revision` (contrato 5, de
  `/api/config` y `/api/game/{user}`; sin ella, la huella `stages_rev`) con la del
  paquete guardado, y que el paquete tenga los nodos enteros y la foto del mosaico
  dentro; (c) el mapa, comparando la firma de la RUTA (coordenadas de los nodos y
  del trazado) con la del mapa guardado y mirando unas cuantas teselas de verdad.
  Si algo falta o cambió sale la pantalla de carga y baja SÓLO eso (un nodo movido
  o nuevo pide únicamente las teselas nuevas y la red de caminos otra vez); no se
  entra hasta tenerlo todo, y pasados unos segundos aparece «Entrar igualmente»,
  que avisa de qué no estará listo para jugar sin cobertura. Si un fallo deja algo
  a medias la pantalla se queda, con el error y «Reintentar» (sólo repite lo que
  falló). Si no cambió nada se entra en 1-2 s, sin pantalla y sin una sola descarga
  (3 peticiones). Sin cobertura se entra directo con lo guardado y un aviso dice
  qué está incompleto o es viejo (más de 3 días). Código: `offline/motorDeCarga.ts`
  (el motor, sin red), `offline/cargaCompleta.ts` (las tres partes),
  `offline/revisiones.ts` (las decisiones, puras), `components/PantallaDeCarga.tsx`
  y `components/ProgresoPorPartes.tsx`.
- **«Prepararse» es esa misma pantalla, con los permisos debajo.** Corre la misma
  comprobación y descarga (antes no bajaba el mapa ni la red de caminos y no miraba
  si la ruta había cambiado) y añade: el micrófono (que no se pedía en ningún
  sitio antes de salir; con la guarda anti-trampas de permisos propios),
  `navigator.storage.persist()` con el espacio usado y libre a la vista, la guía de
  «Añadir a pantalla de inicio» en iPhone sin instalar, «Pedir todos los permisos»
  (movimiento primero, que en iOS sólo vale dentro del toque) y la lista final
  App ✓ Misión ✓ Mapa ✓ Permisos ✓ Espacio ✓. Respeta la cola pendiente: quien
  jugó sin cobertura ya no retrocede ni rejuega nodos al bajar la misión (J9), ni
  en el paquete guardado. «Preparar juego offline» de Herramientas abre la misma
  pantalla en vez de tener su propia descarga.
- **Nada baja de fondo mientras se juega.** El service worker se instala con lo
  mínimo (ya no baja los paquetes al instalarse, ni a petición de la app); el
  repaso del mapa «por detrás» al entrar desaparece; las fotos de campo dejan de
  re-bajarse cada 15 s (J11: sólo en la carga y saltándose las ya guardadas); y el
  login ya no calienta los catorce perfiles con las fotos dentro del JSON en cada
  carga (J14): en la pantalla de carga sólo se refrescan los jugadores que ya
  tienen paquete en ESTE móvil, y se devuelve la sesión a quien juega (pedir la
  partida de otro cambia la cookie). Subir eventos y posiciones sigue igual.
- **Cortina de «aún no toca» con la hora del servidor de verdad (J1).** El desfase
  con el reloj del servidor se calculaba una vez y con la hora de pintar: con la
  configuración guardada de hace tres días, a las 12:05 de una salida a las 12:00
  seguía diciendo «2d 23h». Ahora la hora llega con el instante (del móvil) en que
  se recibió (`offline/relojDelServidor.ts`), una más nueva sustituye a la anterior,
  y si la última tiene más de 30 minutos (o el móvil cambió de hora) se usa el
  reloj del móvil. Los textos salen en castellano y gallego. `mission_not_started_yet`
  ya no se pinta como «Código incorrecto para este nodo».
- **«N nodos no aceptados — avisa al organizador» (J3).** Un rechazo definitivo del
  servidor (código que el organizador cambió, objeto que falta) dejaba al móvil
  adelantado y al arrancar volvía atrás sin decir por qué. Ahora se guarda con el
  nodo y el motivo (contrato 6; texto de reserva si el servidor no lo manda), se
  enseña en una lista que se puede descartar y desaparece sola cuando el jugador
  supera ese nodo. Los ecos (`already_advanced`) no cuentan. Y la mochila que sube
  con la cola devuelve lo que los nodos gastaron (`consumed_item`): un objeto
  FORJADO sin cobertura y gastado en un nodo ya no llega al servidor como «falta
  objeto» (rechazo definitivo y nodo perdido).
- **Teselas y espacio (J7, J6).** Sólo se guarda una tesela que sea un éxito con
  imagen: antes un 502 o un 429 del proxy quedaba como tesela buena para siempre
  (se pedía con `no-cors`, sin mirar el estado), y lo mismo en el service worker.
  Los huecos se reintentan en tres vueltas (lote, una a una, otra tras una pausa);
  un 404 se apunta como «no existe» y no deja el mapa incompleto para siempre; el
  resumen guarda `completo`, `faltan` y la firma de la ruta. La red de caminos la
  guarda la propia descarga (dependía de que el service worker estuviera ya al
  mando). Un paquete de la app se rechaza si llega como HTML (la salida de la SPA).
  Los fallos de cuota ya no se tragan: la parte queda en error, con «Sin espacio en
  el móvil», y no se dice «listo». Todas las descargas de la carga tienen límite de
  tiempo.
- **La configuración de respaldo no pisa a la buena (J8).** Si `/api/config` no
  contestaba en 7 s se guardaba encima del paquete una configuración pelada (sin
  fecha de inicio: la cortina desaparecía antes de hora; sin prólogo, tema ni
  idioma). Ahora se sigue con la última buena, y el respaldo se usa para pintar
  pero no se guarda.
- **Reinicio del organizador para el nivel Y la mochila (contrato 4).** Una sola
  función (`aplicarResetDelServidor`) para el arranque, el refresco de fondo y el de
  después de un nodo: obedece `reset_at` (baja el nivel, tira la cola de nodos sin
  subir y los relojes de nodo) y vacía la mochila local anterior a la marca. El
  refresco de fondo no tocaba la mochila; ahora además incorpora los objetos que el
  organizador entrega a mano en plena partida.
- **Una versión nueva no deja al jugador sin app ni le corta un juego (J4, J13).**
  El vigilante de versión borraba todo el armazón (incluida la lista de paquetes) y
  recargaba a ciegas: con la red a medias salía «SAGA offline shell is not cached
  yet». Ahora baja la página nueva y sus paquetes de arranque, comprueba que no
  sean HTML, y SÓLO entonces la guarda y recarga; si algo falla no se cambia nada y
  se reintenta al siguiente arranque. Y la recarga por un service worker nuevo (que
  se disparaba en todos los móviles abiertos a la vez, a mitad de minijuego) espera
  a que la aplicación pase a segundo plano y no haya hoja, reto, cámara ni envío
  abiertos; si no llega ese momento, se aplica en el siguiente arranque
  (`offline/recargaSegura.ts`).
- **Avatares que se refrescan (J15) y `client_sent_at_ms` (contrato 7).** El service
  worker guardaba `/api/player-avatar/` con `ignoreSearch` aunque la versión va en
  `?v=`: una foto cambiada nunca se refrescaba. Y cada llamada a
  `/api/events/sync` (la cola, la mochila suelta y la cola del service worker con la
  app cerrada) lleva la hora del móvil al enviar.
- **Pruebas de comportamiento de la carga offline.** `tests/test_la_carga_completa.py`
  (75 pruebas) ejecuta los módulos TypeScript de verdad (y pinta las pantallas con react-dom/server) con
  `tests/js/carga_completa.cjs`, un navegador de mentira (`entorno_navegador.cjs`:
  localStorage, Cache Storage, IndexedDB, fetch, service worker) y un servidor de
  mentira (`servidor_falso.cjs`): comprueban qué se pide a la red y qué queda en la
  caché en cada caso. Se actualizan las pruebas que fijaban el diseño anterior
  (instalación del service worker que bajaba los paquetes, repaso del mapa de fondo).

## 5.42.0

- **Un solo registro de minijuegos (`shared/game_registry.json`).** Añadir un
  juego tocaba 12-16 ficheros, cada uno con su lista a mano, y el admin
  llegó a tirar en silencio la configuración de juegos nuevos al guardar
  (`rumbo_doble`, `cuenta_senales`, `pulso_hierro`...). Ahora el catálogo, las
  familias de presentación, los tipos soportados, los alias de tipo, el suelo
  del antitrampas, el editor propio y las claves guiadas salen de un JSON que
  leen el servidor y el admin (y la imagen Docker lo lleva en `/app/shared`).
  Añadir un juego pasa a ser: una entrada en el registro + su pantalla + (si
  quiere) su editor + su normalizador. Ver `docs/como-anadir-un-minijuego.md`.
  Mismos ids, misma normalización del servidor y mismo catálogo que antes
  (comprobado con una foto antes/después de cada juego). Único cambio
  intencionado: al guardar, el admin **conserva** las claves de config que no
  conoce (antes las tiraba). Con ello dejan de perderse `required_members`
  (relevo de equipo), `clue_text`/`search_radius_m`/`hot_cold_hint` (mapa
  mudo), los campos de Caza-Señales (`target_hits`...), `expected_code`
  (contraseña manual) y los ajustes propios de Simón Dice. Un resto de otro
  juego de la misma familia (p. ej. `targets` en un nodo que pasó de
  `rumbo_doble` a `bearing_hunt`) se sigue descartando.


- El mapa 3D (MapLibre) es ahora el único mapa del jugador, sea cual sea el `map_engine` de la misión (la clave se sigue leyendo, sin efecto). Se retira `MapSurface.tsx` (Leaflet, ~2 800 líneas); Leaflet queda sólo en el mapa de administración.
- Portado al mapa 3D lo que sólo tenía Leaflet: los compañeros del grupo (con agrupación por cercanía y globo al tocarlos), el aura del GPS / modo prueba, el toque en el mapa para colocarte en modo prueba y el toque sobre el nodo actual.
- Sin WebGL el mapa no se queda en blanco: aparece un aviso en castellano y gallego, la pantalla de carga no se queda esperando y el juego sigue (brújula, lista de nodos, QR y modo prueba, con un botón para colocarte en el nodo).
- Arreglo: el círculo difuso del mapa mudo podía quedarse oculto si los datos llegaban antes de que el estilo montase las capas.
- Pruebas: se retiran las que leían el CSS/JS de Leaflet y se añaden guardas del mapa 3D único, el modo prueba y el aviso sin WebGL.

---

## 5.41.0

- **Sin suelo inventado en Pulso de hierro y Trampa de palabras.** Su tiempo
  mínimo antitrampas multiplicaba por la ventana MÁXIMA del juego (ms por
  toque, segundos por pregunta): todo jugador honesto y rápido salía como
  "más rápido de lo posible", el mismo error que v5.34.0. Quedan en el suelo
  genérico + la mediana + las pruebas de evidencia.

- **Jugar sin cobertura 5 nodos o más, con todo registrado.** La cola de
  eventos ordena por un número de secuencia (no por la hora del móvil, que se
  corrige al volver la red), sube en tandas de 50 (el servidor rechazaba con
  400 colas de más de 100 y se atascaban), recupera los eventos que quedaron
  en «subiendo» si la app se cerró a mitad, lleva la mochila en la misma
  llamada y el servidor reordena los avances por nivel. Sin cobertura conocida
  el nodo se guarda en el móvil sin esperar el corte de 8 s. Los avances de la
  cola ahora aplican penalización, arrancan el reloj de la ruta y lo paran en
  el último nodo (antes sólo lo hacía /api/advance). El service worker ya no
  da por subidos eventos que el servidor no aceptó.
- **El servidor revisa la evidencia** (`runtime/evidencia.py`): cuenta las
  señales (respuestas), trampa de palabras (rondas, fallos, penalización,
  tiempos), pulso de hierro y rumbo doble (rondas/objetivos), QR leído y GPS
  de mapa mudo. Motivos nuevos `evidence_*` en el panel; sólo anotan.
- **Mapa mudo** se completa ahora en el radio REAL, también sin cobertura: el
  servidor manda celdas de 8 m con hash salado, no el punto. Límite: nivel de
  defensa del hash de respuestas. La pista frío/caliente sigue necesitando red.
- **Trampa de palabras**: la explicación viaja cifrada y cada fallo suma una
  ronda extra (máx. 4).
- **Registro de partida**: hora del móvil, retraso, marca sin cobertura,
  nodo/tipo/juego, rechazos, rastro de posiciones sin cobertura; panel por
  jugador y nodo con filtros. La huella de la misión incluye la versión de la
  proyección, así que los móviles bajarán el paquete nuevo.

---

## 5.40.0

- **Familia "Desafío" con los dos retos largos.** Pulso de hierro pasa de
  "Movimiento" a "Desafío", junto a Trampa de palabras. El servidor contaba
  las familias con su propia lista y la tenía distinta a la del admin (Pulso
  de hierro salía en "Movimiento"): ahora coinciden, y
  `test_as_familias_do_servidor_coinciden_co_admin.py` compara las dos listas
  juego a juego. Trampa de palabras sube a 8 rondas por defecto (máx. 12):
  con 6, quien lee rápido la acababa en menos de un minuto.

- **Suite de pruebas más rápida, sin perder cobertura.** Nueva marca `slow`
  (`pytest.ini`) para las 5 pruebas de más de 3 s (banco de simulación y
  fuerza bruta del unlock) y `pytest-xdist` en paralelo por defecto:
  `python -m pytest -q` (~30 s) corre lo rápido y `python -m pytest -q -m ""`
  corre todo (~1,5 min, antes ~3 min en serie). La guarda de privacidad
  (9 s → 1,4 s, filtro previo por subcadena y lista local leída una vez) y
  la prueba de acentos rotos (poda de `node_modules`/`.git`) detectan lo mismo.
  Cómo ejecutar cada modo: README, sección Tests.

- **Seguridad: Pillow 11.3.0 → 12.3.0.** Las 18 alertas de Dependabot (13
  altas) eran todas de Pillow, la librería que procesa las fotos que suben
  los jugadores: escrituras fuera de memoria y "bombas de descompresión"
  con imágenes o fuentes manipuladas. `pip-audit` sobre `requirements.txt`
  y `npm audit` del frontend quedan sin ninguna vulnerabilidad conocida.

- **Nuevo minijuego "Trampa de palabras" (`trampa_palabras`), sexta familia
  técnica nueva `word_trap` / grupo de presentación "Desafío".** Pedido
  explícito del organizador: los minijuegos anteriores eran fáciles y
  demasiado cortos, y esta vez el encargo era "que dure más de 1 minuto".
  A diferencia del resto (20-90 s), reúne varias rondas seguidas (4-8,
  admin-configurable) de preguntas trampa con 4 opciones deliberadamente
  casi idénticas -una palabra cambiada, una negación escondida, un número
  distinto- y un temporizador corto por pregunta (4-30 s,
  admin-configurable) que castiga tanto leer demasiado rápido (te comes el
  truco) como pensar demasiado (se acaba el tiempo). Fallar una ronda o
  agotar el tiempo NUNCA bloquea: suma una penalización de 30 s -mismo
  mecanismo que `cuenta_senales`- y sigue a la ronda siguiente. El
  organizador escribe un BANCO de preguntas mayor que las rondas por
  partida; el servidor elige, por jugador, un subconjunto barajado de forma
  estable (hash de player_id+node_id+ronda) para que no sea memorizable con
  una sola partida ni cambie entre recargas/offline. Igual que
  `cuenta_senales`, el jugador solo recibe SUS rondas asignadas con la
  opción correcta ya sustituida por un hash salado -nunca `correct_index`
  en claro, ver `project_word_trap_for_player` en
  `backend/app/runtime/minigames.py`-. Suelo de anti-trampas derivado del
  propio nodo (`_suelo_trampa_palabras`,
  `backend/app/runtime/anti_cheat.py`: nº de rondas × segundos por pregunta
  reales), igual que `rumbo_doble`/`sequence_code` -nunca un número
  adivinado, ver v5.34.0-; con la configuración por defecto (6 rondas × 12 s)
  ya supera los 72 s. Familia técnica nueva cableada de punta a punta
  -primera desde v5.36-: `frontend/src/player/minigames/core/types.ts`
  (`MinigameFamily`), `family-types.ts`, `resolver.ts`,
  `FamilyRuntimeHost.tsx`, `frontend/src/admin/lib/gameCatalog.ts`
  (`AdminGameId`, catálogo, categoría `quiz`), `familyConfigs.ts`
  (`FamilyId`, default config y normalización -con su propia rama para no
  repetir el bug de `familyConfigs.ts` que clobbereaba `targets`/`questions`
  de `rumbo_doble`/`cuenta_senales`-), `displayFamilies.ts` (familia
  "Desafío"), `guidedEditorUtils.ts`, `backend/app/runtime/core_engine.py`,
  `backend/app/runtime/minigames.py` y `backend/app/routers/admin.py`
  (`family_counts`/`families`/`DISPLAY_FAMILIES`). Editor dedicado
  `frontend/src/admin/components/trampaPalabras/TrampaPalabrasEditor.tsx`
  para gestionar el banco (añadir/quitar/editar cada pregunta, rondas por
  partida y segundos por pregunta), con la guía "Escribe preguntas con
  truco: una opción casi igual a la correcta, una negación escondida, un
  número cambiado." Tests: `tests/test_trampa_palabras.py`.

- **Nuevo minijuego "Pulso de hierro" (`pulso_hierro`), familia
  `motion_challenge` / grupo "Movimiento".** Pedido explícito del
  organizador: los minijuegos anteriores eran fáciles y demasiado cortos.
  Combina DOS entradas/sensores independientes a la vez -algo que ningún
  otro juego del catálogo hace-: una mano sujeta el móvil lo más quieto
  posible (ventana estrecha de varianza del acelerómetro, motionChallenge
  invertido: quietud en vez de sacudida) mientras la otra repite una
  secuencia Simón Dice que crece cada ronda (adaptado de
  sequenceCode/SimonRuntimeScreen.tsx). Perder la quietud en cualquier
  momento reinicia solo la ronda de toques en curso -nunca la partida
  entera-, así que unos pocos reinicios por temblor natural de la mano son
  parte esperada del diseño. Con la configuración por defecto (6 rondas,
  secuencia inicial de 3 pasos +1 por ronda, ventana de 2,6 s por toque) el
  suelo físico de anti-trampas ya supera los 85 s -bastante por encima del
  minuto pedido-, y la partida real (memorización + algún reinicio) dura
  más todavía. Todo admin-configurable con números planos, sin editor
  dedicado (`guidedEditorUtils.ts`): dar de alta un nodo no exige tocar
  ningún componente nuevo de admin. Inmune por construcción al modo
  prueba/spoofing de GPS: no usa posición en absoluto. Suelo de
  anti-trampas derivado del propio nodo (`_suelo_pulso_hierro`,
  `backend/app/runtime/anti_cheat.py`: nº de toques totales × ventana de
  toque real), igual que `rumbo_doble`/`sequence_code` -nunca un número
  adivinado, ver v5.34.0-. Tests: `tests/test_pulso_hierro.py`.

## 5.39.1

- **Fix: el escáner de campo podía registrar la misma pegatina QR dos veces.**
  Revisión completa del motor QR (generación y escaneo): la tarjeta
  compartida (`frontend/src/shared/qrCard.tsx`), la zona de silencio, el
  nivel de corrección de errores, el auto-test de impresión
  (`frontend/scripts/comprobar-qr.mjs`) y la validación con cámara antes de
  descargar en `QrCardStudio.tsx` ya estaban bien -es el trabajo que dejó el
  bug de el monte-. El único fallo real encontrado: `QuickProofPanel.tsx`
  tiene dos caminos que pueden leer la misma pegatina -el análisis continuo
  de fotogramas y el botón "📸 Hacer foto y validar"- y ninguno sabía del
  otro. Pulsar la foto justo cuando el análisis continuo acababa de leer la
  misma pegatina disparaba `saveQrItem` dos veces: objeto duplicado en la
  mochila y, lo que importa, dos llamadas a `onQrValidated` (avance de nodo
  y tiempo de prueba). Se añade un candado compartido (`processingRef`) que
  se cierra al entrar en `saveQrItem`, se reabre al fallar la lectura o el
  guardado, y se reabre también al arrancar una cámara nueva. Test de
  regresión: `tests/test_escaneo_qr_non_dispara_dobre.py`.

## 5.39.0

- **Nuevo juego "Cuenta las señales" (`cuenta_senales`), grupo "Llegar y
  escanear".** Otro `game_id` de `signal_hunt` (no un `type`/family nuevo,
  igual que `team_relay`/`mapa_mudo`/`rumbo_doble`): el jugador tiene que
  estar en el punto real (`entry_mode: gps`, `require_proximity: true`) y
  contar algo que se ve desde ahí -bancos, ventanas, farolas...- y teclear
  el número en un teclado grande, pensado para usarse con una mano y a pleno
  sol. El organizador escribe 2-5 preguntas por nodo al recorrer la ruta
  (texto, respuesta entera, tolerancia ± opcional, foto de pista opcional);
  cada jugador recibe SOLO una, siempre la misma (hash(player_id + node_id),
  estable entre recargas/offline), para que no se puedan pasar la respuesta
  entre ellos.
  - **Protección de la respuesta:** el servidor nunca manda la respuesta en
    claro ni la lista completa de preguntas. `project_cuenta_senales_for_player`
    (`backend/app/runtime/minigames.py`) sustituye la respuesta por un hash
    salado (`salt = node_id:índice_de_pregunta`) justo antes de que el nodo
    salga hacia el jugador; la tolerancia se traduce en varios hashes
    aceptables (uno por valor del rango), porque un hash solo compara
    igualdad exacta. La comprobación corre en el cliente con Web Crypto
    (SubtleCrypto, sin red) porque el juego tiene que funcionar offline y
    ningún minijuego de SAGA revalida su partida en el servidor (el servidor
    solo acepta el aviso de "completado"). Es una defensa deliberadamente
    débil -un entero pequeño se fuerza por fuerza bruta en milisegundos-,
    pensada solo para que la respuesta no se lea a ojo en DevTools o en el
    payload de red.
  - Tras 3 intentos fallidos no se revela nada: se suma una penalización de
    tiempo (30 s, la misma magnitud que el reinicio penalizado del
    anti-trampas) y se deja reintentar sin límite -nunca bloquea el
    progreso-.
  - Anti-trampas: se apoya en el suelo genérico de 2 s + mediana de red, sin
    entrada propia adivinada en `MINIGAME_HARD_FLOOR_MS_BY_GAME` (ver
    v5.34.0).
  - Editor dedicado (`CuentaSenalesEditor.tsx`, como `RumboDobleEditor.tsx`):
    añade/quita preguntas (2-5), con su respuesta, tolerancia y foto de
    pista opcional, reutilizando la subida de foto de nodo ya existente.
  - Tests: `tests/test_cuenta_senales.py`.

## 5.38.0

- **Los nodos nuevos del editor guiado no exigían estar cerca.** El editor
  escribía `requires_proximity` (con s) y la persistencia leía
  `require_proximity`: todo nodo creado desde el editor se guardaba con
  `false`, y el servidor abre la puerta a cualquier distancia en ese caso.
  Los nodos de la misión real no estaban afectados (comprobado: todos con
  proximidad exigida). Test: `test_o_editor_garda_a_proximidade.py`.

- **Nuevo juego "Rumbo doble" (`rumbo_doble`), familia "Orientación".**
  Segundo `game_id` de `bearing_hunt` (no un `type`/family nuevo, igual que
  `team_relay`/`mapa_mudo` dentro de `signal_hunt`): el jugador apunta el
  móvil, uno tras otro, a 2 (admin-configurable 2-3) objetivos reales
  visibles desde el nodo -cada uno con una pista de texto que escribe el
  organizador, p.ej. "la torre de la iglesia", y su propio rumbo- y
  mantiene el lock `hold_ms` en cada uno. Progreso visible (1/2, 2/2).
  Perder el lock de un objetivo solo reinicia SU hold, nunca la secuencia
  entera. `bearing_hunt` de objetivo único sigue exactamente igual -mismos
  campos, mismo runtime- para cualquier nodo existente.
  - Backend: `normalize_minigame_config` (`backend/app/runtime/minigames.py`)
    añade la rama `game_id == "rumbo_doble"` dentro de `bearing_hunt`, con su
    propia lista `targets` (label + bearing_deg, 2-3 elementos, rumbos
    recortados por módulo 360).
  - Anti-trampas: suelo físico propio `_suelo_rumbo_doble`
    (`backend/app/runtime/anti_cheat.py`), derivado del propio nodo (nº de
    objetivos × `hold_ms` reales) igual que el de `sequence_code` -nunca un
    número adivinado, ver el porqué de v5.34.0 en el mismo archivo-.
  - Admin: entrada en `adminGameCatalog` (`gameCatalog.ts`), familia de
    presentación "Orientación" (`displayFamilies.ts`) y editor dedicado
    `RumboDobleEditor.tsx` (lista de objetivos, tolerancia, tiempo de espera).
  - Jugador: `RuntimeScreen.tsx` de `bearingHunt` gana modo secuencia
    (`sequenceMode`/`targetIndex`) reutilizando el mismo motor de brújula;
    textos de progreso/lock en `i18n/index.ts` (en/es/gl).

## 5.37.0

- **Nuevo juego "Mapa mudo" (`mapa_mudo`), familia "Llegar y escanear".** El
  jugador recibe una pista (texto y, si el organizador sube una, foto) y un
  círculo de búsqueda grande (150-400 m, configurable) en vez del punto
  exacto del nodo: el centro del círculo sale de un desplazamiento
  determinista por hash de `node_id` (`fuzzy_search_circle` en
  `backend/app/runtime/mision.py`), no de una posición al azar en cada
  petición, y el punto real siempre queda dentro. Un chip opcional
  frío/templado/caliente (`hot_cold_band_es`) da una pista relativa sin
  números ni distancia. Se completa por GPS dentro del radio de entrada real
  -como un punto de control-, así que su `kind` NO es `minijuego`: el
  anti-trampas de tiempo mínimo no le aplica. Una vez completado, el nodo se
  ve y comporta como un punto de control normal (posición real, sin círculo
  difuso).
- Mapa 3D del jugador (`MapSurfaceGL.tsx`): mientras un nodo "mapa mudo" está
  activo y sin completar, se ocultan su chincheta (2D y 3D), el resplandor
  del nodo en juego, la moneda flotante en 3D y el disco de suelo -las
  únicas pistas visuales son el círculo difuso relleno y su pista/chip en el
  HUD-. También se quita la línea guía y el trazado (`route_via`/
  `route_track`) hacia ese nodo mientras está oculto.
- `PlayerHud.tsx` muestra la tarjeta de pista (texto + foto opcional) y el
  chip frío/templado/caliente cuando el nodo activo es "mapa mudo"; nuevas
  claves de idioma en `frontend/src/i18n/index.ts` (`player.mapaMudo.*`,
  es/gl/en).
- Editor guiado de administración (`AdminGameEditor.tsx`): pista de texto,
  radio de búsqueda (150-400 m) y subida de foto opcional para `mapa_mudo`,
  reutilizando el mismo campo `image_data_url` que el resto de nodos.

## 5.36.0

- **Reagrupa el catálogo de minijuegos del admin en 5 familias claras en
  español** ("Llegar y escanear", "Puzles", "Movimiento", "Orientación",
  "Sonido") en vez de las 5 familias técnicas del runtime, que mezclaban
  motor interno con lo que ve el organizador. Es solo una capa de
  presentación (`frontend/src/admin/lib/displayFamilies.ts`): ningún
  `interaction_type`, `game_id` ni family del runtime del jugador cambia, así
  que las misiones existentes cargan y se juegan exactamente igual. El
  selector de juego del editor guiado (`AdminGameEditor.tsx`) y las tarjetas
  de familia (`FamiliesPanel.tsx`) ahora muestran esas 5 familias; el backend
  (`/api/admin/react-overview`) añade `display_family_counts` y
  `display_families` sin quitar las claves técnicas de siempre.
- **`spark_radar` y `team_relay` dejan de ofrecerse para un nodo nuevo.**
  Ninguno de los dos está probado de punta a punta con jugadores reales -sus
  README (`frontend/src/player/minigames/families/sparkRadar` y
  `.../teamRelay`) los describen como trabajo a medias o prototipo huérfano-,
  así que se marcan `runtimeStatus: 'runtime_partial'` en lugar del
  `'runtime_ready'` optimista que tenían. Un nodo antiguo que ya los use
  sigue abriéndose y editándose con normalidad -con un aviso en el editor-,
  y el organizador puede seguir eligiéndolos a mano con "Mostrar
  experimentales" si quiere probarlos.
- Actualizado `docs/gameplay/minigames-and-physical-interactions-audit.md`
  con la reagrupación y una nota sobre una contradicción encontrada en el
  propio código: `FamilyRuntimeHost.tsx` ya tiene ramas para `spark_radar` y
  `team_relay` que sus README dicen que no existen. Pendiente de que alguien
  lo confirme de punta a punta antes de reabrirlos en el selector.

---

## 5.35.1

- **Corrige inyección de fórmulas (CSV injection) en la exportación del
  Registro de partida.** `/api/admin/match-log/export?formato=csv` escribía
  `user`, `display_name` y `payload` tal cual: un nombre de jugador o un
  texto libre del payload que empezara por `=`, `+`, `-` o `@` se abre como
  fórmula, no como texto, en Excel/Sheets/LibreOffice -el vector clásico de
  CSV injection (OWASP)-. `backend/app/runtime/match_log.py::to_csv` ahora
  antepone una comilla simple a cualquier celda que empiece por uno de esos
  caracteres (o por tabulador/retorno de carro). Revisadas el resto de capas
  del motor antitrampas (cliente, transporte offline, motor de servidor,
  almacenamiento JSON/SQLite y panel de administración): sin más hallazgos
  que corregir.

## 5.35.0

- **Nuevo: Registro de partida.** Bitácora por jugador para revisar después
  de la ruta y detectar trampas: sesión abierta, muestras de posición de
  heartbeat (máx. una cada 30 s, con precisión y origen real/manual),
  nodo abierto, avance/completado (con o sin cobertura), QR, mochila,
  minijuegos, sincronización de la cola offline (cuántos eventos y con
  cuánto retraso) y las sospechas/notas del motor antitrampas. Sólo se
  escribe mientras la misión está PROGRAMADA (`mission_launch_at` puesta) y
  ACTIVA -fuera de esa ventana no se anota nada-. Almacén SQLite propio
  (`data/match_log.sqlite3`, fuera del repo) con tope de tamaño y poda de
  lo más antiguo. Incluido en la purga de "Datos personales". Panel nuevo
  en el admin ("Registro de partida", grupo Seguimiento): línea de tiempo
  filtrable por jugador y fechas, con sospechas resaltadas, y exportación a
  JSON y CSV.

## 5.34.1

- **Corrige el mínimo de tiempo de minijuego (regresión de 5.34.0).** La
  tabla por familia derivaba el umbral de la duración "típica" del catálogo
  del organizador (p.ej. team_relay ≈66 s), pero con datos reales los
  circuitos se completaban en ~17 s y otros minijuegos en ~1 s: flagueaba a
  jugadores honestos. Se sustituye por un suelo único y conservador de 2 s
  (`MIN_PLAUSIBLE_STAGE_MS`), sin mínimos "por duración típica"; sólo
  `sequence_code` conserva un suelo propio, y calculado de un límite físico
  real (nº de pasos de la secuencia del nodo), no de una media. Se añade una
  red de seguridad basada en datos: con 5 o más partidas ya vistas de ese
  minijuego en esta misión, sólo se flaguea si el tiempo está por debajo del
  20 % de la mediana observada, así que un récord rápido pero cercano a
  otros tiempos reales nunca queda marcado. Se quitan las entradas de
  `spark_radar` y `team_relay` (prototipos sin cablear en la ruta real).
  Ningún registro se invalida: sigue siendo FLAG, no bloqueo.

## 5.34.0

- **Motor antitrampas SAGA Engine: posición manual/debug excluida.** Un
  latido con `source: "manual"` (modo prueba, ver `PlayerApp.tsx`
  `handleDebugSetPosition`) ya no puede disparar "velocidad imposible": el
  salto real→manual→real es justo lo que se espera de ese modo. Se anota,
  como mucho una vez por sesión de uso manual, una nota NEUTRA ("usó
  posición manual") separada de las sospechas en el panel.
- **Mínimo de tiempo de minijuego, por familia.** El suelo único de 5 s pasa
  a ser un suelo por `game_id` (≈20-25 % de la duración mínima real de cada
  minijuego, ver `gameCatalog.ts`), nunca por debajo de 5 s. Checkpoint, QR
  y coleccionables siguen exentos, como antes.
- **Rebranding: "Motor antitrampas SAGA Engine".** Un único módulo
  (`backend/app/runtime/anti_cheat.py`) con toda la política y los
  umbrales documentados, y el panel de admin ahora separa sospechas de
  notas neutras (con su recuento por jugador) bajo esa cabecera.
- Doc: se deja explícito que un `blur` sin `hidden` más corto que
  `SALIDA_MINIMA_MS` (1,5 s) -como deslizar el Centro de Control en iOS- no
  penaliza, con el mismo umbral que ya usaba Android.

---

## 5.33.1

- **Antitrampas del servidor, revisado.** Velocidad imposible sólo se mira
  ENTRE NODOS -no en el trayecto de casa al primer nodo, que puede ser en
  coche- y sólo si se sostiene en 2 tramos consecutivos: un salto suelto de
  GPS ya no se flaguea. Se quita del todo "nodo completado lejos de su
  sitio": el GPS en el monte falla demasiado a menudo y acusaba a jugadores
  honestos. El tiempo mínimo de reto sólo se comprueba en minijuegos -no en
  checkpoints, QR ni coleccionables, que no tienen partida que jugar- y sube
  a 5 s.
- **Antitrampas del cliente, más señales.** `useAntiTrampas.ts` distingue
  salir de la app (`visibilitychange`/`pagehide`) de abrir el selector de
  apps sin soltar la pestaña (`blur` sin `hidden`), ignora los avisos de
  permiso que pide la propia app (cámara, movimiento, GPS), y reporta cada
  salida al servidor por la misma cola offline-first de siempre para que
  salga en el panel, en "Sospechas de trampa".

## 5.33.0

- **Antitrampas en el servidor.** Hasta ahora sólo existía en el móvil
  (salir de la app durante un minijuego). Ahora el servidor MARCA, sin
  bloquear nunca a nadie: velocidades imposibles entre posiciones (más de
  40 km/h descontando la precisión del GPS), completar un nodo lejos de
  él, completar un nodo en menos de 1,5 s y eventos sin cobertura con la
  hora en el futuro. Las sospechas se ven en el admin, en Actividad ›
  "Sospechas de trampa". Un jugador honrado con el GPS poco preciso no sale
  marcado (hay test para eso).
- El latido del jugador envía también la precisión del GPS, que es lo que
  permite no castigar a quien tiene mala señal.
- Revisados carga, cobertura, sincronización y clasificación: sin fallos
  nuevos reproducibles.



- **Sincronización sin cobertura que se caía entera.** Si un solo evento de
  la cola traía el tiempo del nodo corrupto (un texto en vez de un número),
  el servidor daba error 500 y NO se sincronizaba ninguno de los hasta 100
  eventos de la tanda, aunque los demás estuvieran bien. Lo mismo al
  avanzar nodo con conexión. Ahora ese tiempo se ignora y el resto sigue.



- **Traducción al gallego del jugador.** Unos 70 textos salían en el idioma
  equivocado: avisos con números dentro (el puente de idioma no podía
  traducirlos), algunos fijos en inglés ("Centered on node.") y otros fijos
  en gallego que veía también quien jugaba en castellano ("Saíches do
  camiño", "Sen cobertura…"). Ahora salen en el idioma de la misión.
- TODO.md: el acceso escalonado ya estaba hecho (lo decía PROGRESS.md).
- Los minijuegos sparkRadar y teamRelay llevan un README: son prototipos
  sin terminar y sin conectar al juego.



- Misión en gallego: el aviso "Activa GPS para obtener una posición…"
  salía en castellano; ya tiene su traducción.



- **Panel "Antes de salir" en un solo idioma.** Mezclaba gallego
  ("Movemento", "Seguir sen iso") y castellano ("Lo denegaste…"). Ahora
  cada texto sale en el idioma de la misión.
- **El aviso de permiso denegado dice qué tocar según el móvil**: en
  iPhone, Ajustes › Safari; en Android, el candado de la barra de
  direcciones › Permisos. Antes decía Safari a todo el mundo.



Admin: funciones del servidor que el panel no usaba.

- **Actividad** (menú "Seguimiento"): el registro de eventos del servidor
  (latidos, QR escaneados, acciones de admin), con filtro por estado y
  "marcar como leído".
- **Datos personales** (en Jugadores): ver cuántas fotos de campo y
  posiciones GPS hay guardadas y borrarlas. La misión, los nodos y el
  progreso no se tocan. Borra datos de personas reales sin vuelta atrás,
  así que hay que escribir BORRAR para confirmarlo.
- Editor de nodos: fuera 120 líneas muertas (pestañas que nunca se
  conectaron, un panel sin usar y una cabecera duplicada oculta).



- **Sin halos en los nodos completados ni en los pendientes.** Su halo de
  color en el suelo "quedaba fatal sobre el terreno". Ahora sólo llevan la
  sombra de contacto, y el único halo es el del nodo que toca: su radio
  real de entrada.



- **Primera carga del mapa mucho más rápida.** El paquete offline (unas
  3.000 teselas) se bajaba tesela a tesela, y cada una tardaba ~0,7 s en ir
  y volver por el proxy de Cloudflare aunque el servidor la sirviera de su disco
  en 60 ms: medido en un móvil nuevo, más de 20 minutos. Ahora se baja por
  lotes de 120 (nueva ruta /api/teselas/lote), tres a la vez; si el
  servidor no sabe dar lotes, se vuelve a la descarga de una en una.
- **Relieve de cerca sin cobertura.** El paquete apenas traía el relieve
  z12 (3 teselas), que es el que usa la forma del terreno: sin cobertura
  el monte de cerca salía plano. Ahora entra el de toda la zona de misión.
- **Relieve menos exagerado (×1,5, era ×2,2).** Con 2,2, cerca de un monte
  la cámara quedaba dentro del relieve y MapLibre le bajaba a la fuerza la
  inclinación y el zoom: saltos al ampliar y centrado descolocado.



- **Las fotos de cada nodo, en un montón al lado de su base.** No se veían
  hasta ampliar mucho (zoom 18) y entonces salían en fila, pequeñas y encima
  del camino. Ahora cada nodo con fotos lleva un montón con la primera y
  cuántas hay, que crece con el nodo y se ve desde lejos; al tocarlo se
  abren todas en grande. Las fotos sueltas por el campo, como antes.



- **Centrado exacto también al volver de "ver la ruta".** Medido con un
  móvil simulado en la ruta real: tras ver la ruta (centro en un alto) y
  volver a ti, el centro del mapa estaba en tus coordenadas pero tú salías
  100 px más abajo, porque MapLibre dejaba la cámara con la altura del
  terreno del sitio anterior. Al acabar cada movimiento se iguala la altura
  del centro con la del terreno.



- **"Centrar en mí" ya centra.** El precalentado de la pantalla de carga
  (pasa por varios zooms y vuelve) seguía moviendo la cámara si la carga se
  quitaba por tope antes de acabar, y al terminar devolvía la cámara a
  donde estaba al empezar: pisaba el centrado y el seguimiento del GPS, y
  al entrar el jugador podía quedar fuera de la pantalla. Ahora se para en
  cuanto tocas el mapa, pides encuadrar o el GPS te sigue, y no restaura
  nada.



Repaso del panel de administración, que estaba abandonado:

- **Menú por grupos**: Misión (Crear, Ajustes) · Contenido (Juegos,
  Objetos) · Personas y pruebas (Jugadores, Simular). "Crear" (el asistente
  de plantillas) sólo existía en el menú del móvil; ahora también en
  escritorio. "Familias" pasa a llamarse "Juegos".
- **Cambio de contraseña**: si el servidor pide cambiarla, el panel ya
  tiene pantalla para hacerlo (antes se quedaba en "Access denied" sin
  salida). Pantalla de acceso en castellano y centrada.
- **Seguridad**: fuera un último intento de carga que mandaba la
  contraseña en la dirección (?password=…) a una ruta que ni existía.
- **Barra de datos de la ruta** (distancia, tiempo, desnivel, PLAY): tapaba
  la fila de botones cuando éstos ocupaban dos líneas y se metía bajo el
  menú. Ahora se coloca debajo, midiendo la barra de verdad.
- Las cinco familias de juego en los recuentos del servidor (contaba tres)
  y sus nombres en castellano (Reto de movimiento, Caza de rumbo, Matriz de
  circuitos, Reto de sonido).



- **Textos que no se actualizaban, en toda la app.** El puente de idioma
  (traduce los textos de la página por detrás de React) guardaba el texto
  de la primera vez y, cuando React lo cambiaba, lo devolvía a aquel: un
  estado, un contador o la etiqueta de un botón que alterna se quedaban
  congelados con el primer valor. Ahora acepta el texto nuevo.
- **Un bucle que no paraba.** El mismo puente reescribía cada texto aunque
  fuera igual, eso volvía a dispararlo y recorría la página entera en cada
  fotograma, siempre. Ahora sólo escribe si cambia: menos trabajo para el
  móvil y más fluidez.



- **Fotos de los nodos, sólo de cerca.** De lejos quedaban apiladas y
  clavadas en el poste del nodo. Ahora no se ven hasta el zoom 18, donde
  salen repartidas bajo el nodo; tocar el nodo de lejos ya no las abre.
  Las fotos en campo abierto siguen viéndose (una por sitio).



- **El nodo en juego marca su radio de entrada real.** Su halo medía lo
  mismo en pantalla a cualquier zoom y de lejos quedaba enorme, más grande
  que el trazado. Ahora es el círculo donde el juego te deja entrar, a su
  tamaño de verdad sobre el mapa: velo suave y un anillo que late en el
  borde, del color del tipo.
- **Fotos juntas de lejos.** Repartidas a cualquier zoom quedaban fatal.
  Ahora se ve una por sitio hasta el zoom 18 y sólo de muy cerca se
  reparten bajo el nodo para poder tocarlas. Tocar la de lejos abre todas.



- **Los nodos ya no "se recargan" más grandes al ampliar.** MapLibre topaba
  el tamaño de cada símbolo en el del zoom siguiente a su tesela: ampliando
  deprisa, el nodo se quedaba quieto hasta que llegaba la tesela y pegaba
  el salto. Ahora el tamaño crece sin escalones (nodos, fotos y jugador),
  con la misma curva.
- **Fotos de los nodos, que se pueden tocar.** Estaban todas en el mismo
  punto, apiladas y debajo del nodo: al ampliar no se separaban. Ahora las
  de cada sitio se reparten en filas bajo la peana del nodo, por encima del
  halo, y al tocar una se abre el visor con todas empezando por esa.
- **La guía por caminos se guarda.** Al volver a abrir la app en el mismo
  sitio sale al instante, sin esperar a que se cargue la red y se calcule.
- **Centrar en mí** encuadra una sola vez: el punto nuevo del GPS ya no
  vuelve a mover el mapa con otro encuadre.



- **El mapa no se vuelve a cargar al desampliar.** Guarda en memoria ocho
  niveles de zoom en vez de cinco, pide 32 teselas a la vez en vez de 16
  (salen de la caché, no de la red) y las enseña sin fundido. La pantalla
  de carga pasa por cada nivel de zoom hacia fuera, no a saltos.
- **Botones de posición.** "Centrar en mí" centra al momento con la
  última posición. Antes pedía el GPS de nuevo cada vez: reiniciaba la
  escucha, avisaba "Solicitando permiso de ubicación…" aunque funcionara y
  no centraba hasta el punto siguiente. Si el punto es viejo, se pide otro
  en silencio. "Ver la ruta" ya no pide GPS: no lo necesita.
- Quieto más de 45 s ya no desapareces del mapa: se te pinta en tu última
  posición de esta sesión. Para abrir nodos sigue haciendo falta un punto
  reciente.



- **Zoom y arrastre más fluidos.** Las animaciones del mapa (pulso del
  trazado, moneda que flota, halo, guía) se pausan mientras el mapa se
  mueve. Cada una cambia el estilo, y con relieve MapLibre repinta
  entonces todas las texturas del terreno: diez veces por segundo en pleno
  pellizco eran tirones.
- **Nodos y fotos que aparecían y desaparecían.** Con cada cambio de
  estilo -diez por segundo, por las animaciones- se volvían a cargar todos
  los datos del mapa: trazado, nodos, fotos y guía se recortaban y
  recolocaban sin parar. Ahora sólo se cargan cuando cambian de verdad.
- La guía late en opacidad con un trazo fijo. Su "trazo que crece"
  cambiaba `line-dasharray` cada 160 ms, y esa propiedad obliga a
  recargar la fuente entera cada vez.



- **Sin saltos al ampliar y desampliar.** La forma del relieve se queda
  en una sola resolución desde el zoom 12: el dato es de ~30 m y los
  niveles 13 y 14 eran ese mismo dato remuestreado, distinto en cada uno;
  con la exageración, al cruzar de zoom el suelo y los nodos saltaban.
  De cerca, además, el relieve sale más suave. El sombreado sigue a z14.
- **Nodos asentados.** El halo y la sombra de cada nodo van tumbados
  sobre el mapa, con su perspectiva real en cualquier punto de la
  pantalla, y los nodos van a 2 m del suelo en vez de 3.
- **Check integrado.** Es una chapa verde en 3D pegada al canto de la
  moneda: gira, flota y se ilumina con ella. Antes era una pegatina plana.



- **La pantalla de carga deja el mapa preparado.** Antes de quitarse
  hornea todos los nodos (salían tarde, al llegar a la zona, y el mapa se
  trababa mientras) y pasa por dos zooms más lejanos y por la ruta entera,
  así que al desampliar ya no se queda en blanco 2-3 segundos.
- Nodos y fotos sin fundido al cambiar de zoom: ya no desaparecen y
  aparecen al desampliar. Las teselas pedidas no se cancelan a mitad del
  pellizco.
- Nodos más grandes a zoom medio (de 15 a 17), sin cambiar el de cerca.
- Halo del suelo más ancho, y el trazado cosido a sus nodos: la línea del
  camino llega hasta el nodo aunque el track se grabara a unos metros.



- Los nodos, un 30 % más grandes, con la peana y el aro de la base más
  anchos.
- Los completados, en gris del todo (poste, cubo, moneda y brillo del
  suelo) y con el check verde más grande. A medio apagar quedaban raros.



- **Los nodos son poképaradas** (boceto A, elegido por el organizador). Base blanca
  con aro, poste, cubo con el icono del tipo y una moneda con el número
  grande que flota subiendo y bajando. Como en Pokémon GO, el color es el
  tipo: verde checkpoint (bandera), azul QR, dorado coleccionable (cofre),
  magenta jugable (mando). El que toca es más grande y brilla; el hecho
  sale apagado con un check verde, como una poképarada visitada. La vista
  2D usa los mismos colores.



- **Los nodos crecen al acercarse.** Con una escala casi fija en píxeles,
  al ampliar parecían cada vez más pequeños frente a las casas y los
  caminos, que sí crecen. Ahora su tamaño sube un 50 % por nivel de zoom.



- El código QR ocupa el cartel entero: la geometría biselada repartía la
  textura por coordenadas del mundo y el código salía diminuto en el
  centro. Ahora va en un plano pegado a la cara.



- **Nodos rediseñados del todo, con objetos reconocibles.** Bandera a
  cuadros ondeando en un poste alto el checkpoint; cartel blanco con un
  código QR de verdad (localizadores, líneas de tiempo, datos) el QR;
  cofre del tesoro abierto, de madera y oro, con luz dentro y destello,
  el coleccionable; mando de juego con cruceta, botones y palancas el
  jugable. Cantos redondeados y biselados. El estado va en el poste, en el
  brillo del suelo y en el cartel del número, que va encima.



- **Cada tipo de nodo tiene su objeto.** Bandera en mástil alto el
  checkpoint; panel cuadrado con un código QR en la cara el QR; gema
  facetada flotando, con destello, el coleccionable; dado con sus puntos
  el minijuego. El color sigue siendo el estado, y el cartel del número
  va encima del objeto. La silueta se distingue de lejos.
- **El servidor clasificaba mal los nodos.** El motor normaliza los tipos
  al cargar (checkpoint pasa a signal_hunt con game_id simple_checkpoint;
  qr_collectible a circuit_matrix con game_id qr_collectible), y la
  clasificación miraba sólo el tipo: en la ruta real los diez salían como
  minijuego o coleccionable. Ahora mira el juego de verdad: un checkpoint,
  dos QR, tres coleccionables (los QR que dejan objeto en el mapa) y cuatro
  jugables.



- **La guía desde lejos ya no tarda un minuto.** Quien ya tenía el mapa
  guardado se saltaba la pantalla de carga, y la red de caminos se bajaba
  entonces por detrás mientras jugaba, dos veces a la vez (la pasada de
  fondo del paquete y el worker de la guía). Ahora el paquete se vuelve a
  comprobar una vez (rápido) y baja la red en la pantalla de carga; la
  pasada de fondo no la toca, y no se baja si ya está guardada.
- **Una forma por tipo de nodo.** Salían todos iguales porque sólo los
  distinguía la chapa pequeña. Bola lisa el checkpoint, dado de veinte
  caras el minijuego, gema el coleccionable, cubo el QR. Sólidos, sin
  partes finas.
- **Los nodos, un 40 % más grandes.** Eran demasiado pequeños para leer
  el número.
- **Fuera el círculo del radio de entrada.** El nodo en juego se marca
  con su propio brillo en el suelo.



- **La guía va por carretera cuando estás lejos.** El servidor guarda
  ahora la clase de cada vía (autovía, primaria, secundaria, terciaria,
  calle, servicio, pista, senda) y el móvil pondera: a menos de 3 km del
  trazado valen las pistas; a partir de 8 km una pista cuesta tres veces y
  media su longitud y una senda cinco, así que desde lejos la línea sigue
  la carretera y no "un camino raro por el monte". Hay que reconstruir la
  red de caminos en el panel para que lleve la clase.
- **El trazado y las fotos dejan de aparecer "mucho después".** La red de
  caminos (21 MB) se analizaba en el hilo principal nada más entrar y
  dejaba el mapa congelado unos segundos, además de competir con las
  teselas y las fotos por la conexión. Ahora se descarga en la pantalla
  de carga, como fase propia, y se analiza y se calcula en un worker.
- **Las fotos aparecen y no desaparecen.** Dos causas: el mapa pedía la
  foto ENTERA para una chincheta de 40 px (decenas de megas), y con
  relieve MapLibre esconde un símbolo cuyo anclaje queda por debajo de la
  malla basta del terreno. Ahora hay miniaturas de 360 px hechas en el
  servidor, y las fotos, los nodos y tú vais tres metros por encima del
  suelo.
- **Los nodos 3D son objetos renderizados una vez, no dibujados en vivo.**
  Dentro del lienzo del mapa salían serrados y parpadeaban al girar. Ahora
  la bola se renderiza con three.js una vez, con luz, sombra y brillo, a
  tres veces la resolución y con sobremuestreo, en un lienzo propio con
  antialiasing, y el mapa la coloca como símbolo en el mismo fotograma
  que el terreno. Una bola sobre un mástil se ve igual desde cualquier
  lado, así que no cambia nada al girar.



- **Fuera la peana negra de los nodos.** En cuesta salía medio enterrada
  o flotando por un lado. En el suelo queda sólo el brillo difuminado; la
  forma del tipo sigue en la chapa del cartel.
- **El mástil ya no se transparenta.** Con 10 cm de radio era un píxel a
  la distancia de juego y el suavizado lo dejaba translúcido. Ahora tiene
  22 cm y se ve sólido.
- El suavizado usa todas las muestras que dé el móvil (4 u 8).



- **Fuera el aro dentado alrededor de la bola.** Eran el halo transparente
  y el anillo del nodo en juego: dos superficies finas que en el móvil
  salían como un aro con píxeles y que ningún suavizado arregla del todo.
  La bola queda sola, lisa; el nodo en juego se distingue por el pulso en
  el suelo y por respirar más.



- **Vuelven los nodos con volumen, y sin dientes de sierra.** La escena
  3D se pinta ahora en un objetivo propio con cuatro muestras por píxel y
  se vuelca al lienzo del mapa como una textura ya suavizada: el
  antialiasing es nuestro y el mapa no se entera, así que las fotos no se
  ven afectadas. En 3D, los modelos; en 2D, las bolas horneadas como
  símbolos.



- **Los nodos salen del lienzo 3D.** Dibujarlos con three.js dentro del
  lienzo de MapLibre daba dientes de sierra en el móvil (sin antialiasing
  de contexto, y activarlo rompía las fotos) y temblores al mover. Ahora
  son símbolos del propio mapa con la bola horneada en la imagen, a tres
  veces la resolución de pantalla: luz, sombra, brillo, número, chapa del
  tipo y peana con la forma del tipo. MapLibre los pinta en el mismo
  fotograma que el terreno y a su altura exacta; nítidos a cualquier
  zoom, sin nada que parpadee, en 2D y en 3D. El nodo en juego lleva un
  resplandor que late.



- **Las fotos del mapa dejan de aparecer y desaparecer.** Era el
  antialiasing de contexto de la 5.25.24: con relieve, MapLibre decide qué
  símbolos tapa el terreno leyendo profundidad, y con el lienzo
  multimuestreado eso se rompía. Fuera; en el móvil no se notaba de todos
  modos.
- **Tope de zoom en 19,5.** La foto aérea no tiene más detalle que z19 y
  por encima el mapa estira píxeles: eso era la pixelación al ampliar
  mucho, y no la arregla ningún antialiasing.
- La bola lleva más caras, y la animación va a treinta fotogramas por
  segundo: repintar sin parar hacía parpadear a las fotos.



- **El aro del suelo es un brillo difuminado, no una línea.** Era un
  anillo de geometría que a la distancia de juego medía dos píxeles: se
  veía serrado con o sin antialiasing y temblaba al mover el mapa. Un
  degradado con transparencia no tiene canto que serrar, y en cuesta se
  lee como luz sobre el suelo. El pulso del nodo en juego, igual.
- **Se acaban los saltos al mover el mapa.** La cota del terreno bajo cada
  nodo se consultaba en cada fotograma mientras el mapa se movía, y al
  cambiar de tesela devolvía un valor distinto cada vez: el nodo subía y
  bajaba a tirones. Ahora se toma con el mapa quieto, cada medio segundo.



- **Los nodos 3D se dibujan con antialiasing.** MapLibre crea el contexto
  WebGL sin él, y las bolas, los aros y la peana salían con dientes de
  sierra. Se activa el MSAA del contexto, la opción que MapLibre documenta
  para las capas personalizadas.
- **La animación va al ritmo de la pantalla**, no a veinte fotogramas por
  segundo: la bola flotaba a tirones.
- El cartel del número se pinta a 512 px para verse nítido de cerca.



- **Los nodos son bolas.** Una esfera del color del estado flotando sobre
  un mástil fino, con el número en un cartel redondo delante y la chapa del
  tipo en su esquina; la peana del suelo lleva la forma del tipo y un aro
  de color. Una esfera se ve igual desde cualquier lado: ni se deforma al
  girar ni al acercarse. Más grandes que el monolito, y crecen un poco al
  acercarse en vez de parecer cada vez más pequeñas frente a las casas.
- **El radio de entrada deja de ser una mancha oscura** sobre el terreno:
  relleno al 10 % y borde más fino.
- **El paquete offline guarda lo que el mapa pide de verdad.** Con
  teselas de 256 px el mapa pide un nivel más que el zoom que enseña: al
  desampliar hasta ver todos los nodos pedía z15 en toda la zona y sólo
  estaba el corredor; junto a un nodo pedía z19 y no había nada. Se añaden
  la zona de misión a z15-z16 y el detalle de nodo a z19; el paquete se
  vuelve a comprobar solo.
- **La barra de la pantalla de carga se recoloca con animación** cuando se
  recoge la tarjeta de permisos, en vez de saltar de arriba al medio.



- **Barra de carga: porcentaje sólo cuando descarga de verdad.** La escala
  única repartida entre fases acababa mintiendo ("avanzó 3, 5 % y de golpe
  pasó a 100"). Ahora sólo la descarga de teselas lleva número, y nunca
  retrocede; conectar, calcular y comprobar van con la barra en movimiento
  y sin cifra.
- **Los nodos 3D dejan de cambiar de tamaño al girar.** El tamaño se medía
  por nodo y por fotograma con la perspectiva, así que al girar el mapa
  cada nodo cambiaba de tamaño a su aire: parpadeo. Ahora el tamaño depende
  sólo del zoom, igual para todos, y el cercano se ve mayor que el lejano
  como todo lo demás del mapa.
- La cota del terreno bajo el nodo se toma al instante, sin arrastre: el
  suavizado hacía que el modelo subiera y bajara despacio al hacer zoom.



- **El tamaño del nodo ya no se queda clavado al acercarse.** El factor
  partía del fotograma anterior: un modelo que de lejos medía 600 m tenía
  la punta detrás de la cámara al acercarse, la medida fallaba y se
  quedaba en 600 m con la cámara encima (medido: 618 m a zoom 19,4). Era
  el "se corta" de cerca. Ahora se parte siempre de una sonda de un metro.



- **Los nodos 3D dejan de "buguearse" de cerca y al mover la cámara.** La
  malla del terreno es basta vista de cerca y su superficie queda metros
  por encima o por debajo del suelo real: al respetar su profundidad se
  comía trozos del modelo, y como eso depende del ángulo, los trozos iban
  y venían al mover la cámara. El cuerpo se pinta entero, siempre. La cota
  del terreno se suaviza en unos fotogramas para que el modelo no brinque
  al cambiar de nivel de tesela.
- Las cuatro franjas de luz sueltas, que de cerca flotaban separadas del
  cuerpo, son ahora dos bandas con la misma forma del cuerpo que lo
  abrazan.
- **En 3D no hay chinchetas planas a ningún zoom.** Los modelos menguan de
  lejos y con eso basta.
- **La guía hasta el nodo está desde el principio.** La red de caminos se
  pide al arrancar, no después de pintar el mapa: el juego empezaba sin
  esa línea y aparecía segundos después.
- La barra de carga avanza despacio mientras espera al servidor, en vez
  de quedarse clavada en el 3 % y saltar luego.



- **Vuelven los nodos 3D.** El relevo a la chincheta plana estaba puesto en
  zoom 16,5 y el mapa del jugador vive en 16: no se veía un solo modelo,
  sólo chinchetas dentro de una vista 3D. El relevo baja a 14,5 y el tope
  de 120 m desaparece, que era lo que dejaba el nodo en treinta píxeles.
- **El tamaño se mide en la pantalla, no en el suelo.** Con el mapa
  inclinado, un metro de suelo ocupa muchos más píxeles al pie de la
  pantalla que arriba: por eso un nodo cercano llegaba a taparla entera al
  girar. Ahora se proyectan el pie y la punta del modelo con la matriz del
  mapa y se ajusta el alto real en píxeles.
- **Los permisos vuelven a pedirse antes de salir.** Lo concedido se
  recordaba para siempre, así que la tarjeta no salía nunca y se entraba al
  juego sin que nadie pidiera nada; si el sistema había retirado la cámara,
  se descubría en el monte. Ahora la memoria dura lo que dura la sesión, y
  si el navegador dice que la cámara no está concedida se olvida.
- **La barra de carga, una sola y sin parpadeos.** Cada fase mandaba su
  propia cuenta y entre medias había tramos sin total, que la ponían en
  modo indeterminado. Ahora cada fase ocupa su trozo, el valor no retrocede
  y lo que queda se recorre andando, no de un brinco.
- **La guía deja de pintar una recta mientras carga la red de caminos.**
  Fuera del trazado dibujaba el tramo recto y lo recolocaba al terminar la
  descarga. Mientras no hay red, ese tramo no se pinta.



- Las franjas de color se ven en los cuatro tipos: iban por dentro del
  cuerpo hexagonal del coleccionable, que salía blanco liso y sin estado.
- El coleccionable remata en punta, como la gema de su icono. De lejos la
  silueta distingue más que la forma de la base.



- **Los nodos se meten en el terreno.** El monolito se pintaba siempre por
  delante de todo, también de un monte que estuviera en medio: parecía
  pegado al cristal. Ahora se pinta en dos pasadas: el cuerpo respeta la
  profundidad del relieve y el cartel del número va siempre encima, así
  que un nodo detrás de una loma se sigue sabiendo dónde está.
- **El icono del tipo va dentro del cartel**, como una chapa en la
  esquina del número. Suelto medía 1,2 m pegado al cuerpo y a la
  distancia a la que se juega no se leía.
- La cota del terreno bajo cada nodo se vuelve a medir en cada fotograma
  mientras el mapa se mueve. Con medio segundo de retraso, al girar o al
  ampliar el modelo se quedaba flotando o hundido.



- **Los nodos dejan de crecer al desampliar.** El tamaño en pantalla era
  constante sin tope: a zoom 12 el factor pasaba de 800 y el monolito era
  un pilar de kilómetros atravesando los montes. Ahora el modelo no pasa
  de 120 m en el mundo y por debajo de zoom 16,5 no se pinta: de lejos
  manda la chincheta plana del mapa, de cerca el modelo.
- **Cada clase de nodo tiene su forma.** Los diez nodos de la ruta salían
  iguales porque el servidor los mandaba todos como "minijuego": cinco de
  ellos llevan algo que recoger y eso no llegaba al mapa. Se añade la
  clase `coleccionable` —base hexagonal e icono de gema— junto a las de
  siempre: redonda el checkpoint, cuadrada el QR, triangular el
  minijuego. El coleccionable va antes que el QR: lo que importa es que
  ahí hay algo que recoger, aunque se recoja escaneando.



- Nodos 3D: el cuerpo sale blanco de verdad. Las caras laterales reciben
  mitad cielo y mitad suelo de la luz hemisférica; con el suelo verde
  oscuro quedaban grises. Suelo claro y más luz ambiental.



- **Nodos 3D: se ven el número, el icono y los anillos.** En Mercator la
  y crece hacia el sur; la matriz del modelo tiene determinante negativo
  y three.js pasaba a `frontFace(CW)`, pero la proyección de MapLibre no
  espeja: WebGL descartaba las caras delanteras. Los planos de una sola
  cara (número, icono, anillos del suelo) no se pintaban nunca y de los
  sólidos se veía el interior. Se invierte el índice de caras de cada
  geometría al construir el nodo, sin tocar normales. Además se apaga el
  recorte por frustum de three.js, que con esa matriz descartaba 71 de
  las 102 mallas aunque estuvieran en pantalla.



- Diagnóstico de la capa 3D: `__sagaCapa3D()` en el banco da acceso a la
  escena viva.



- Diagnóstico de la capa 3D: el asa expone la escena viva (solo en el
  banco) para tocar materiales sin redesplegar. Se investiga por qué el
  cartel del número y el anillo del suelo, los únicos con transparencia,
  no aparecen.



- **Nodos 3D: luz y proporciones.** Las luces apuntaban al +y de three.js,
  pero en Mercator el cielo está en +z: el cuerpo blanco salía gris oscuro.
  Ahora la hemisférica y el sol vienen de arriba de verdad. El cuerpo es
  más ancho (0,85 m de radio), el zócalo y el anillo crecen a juego y el
  cartel del número pasa de 1,9 a 3,2 m, para leerse desde cualquier
  distancia (118 px el nodo actual, 92 los demás, 76 los pendientes).



- **Los nodos 3D se ven: tenían tamaño real, no de pantalla.** El
  diagnóstico de 5.25.9 lo dejó claro: se pintaban en el lienzo, en el
  sitio correcto, pero un monolito de 4,6 m mide 2 píxeles a zoom 17
  (0,49 px por metro medidos). Ahora cada nodo se escala cada fotograma
  para medir un tamaño fijo en pantalla (92 px el actual, 70 los demás,
  58 los pendientes), como un pin, y nunca por debajo de su tamaño real.



- Diagnóstico de la capa 3D: framebuffer enlazado al entrar y color del
  píxel del nodo antes y después de pintar, para saber si no se dibuja o
  si se dibuja y algo lo pisa.



- **Los nodos 3D se pintan encima del terreno.** Con la proyección medida
  y correcta seguían sin verse: MapLibre deja puestos su viewport, su
  recorte y el búfer de profundidad del terreno al llamar a la capa. Ahora
  la capa fija el viewport entero, quita el recorte y limpia la
  profundidad antes de pintar. Un señalizador debe verse siempre, también
  detrás de una loma.



- **La altura de los nodos 3D vuelve a ser absoluta.** Medido proyectando a
  mano con la matriz que pasa MapLibre: con la elevación absoluta el nodo
  cae exactamente donde el mapa lo pinta; relativa al objetivo de la
  cámara (5.25.4) se iba fuera de plano. Aquel cambio fue un error; los
  fallos reales eran los dos anteriores (matriz de MapLibre 6 y matriz de
  mundo de three.js), ya corregidos.



- Diagnóstico de la capa 3D: el asa expone también lo último que MapLibre
  pasa a `render()` (matrices y coordenadas de tesela), para averiguar en
  qué sistema de coordenadas espera los modelos.



- Diagnóstico de la capa 3D: el asa de depuración enseña dónde cae el primer
  nodo en el espacio de recorte y en pantalla, para comprobar la
  convención de la matriz sin ver la pantalla.



- **Los nodos 3D estaban en el cielo.** Con relieve, MapLibre expresa las
  alturas de las capas 3D relativas a la altura del terreno bajo el
  objetivo de la cámara, no absolutas. Con la absoluta, un nodo a 892 m se
  dibujaba 892 m por encima del suelo, fuera de plano. Medido en el banco
  (elevación del nodo 892, del objetivo 892, nada en pantalla). Ahora la
  altura es la diferencia.



- **El mapa nunca estaba "idle", y de idle colgaba casi todo.** El pulso del
  trazado (5.18.0) cambia una propiedad del estilo diez veces por segundo,
  así que el mapa no está ocioso nunca: el aviso de "mapa pintado" al velo
  de carga, la carga de la red de caminos y la animación de los nodos 3D
  no se ejecutaban jamás. De ahí la guía recta, el velo esperando su tope
  y los modelos invisibles (se quedaban a cota 0, bajo el monte, porque su
  altura sólo se refresca al animar). Ahora "pintado" es "capas y teselas
  cargadas", preguntado cada cuarto de segundo con tope de ocho.
- Con relieve, un nodo 3D no se pinta hasta conocer la altura del terreno
  bajo él: a cota 0 quedaba enterrado.



- **Los nodos 3D seguían sin verse: estaban en el origen del mundo.** Con
  `matrixAutoUpdate` apagado, three.js no recalcula la matriz de mundo
  aunque cambie `matrix`; había que marcarla. Los monolitos se quedaban en
  lat 85° N, lon -180°, sin un solo error.
- El banco de mapa enseña las estadísticas de la capa 3D (piezas,
  fotogramas pintados, último error) para poder diagnosticarla desde una
  captura.



- **Los nodos 3D no se dibujaban.** MapLibre 6 pasa a la capa un objeto con
  la matriz dentro (`defaultProjectionData.mainMatrix`); se leía "a la
  antigua" y la proyección salía inválida, sin un solo error. Ahora se lee
  de donde está, y el asa de depuración enseña cuántos fotogramas pintó la
  capa y su último error.
- **La guía fuera del trazado volvía a salir recta.** La capa 3D pedía
  repintados sin parar desde el primer fotograma, así que el mapa nunca
  llegaba a "idle", y de idle dependían el aviso de "mapa pintado" y la
  carga de la red de caminos. La animación arranca ahora DESPUÉS del
  primer idle.



- **Nodos 3D de verdad dentro del mapa.** Una capa personalizada de MapLibre
  dibuja con three.js sobre el mismo lienzo, con la matriz de proyección
  del mapa: los modelos viven en metros sobre el relieve y se inclinan, se
  tapan y se escalan con él. Diseño acordado: monolito blanco sobrio; la
  base y la tapa con la forma del tipo (redonda checkpoint, cuadrada QR,
  triangular minijuego); el color es el estado (verde hecho, azul en juego,
  rojo pendiente) en una franja de luz, la tapa y un disco en el suelo; el
  número grande siempre de frente e icono pequeño del tipo. Animación
  mínima: la luz respira; el nodo en juego, un anillo fino girando y un
  pulso en el suelo. En cuesta, el zócalo se hunde 30 cm y muerde la
  ladera en vez de flotar. A ~20 fotogramas por segundo y sólo con la
  pestaña visible, por la batería. En 2D siguen las chinchetas planas.
- El servidor manda siempre `kind` (checkpoint / qr / minijuego) en cada
  nodo: sólo dice qué clase de sitio es, nada del contenido.



- **La barra de carga ya no se queda en 0 % ni en 100 %.** El grafo de
  caminos (21 MB) había entrado en el paquete como "una tesela más": la
  barra cuenta teselas, las 4 000 ya estaban (0 → 100 de golpe) y luego se
  quedaba en 100 % minutos esperando ese único fichero, compitiendo con la
  carga del mapa. Sale del paquete: el mapa lo pide después de pintar y el
  service worker lo guarda al pasar, para el modo sin cobertura.



- La imagen instala `libexpat1`: `pyosmium` la carga en tiempo de ejecución
  y la imagen slim no la trae, así que `import osmium` moría y la red de
  caminos caía a Overpass (bloqueado). Medido en el contenedor.



- **La red de caminos sale del extracto de OpenStreetMap de Galicia, no de
  Overpass.** Overpass es un servicio público y compartido: con zonas
  grandes devolvía 504 y, tras varias peticiones pesadas, bloqueó la IP del
  servidor (406 hasta a su página de estado). Ahora el servidor baja UNA
  vez el extracto de Geofabrik (~250 MB, se queda en `data/osm/` y se
  renueva a los 60 días), lo lee en local con `pyosmium`, recorta los
  caminos del rectángulo de la ruta y construye el grafo. Sin límites, sin
  bloqueos, reproducible. Overpass queda sólo de reserva si el extracto
  no se puede bajar. El panel enseña la fase (descargando, leyendo nodos,
  leyendo caminos, construyendo) y el porcentaje.



- La baldosa de red de caminos que falla **se parte en cuatro** y se vuelve
  a pedir (hasta 3 km de lado). El 504 de Overpass casi siempre es
  "demasiado para una petición" -una ciudad entera dentro de una baldosa de
  25 km-, no "no funciona"; reintentar la misma baldosa en tres espejos
  sólo la atascaba. Pausas más cortas.



- La red de caminos se construye **en segundo plano** en el servidor, y el
  panel enseña el progreso ("7 de 25 baldosas"). Con 40 km son cinco o seis
  minutos y una petición HTTP tan larga caducaba por el camino.
- Baldosas de 25 km con pausa entre ellas y espera antes de reintentar:
  Overpass concede pocas ranuras por IP y las peticiones encadenadas sin
  pausa acababan en 504 en todos los espejos.



- La red de caminos se descarga **por baldosas de 15 km** y con espejos de
  reserva. El servidor público de Overpass devolvía 504 con zonas de 30-40
  km de una vez; en trozos pequeños cada petición es liviana, se unen y se
  quitan los elementos repetidos. Con test de cobertura de las baldosas.

## 5.23.1

- La red de caminos admite un margen de hasta 45 km (por defecto 40): tiene
  que cubrir desde donde la gente LLEGA a la ruta, no sólo la ruta. Con
  12 km, quien probaba a decenas de km veía la guía recta y creía que
  no funcionaba.
- El banco de mapa tiene un botón "ponerme lejos" (2,5 km del nodo) para
  ver la guía redirigir por caminos.



- **Red de caminos: fuera del trazado, la guía redirige por carreteras.**
  El mapa del panel dibuja las carreteras pero no las tiene como datos.
  Ahora el panel (Ajustes → "Red de caminos") descarga de OpenStreetMap las
  carreteras y caminos alrededor de la ruta (margen configurable, 12 km por
  defecto), los reduce a un grafo de cruces y tramos con su forma
  simplificada, y lo guarda. El grafo viaja en el paquete offline de cada
  móvil (`/api/road-graph`, misma caché que las teselas) y el móvil calcula
  el camino más corto con A*, sin cobertura. La guía, cuando estás a más de
  120 m del trazado, va por caminos reales hasta el punto más cercano de la
  ruta y desde ahí sigue el trazado. Sin red preparada, recta como antes.
  Se recalcula sólo cuando te mueves más de quince metros, por la batería.



- **La barra de carga cuenta lo que hace.** Con el paquete ya completo
  pasaba unos segundos "calculando" y saltaba de 0 a 100: parecía que no
  cargaba nada. Lo que hace es comprobar que las ~4.300 teselas están en
  el móvil, y ahora esa comprobación se ve avanzar con la cuenta real
  ("3.120 de 4.312 teselas en el móvil"). Lo que falte se baja después,
  con su propia barra, como siempre.
- **"Centrar en mí" antes de tener posición ya centra.** Se pulsaba, el
  navegador pedía el permiso, el jugador aceptaba… y la posición llegaba
  después de que el encuadre se hubiera dado por hecho: el mapa no se
  centraba nunca. Ahora el encuadre queda pendiente hasta que hay posición.
- El aviso de "fuera del trazado" se centra por márgenes, no por
  `transform`: en el móvil salía descentrado.



- **La guía de ti al nodo va por el camino.** Recta era mentira: cruzaba el
  monte por donde no se puede andar. Ahora es un tramito hasta el punto del
  trazado más cercano y, desde ahí, el trazado que queda hasta el nodo.
- **Aviso de "fuera del trazado"** a más de 500 m del camino, con los metros
  (o kilómetros) que faltan; se apaga por debajo de 400 m para no parpadear
  en el borde a cada aviso del GPS.
- **Seguirme sin tirones.** Cada aviso del GPS lanzaba una animación corta
  que cortaba la anterior: sacudidas. Ahora no se sigue con el mapa en la
  mano ni por menos de tres metros, y la animación es más larga que el
  intervalo entre avisos, así que una enlaza con la siguiente.
- **La tarjeta de permisos deja de salir con todo concedido.** En iPhone no
  se puede consultar si la cámara está concedida sin pedirla, y el
  movimiento exige un toque por sesión: la tarjeta salía SIEMPRE. Lo
  concedido una vez se recuerda en el móvil; la petición de movimiento que
  iOS exige desde un toque se cuela en el primer toque del jugador, ya
  concedida, sin preguntar nada.
- El botón de "ver la ruta" mantiene siempre el icono de brújula: cambiar
  de icono al activarse hacía creer que había un botón más. El estado lo
  dice el color.



- **La pantalla de carga vuelve a bajar lo que falta, y esta vez para
  siempre.** El resumen guardado en el móvil lleva ahora la FIRMA del plan
  (tope, niveles, relieve, radios): cuando cambia lo que lleva el paquete,
  el resumen viejo deja de valer solo. Tres versiones seguidas dejaron la
  barra al 100 % de golpe y el mapa cargando de la red al moverse porque
  el resumen seguía diciendo "completo"; ya no puede pasar.
- **Un solo botón para encuadrar y enderezar.** Fuera el botón flotante de
  norte: el botón de la barra de "ver la ruta / volver a mí" -que en el
  motor nuevo no hacía nada porque los encuadres estaban pendientes- ahora
  encuadra de verdad, siempre con el norte arriba, y su aguja gira con el
  mapa para avisar de que está girado.
- **Los tres encuadres y "seguirme" en el mapa 3D.** Ver la ruta entera,
  ver el nodo, volver a mí; y la cámara sigue al jugador, suave, hasta que
  toca el mapa con la mano.
- **Vuelve la animación entre el jugador y el nodo**: una línea a trazos de
  ti al nodo que toca, con los trazos avanzando hacia él. Recta a
  propósito: no dice por dónde ir -eso lo dice el trazado-, dice hacia
  dónde.
- El botón 2D/3D: el color va con la etiqueta. "3D" claro, "2D" oscuro.



- **La cuenta atrás de salida habría fallado dos horas, y ya no.** El
  contenedor corre en UTC y el móvil en hora local; la fecha del panel se
  guardaba sin zona, así que el servidor la leía como UTC (una salida a las
  09:00 era 11:00 en Galicia) mientras la cortina del móvil se levantaba a
  las 09:00: dos horas con la cortina fuera y `/api/advance` diciendo que
  no. Tres capas de arreglo: el panel guarda la fecha con la zona del
  organizador, el servidor asume Europe/Madrid si aun así llega sin ella,
  y el contenedor vive en Europe/Madrid. Con test.
- **El paquete offline ya no recorta el corredor.** El tope de 1500
  teselas se aplica por orden de llegada, y con los niveles de continente,
  país y región delante dejaba fuera justo lo último: el corredor por donde
  se camina y el detalle de los nodos. La barra llegaba al 100 % de golpe y
  cerca del nodo el mapa cargaba de la red. Tope a 8000.
- Relieve de z11 a z14 (comarca y zona de misión), ~1000 teselas, ~90 MB:
  la elevación pesa 90 KB por tesela y es lo que decide el tamaño del
  paquete. La fuente de elevación del mapa se queda en z14 -z15 sólo
  aportaba detalle que a pie no se aprecia y duplicaba el relieve del
  paquete-. Y un nivel de entorno a z12 (±58 km, sólo imagen) para lo que
  se ve al desampliar desde lejos hacia la ruta.
- El botón 2D/3D: verde en 3D, apagado en 2D.



- **Relieve offline también para región y comarca** (z8-z11), no sólo
  para la zona de misión y el corredor. Son unos 50 MB más de paquete, y
  se decide a propósito: el enlace se da días antes de la salida, cada
  jugador entra en casa con wifi a bajar todo, y la cortina de cuenta
  atrás (`mission_launch_at`) bloquea jugar hasta la hora. A cambio, el
  monte es el mismo con o sin cobertura desde la vista de toda Galicia
  hasta el camino. Continente y país (z3-z7) siguen sin relieve: a ese
  zoom no se lee y la fuente no lo sirve por debajo de z8.



- **El paquete offline baja el mapa por niveles de calidad según la
  distancia.** Continente en calidad general (z3-z5, ±1850..3700 km), país
  algo mejor (z6-z7, ±700..925 km), región mejor (z8-z9, ±290..460 km),
  comarca mejor (z10-z11, ±115..175 km), y la máxima sólo donde se camina
  (zona de misión y corredor, como hasta ahora). Unos 780 teselas de
  contexto, 23 MB: al desampliar sin cobertura nunca aparece un hueco. Los
  niveles bajos existían, pero con presupuestos que a z3-z4 no llegaban y a
  z10-z11 se quedaban cortos.
- El relieve del paquete se limita a la zona de misión y al corredor. Una
  tesela de elevación pesa el triple que una de imagen; darle relieve a
  media Galicia eran 30 MB para un desnivel que a ese zoom apenas se lee.
  Donde se camina, el monte es el mismo con o sin cobertura.



- **El mapa se pinta debajo de la pantalla de carga.** El velo ya no se
  retira hasta que el mapa 3D avisa de que ha pintado su primera vista
  -estilo montado, teselas e imágenes cargadas, relieve construido-, con un
  tope de siete segundos por si el aviso no llega (sin paquete y sin
  cobertura, o con la app en segundo plano). Antes el velo se iba en cuanto
  había permisos y todo ese trabajo caía encima del jugador: "tuvo que
  renderizar todo mientras me movía".
- Las gemelas de relieve del paquete offline se calculan DESPUÉS del
  corredor: el bucle recorre lo que ya está en la lista, y puesto antes no
  veía las teselas de z15, las que el terreno pide al caminar.



- **Sin cobertura, el relieve.** El service worker servía desde la caché
  las teselas de imagen pero no las de elevación (`/dem-tiles/`): sin red
  el monte salía plano -"era otro mapa, no tenía el mismo desnivel"-. Ahora
  la elevación va por la misma caché que la imagen.
- **La pantalla de carga vuelve a bajar lo que falta.** Se saltaba la
  descarga porque el resumen guardado decía "completo" -de un paquete de
  antes de que entraran el relieve a z14-15 y el corredor por el trazado
  real-: la barra pasaba al 100 % al instante y lo nuevo no se bajaba
  nunca. Cambia la clave del resumen; lo que ya está en el móvil no se
  vuelve a pedir, sólo lo que falta.
- El botón 2D/3D tiene el mismo aspecto en los dos estados; cambia la
  etiqueta, que dice a qué modo vas. Cambiar de color al pasar a 2D se leía
  como avería.
- Botón de norte: aparece sólo cuando el mapa está girado, con la aguja
  girando con él; un toque lo devuelve al norte.



- **El trazado cuenta la partida.** Verde lo andado, azul el tramo en
  juego, claro y apagado lo que queda: cada tramo hereda el estado del
  nodo al que llega. Y sobre el tramo en juego, un pulso blanco que
  respira (opacidad animada diez veces por segundo, sólo con la pestaña
  visible): "por aquí, ahora", sin leer nada.
- **Tu avatar deja de saltar.** Era el último marcador del DOM que quedaba
  en el mapa 3D, y por eso el único que seguía descolocándose con el
  relieve al hacer zoom. Ahora es un símbolo del mapa como los nodos y las
  fotos: círculo con tu foto (o iniciales sobre tu color), anillo blanco y
  halo de tu color, dibujado en canvas y colocado por el motor en el mismo
  fotograma que el terreno.
- **El paquete offline baja lo que el mapa 3D pide de verdad.** El
  corredor de teselas seguía rectas entre nodos, y la ruta real da rodeos
  por caminos que se salían de él: ahora sigue el `route_track`. Y el
  relieve baja hasta z15 (antes z13): el terreno pide z14-15 en cuanto se
  camina, y sin ellas el monte se quedaba plano sin cobertura.



- **Las fotos de campo se quedan en su sitio.** Eran marcadores del DOM, y
  un marcador del DOM va un fotograma por detrás del terreno: con relieve y
  zoom "no se quedaban en su posición como los nodos". Ahora son símbolos
  del mapa, igual que las chinchetas: la miniatura se carga y se enmarca en
  un canvas bajo demanda (marco blanco, esquinas redondeadas, sombra en el
  suelo) y el motor la coloca en el mismo fotograma que todo lo demás. El
  toque sobre una foto lo resuelve el propio mapa y abre todas las de ese
  punto, como antes.
- **El mapa ya no da un tirón al terminar de cargar.** La pantalla del
  jugador abre el mapa sobre el nodo o el GPS, y al llegar los datos se
  saltaba OTRA VEZ al nodo: el mapa se movía y las teselas recién pintadas
  se borraban. El salto inicial sólo se hace cuando nadie dio un centro.
- Fuera el escalado por zoom de los marcadores del DOM: ya no queda ninguno
  que escalar; los símbolos escalan solos.
- El banco de mapa enseña cuántas fotos hay en la fuente del mapa.



- **5.16.1 no bastaba: el worker importa a su vez otro fichero.**
  `maplibre-gl-worker.mjs` hace `import "./maplibre-gl-shared.mjs"`, y con
  `?url` Vite sólo copiaba el primero; el segundo daba 404 y el módulo
  moría igual de callado. Medido: fichero servido con 200 y `text/javascript`,
  y aun así cero respuestas del worker. Ahora se importa con `?worker&url`,
  que empaqueta el worker CON sus dependencias en un único fichero con hash.



- **EL fallo de toda la migración al mapa 3D, y el más silencioso.**
  MapLibre v6 hace su trabajo pesado en un web worker que carga como módulo
  desde una URL calculada al lado de su propio chunk
  (`new URL('./maplibre-gl-worker.mjs', import.meta.url)`). Vite no copia
  ese fichero porque nadie lo importa, así que devolvía 404 -los dos 404
  sin explicar de cada carga- y el worker moría sin decir una palabra.
  Todo lo que pasa por el worker estuvo muerto desde 5.10: las fuentes
  GeoJSON (trazado, radio, extrusión, símbolos) y la decodificación del
  relieve. Las teselas satélite y los marcadores del DOM no lo usan, y por
  eso eran lo único que se veía. Tuvo pinta de bug de datos, de eventos,
  de posición y del móvil, y no era ninguno. Medido: worker vivo, cero
  respuestas a una carga GeoJSON.
  Ahora el worker se importa con `?url`, Vite lo emite con hash en
  `/assets/` y se le da a MapLibre la dirección real.
- El banco de mapa lleva una fila **worker (GeoJSON)** que mide justo este
  síntoma: si dice MUDO, nada de lo que pase por el worker se va a ver.



- **Los nodos pasan a ser símbolos del mapa, no marcadores del DOM.** Un
  marcador del DOM se coloca desde JavaScript un fotograma después de que
  el mapa se haya dibujado: con relieve y zoom va siempre por detrás del
  terreno -"al ampliar quedan mal y al soltar se recolocan"-. Un símbolo lo
  pinta el propio motor, en el mismo fotograma y a la altura correcta del
  terreno. La chincheta se dibuja en un canvas al vuelo, con el número
  horneado dentro: cabeza con luz, borde oscuro, punta y sombra en el
  suelo. Sin fuentes de letras externas, que serían una petición más que
  falla sin cobertura. Bajo cada una, un disco de metro y medio pegado al
  relieve que la ancla al terreno sin taparla.
- **El vigilante del estilo rehacía mapas sanos.** Comprobaba
  `isStyleLoaded()`, que es `false` cada vez que hay una tesela cargando
  -o sea, en cada zoom-, y rehacía el estilo entero hasta cinco veces:
  vaciaba fuentes, recargaba teselas y descolocaba marcadores. Eso era el
  "carga raro". Ahora sólo actúa si el estilo no tiene capas.
- Trazado un poco más grueso y radio de entrada con borde continuo y
  relleno más presente: las líneas a trazos tienen historial de pintarse
  mal sobre relieve en MapLibre, y lo primero es que se vea.



- La guarda de colores del tema cazaba las sombras del terreno de 5.15.0.
  Son colores del monte, no de la piel de la app: una ladera a la sombra es
  azul oscura con cualquier tema. Quedan marcados como tales.



- **Chinchetas 3D de verdad: poste fino y cabeza ancha, en metros.** Un
  cilindro solo se leía como un depósito de agua. Poste estrecho más cabeza
  gorda encima es la silueta de una chincheta clavada, y esa silueta la
  reconoce cualquiera desde cualquier ángulo. Son dos volúmenes extruidos
  por nodo: crecen, se inclinan y se tapan con la perspectiva, sin
  simulaciones. El nodo en juego es más alto.
- **Relieve que se lee, como en los mapas de montaña.** Sombra azulada y luz
  cálida en el sombreado de laderas: con los grises por defecto se fundía
  con la foto satélite y el monte parecía plano aunque la malla estuviera
  levantada. Y el sombreado pasa a una fuente de elevación propia, porque
  MapLibre avisa de que compartirla con el terreno baja la calidad del
  dibujo (mismas teselas, misma caché; sólo cambia el nombre).
- El banco de mapa lee las fuentes por `serialize()`, que es API pública.
  Leía un campo interno que ya no existe y decía 0 con los datos puestos.
  Medido: radio 1, trazado 9, volumen 10 -el volcado de 5.14.2 funciona-.



- El asa de depuración expone también el estilo del mapa. En una pestaña
  que no pinta MapLibre nunca monta el estilo -espera un fotograma-, y sin
  eso no había forma de medir las capas de datos. Ahora se puede forzar el
  montaje desde fuera y comprobar trazado, radio y volumen sin que nadie
  tenga que estar mirando.



- **Los nodos por fin se quedan en su sitio.** Salían apilados en columna
  y sólo "iban a su ubicación" al ampliar, y a escala de toda Galicia los
  diez formaban una fila perfecta y equiespaciada -cosa que ninguna
  geografía produce-. La causa: el elemento de la chincheta llevaba
  `position: relative` en línea, y el estilo en línea gana a la clase de
  MapLibre (`position: absolute`). Los diez nodos estaban en flujo de
  documento desde la esquina del mapa, y MapLibre sólo les sumaba el
  desplazamiento. Medido en el navegador: regla `absolute`, cálculo
  `relative`. Cinco versiones persiguiendo esto. Hay test que lo blinda
  para todos los marcadores.



- El banco de mapa cuenta sus propios montajes y enseña qué respondió la
  API (código, nodos, nivel). Se vio "nodos 0" con nueve chinchetas en el
  mapa, y en vez de deducir por qué, que lo diga él.
- Botón **nodos de prueba**: tres nodos inventados en un parque de fantasía, con
  trazado y radio. Prueban el trazado, el radio y el volumen 3D sin depender
  de la API ni de la sesión: si con ellos se ve, el motor está bien y lo que
  falla es de dónde salen los datos; y al revés.



- **El banco de pruebas mentía, que es peor que no tenerlo.** Comprobaba la
  fuente de teselas por un nombre que no existe -siempre decía que no había
  teselas aunque el mapa las estuviera pintando- y tenía un candado que
  impedía repetir la petición de la partida: si el componente se montaba
  dos veces, la segunda se quedaba sin nodos para siempre y el panel decía
  "nodos 0" mientras el mapa tenía diez marcadores puestos.
- El banco muestra también cuántas fotos cargó y lleva un botón para volver
  a pedir los datos sin recargar la página.



- **Encontrado el fallo que se llevó media docena de versiones: el trazado,
  el radio y los volúmenes 3D nunca recibían sus datos.** La línea que los
  pintaba era `fuente?.setData(datos)`. Si el estilo del mapa todavía no
  había terminado de montarse, `getSource` no devolvía nada, la
  interrogación se tragaba la llamada en silencio y no se reintentaba
  jamás. Los nodos llegan de la API en bastante menos de lo que tarda el
  estilo, así que se perdían casi siempre.
  El síntoma engañaba y por eso costó tanto: se veían las teselas y el
  relieve -van declarados en el estilo, nadie tiene que rellenarlos- y se
  veían los nodos y las fotos -son marcadores del DOM-. Faltaba
  exactamente lo que hay que rellenar después. Sin un solo error.
  Ahora lo último de cada fuente se guarda siempre y se vuelca en cuanto el
  estilo está en condiciones.
- Los volúmenes de los nodos suben a 28 m, y 45 m el nodo en juego, con
  seis metros de radio. A zoom 16-17 un poste bajo lo aplasta la
  perspectiva contra el suelo y no se lee como volumen: lo que hace que un
  nodo parezca plantado en el monte es verle el costado.
- La chincheta del número se hace más pequeña, porque ya no es ella la que
  marca el sitio.



- El banco de mapa ya no necesitaba recargarse para mostrar los números. Se
  pedía el asa del mapa por parámetro en la dirección, y llegaba tarde: los
  efectos del hijo corren antes que los del padre, así que el mapa miraba la
  dirección antes de que el banco hubiera podido escribir el parámetro.



- **Banco de pruebas del mapa en `/banco-mapa?user=NOMBRE`.** El mapa no se
  podía mirar, y ese era el problema de fondo: la pantalla del jugador sólo
  se abre en vertical -en un escritorio enseña el aviso de girar el móvil y
  el mapa ni llega a montarse-, exige elegir jugador, pide permisos y se
  pasa cuarenta y cinco segundos descargando la misión antes de pintar
  nada. Con todo eso delante, cada cambio del mapa se corregía a ciegas y
  se daba por bueno sin verlo, que es exactamente como se colaron los
  últimos fallos.
  El banco abre el mapa solo, a pantalla completa, con los datos de verdad
  y con los números a la vista: si el estilo montó, si hay teselas, con
  cuánto relieve, cuántos vértices tiene el radio, cuántos tramos el
  trazado y cuántos nodos tienen volumen. Nada de eso se puede deducir
  mirando una captura.



- **Los nodos pasan a ser 3D de verdad, no un dibujo que lo imita.** Cada
  nodo levanta un volumen extruido desde el suelo, con altura en METROS: se
  inclina con la cámara, lo tapa el monte que tiene delante y crece en
  perspectiva al acercarse. Un marcador del DOM nunca podía hacer eso -es
  una calcomanía pegada a la pantalla- por mucha sombra que se le pintara.
  El nodo en juego se levanta más que los demás, para localizarlo de lejos.
- **Fuera el volcado falso de las fotos.** Se les había puesto un `rotateX`
  en CSS para que parecieran tumbadas sobre el terreno. Es mentira y se
  nota: un giro de CSS no sigue a la cámara, así que al desplazar o girar
  el mapa quedaban inclinadas hacia un lado que no correspondía a nada.
- **Al abrir, el mapa va al nodo actual, no a la ruta entera.** Encuadrar
  los diez nodos de golpe sonaba bien y quedó peor: a zoom 13 los
  alfileres, que miden lo mismo en píxeles a cualquier escala, se amontonan
  en una fila de chinchetas sobre medio mapa de Galicia.



- **El mapa podía quedarse EN BLANCO, y esto explica el "está todo mal".**
  MapLibre v6 monta el estilo dentro de un `requestAnimationFrame`, y un
  navegador no ejecuta fotogramas en una pestaña que no se está pintando.
  Si el mapa nace con la pantalla bloqueada o con la app en segundo plano
  -normalísimo durante los segundos que tarda la descarga offline- ese
  fotograma no llega nunca: no hay teselas, no hay relieve, no hay radio ni
  trazado. Y encima los nodos SÍ se ven, porque son marcadores del DOM, así
  que parece que el mapa casi funciona en vez de estar sin estilo. Sin un
  solo error en consola. Ahora hay un vigilante que vuelve a aplicar el
  estilo al recuperar visibilidad, con tope de cinco intentos.
- **La ruta se encuadra al entrar** cuando todavía no hay GPS. Abriendo
  siempre a zoom 16 sobre un punto, los diez nodos de una ruta de
  kilómetros caen fuera de la pantalla o salen alineados contra un borde.



- **El radio y el trazado, por fin.** 5.13.1 y 5.13.3 no lo arreglaron, y
  las dos veces se dio por bueno sin comprobarlo en la página. El estilo se
  declara en línea, así que MapLibre lo monta dentro del constructor: el
  evento `style.load` ya ha ocurrido cuando se engancha el escuchador, y
  `isStyleLoaded()` no vale de red porque es más estricto que el evento
  -exige además que carguen todas las fuentes-. Entre las dos señales, el
  código se quedaba en tierra de nadie y no pintaba nunca.
  Ahora las dos fuentes y sus cuatro capas **nacen declaradas en el
  estilo**, así que existen desde el primer fotograma y no hay nada que
  esperar. El estado de "estilo listo" desaparece.



- **El radio y el trazado seguían sin pintarse, y ahora se sabe por qué.**
  En 5.13.1 se cambió `load` por `style.load` dando por hecho que era el
  evento correcto. Lo es, pero llega tarde: el estilo se declara EN LÍNEA
  -no por URL- y MapLibre lo monta de forma síncrona dentro del
  constructor, así que para cuando se engancha el escuchador el evento ya
  ocurrió y no vuelve a ocurrir. Ahora se pregunta con `isStyleLoaded()`
  antes de escuchar. Se cazó porque el asa de depuración de 5.13.2 no
  aparecía en la página, que es exactamente para lo que se puso.



- **Tu posición vuelve a ser tu avatar, no una chincheta.** En el motor
  nuevo había quedado el marcador por defecto de MapLibre, y eso no es un
  detalle estético: en un mapa lleno de chinchetas numeradas, una chincheta
  más no dice "este eres tú". Ahora va tu foto, con tu color de halo, como
  en el motor de siempre.
- **Relieve más marcado.** A la altura a la que se juega -zoom 17-18, unos
  cientos de metros de ancho- el desnivel real de un valle son unos pocos
  metros: geométricamente correcto e invisible. El sombreado de laderas
  pasa de 0,5 a 0,85 y la exageración del terreno de 1,5 a 2,2, que es lo
  que hace legible la FORMA del terreno a esa escala.
- Asa de depuración del mapa con `?depurar-mapa=1`. Sin ella no había modo
  de comprobar desde fuera si el terreno estaba puesto o qué capas había, y
  se estaba verificando a ojo -que es justo como se colaron los fallos de
  esta pantalla-. No se expone nunca por defecto.

## 5.13.1

Tres cosas del mapa 3D que no se veían, y ninguna daba error: el mapa se
mostraba perfecto y simplemente faltaban capas encima.

- **El trazado y el radio de entrada no se pintaban nunca.** Los dos
  esperaban al evento `load` de MapLibre, que con el relieve activado no
  dispara hasta que carga el terreno. Los nodos y las fotos sí aparecían
  porque son marcadores del DOM y no esperan a nada, y por eso el síntoma
  despistaba tanto: faltaban justo las dos capas de datos. Ahora se
  enganchan a `style.load`, que es lo único que hace falta para poder
  añadir fuentes.
- **Las chinchetas se veían como bolas.** El giro que les da forma de gota
  estaba puesto en el propio elemento del marcador, y MapLibre reescribe
  ese `transform` en cada fotograma para colocarlo en pantalla. La forma
  vive ahora en un hijo, donde sobrevive.
- **El trazado era ilegible aunque se pintara**: una línea blanca de 3 px
  al 55 % sobre FOTO SATÉLITE desaparece sobre asfalto o arena. Lleva
  contorno oscuro por debajo y grosor según el zoom, como las apps de
  senderismo.

Y de paso, volumen donde antes había calcomanías:

- Radio de entrada con borde a trazos, para que no se confunda con una
  rotonda o un depósito de la propia imagen aérea.
- Chinchetas con degradado y sombra en el suelo: se leen como clavadas en
  el terreno, no pegadas al cristal de la pantalla. Fotos volcadas hacia
  atrás por el mismo motivo.
- Chinchetas y fotos crecen al acercar el zoom. Un tamaño fijo obliga a
  elegir entre tapar media ruta de lejos o no distinguir nada de cerca.

## 5.13.0

Cuatro cosas que faltaban en el mapa 3D, dichas mirándolo en el móvil.

- **Chinchetas, no puntos planos.** Un círculo suelto sobre la foto aérea
  no dice DÓNDE toca el suelo: con la cámara inclinada parece flotar. La
  forma de gota con la punta abajo, anclada por la punta, se clava en el
  sitio exacto aunque el mapa se incline. Con el número dentro, derecho
  (el giro es de la chincheta, no del texto).
- **El radio del nodo ahora se ve**: el borde era azul de 2 px y se perdía
  sobre foto aérea con sol. Blanco de 3 px. Ese círculo dice a qué
  distancia entras en el nodo; si no se ve, no sirve de nada.
- **Trazado real de vuelta.** No la línea recta que se quitó por mentir,
  sino el `route_track` que guarda administración en cada nodo — el mismo
  que dibuja el motor de Leaflet, leído del mismo sitio y con el mismo
  lector.
- **Fotos de campo** sobre el mapa, y al tocarlas se abre el visor con
  todas las de ese punto. Marcadores del DOM por lo mismo que los nodos:
  una capa de MapLibre quedaría enterrada bajo el relieve, y una foto ES
  una miniatura.

Quedan: avatares del grupo, los tres encuadres, el aura de GPS, el cono de
orientación y el modo depuración.

## 5.12.1

Los nodos no se veían en el mapa 3D. Y no daba ningún error, que es lo que
lo hizo difícil de encontrar: **se dibujaban por debajo del monte**.

Con el relieve activado, una capa de círculos de MapLibre queda enterrada
bajo la malla del terreno. El mapa se veía perfecto y los nodos no
aparecían por ningún lado.

Ahora van como marcadores del DOM: van por encima del lienzo siempre, lo
tape lo que lo tape, y además llevan el número dentro, como en el motor de
Leaflet. Son diez, no diez mil, así que tenerlos en el DOM no cuesta nada
aquí.

## 5.12.0

El relieve se baja en la pantalla de carga, y la vista 3D pasa a ser la de
por defecto.

- **Relieve en la descarga previa.** Antes la elevación se pedía al entrar
  al mapa, y eso era la tardanza que se notaba en el móvil. Ahora baja
  donde ya se está esperando a propósito: la pantalla de carga.
- **Sin recalcular nada**: el relieve usa el mismo esquema z/x/y que el
  satélite -las dos son XYZ en Web Mercator de 256 px-, así que cada
  tesela de relieve cubre justo el mismo trozo que su gemela de satélite.
  El plan coge las teselas ya planificadas y añade sus gemelas.
- **Zooms 8 a 13 para el relieve**, no hasta 15. MapLibre estira la
  elevación de un zoom bajo al acercarte, y la FORMA del monte no gana
  nada con más detalle. Hasta 13 cuesta unos pocos megas; hasta 15 serían
  cientos, cargados en la mochila de cada móvil.
- **Vista 3D por defecto**, e inclinada ya al abrir -no basculando desde
  plano, que se veía como un tirón en cada entrada-. El botón queda
  encendido en 3D y apagado en 2D.

## 5.11.0

Relieve de verdad en el mapa 3D, y el botón donde tiene que estar.

- **Desnivel real.** Hasta ahora "3D" era inclinar la cámara sobre una
  foto plana: perspectiva, no relieve. Ahora hay origen de elevación
  (Terrarium de AWS, abierto y sin clave) más sombreado de laderas. El
  monte se ve Y se lee.
- **Proxy propio para la elevación** (`/dem-tiles/...`) con caché en
  disco, igual que el satélite, y no directo desde el móvil: mismo origen
  (sin CORS), una descarga por zona para todos los jugadores en vez de
  una por móvil, y sobre todo que el service worker pueda guardarlas para
  el monte. Un origen externo directo no se puede cachear para jugar sin
  cobertura, que aquí es innegociable.
- **Tope de zoom 15 en la elevación**: es hasta donde llega Terrarium. Sin
  ese tope, al acercarse MapLibre pide teselas que no existen y el relieve
  desaparece justo cuando más cerca estás.
- **El botón 2D/3D sube a la fila de iconos**, con la cámara, la
  clasificación y el resto. Flotando suelto sobre el mapa se veía
  descolgado del diseño. Solo aparece con el motor WebGL: Leaflet no sabe
  inclinar la cámara.
- **Nodos más visibles**: 7 px se perdían sobre la foto aérea, más aún con
  la cámara inclinada. 10 con borde de 3.

Pendiente y sabido: la primera carga tarda porque la elevación y las
teselas se piden al entrar. La descarga previa hay que ampliarla para que
cubra también el relieve.

## 5.10.2

Dos cosas vistas por fin en una captura del móvil de prueba, no leyendo
código.

- **El aviso de HTTP ocupaba un cuarto de la pantalla** y le hablaba a un
  programador: `ngrok`, `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.
  Encima del mapa, a un jugador que está en el monte. Ahora es una línea:
  "esta dirección no es segura, el navegador no deja usar el GPS, avisa a
  quien monta la misión". El detalle técnico vive donde sirve, en la
  documentación de despliegue.
- **La barra de abajo no se leía.** "Activar GPS" parecía desactivado y
  Mochila/Ferramentas salían lavados. Regresión del paso a cristal
  (5.6.0): contra el azul noche de antes no se notaba, contra una foto
  aérea con sol sí. Arreglado con un velo de tinta DEBAJO del tinte de
  cristal: asegura el contraste sin perder el aspecto, y como ninguna
  capa es opaca el desenfoque del mapa se sigue viendo.

## 5.10.1

Fuera la línea recta entre nodos del motor WebGL.

Probada en el móvil y descartada: no es "el trazado a medias", es
información falsa. Cruza el monte por donde no se puede andar, y quien la
mire caminando se fía de ella. El motor de Leaflet traza por caminos
reales; hasta que eso esté portado, el motor nuevo no pinta ninguna ruta.

Mejor no pintar nada que pintar una ruta que miente.

## 5.10.0

Segunda capa del motor WebGL: radio del nodo, trazado de la ruta, nodos por
estado, y botón 2D/3D.

- **Radio del nodo como polígono**, no como círculo de MapLibre: el radio
  de un círculo va en píxeles, así que al alejarse seguiría midiendo lo
  mismo en pantalla y dejaría de significar "50 metros a la redonda", que
  es lo único que ese círculo tiene que decir. Un polígono en coordenadas
  sí escala, porque está en el terreno y no en la pantalla.
- **Nodos por estado** (hecho / el que toca / pendiente) con los mismos
  colores que Leaflet. No siguen al tema, igual que allí: ahí el color es
  información, y cambiarla por tema obligaría a reaprender el mapa.
- **Trazado** entre nodos. De momento en línea recta; el trazado por
  caminos reales queda en la lista de pendientes.
- **Botón 2D/3D**: inclinar la cámara. Es la misma escena con otra matriz
  -no pide ni un dato más-, así que funciona igual sin cobertura.
- Las capas se crean vacías UNA vez y después solo se les cambian los
  datos. Crear y destruir capas en cada cambio de props es lo que hace
  parpadear a un mapa de WebGL.
- Guarda contra el error clásico de MapLibre: tocar fuentes o capas antes
  de que el estilo termine de cargar lanza, y los datos llegan por props
  cuando quieren, no cuando el mapa está listo. Todo espera a `load`.

Sigue mandando Leaflet por defecto.

## 5.9.0

El interruptor entre los dos motores de mapa, para poder compararlos en un
móvil de verdad.

- `map_engine` en la configuración de la misión: `leaflet` (por defecto, el
  motor completo) o `maplibre` (WebGL, en migración). Un valor desconocido
  cae en Leaflet a propósito: un nombre mal escrito no puede dejar a nadie
  en el monte con un mapa a medio portar.
- Viaja en `/api/config`, así que se cambia por misión sin tocar código.
- El motor WebGL se carga con `lazy`, no con un import normal: `maplibre-gl`
  son ~800 kB y con un import normal se los tragaría también quien juega con
  Leaflet, que es todo el mundo mientras dure la migración. Comprobado en el
  build: queda en su propio chunk (1 MB) y el bundle principal no crece.

Sigue mandando Leaflet por defecto. Esto solo abre la puerta a comparar.

## 5.8.0

Primera capa del motor de mapa en WebGL (MapLibre GL), en paralelo y
apagada.

Leaflet tiene tres límites que no son fallos sueltos sino su forma de
dibujar -mosaico de `<img>` reposicionado con `transform`-: el zoom va
por niveles enteros, las teselas contiguas dejan costuras de subpíxel al
escalar, y cada nivel nuevo pide un juego de imágenes distinto (blanco
mientras llegan). Toda la serie 5.7.x fueron parches a síntomas de eso, y
uno (5.7.2) tiró la aplicación en producción.

- `MapSurfaceGL.tsx`: teselas + posición del jugador + nodos. Usa **las
  mismas teselas** que Leaflet (`/map-tiles/{z}/{x}/{y}.png`), así que el
  modo sin cobertura sigue valiendo tal cual, sin migrar datos.
- El estilo va declarado en crudo, no por URL: una URL de estilo sería
  una petición más que falla sin cobertura.
- `mapSurfaceContract.ts`: contrato común de los dos motores y **lista
  explícita de las capas que al nuevo le faltan** (radio del nodo,
  trazado, grupo, fotos, encuadres, depuración…). Cuando esa lista quede
  vacía, y no antes, el motor nuevo pasa a ser el de por defecto.

No lo importa nadie todavía: el bundle solo crece 1,6 kB y lo que juega
la gente sigue siendo Leaflet, intacto. Al cablearlo habrá que cargar
`maplibre-gl` con import dinámico (~800 kB).

**Además, dos guardianes nuevos** tras comprobar que la insignia de
versión del README llevaba meses mintiendo (decía 3.14.2 con el proyecto
en la 5.5.0) y que volvió a quedarse atrás en 5.7.x: ahora la suite exige
que README, VERSION y CHANGELOG digan lo mismo.

## 5.7.2

Líneas blancas de un instante al hacer zoom en el mapa. No es un hueco de
datos -la misión offline baja las teselas de zoom 5 a 18 completo-: es la
costura clásica de Leaflet, redondeo de subpíxel al escalar teselas
contiguas por separado durante la animación de zoom. Arreglo estándar:
cada tesela un pixel más ancha/alta, para que solape con la de al lado en
vez de dejar hueco.

552/552 tests en verde.

## 5.7.1

El botón de "ver toda la ruta" (desampliar desde tu posición para ver
dónde están los nodos) iba a saltos y parpadeaba -reportado por el organizador-.
Causa documentada en el propio código desde hace tiempo, pero solo
arreglada para "volver al nodo": `flyToBounds` anima calculando
posiciones intermedias, y en cada una pide/suelta teselas del mapa. Este
botón es el peor caso posible -de tu posición junto a un nodo (zoom alto)
a toda la ruta (zoom bajo)- y nunca tuvo la salida rápida que sí tiene el
resto de movimientos del mapa. Mismo arreglo que ya funcionaba ahí:
saltos largos o de zoom grande se PLANTAN sin animar (sin teselas
intermedias que pedir), solo el ajuste fino se anima.

552/552 tests en verde.

## 5.7.0

Antitrampas: captura el patrón, sal de la app, resuélvelo con calma. Hueco
real señalado por el organizador en un minijuego de patrón (circuitMatrix y sus
variantes) — sin nada que lo detecte, hacer una captura de pantalla y
resolver fuera de la app, sin presión de tiempo, era trivial.

Nuevo hook compartido `useRegenerarAoOcultar`
(frontend/src/player/minigames/core/): detecta cuándo la pestaña pasa a
segundo plano mientras hay un patrón activo en pantalla, y dispara una
reacción -no un descuento de tiempo aparte, el reloj del nodo sigue
corriendo igual-:

- **circuitMatrix, placeMosaic**: el patrón es aleatorio por partida →
  vuelve a la pantalla de "Comenzar" con un patrón NUEVO. La captura vieja
  deja de servir.
- **tiltMaze**: sin forma de regenerar el trazado en marcha → cuenta como
  perder todas las vidas de golpe, se pierde el intento entero.
- **sequenceCode (Simón Dice)**: su secuencia es fija A PROPÓSITO -se
  aprende por ensayo y error, es el diseño del reto-, así que regenerarla
  rompería su propia mecánica. Aquí salir cuenta como un fallo normal
  -vuelta al nivel 1-, cerrando la "pausa gratis para apuntarla" sin tocar
  el diseño.

Verificado con un test que confirma que las cuatro pantallas llaman al
hook con las fases correctas, y que sequenceCode específicamente NO
regenera su patrón (sería un error, no una mejora, para ese juego).

552/552 tests en verde.

## 5.6.2

Asimetría cerrada: la píldora del contador (1/2, 2/2) tenía fondo oscuro
forzado SOLO en fuego; en cristal y musgo se quedaba sin ningún fondo
propio, leyéndose a medias sobre lo que hubiera detrás en el mapa -el
mismo síntoma que ya se había arreglado, pero solo para un tema-. Misma
regla, generalizada a los tres.

## 5.6.1

El check de lint fallaba en cada push desde 5.6.0: unas comillas sin escapar
en el aviso nuevo de minijuego sin runtime (`AdminApp.tsx`). Arreglado
(`&quot;` en vez de `"` dentro del JSX). De paso, 126 releases de GitHub que
faltaban (v4.1.0 a v5.6.0 — el workflow que las creaba automáticamente,
`release.yml`, se borró del repo hace meses sin que nadie se diera cuenta)
creadas a mano con `gh release create` desde el servidor de despliegue, que tiene sesión de
GitHub autenticada.

## 5.6.0

Puerta de contraseña de misión, caché de teselas en disco, tema Musgo, y el
mapa deja de saltar.

- **Puerta de misión**: contraseña única compartida por el grupo, cierra la
  entrada hasta desbloquearla; se gestiona desde el panel admin.
- **Mapa fluido de verdad**: cada tesela era un proxy en vivo a Esri sin
  caché en el servidor -cada jugador pagaba el viaje servidor→Esri por cada
  tesela, cada vez-. Ahora se cachea en disco: la primera visita a una zona
  paga el viaje, las siguientes se sirven local. Y el marcador de jugador
  ya no salta entre fijas de GPS: desliza con interpolación real
  (`requestAnimationFrame`), verificado con un banco que ejecuta la función
  de verdad y mide, no solo lee el código
  (`sim/playwright-bench/scenarios/verificar-deslizamiento-gps.mjs`).
- **Tema Musgo**: tercer tema de jugador, verde relajado, junto a Cristal y
  Fuego.
- **Barras de cristal**: la barra superior e inferior del jugador vuelven a
  ser translúcidas (con `backdrop-filter`, no el velo plano que ya falló
  una vez antes).
- Arreglado el fundido a negro que dejaba asomar el mapa un instante al
  salir de la pantalla de permisos.
- Aviso visible en el panel admin cuando un nodo usa un tipo de minijuego
  sin runtime propio.
- Refresco pesado de misión (214 KB) ya no se pide a ciegas cada 30s: el
  latido, que ya viaja cada 30s, avisa si el nivel cambió de verdad.
- `js-yaml` (dependencia de desarrollo, vía eslint) actualizada: cerraba
  una alerta de seguridad de GitHub (DoS por CPU, severidad alta).
- `TRUST_PROXY_HEADERS`/`TRUSTED_PROXY_IPS` activados en el despliegue de
  producción: sin ellos, cinco fallos de login admin desde cualquier IP
  -todas llegan como la del proxy- bloqueaban al admin real.

## 4.9.30

El hueco de la cabecera de la Mochila era el tirador, no las pestañas.

Medido: por encima de la palabra «Guía» había **54&nbsp;px**, y 35 eran aire
muerto alrededor de un tirador de 5&nbsp;px de alto — 14 de relleno superior de
la hoja, 16 de relleno del tirador y 10 de hueco de rejilla, sumados uno detrás
de otro porque cada capa ponía el suyo sin mirar la de al lado.

Ahora **el relleno del tirador es el único aire de arriba**: la hoja no pone
ninguno y el hueco de rejilla se va. Quedan 36&nbsp;px, y el tirador sigue
teniendo 27&nbsp;px de zona de arrastre.

## 4.9.29

Los avisos ya no se esconden detrás de la barra, y las pestañas llenan su fila.

**Los avisos estaban tapados.** La línea callada se pintaba a 148&nbsp;px del
borde y la barra de iconos está a 138 con `zIndex: 1600`: cualquier aviso salía
**detrás**. Se veían a medias —«Solicitando…» asomando por los lados— y parecían
un fallo de pintado. Ahora va a 208 (138 de la barra + sus 58 de alto + 12 de
aire) y con capa por delante.

Es un fallo que me llevé puesto desde 4.9.7, cuando le di sitio propio a los
avisos: elegí una altura sin comprobar qué había ya ahí.

**Las pestañas dejaban medio ancho muerto.** Tres palabras cortas alineadas a la
izquierda y un vacío hasta el botón de cerrar. Ahora **cada una se lleva su
tercio**, el subrayado ocupa su tramo y se leen como pestañas y no como tres
enlaces sueltos.

**Y la línea de distancia deja de ser un pastillón blanco** del ancho entero
para dos datos de servicio. Ahora es una línea y ya.

---

## 4.9.28

Los tres rediseños de la propuesta, montados.

### El progreso ES el filo de la barra

El `6/10` dice en qué nodo vas; no enseña **cuánto llevas**. La tira de puntos sí
lo hacía y se comía el tercio inferior de la barra. Ahora lo cuenta una regla de
**3 px pegada al borde de abajo**, partida en tantos tramos como nodos y
encendida hasta donde estás. A sangre, con márgenes negativos: **un filo no es
una fila** y no ocupa alto propio.

### La barra de abajo pierde las cápsulas

Cada icono llevaba borde, fondo y un radio de 18 clavado **dentro** de otro
marco con los suyos: tres bordes por botón en una barra de cinco. Ahora el icono
va suelto y lo que separa es una línea fina. El área de toque se queda en
44×40&nbsp;px — es lo mínimo para el dedo y no depende de que se vea un
recuadro.

El botón activo se marca con un **filo encendido abajo**, no devolviéndole el
recuadro. Y de paso sale un azul cielo (`#bae6fd`) que quedaba de cristal.

### La hoja: fuera la cabecera, las pestañas son cintas

- **La cabecera se va.** «MOCHILA / Guía, objetos y respaldo» ocupaba dos líneas
  para decir lo que las pestañas ya dicen. El botón de cerrar se queda, en la
  misma fila que ellas.
- **Las pestañas dejan de ser cajas.** Eran tres cajas dentro de otra caja con
  su fondo y su borde: cuatro marcos para elegir entre tres cosas. Ahora son
  texto con un subrayado encendido en la activa.

Entre las dos, la hoja gana unos 90&nbsp;px de altura para lo que se usa.

**Lo que NO se movió:** la línea de distancia y radio se queda como fila propia.
En la maqueta iba junto a las pestañas, pero lleva el indicador de cobertura
—una barra de señal dibujada— y meterlo ahí era más riesgo que ganancia.

---

## 4.9.27

Las fotos se apartan del nodo, no sólo se meten debajo.

En 4.9.26 les bajé la capa y no bastaba: seguían viéndose a medias detrás del
alfiler. Había ya un desplazamiento para no taparle la flecha al jugador —a
35&nbsp;m—, pero **ninguno para los nodos**, y las fotos se hacen justo junto a
un nodo, así que acaban clavadas encima.

Ahora una foto a menos de 40&nbsp;m de un nodo se aparta 34&nbsp;m **en
dirección contraria al nodo**, para no cruzarse ni con el camino ni con el
alfiler siguiente. Si está exactamente encima no hay dirección que calcular y se
manda al este.

Y una dependencia que faltaba en el efecto: sin `missionStages`, el
desplazamiento no se recalculaba al cambiar los nodos.

---

## 4.9.26

Tres correcciones sobre 4.9.25, todas de mirar capturas.

**La barra era una caja grande y vacía.** Le quité el título y la tira de puntos
pero le dejé el relleno de 16&nbsp;px y una sola fila dentro: quedó peor que
antes. Ahora es una línea fina de verdad —relleno de 8/9&nbsp;px— con todo en
la misma fila: nombre, nodo, reloj y cuenta. El nombre del nodo se queda con el
sitio que sobre y se corta con puntos suspensivos antes que empujar al reloj
fuera de la pantalla.

**La etiqueta colgada del alfiler, retirada.** La idea era buena sobre el papel
y no sobrevivió al mapa de verdad, por dos motivos: se solapaba con las fotos de
campo y con los alfileres vecinos —que en esta ruta van a menos de 100&nbsp;m
unos de otros—, y el texto que tenía a mano no era el nombre del nodo sino su
etiqueta de accesibilidad («Coleccionable · Nodo 6 · siguiente nodo»). El nombre
vuelve a la barra, que ahora tiene sitio.

**Las fotos tapaban los alfileres.** Iban a `zIndexOffset: 600` y los nodos a
540/560, así que un nodo con una foto cerca desaparecía debajo. Invertido: las
fotos a 510. Los nodos son a dónde hay que ir; las fotos son recuerdos.

---

## 4.9.25

Barra C y Mesa C. El rediseño de verdad, no la piel.

Ocho versiones cambiando colores, radios y cortes sin que se notara, porque
**eso era la piel**. Esto cambia qué se ve, cuánto ocupa y en qué orden se lee.

### La barra: dos piezas

Arriba queda **sólo una línea de estado** —nombre, reloj, 6/10—. Se van dos
cosas:

- **El nombre del nodo**, que vivía a media pantalla del punto al que se
  refiere. Ahora **cuelga de su propio alfiler en el mapa**, y sólo el del nodo
  actual: ponérselo a los diez llenaría el mapa de texto y taparía el camino.
- **La tira de puntos.** El mapa ya cuenta qué nodo está hecho con el color de
  cada alfiler; la tira repetía esa información ocupando el tercio inferior de
  la barra. Queda la cuenta 6/10, que es el resumen que sí hacía falta.

De paso se fueron **doce estilos y tres variables** que quedaron sin uso, y una
prop que el componente ya no necesita.

### La mesa: sin ficha

Era una tarjeta dentro de una hoja dentro de un panel — tres marcos para un
contenido, en 375 px de ancho. Ahora:

- La receta es una **sección plana**.
- Cada pieza es una **fila a todo el ancho** con su filo de estado a la
  izquierda: se leen en vertical de un vistazo y se distinguen con guantes. En
  horizontal se envolvían y quedaban a medias.
- **ENSAMBLAR está siempre**, apagado mientras faltan piezas. Antes sólo
  aparecía al completar la receta, así que mientras juntabas no había nada que
  te dijera hacia dónde ibas.

Y otro color de otro tema que quedaba: el botón era **morado**
(`#a78bfa → #7c3aed`) en un tema rojo.

---

## 4.9.24

Cuadrado de verdad. Llevaba siete versiones cortando esquinas **encima** de
esquinas redondeadas.

Con la captura de la mesa delante se vio el error de bulto: el tema de fuego
tenía los radios en **14 y 11 px** (cristal tiene 24 y 16), y once píxeles
**siguen siendo redondos**. Yo iba añadiendo `clip-path` que corta dos esquinas
y las otras dos seguían curvas — así que la pantalla se leía igual por mucho
corte que pusiera.

| | Antes | Ahora |
|---|---|---|
| `--theme-radius-panel` | 14 px | **2 px** |
| `--theme-radius-card` | 11 px | **2 px** |
| `--theme-radius-pill` | 999 px | **3 px** |

**El corte y el redondeo son la misma decisión y tienen que ir juntos:** si el
tema corta esquinas, no puede redondear las demás.

La píldora sale además de la lista de «variables que pueden valer lo mismo en
los dos temas». La llevan el reloj, la de SOLO, la cuenta 6/10 y el FALTAN de la
mesa: era lo último que quedaba redondo en la pantalla, y en un tema de esquinas
duras una gragea perfecta canta.

Las pestañas de la mochila (GUÍA / OBXECTOS / MESA) se cuadran solas: ya salían
de `--theme-radius-card`.

---

## 4.9.23

El vigilante de versión estaba escrito y **no lo llamaba nadie**.

Buscando por qué un despliegue no se veía, apareció esto: `versionGuard.ts`
compara la versión del bundle con la de `/api/version` y, si no coinciden, borra
la caché del armazón y recarga una vez. Está bien escrito —candado de una
recarga por versión, no toca el mapa ni las misiones guardadas—, tiene su
cabecera explicando para qué existe:

> «Ha pasado: se desplegaban arreglos, el servidor los servía, y en el móvil no.»

**Cero importaciones en todo el proyecto.** El mecanismo escrito para arreglar
ese problema exacto llevaba sin enchufar desde que se escribió, así que el
problema seguía pasando.

Es la **séptima** vez en dos días con el mismo patrón —mecanismo montado, pieza
sin enganchar, ningún error— y la más cara de todas: un móvil que abrió la
aplicación por la mañana se queda con ese código todo el día, y un arreglo
desplegado a media mañana no le llega nunca.

Ahora se llama al arrancar, que es el único momento en que una recarga no le
interrumpe un minijuego a nadie, y con `void`: sin cobertura `/api/version` no
contesta, y arrancar es justo lo que tiene que seguir funcionando en el monte.

Con tres pruebas: que alguien lo llame, que sea al arrancar, y que no bloquee el
arranque.

---

## 4.9.22

La hoja de Mochila y Herramientas, que era lo que dominaba la pantalla.

Con una captura delante por fin se vio: el panel grande que se abre —el de
Mochila y Herramientas, `SwipeableSheet`— **no llevaba ninguna clase**. Ni el
corte ni la brasa podían alcanzarlo, así que seguía redondeado y plano dijera lo
que dijera el tema.

Y es el elemento que **domina la vista** cuando está abierto. Mientras siguiera
así, cualquier cambio de dentro —la mesa, las fichas, las piezas— se leía como
«sigue el diseño antiguo», porque lo que se mira es el marco.

Van ya **seis** sitios con el mismo patrón esta semana: el mecanismo del tema
puesto y la pieza sin enganchar —variable a cero, variable sin declarar, número
clavado, degradado en un solo sitio, componente sin clase—. Ninguno da error.

---

## 4.9.21

La ayuda de la mesa, en voz baja.

Al mirar por fin el DOM de la mesa —que es lo que tenía que haber hecho tres
versiones antes— apareció la diferencia real entre lo que se ve y la maqueta, y
**no era la piel: era la densidad**.

La mesa lleva arriba una caja explicativa («⚒️ Combina objetos de tu mochila
para fabricar piezas más potentes…») con fondo, borde y esquinas. En una
pantalla de 375 px eso se come el sitio de lo único que importa ahí: la receta.
La maqueta no la tenía, y por eso la comparación salía «sigue igual» aunque el
corte, la brasa y el filo estuvieran aplicados.

Se queda el texto —hace falta la primera vez— pero sin caja: una línea callada,
para que mande la ficha.

---

## 4.9.20

Más hondo: la brasa sale de las barras y llega a los paneles.

«Es ligera, no un cambio tan profundo» — y tenía razón. Lo aplicado en 4.9.17-19
estaba bien pero se quedaba corto, y al mirar por qué apareció el dato:

**El degradado de brasa en diagonal estaba en DOS sitios de todo el CSS**: su
declaración y la regla de las tres barras. Los paneles de dentro —la mesa, los
minijuegos, la guía, la preparación— eran **planos**. Una de las tres ideas que
definen el diseño de 4.9.4 sólo la veía una parte de la pantalla, y por eso el
tema se seguía leyendo como un color de fondo en vez de como otro diseño.

Tres cambios, todos sobre mecanismos que ya existían:

- **La brasa a los paneles** (`.saga-glass-panel`) y a las fichas de la mesa.
- **El corte, de 12 a 18 px.** En superficies anchas 12 no se lee.
- **Cada pieza de la mesa** con su corte pequeño y un filo encendido a la
  izquierda: el estado se cuenta con luz en el borde, no con un borde punteado
  igual para todo.

De paso se limpiaron dos reglas que se habían quedado con el selector partido en
dos declaraciones, que una prueba del proyecto prohíbe con razón.

---

## 4.9.19

Los alfileres, los puntos y la mesa. Lo que faltaba de verdad.

4.9.18 cambió la forma de las tres superficies grandes, y aun así seguía sin
verse el diseño nuevo: **los alfileres del mapa, los puntos de la barra y la
mesa de trabajo son elementos aparte, con su forma escrita a mano.**

**Los alfileres seguían siendo pelotas.** 4.9.4 decía que «dejan de ser pelotas
y pasan a ser chapas» y no era verdad en el código servido:

| | Antes |
|---|---|
| `.saga-mission-node-pin` | `border-radius: 999px` clavado |
| `.saga-mission-node-type-badge` | `border-radius: 50%` clavado |
| Puntos de la barra | `--theme-radius-pill`, que vale **999px en los dos temas** |

Tres formas redondas que ningún tema podía cambiar. Ahora salen de
`--theme-radius-dot`: 999px en cristal —exactamente lo que ya se veía— y 3px en
fuego. Va en variable propia y no reutilizando `--theme-radius-pill`, porque esa
la usan cosas que **sí** son píldoras (la de SOLO, la de la cuenta) y ahí el 999
es correcto.

**La posición del jugador se queda redonda a propósito:** un marcador de
posición redondo es lo convencional, y su aura es un degradado radial que
cuadrado se vería mal.

**Y la mesa de trabajo**, que era la pantalla que quedaba fuera de todo: no
lleva `.saga-glass-panel` ni las clases del HUD, así que ni el corte ni la brasa
le llegaban. Por dentro tenía **morado** (`rgba(167,139,250)`, `rgba(124,58,237)`)
y gris pizarra clavados, de otro tema. Ahora los colores salen del tema y las
fichas llevan clase propia con el corte, en una regla limitada a fuego —en
cristal la variable vale 0 y un polígono rectangular les borraría las esquinas
redondas—.

---

## 4.9.18

Ahora sí cambia de forma **lo que se ve**.

4.9.17 encendió el corte, y aun así el tema seguía leyéndose igual. Medido en el
navegador, en la pantalla principal:

| Elemento | Área | Forma |
|---|---|---|
| **Barra de arriba** | **97 767 px²** | píldora de 28 px, sin corte |
| Mochila / Herramientas | 28 691 px² | sin corte |
| Fila de iconos | 10 811 px² | sin corte |

El corte va en una regla de `.saga-glass-panel`, y en el mapa eso es **un solo
elemento**. Alcanzaba los minijuegos y el panel de preparación, no lo que se
mira el 90 % del tiempo.

**Y el segundo cero.** `PlayerShell.tsx` lee el radio con
`var(--theme-radius-shell, 28px)`… y **ningún tema declaraba esa variable**. El
arreglo de 4.9.4 enganchó la barra a una variable y nunca le dio valor, así que
siempre ganaba el respaldo — en fuego igual que en cristal. Mecanismo puesto,
valor nunca. Por segunda vez en dos días.

Ahora fuego declara `--theme-radius-shell: 4px` y el corte llega a las tres
superficies grandes (137 000 px² entre ellas). Cristal declara sus 28 px: **no
cambia ni un píxel**, pero deja de heredar en silencio un valor que nadie
eligió para él.

De paso se resolvió un choque entre dos pruebas del propio proyecto —una exige
que los dos temas declaren el mismo juego de variables, otra pedía que cristal
NO declarase ésta—. No podían cumplirse a la vez en cuanto fuego la declaró.

---

## 4.9.17

La esquina cortada del tema de fuego, encendida. Llevaba apagada por un cero.

«El rojo no me convence, no veo cambio de diseño» — y no era gusto. El tema
define esta regla:

```css
body.theme-flame-red .saga-glass-panel {
  clip-path: polygon(var(--theme-panel-cut) 0, ...);
}
body.theme-flame-red { --theme-panel-cut: 0px; }
```

Con **0**, ese polígono es un rectángulo exacto: el corte no aparece nunca y el
CSS no da ningún error. El diseño de 4.9.4 dice que la esquina cortada es una de
sus **tres** ideas —con la brasa en diagonal y el filo encendido—; las otras dos
estaban puestas y ésta llevaba apagada desde entonces. Por eso el tema se leía
como el mismo diseño con otro color.

Es el fallo de siempre de este proyecto, pero **al revés**: aquí la regla del
tema está viva y es el *valor* el que la deja muerta.

Ahora vale 12 px, con un radio de panel de 14: se nota sin comerse la esquina.
Y alcanza más de lo que parece, porque `.saga-glass-panel` la llevan las
pantallas de los minijuegos —`circuitMatrix`, `placeMosaic`, `motionChallenge`,
`bearingHunt`, `audioChallenge`—, el panel de preparación y la de carga.

Cristal se queda en 0 a propósito: es el tema redondo. Hay una prueba para cada
cosa, incluida una que impide que alguien clave el número en la regla y deje la
variable muerta otra vez.

---

## 4.9.16

La foto sale del JSON. El paquete queda en unos 40 KB.

Último paso del recorte, y el que tenía el riesgo. Ahora el cliente pide
`?fotos_por_url=true`, el servidor manda sólo la URL, y **el móvil se baja la
foto aparte y la vuelve a meter en su paquete antes de guardarlo**.

Por qué así, y no simplemente dejando la URL en el paquete guardado: lo que se
guarda en IndexedDB es lo que hace que el mosaico se pueda jugar en modo avión.
Quedarse sin la foto ahí es el fallo más caro que ha tenido esto. Por el cable
viaja una vez y cacheada; en IndexedDB queda igual que siempre.

**Tres redes de seguridad**, porque este cambio se despliega con gente que
puede tener la aplicación vieja cacheada:

1. **Lo pide el cliente, no lo decide el servidor.** Mientras no se pida, la
   foto viaja dentro como siempre. Un móvil viejo no se entera de nada.
2. **Si una sola foto no se puede bajar, se tira el atajo** y se vuelve a pedir
   el paquete entero con las fotos dentro. Antes un arranque más lento que un
   paquete a medias: lo primero se nota en el aparcadoiro, lo segundo en el
   monte.
3. **El service worker la precachea** (`/media/nodo/…`), con el mismo trato que
   los avatares: la URL trae la huella, así que no caduca nunca y si la foto
   cambia se baja sola.

---

## 4.9.15

La foto se muda de `/api/` a `/media/`, que es lo que hace que Cloudflare la cachee.

Medido justo después de desplegar 4.9.14: sirviéndola en
`/api/stage-image/...`, Cloudflare contestaba **`CF-Cache-Status: DYNAMIC`**
aunque la respuesta pidiera caché de un año. Trata `/api/` como dinámico por
defecto y la cabecera sola no le hace cambiar de idea.

O sea que 4.9.14 tenía el endpoint bien y **no servía para nada**: la foto
seguía saliendo del servidor en cada petición. Ahora va en
`/media/nodo/<nodo>/<huella>.webp`, con una ruta que parece lo que es.

Efecto secundario bueno: el service worker se salta `/api/` (`shouldBypass`),
así que desde `/media/` **sí** puede precacharla para jugar sin cobertura —que
es justo lo que hará falta en el paso siguiente, cuando se retire la copia de
dentro del JSON.

Hay una prueba que impide que vuelva a `/api/`.

---

## 4.9.14

La foto del mosaico ya tiene su propia URL. Todavía viaja también dentro.

Primer paso del recorte grande, y el que no arriesga nada. Ahora existe
`GET /api/stage-image/<nodo>/<huella>`, que sirve la foto en binario con
`Cache-Control: public, max-age=31536000, immutable`.

**Por qué la huella va en la URL:** para poder declarar la respuesta inmutable y
cachearla un año. Si la foto cambia, cambia la URL. Con una dirección fija y
contenido cambiante el navegador tendría que preguntar cada vez, que es justo el
viaje que se quiere ahorrar. Y con la huella vieja se contesta **404** en vez de
servir la nueva: quien la tuviera cacheada se quedaría con ella para siempre.

**Lo que esto va a arreglar:** dentro del JSON no la puede cachear nadie, porque
va en una respuesta distinta para cada jugador. Quince móviles abriendo a la vez
en el aparcadoiro tiran quince veces de la subida del servidor, que es el
cuello (el servidor está al 0,18 % de CPU). Con una URL compartida, Cloudflare la
sirve desde su borde y el servidor la manda una vez.

**Lo que NO se ha hecho todavía, a propósito:** quitar la copia de dentro del
JSON. Un móvil con la aplicación vieja cacheada seguiría pidiendo la foto ahí, y
quitársela de golpe le dejaría el mosaico en blanco sin cobertura —el fallo más
caro que ha tenido esto—. Primero se anuncia la URL; retirar la copia es otro
paso, y sólo cuando el cliente sepa pedirla y guardarla en su paquete offline.

---

## 4.9.13

La foto del mosaico deja de viajar dos veces.

Medido contra producción: el paquete del jugador son **203 KB**, y **160 de esos
KB son UNA foto repetida** —el mosaico del nodo final, en `config` y en
`minigame.config`, byte a byte la misma—.

| Ruta | Tamaño |
|---|---|
| `stages[9].minigame.config.image_data_url` | 79,8 KB |
| `stages[9].config.image_data_url` | 79,8 KB (la misma) |

Por eso el paquete comprimía tan mal —200 KB a 136 KB, un 32 %, cuando un JSON
con esa duplicación debería bajar mucho más—: dentro va base64 de un WebP, que
ya está comprimido y no se deja.

Quitarla del `config` de arriba no cambia nada para el jugador: `configDelNodo`
mezcla las dos y **la del minijuego pisa a la del editor**, así que la foto le
llega igual. Se quita **sólo lo gordo** (más de 2 KB) y **sólo cuando es
idéntico**; `game_id` y todo lo que decide la identidad del nodo se lee de ahí
en varios sitios y no se toca.

Esto es el primer corte, el seguro. El bueno viene después: sacar la foto del
JSON y servirla por su propia URL, que además la haría cacheable por el
navegador y por Cloudflare. Eso toca el guardado sin cobertura, así que va
aparte.

---

## 4.9.12

Dos guardias en el editor de nodos, para que un guardado malo no llegue al monte.

**Ids repetidos.** El servidor aceptaba guardar dos nodos con el mismo id sin
decir nada. El editor del panel ya asignaba `max+1` al crear, pero no había red
por debajo. Con dos ids iguales se mezclan las configuraciones al guardar y un
nodo acaba con el minijuego de otro: ya pasó una vez.

**Moldeado de tramo fuera del planeta.** `route_via` pasaba tal cual al jugador
sin mirarlo. El cliente descarta lo que no sea un par de números finitos, así
que la basura evidente no rompe nada —el moldeado simplemente no se aplica, en
silencio—. Pero una coordenada fuera de rango sí pasa ese filtro (999 es un
número finito) y se dibuja: la línea verde que el jugador tiene que seguir sale
disparada fuera del mapa.

Las dos con pruebas de que **no se pasan de listas**: una misión buena se sigue
guardando, y un nodo sin moldeado también. Comprobado además contra la misión
real antes de desplegar: los 10 nodos llevan `route_via` vacío —el trazado viene
de `route_track`, el GPX de campo—, así que no se rechaza nada de lo que hay.

Sin arreglar, y escrito en el plan: borrar un nodo desplaza a los jugadores que
van por detrás, porque el progreso se guarda como índice y no como id de nodo.

---

## 4.9.11

El último eslabón: la cola sube aunque la aplicación esté cerrada.

Con la pantalla apagada y la página viva la cola ya subía (4.9.10). Pero si
Android **congela** la pestaña —la aplicación en segundo plano un rato largo—
ahí no corre nada: ni el ciclo de 30 s ni ningún temporizador. El jugador acaba
la ruta, guarda el móvil, y su último nodo podía no llegar nunca.

Ahora el service worker escucha `sync`: el navegador lo despierta cuando vuelve
la red, aunque la página no esté abierta, y vacía la cola desde IndexedDB.

**Por qué se puede hacer ahora y no antes.** Un vaciado en segundo plano es un
segundo camino hacia `/api/events/sync`, y eso sólo es seguro si el servidor
aguanta que le llegue lo mismo dos veces o lo de una partida ya borrada. Las dos
cosas están puestas y verificadas contra producción:

| Candado | Qué para |
|---|---|
| `client_event_id` | duplicados → se contestan como duplicados |
| `stale_before_reset` | anterior a un reinicio → se ignora (4.9.8) |

Sin esos dos, esto habría sido una forma nueva de contar dos veces.

Detalles que importan: no se marca nada como subido si el servidor no lo acepta
—marcarlo antes de tiempo perdería el avance para siempre—, y al fallar se lanza
para que el navegador reintente el sync solo. Los eventos van ordenados por
fecha, porque ese orden **es** el progreso del jugador.

**Alcance honesto:** Background Sync es de Chromium (Chrome y Edge en Android).
En iOS no existe. Cubre a la mayoría, no a todos, y por eso el ciclo de 30 s de
la aplicación se queda donde está: esto se **suma**, no sustituye.

---

## 4.9.10

Un móvil en el bolsillo ya sube lo que lleva pendiente.

Medido con la pestaña oculta, red perfecta y servidor sano: **ocho segundos y el
servidor seguía en 0 mientras el móvil marcaba 1**. En cuanto la pestaña pasaba
a visible, la cola subía sola. Quien acaba la ruta y guarda el móvil podía dejar
su tiempo sin registrar todo el día, con cobertura de sobra.

El ciclo de refresco se cortaba entero si la pantalla no estaba visible, y ahí
dentro van dos cosas de precio muy distinto:

| | Coste |
|---|---|
| `syncPendingOfflineEvents` + `flushOfflineEvents` | un POST diminuto; con la cola vacía, ni eso |
| `pedirPartida` | **214 KB** |

Saltarse el refresco pesado con la pantalla apagada está bien —no hay nadie
mirando—. Saltarse el vaciado de la cola no. Ahora lo barato se hace siempre y
lo caro sigue esperando a que alguien mire.

**Lo que esto NO arregla:** si el navegador *congela* la página —la aplicación
en segundo plano un rato largo en Android— aquí no corre nada, ni esto ni
ninguna otra cosa. Para ese caso hace falta Background Sync de verdad, con
service worker. Esto cubre la pantalla apagada con la página viva, que es el
caso corriente al guardarse el móvil un momento.

---

## 4.9.9

Se acabaron los doce segundos de silencio.

Medido con red lenta (retardo de 3-10 s):

       0 ms  el jugador pulsa REXISTRAR O PASO
      11 ms  se cierra la historia y vuelve al mapa
      11 ms → 11 830 ms   **nada, ni un cambio en pantalla**
   11 830 ms  por fin avanza

Doce segundos mirando una pantalla quieta es tiempo de sobra para pensar que no
ha funcionado y volver a pulsar. El indicador de `submitting` existía, pero vive
dentro del panel de interacción, que para entonces ya se ha cerrado: en el mapa
no quedaba ninguna señal.

Lo raro era el contraste: **sin cobertura el fallo es inmediato y el jugador
avanza en 60 ms; con cobertura mala espera doce segundos**. La red a medias se
vivía peor que no tener red, que es justo el caso del monte.

Ahora la línea callada de abajo —la que se estrenó en 4.9.7— dice
«Rexistrando…» mientras el envío está en vuelo, y al resolverse deja paso al
aviso que toque. Va como expresión de render y no como hook nuevo: `submitting`
ya existía, y un hook detrás de un `return` temprano tira esta pantalla entera
con el error 310.

---

## 4.9.8

Un reinicio que aguanta a la cola vieja del móvil, y los iconos recuperan su
dibujo.

### Reiniciar a alguien ya no se deshace solo

Visto en producción: se reinicia a un jugador a 0 con el móvil abierto y al rato
el servidor está otra vez en 1 él solo. El móvil seguía marcando 2/10 incluso
después de recargar, y sólo se recuperó borrando `localStorage` y las tres bases
de IndexedDB. En día de ruta eso deja al organizador sin forma de arreglar nada.

La causa no estaba en el cliente: los tres sitios que leen `reset_at` llaman a
`aplicarResetDeRelojes` y vacían la cola. El agujero estaba en el servidor.

El único candado que había era por nivel:

    if level_before is not None and level_before < current_level:  # duplicado

Protege contra avances repetidos, no contra avances **de otra partida**. Después
de reiniciar a 0, un evento viejo con `level_before: 0` encaja perfectamente —el
servidor está en 0, el evento dice que venía del 0— y vuelve a avanzarle.

El dato que los distingue ya viajaba y nadie lo miraba: el móvil manda
`payload.local_created_at` con la fecha en que encoló el avance, y el servidor
guarda `reset_at`. Si el evento es anterior al reinicio, es de la partida que se
acaba de borrar y se ignora (`stale_before_reset`).

Tres pruebas: la del fallo, y dos que impiden pasarse de listo —un avance hecho
DESPUÉS del reinicio sigue contando, y a quien nunca han reiniciado no le cambia
nada—.

### Los iconos recuperan su dibujo

Iban con `grayscale(1) brightness(2.4)`, y eso no los «pone en blanco»: les
borra el dibujo. Una cámara 📷 se quedaba en una mancha blanca sin detalle y
sobre la brasa había que adivinar cuál era cuál: feo y además incómodo de usar.

Un emoticono ya viene diseñado para leerse sobre cualquier fondo. Lo que
necesita sobre el rojo no es perder el color, sino despegarse del fondo, así que
ahora llevan una sombra corta y nada más. Va por `--theme-icon-filter`, con la
sombra como respaldo, para poder cambiarlo por tema sin tocar la regla.

---

## 4.9.7

Quedarse sin cobertura deja de ser mudo.

El mensaje «¡Nodo superado sin conexión!» existía, se calculaba, se pasaba... y
se tiraba. Había un solo destino para los avisos —el cartel— y como no se quería
llenar la pantalla de carteles, `showNotice` descartaba en silencio todo lo que
llegara con tono `info` o `success`:

    const normalizedTone = tone === 'success' ? 'info' : tone
    if (normalizedTone === 'info') return

Medido contra producción, mismo nodo y mismo botón, cambiando sólo el fallo:

| Fallo | Tono | ¿Se ve? |
|---|---|---|
| `/api/advance` da 500 | `warn` | Sí, a los 101 ms, dura 3,5 s |
| Red caída (sin cobertura) | `success` | **No. Nunca** |

O sea que el caso raro avisaba y el caso normal del monte no. El jugador
avanzaba, la pantalla pasaba al nodo siguiente en 60 ms y nada le decía que eso
no había salido del móvil.

La salida no es quitar el filtro y que todo grite igual. Ahora hay dos sitios:

- `warn` va al cartel de arriba, 3 s, como siempre.
- lo demás va a una línea discreta abajo, 5 s. No interrumpe, así que se le da
  más margen para que alguien la lea sin mirar aposta.

Con esto vuelven también los dos avisos de fotos sin cobertura, mudos desde el
mismo sitio: el de la foto que se sube sola y el del borrado aplazado.

`QuietNotice` va sin un color clavado y con el radio saliendo del tema. El
primer intento se saltó el multiplicador `--theme-solid` y lo cazó una prueba
que ya existía: en fuego se habría visto el mapa a través de la línea.

---

## 4.9.6

Reiniciar a un jugador ahora le llega al movil.

Medido en el banco con alguien en el nodo 2: el servidor bajaba a 0 y el movil
seguia marcando 2/10. El organizador reiniciaba a alguien y esa persona seguia
jugando como si nada.

No era fallo del cliente -manda sobre su propio progreso a proposito, porque en
el monte avanza sin cobertura-. Habia DOS reinicios en el servidor y no hacian
lo mismo: el del panel de perfiles sellaba `reset_at`, paraba los relojes,
vaciaba la mochila y borraba la posicion; `/api/reset` solo bajaba el nivel.

Por ese segundo camino el movil no se enteraba, los cronometros seguian
corriendo desde la partida anterior y la ultima coordenada seguia en el mapa de
los demas. Ahora los dos llaman a la misma funcion.

Ademas, docs/plan-de-mejora.md con lo que queda por hacer y lo que hay que
medir en cada punto.

---

## 4.9.5

El rojo, de ladrillo apagado a brasa viva. Estaba oscuro y seco: 16 tonos
subidos hacia el naranja, con mas luz y mas calor, sin volver al rojo chillon
del primer intento. La disposicion no cambia.

Ademas, tres cosas que se veian mal y eran fallos, no gusto:

- La barra de progreso seguia VERDE en un tema rojo. Los puntos y las lineas
  iban con rgba(34,197,94,.88) clavado; ese verde se escapo de las barridas
  anteriores porque solo se busco el esmeralda (16,185,129). 108 valores mas al
  tema, en 18 ficheros.
- Los iconos ahora salen en blanco. Son emoticonos y su color viene de la
  fuente, asi que van con grayscale + brightness.
- El reloj de la barra iba en azul palido (#e0f2fe) dentro de una barra roja.

Y dos verdes que NO se movieron, cazados por una prueba que ya existia: la
escala de precision del GPS y el visor del escaner. Ahi el color es
informacion, como en los alfileres del mapa.

Fuera el adorno de llamas: quedaba raro en las barras.

---

## 4.9.4

Fuego deja de ser cristal pintado de rojo.

Para rediseniar algo, el tema primero tiene que poder agarrarlo, y medido en el
banco la barra de arriba, la fila de iconos del mapa y la de Mochila /
Herramientas no tenian ninguna clase: iban con estilos en linea, fuera del
alcance de cualquier regla. Se podian cambiar los colores pero no las formas.
Ahora tienen nombre y el disenio vive en un solo sitio.

Tres ideas, repetidas por toda la pantalla:

- La brasa va en diagonal (135 grados, tres paradas: tizon, brasa, ceniza) en
  vez del degradado vertical y plano de cristal.
- Nada redondo, pero tampoco un cuadrado a secas: la esquina cortada de los
  paneles se repite en barras, botones, alfileres del mapa e insignias.
- Un filo de brasa encendido marca el borde de cada superficie.

La barra de arriba llevaba ademas el radio clavado en el componente, y un
numero en linea gana a la regla del tema: seguia redonda. Ahora sale del tema
con el valor de siempre como respaldo, asi que cristal no cambia.

---

## 4.9.3

Las barras de arriba y de abajo tapan de verdad en el tema de fuego.

Subir `--theme-glass` no bastaba: las barras no usan esa variable, llevan su
propio degradado con la opacidad escrita en cada sitio (.72, .52, .46, .34).
Se veia el mapa a traves de todas. Y no son iguales entre si a proposito, asi
que igualarlas habria cambiado cristal.

Ahora cada opacidad se multiplica por `--theme-solid`: 1 en cristal -el mismo
numero exacto de antes- y 2.8 en fuego. Solo lo que tapa; los brillos y los
tintes se quedan como estaban.

Medido: la barra de arriba queda `rgb(104,50,44)` a `rgb(128,62,54)`, opaca del
todo, y la de abajo `rgb(122,58,52)` a `rgba(88,40,36,.953)`.

---

## 4.9.2

El tema deja de ser una capa de pintura y pasa a ser un diseño entero.

Medido en el banco, con el tema de fuego puesto y ordenando por área lo que
tapaba la pantalla del jugador, salían 66 elementos con colores de otro tema:
un barniz gris pizarra encima de cada panel, el botón de empezar en verde
esmeralda y los de permisos en azul cielo. El tema teñía el fondo y el barniz
lo volvía a tapar; por eso «se veía todo glass» dijera lo que dijera la misión.
Ahora son 0.

- 318 colores clavados pasan a variables del tema. Cristal conserva los valores
  exactos de antes -hay pruebas que los anclan uno a uno-.
- La pantalla de carga sale del tema desde el primer píxel, y en fuego no gira
  ningún aro: queda un marco quieto con la esquina cortada de los paneles.
- La barra del navegador en Android (`theme-color`) la reescribe el servidor.
  Estaba clavada en verde: una misión roja se abría con una franja verde.
- La flecha del jugador iba dibujada dentro de un `data:` URI, donde las
  variables no existen; habría salido negra sin dar ningún aviso. Va por
  máscara.
- El alfiler del nodo tenía dos verdades -una regla de CSS y un estilo en línea
  que la pisaba- y no decían lo mismo. Queda una sola, la que se veía.
- La lista de la entrada, dos por fila fijas.
- El tema de fuego es casi opaco: es una placa, no un cristal.

---

## 4.0.0 — en curso

Reconstrucción posterior a la primera prueba de campo (en el monte). El motor aguantó y la gente terminó; lo que no aguantó fue la
cobertura mala del monte. Esta versión ataca eso.

### Que la mala cobertura no mande a repetir juegos

Había dos verdades sobre en qué nodo estaba un jugador —la del móvil, que avanza
sin cobertura, y la del servidor, que sólo se entera al sincronizar— y nadie las
reconciliaba.

- `/api/advance` distingue por fin **ir por detrás** de **ir por delante**. Por
  detrás es el eco de una petición que sí llegó, y se contesta `ok`. Por delante
  significa que al móvil le faltan avances por subir: antes se contestaba `ok`
  igual, el móvil lo daba por bueno y el nodo no quedaba anotado en ninguna
  parte. Ahora contesta `behind`, el móvil vacía su cola y lo reintenta.
- El nivel del servidor va en **todas** las respuestas, también en los fallos.
- El nivel del jugador ya no baja por una respuesta de red. Sólo baja al abrir
  la aplicación con la cola vacía, o cuando llega un reseteo desde
  administración —que es la única vez que el servidor puede mandar un nivel más
  bajo y tener razón.
- Abrir la aplicación ya no pisa el progreso ganado en modo avión.
- El refresco que corre justo después de superar un nodo pide la partida con el
  paquete offline completo. Sin eso, completar un nodo con cobertura dejaba sin
  contenido jugable a todos los nodos siguientes: sin red no cargaba el
  minijuego ni se aceptaba el código de respaldo.
- Las dos colas de sincronización dejan de correr a la vez contra el mismo
  endpoint. Primero los nodos completados, y de una en una.
- Los eventos que el servidor rechaza de forma definitiva salen de la cola. Los
  rechazos se cuentan aparte de los intentos: quedarse sin red no significa que
  el evento esté mal.

### Repositorio

- Historia reiniciada. Los 112 commits y las 111 etiquetas anteriores eran
  registros de despliegue, no de decisiones.
- Fuera 28 000 líneas de peso muerto: dos copias sin usar de la hoja de estilos
  de administración, un prefetch de teselas que descargaba a una caché que nadie
  leía, diez scripts de comprobación de un solo uso y los informes de versiones
  que ya no existen.
