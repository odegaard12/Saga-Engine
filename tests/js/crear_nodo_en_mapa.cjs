// La ventanita «¿Qué va aquí?» del panel (frontend/src/admin/lib/{nodoPorCrear,tipoDeNodo}.ts), tal cual, transpiladas.
// Cuenta cuántas veces se habría creado un nodo y mira que cambiar de tipo no pisa lo que ya estaba escrito. Lo lee
// tests/test_crear_nodo_en_mapa_05_12.py.
'use strict'

const { crearCargador } = require('./cargarTs.cjs')

// El código de respaldo de un nodo nuevo sale al azar del generador del navegador.
const cargar = crearCargador({ crypto: globalThis.crypto })
const m = cargar('src/admin/lib/nodoPorCrear.ts')
const { etapaConTipo } = cargar('src/admin/lib/tipoDeNodo.ts')

function creados(pendiente, tipo) {
  const lista = []
  const creo = m.confirmarNodoPorCrear(pendiente, tipo, (lat, lon, t) => lista.push({ lat, lon, tipo: t }))
  return { creo, lista }
}

const propio = { id: 'n1', index: 0, title: 'La fuente', content: 'Mira detrás.', config: {} }
const nuevo = { id: 'local-1', index: 3, title: 'Nuevo nodo 4', content: '', config: {} }
const resumen = (s) => ({ titulo: s.title, texto: s.content, tipo: s.game_type })

console.log(
  JSON.stringify({
    tipos: m.TIPOS_DE_NODO_NUEVO.map((t) => t.id),
    sinAbrir: creados(null, 'qr'),
    enElMapa: creados({ lat: 42.6, lon: -3.7, clientX: 300, clientY: 400 }, 'llegada'),
    sinSitio: creados({ clientX: 300, clientY: 400 }, 'minijuego'),
    propioAColeccionable: resumen(etapaConTipo(propio, 'coleccionable')),
    propioALlegada: resumen(etapaConTipo(propio, 'llegada')),
    nuevoAColeccionable: resumen(etapaConTipo(nuevo, 'coleccionable')),
    llegadaYLuegoColeccionable: resumen(etapaConTipo(etapaConTipo(nuevo, 'llegada'), 'coleccionable')),
  })
)
