// 2/12: cuándo se dibuja la escena de la tienda (avatares3d/mixamo/reposoDeEscena.ts). Salida: JSON con los casos.
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({})
const { hayMovimiento, hayQueDibujar, VIGILIA_MS, LATIDO_DE_SEGURIDAD_MS } = cargar('src/player/avatares3d/mixamo/reposoDeEscena.ts')
const quieto = { ahora: 10000, vigilHasta: 0, ultimoDibujo: 9900, arrastrando: false, velocidad: 0, pulsoDeGiro: false, zoomEnCurso: false, gestos: 0, volviendoAlFrente: false }
const con = (c) => ({ ...quieto, ...c })
const salida = {
  VIGILIA_MS, LATIDO_DE_SEGURIDAD_MS,
  reposo: [hayMovimiento(quieto), hayQueDibujar(quieto, false)],
  // con dibujos cada 30 ms durante 60 s en reposo: ¿cuántos dibujos?
  dibujosEnUnMinutoQuieto: (() => { let n = 0, ult = 0; for (let t = 0; t < 60000; t += 30) { if (hayQueDibujar(con({ ahora: t + 5000, ultimoDibujo: ult }), false)) { n++; ult = t + 5000 } } return n })(),
  latidoDeSeguridad: hayQueDibujar(con({ ultimoDibujo: 10000 - LATIDO_DE_SEGURIDAD_MS }), false),
  mirada: hayQueDibujar(quieto, true),
  dedo: hayMovimiento(con({ arrastrando: true })),
  inercia: [hayMovimiento(con({ velocidad: 0.5 })), hayMovimiento(con({ velocidad: -0.5 })), hayMovimiento(con({ velocidad: 0.01 }))],
  giroCorto: hayMovimiento(con({ pulsoDeGiro: true })),
  zoom: hayMovimiento(con({ zoomEnCurso: true })),
  gesto: hayMovimiento(con({ gestos: 1 })),
  volviendo: hayMovimiento(con({ volviendoAlFrente: true })),
  vigilia: [hayMovimiento(con({ vigilHasta: 10000 + VIGILIA_MS })), hayMovimiento(con({ vigilHasta: 9999 }))],
}
process.stdout.write(JSON.stringify(salida))
