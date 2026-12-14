// 14/12: la tesela de cerca del plan que el service worker da VACÍA (`X-Saga-Tesela`) sale transparente aunque el worker
// sea uno viejo que la da azul al 50 %; una tesela de verdad pasa tal cual. Imprime un JSON; lo mira
// tests/test_mapa_sin_tinte_morado_14_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const AZUL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const FOTO = Buffer.from('foto-de-verdad')

async function main() {
  const e = crearEntorno()
  e.sandbox.atob = atob
  const cerca = e.cargar('src/player/components/mapa/teselasDeCerca.ts')
  const nodos = [0, 1, 2, 3].map((i) => ({ id: i + 1, lat: 40.5 + i * 0.002, lon: -3.5 + i * 0.002 }))
  cerca.fijarTeselasDeCerca(nodos)
  // Una z19 del plan: la del primer nodo.
  const z = 19
  const x = Math.floor(((nodos[0].lon + 180) / 360) * 2 ** z)
  const r = (nodos[0].lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
  const enPlan = cerca.cercaDelPlan(z, x, y)
  const pedir = async (servidor) => {
    e.servidor = servidor
    const { data } = await cerca.cargarDeCerca({ url: `saga-cerca://cerca/${z}/${x}/${y}` }, new AbortController())
    return Buffer.from(data).toString('base64')
  }
  const vaciaDelWorkerViejo = await pedir(
    async () => new Response(Buffer.from(AZUL, 'base64'), { headers: { 'Content-Type': 'image/png', 'X-Saga-Tesela': 'aplazada' } })
  )
  const deVerdad = await pedir(async () => new Response(FOTO, { headers: { 'Content-Type': 'image/jpeg' } }))
  console.log(
    JSON.stringify({
      enPlan,
      vaciaEsLaTransparente: vaciaDelWorkerViejo === cerca.PNG_TRANSPARENTE,
      deVerdadPasa: deVerdad === FOTO.toString('base64'),
    })
  )
}
main().catch((error) => {
  console.error(error)
  process.exit(1)
})
