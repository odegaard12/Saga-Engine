// 02/01: el aviso de que te has salido del camino (`mirarDesvio`), con un punto del GPS por segundo.
const { crearEntorno } = require('./entorno_navegador.cjs')
const G = crearEntorno().cargar('src/player/components/mapa/guia.ts')
/** `tramos`: [segundos, metros al camino al empezar, al acabar, precisión, metros al nodo]. Devuelve en qué segundos avisa. */
function pasear(tramos, nodo = () => 'n1') {
  let estado = null
  let t = 0
  const avisos = []
  for (const [segundos, de, a, precisionM = 6, alNodoM = 400] of tramos)
    for (let i = 0; i < segundos; i += 1, t += 1) {
      const r = G.mirarDesvio(estado, { nodo: nodo(t), metros: de + ((a - de) * i) / segundos, alNodoM, precisionM, ahora: t * 1000 })
      estado = r.estado
      if (r.avisa) avisos.push(t)
    }
  return avisos
}
console.log(
  JSON.stringify({
    porElCamino: pasear([[300, 5, 28]]),
    malCruce: pasear([[60, 5, 5], [100, 5, 125], [300, 125, 480]]),
    dosVeces: pasear([[60, 5, 5], [60, 5, 125], [60, 125, 5], [60, 5, 125]]),
    gpsMalo: pasear([[60, 5, 5], [120, 90, 90, 60]]),
    saltoCorto: pasear([[60, 5, 5], [15, 140, 140], [60, 5, 5]]),
    yaVuelve: pasear([[60, 5, 5], [10, 120, 120], [60, 119, 60]]),
    buscandoLaPegatina: pasear([[60, 5, 5], [120, 70, 90, 6, 80]]),
    nuncaEstuvo: pasear([[300, 200, 300]]),
    otroNodo: pasear([[60, 5, 5], [100, 80, 120]], (t) => (t < 60 ? 'n1' : 'n2')),
  })
)
