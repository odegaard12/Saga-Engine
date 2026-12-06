// 05/12: la ventanita de «crear nodo aquí» del panel (frontend/src/admin/lib/nodoPorCrear.ts), tal cual, transpilada.
// Abre, elige o no tipo, cancela o confirma, y cuenta cuántas veces se habría creado un nodo. Lo lee
// tests/test_crear_nodo_en_mapa_05_12.py.
'use strict'

const { crearCargador } = require('./cargarTs.cjs')

const m = crearCargador()('src/admin/lib/nodoPorCrear.ts')

function caso(pasos) {
  const creados = []
  const crear = (lat, lon, tipo) => creados.push({ lat, lon, tipo })
  let pendiente = null
  for (const paso of pasos) {
    if (paso === 'abrir') pendiente = { lat: 42.6, lon: -8.7, clientX: 300, clientY: 400, tipo: null }
    else if (paso === 'cancelar') pendiente = null // X, Escape, pulsar fuera y «Descartar»: cancelPendingCreateNode
    else if (paso === 'confirmar') {
      m.confirmarNodoPorCrear(pendiente, crear)
      pendiente = null
    } else if (paso.startsWith('tipo:')) pendiente = { ...pendiente, tipo: paso.slice(5) }
  }
  return { creados, abierta: pendiente !== null }
}

console.log(
  JSON.stringify({
    tipos: m.TIPOS_DE_NODO_NUEVO.map((t) => t.id),
    abrirYCancelar: caso(['abrir', 'cancelar']),
    elegirYCancelar: caso(['abrir', 'tipo:qr', 'cancelar']),
    confirmarSinTipo: caso(['abrir', 'confirmar']),
    confirmarConTipo: caso(['abrir', 'tipo:llegada', 'confirmar']),
    confirmarSinAbrir: caso(['confirmar']),
  })
)
