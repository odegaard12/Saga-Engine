// 07/12/2026, auditoría de la cola y del registro del jugador: escenarios con el entorno de navegador de mentira
// (entorno_navegador.cjs). Los comprueba tests/test_auditoria_cola_registro_7_12.py.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')

function movil() {
  const e = crearEntorno()
  const srv = new ServidorFalso()
  e.servidor = (url, init) => srv.manejar(url, init)
  const cola = e.cargar('src/player/offline/cola.ts')
  return { e, srv, cola }
}

/* El disco lleno avisa AL CONFIRMAR la transacción: `put` contesta bien y la transacción se aborta sin guardar nada.
   Encolar tiene que decir que NO se guardó (si no, el nodo sale como hecho y no sube nunca). */
async function cuotaAlConfirmar() {
  const m = movil()
  m.e.cuota.idbCommitFalla = true
  let lanzo = ''
  try {
    await m.cola.encolar({ user: 'A', type: 'node_completed', payload: { code: 'OK' }, node_id: '1' })
  } catch (error) {
    lanzo = String((error && error.name) || error)
  }
  m.e.cuota.idbCommitFalla = false
  const pendientesTrasFallo = await m.cola.contarPendientes('A')
  await m.cola.encolar({ user: 'A', type: 'node_completed', payload: { code: 'OK' }, node_id: '1' })
  return { lanzo, pendientesTrasFallo, pendientesDespues: await m.cola.contarPendientes('A') }
}

async function main() {
  const salida = {}
  for (const [nombre, fn] of Object.entries({ cuotaAlConfirmar })) {
    try {
      salida[nombre] = await fn()
    } catch (error) {
      salida[nombre] = { __error: String((error && error.stack) || error) }
    }
  }
  process.stdout.write(JSON.stringify(salida))
  process.exit(0)
}

main()
