// 10/12: la etiqueta «cómo la conseguiste» de las piezas ya tuyas (es y gl). Vuelca un JSON para tests/test_tienda_10_12.py.
const path = require('path')
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ Math, Number, String, Array, Set, Map, Boolean, Object, JSON, Infinity, Error, Date, Promise })
const D = cargar(path.join('src', 'player', 'avatares3d', 'mixamo', 'desbloqueosTienda.ts'))
const d = D.normalizarDesbloqueos({
  activos: true,
  libres: ['item:cinta'],
  bloqueados: ['item:paraguas', 'item:boina', 'item:casco', 'item:sueste', 'item:monteira', 'item:sombrero'],
  mios: ['item:paraguas', 'item:boina', 'item:casco', 'item:monteira'],
  nuevos: [],
  reglas: [
    { id: 'r1', cuando: { tipo: 'nodo', nodo: '101' }, da: ['item:boina'], texto: 'Completar el nodo «Paso»' },
    { id: 's1', cuando: { tipo: 'secreto', nodo: '9' }, da: ['item:monteira'], texto: 'Secreto: completar un nodo escondido «Cofre»' },
  ],
  fuentes: { 'item:paraguas': 'compra', 'item:boina': 'regla:r1', 'item:casco': 'admin', 'item:monteira': 'regla:s1' },
})
const f = (k, i) => D.comoLaTienes(d, k, i)
const apagado = D.normalizarDesbloqueos({ activos: false, libres: [], bloqueados: [], mios: [], nuevos: [], reglas: [] })
console.log(JSON.stringify({
  es: ['item:paraguas', 'item:boina', 'item:casco', 'item:monteira', 'item:cinta', 'item:sueste'].map((k) => f(k, 'es')),
  gl: ['item:paraguas', 'item:boina', 'item:casco', 'item:cinta'].map((k) => f(k, 'gl')),
  apagado: D.comoLaTienes(apagado, 'item:cinta', 'es'),
}))
