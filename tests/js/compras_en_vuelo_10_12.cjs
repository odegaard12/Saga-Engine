// 10/12: dos toques casi a la vez en «Comprar» no apuntan dos compras (ni de la misma pieza ni de dos distintas).
// Vuelca un JSON para tests/test_tienda_10_12.py.
const path = require('path')
const { crearCargador } = require('./cargarTs.cjs')

const memoria = new Map()
let maxVivas = 0
const localStorage = {
  getItem: (k) => (memoria.has(k) ? memoria.get(k) : null),
  setItem: (k, v) => {
    memoria.set(k, String(v))
    if (k.startsWith('saga:compras:')) maxVivas = Math.max(maxVivas, JSON.parse(v).length)
  },
  removeItem: (k) => memoria.delete(k),
}
const ventana = {
  localStorage,
  setTimeout,
  clearTimeout,
  dispatchEvent: () => true,
  addEventListener() {},
  removeEventListener() {},
}
const cargar = crearCargador({
  Math, Number, String, Array, Set, Map, Boolean, Object, JSON, Infinity, Error, Date, Promise,
  window: ventana, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail } },
  AbortController, console, setTimeout, clearTimeout,
})
const D = cargar(path.join('src', 'player', 'avatares3d', 'mixamo', 'desbloqueosTienda.ts'))

const estado = D.normalizarDesbloqueos({
  activos: true,
  libres: [],
  bloqueados: ['item:paraguas', 'item:sombrero'],
  mios: [],
  nuevos: [],
  reglas: [],
  estrellas: { saldo: 10, ganadas: 10, extra: 0, gastadas: 0, por_nodo: 1, precios: { 'item:paraguas': 4, 'item:sombrero': 4 } },
})
D.guardarCopia('U', estado)

;(async () => {
  const [a, b, c] = await Promise.all([
    D.comprarSinRed('U', 'item:paraguas'),
    D.comprarSinRed('U', 'item:paraguas'),
    D.comprarSinRed('U', 'item:sombrero'),
  ])
  console.log(JSON.stringify({ detalles: [a.detalle, b.detalle, c.detalle], maxVivas }))
})()
