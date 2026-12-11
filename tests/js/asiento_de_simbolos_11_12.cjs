// 11/12/2026: la corrección con que asientoDeSimbolos.ts clava los símbolos levantados a su coordenada (compensacionDeAltura).
// Es geometría pura: el desplazamiento en el suelo (px del mundo) que devuelve el símbolo levantado `h` a la pantalla de su punto.
// Lo comprueba tests/test_fotos_clavadas_11_12.py; el banco real (navegador) es sim/playwright-bench/harness/mapa-jugador/anclaje.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const A = ent.cargar('src/player/components/mapa/asientoDeSimbolos.ts')
const FOV = (2 * Math.atan(0.5)) // 36,87°: el campo de visión vertical por defecto de MapLibre
const vista = (zoom, inclinacion, rumbo = 0) => ({ zoom, inclinacion, rumbo, alto: 664, fov: FOV, centro: { lon: -8.7, lat: 42.6, cotaM: 0 } })
const punto = (dE = 0, dN = 0) => ({ lon: -8.7 + dE / (111320 * Math.cos((42.6 * Math.PI) / 180)), lat: 42.6 + dN / 111320, cotaM: 0 })
const r3 = (x) => Math.round(x * 1000) / 1000
const pxPorM = (z) => (512 * 2 ** z) / (40075016.686 * Math.cos((42.6 * Math.PI) / 180))
const out = {}

// En el centro, con 65°, el desplazamiento es h · tan(inclinación) en el suelo (hacia la cámara: y positiva, al sur) y 0 en x.
{
  const [x, y] = A.compensacionDeAltura(0.5, vista(19.5, 65), punto())
  out.centro = { x: r3(x), y: r3(y), esperado: r3(0.5 * pxPorM(19.5) * Math.tan((65 * Math.PI) / 180)) }
}
// Cenital y en el centro: nada. Cenital y a un lado: hacia el centro del encuadre... al revés: el símbolo levantado se ve hacia
// fuera, así que se le lleva hacia dentro (hacia la cámara, que cae en el centro).
{
  const [cx, cy] = A.compensacionDeAltura(2, vista(17, 0), punto())
  const [lx, ly] = A.compensacionDeAltura(2, vista(17, 0), punto(40, 0))
  out.cenital = { centro: [r3(cx), r3(cy)], aLaDerecha: [r3(lx), r3(ly)] }
}
// Más cerca de la cámara (más al sur con rumbo 0) pide MENOS desplazamiento en el suelo (aunque se vea más grande en pantalla);
// más lejos, más. Y gira con el rumbo (el sur con rumbo 0 es el norte con 180°).
{
  const y = (dN, rumbo = 0) => A.compensacionDeAltura(2, vista(19, 65, rumbo), punto(0, dN))[1]
  out.cercaLejos = { cerca: r3(y(-15)), centro: r3(y(0)), lejos: r3(y(15)) }
  const g0 = A.compensacionDeAltura(2, vista(19, 65, 0), punto(0, -15))
  const g180 = A.compensacionDeAltura(2, vista(19, 65, 180), punto(0, 15))
  out.giro = [r3(g0[0]), r3(g0[1]), r3(g180[0]), r3(g180[1])]
}
// Proporcional a la altura y a los píxeles por metro (zoom).
{
  const a = A.compensacionDeAltura(1, vista(18, 45), punto(5, -8))
  const b = A.compensacionDeAltura(2, vista(18, 45), punto(5, -8))
  const c = A.compensacionDeAltura(1, vista(19, 45), punto(5, -8))
  out.escala = { altura: r3(Math.hypot(...b) / Math.hypot(...a)) }
  out.zoom = r3(Math.hypot(...c) / Math.hypot(...a))
}
process.stdout.write(JSON.stringify(out))
