// 30/11/2026: el panel arranca siempre en campo en el móvil y no recuerda el modo. Ejecuta lib/modoDelPanel.ts tal cual.
'use strict'

const { crearEntorno } = require('./entorno_navegador.cjs')

const m = crearEntorno().cargar('src/admin/lib/modoDelPanel.ts')
const ventana = (ancha, guardado) => {
  const borradas = []
  return {
    matchMedia: () => ({ matches: ancha }),
    localStorage: { removeItem: (k) => borradas.push(k), getItem: () => guardado },
    borradas,
  }
}
const salida = {}
// Móvil con «editor» atascado de antes: arranca en campo y se borra la clave.
const movil = ventana(false, 'editor')
salida.movilAtascado = m.leerModo(movil)
salida.clavesBorradas = movil.borradas
salida.pc = m.leerModo(ventana(true, 'campo'))
salida.sinMatchMedia = m.leerModo({ localStorage: { removeItem() {} } })
salida.sinAlmacenamiento = m.leerModo({
  matchMedia: () => ({ matches: false }),
  localStorage: { removeItem: () => { throw new Error('bloqueado') } },
})
process.stdout.write(JSON.stringify(salida))
