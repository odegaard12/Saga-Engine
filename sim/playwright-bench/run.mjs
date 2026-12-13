#!/usr/bin/env node
// CLI: node run.mjs <escenario>
//
// Escenarios disponibles:
//   team-relay-cobertura     — ¿ve un jugador al otro si se corta la cobertura
//                               justo al llegar al punto de encuentro?
//   offline-descargado-antes — misión descargada CON cobertura, luego cero
//                               cobertura de verdad: ¿recarga el shell desde
//                               caché? ¿se completa un nodo sin red? ¿sincroniza
//                               solo al volver la señal?
//   album-diseno             — una captura de CADA pantalla del jugador, para
//                               revisar la interfaz entera de golpe
//   auditoria-interfaz       — busca fallos de interfaz MEDIBLES: botones de
//                               0x0, elementos que se solapan, texto ilegible
//   animaciones              — graba opacidad y posicion FOTOGRAMA A FOTOGRAMA:
//                               ¿se mueve de verdad o aparece de golpe?
//   transiciones             — avisos, prólogo, visor, «usar objeto», pantalla final,
//                               hojas y esqueleto: duración, estado final, sin
//                               desplazamiento de diseño y con «reducir movimiento».
//                               Sin servidor: monta los componentes reales solos
//   auditoria-juegos         — cada minijuego solo (sin servidor), a 390 y 360 px y CPU ×4:
//                               bytes, botones < 48 px, desbordes, animaciones caras, p95,
//                               reducir movimiento, doble toque, recargar y girar
//   partida-justa            — tres jugadores, misma partida, red buena / modo avión /
//                               cobertura mala: ¿mismo tiempo en el servidor?
//   verificar-deslizamiento-gps — ¿el marcador de jugador desliza entre dos
//                               fijas de GPS, o salta? Sin navegador ni
//                               servidor: corre la función real en Node.

const nombre = process.argv[2] || 'team-relay-cobertura'

const escenarios = {
  'team-relay-cobertura': () => import('./scenarios/team-relay-cobertura.mjs'),
  'jugar-juegos': () => import('./scenarios/jugar-juegos.mjs'),
  'jugar-senales': () => import('./scenarios/jugar-senales.mjs'),
  'jugar-victoria-guardada': () => import('./scenarios/jugar-victoria-guardada.mjs'),
  'solo-screenshot': () => import('./scenarios/solo-screenshot.mjs'),
  'diagnose-tiles': () => import('./scenarios/diagnose-tiles.mjs'),
  'offline-descargado-antes': () => import('./scenarios/offline-descargado-antes.mjs'),
  'album-diseno': () => import('./scenarios/album-diseno.mjs'),
  'auditoria-interfaz': () => import('./scenarios/auditoria-interfaz.mjs'),
  animaciones: () => import('./scenarios/animaciones.mjs'),
  transiciones: () => import('./scenarios/transiciones.mjs'),
  'auditoria-juegos': () => import('./scenarios/auditoria-juegos.mjs'),
  'verificar-deslizamiento-gps': () => import('./scenarios/verificar-deslizamiento-gps.mjs'),
  'partida-justa': () => import('./scenarios/partida-justa.mjs'),
  'jugar-entero': () => import('./scenarios/jugar-entero.mjs'),
}

const cargar = escenarios[nombre]
if (!cargar) {
  console.error(`Escenario desconocido: "${nombre}". Disponibles: ${Object.keys(escenarios).join(', ')}`)
  process.exit(1)
}

const { run } = await cargar()

try {
  const resultado = await run()
  console.log('\n=== RESULTADO ===')
  console.log(JSON.stringify(resultado, null, 2))
} catch (error) {
  console.error('\n=== FALLÓ ===')
  console.error(error)
  process.exit(1)
}
