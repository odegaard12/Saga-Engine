// 27/11/2026 (el organizador: «animaciones más naturales»). Mide en la lógica pura, antes y después:
//  - patinaje del pie apoyado (cm/s en el mundo y px/s en pantalla) andando a 0,8 / 1,4 / 2,2 m/s, a z16/z17,5/z19, a tamaño
//    completo y encogido (0,6, con mucha gente en el halo);
//  - giro con el rumbo bailando quieto (brújula con ruido): grados por segundo que pivota y giros en el sitio;
//  - cuánto se reparte el punto del reposo entre 15 cuerpos (antes respiraban todos a la vez).
// Lo comprueba tests/test_animacion_27_11.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const L = ent.cargar('src/player/avatares3d/mixamo/lodAvatares.ts')
const lat = 42.71
const r1 = (x) => Math.round(x * 10) / 10

const out = { patinaje: {}, giro: {}, reposo: {} }
for (const z of [16, 17.5, 19]) for (const escala of [1, 0.6]) for (const v of [0.8, 1.4, 2.2]) {
  const k = L.alturaVirtualM(z, lat) / L.ESTATURA_REAL_M
  const kVisto = k * escala
  const mpp = L.metrosPorPixel(z, lat)
  // Antes: el ritmo con la escala del zoom (sin el encogido) y la zancada entera.
  const pasoAntes = L.pasoDeMarcha('andar', v, k)
  const uAntes = v / kVisto
  const antes = L.patinajeDelPie(uAntes, pasoAntes, 1) * kVisto
  // Después: el ritmo con el tamaño visto y la zancada recortada.
  const paso = L.pasoDeMarcha('andar', v, kVisto)
  const amp = L.amplitudDelPaso(v, kVisto, paso)
  const despues = L.patinajeDelPie(v / kVisto, paso, amp) * kVisto
  out.patinaje[`z${z}_e${escala}_v${v}`] = {
    antesCmS: Math.round(antes * 100), despuesCmS: Math.round(despues * 100),
    antesPxS: r1(antes / mpp), despuesPxS: r1(despues / mpp), zancada: Math.round(amp * 100) / 100,
  }
}
// Giro quieto con ruido de rumbo (±6° de desviación típica, 5 lecturas por segundo, 30 s), con la regla del motor.
function girar(conMargen) {
  let s = 12345
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const gauss = () => Math.sqrt(-2 * Math.log(azar() + 1e-12)) * Math.cos(2 * Math.PI * azar())
  let heading = Math.PI
  let goal = Math.PI
  let total = 0
  let giros = 0
  let enGiro = 0
  const dt = 1 / 30
  for (let i = 0; i < 30 * 30; i += 1) {
    if (i % 6 === 0) {
      const lectura = Math.PI + (gauss() * 6 * Math.PI) / 180
      goal = conMargen ? L.rumboConMargen(lectura, goal, false) : lectura
    }
    let d = Math.atan2(Math.sin(goal - heading), Math.cos(goal - heading))
    if (enGiro > 0) { enGiro -= dt; continue }
    if (Math.abs(d) > 0.5) { giros += 1; heading = goal; enGiro = 1; continue }
    const rate = Math.min(4.5, 1.8 + Math.abs(d) * 2.6)
    const st = Math.sign(d) * Math.min(Math.abs(d), rate * dt)
    heading += st
    total += Math.abs(st)
  }
  return { gradosPorSegundo: r1((total * 180) / Math.PI / 30), girosEnElSitio: giros }
}
out.giro = { antes: girar(false), despues: girar(true) }
// Reparto del punto del reposo entre 15 cuerpos (0-1): antes todos en 0.
const f = Array.from({ length: 15 }, (_, i) => L.desfaseDeReposo('SIM_' + String(i + 1).padStart(2, '0')))
const media = f.reduce((a, b) => a + b, 0) / f.length
out.reposo = { antes: 0, despues: Math.round(Math.sqrt(f.reduce((a, b) => a + (b - media) ** 2, 0) / f.length) * 100) / 100, distintos: new Set(f.map((x) => Math.round(x * 20))).size }
process.stdout.write(JSON.stringify(out))
