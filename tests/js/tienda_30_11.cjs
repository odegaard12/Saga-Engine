// La tienda nueva (30/11) en Node: monedero sin red, estilos por personaje, packs y camino de premios. Vuelca un JSON
// para tests/test_tienda_30_11.py.
const path = require('path')
const { crearCargador } = require('./cargarTs.cjs')

const cargar = crearCargador({ Math, Number, String, Array, Set, Map, Boolean, Object, JSON, Infinity, Error, Date, Promise })
const MIX = path.join('src', 'player', 'avatares3d', 'mixamo')
const C = cargar(path.join(MIX, 'catalogo.ts'))
const M = cargar(path.join(MIX, 'monedero.ts'))
const D = cargar(path.join(MIX, 'desbloqueosTienda.ts'))
const out = {}

const estado = (extra = {}) =>
  D.normalizarDesbloqueos({
    activos: true,
    libres: [],
    bloqueados: ['estilo:2', 'estilo:3', 'item:casco', 'ropa:9', 'item:sueste', 'item:monteira'],
    mios: [],
    nuevos: [],
    reglas: [
      { id: 'c3', cuando: { tipo: 'estrellas_ganadas', n: 3 }, da: ['estilo:1'] },
      { id: 'c9', cuando: { tipo: 'estrellas_ganadas', n: 9 }, da: ['estilo:11'] },
      { id: 'g', cuando: { tipo: 'juego_grupo' }, da: ['item:casco'] },
      { id: 's', cuando: { tipo: 'secreto', nodo: 'n9' }, da: ['item:monteira'] },
      { id: 'r', cuando: { tipo: 'nodos', n: 3 }, da: ['item:sueste'] },
    ],
    estrellas: { saldo: 4, ganadas: 2, extra: 2, gastadas: 0, por_nodo: 1, precios: { 'estilo:2': 3, 'estilo:3': 3, 'ropa:9': 2 } },
    ...extra,
  })

// --- monedero ---
const d = estado()
const c1 = { id: 'u:1', clave: 'estilo:2', precio: 3, ms: 1 }
const m0 = M.monedero(d, [], 0)
const m1 = M.monedero(d, [c1], 2) // compró 3 sin red y ganó 2 nodos sin subir
const m2 = M.monedero(d, [c1, { id: 'u:2', clave: 'estilo:3', precio: 3, ms: 2 }], 0)
out.monedero = { m0, m1, m2 }
out.puede = { justo: M.puedeComprar(m0, 4), pasa: M.puedeComprar(m0, 5), cero: M.puedeComprar(m0, 0), trasCompras: M.puedeComprar(m2, 1) }

// --- resolver compras: confirmada, devuelta, perdida, viva ---
const conRespuesta = estado({ compras: { 'u:1': 'ok', 'u:2': 'precio_cambiado' } })
const r = M.resolverCompras(conRespuesta, [c1, { id: 'u:2', clave: 'estilo:3', precio: 3, ms: 2 }, { id: 'u:3', clave: 'ropa:9', precio: 2, ms: 3 }, { id: 'u:4', clave: 'ropa:9', precio: 2, ms: 4 }], new Set(['u:4']))
out.resolver = { confirmadas: r.confirmadas.map((x) => x.id), devueltas: r.devueltas.map((x) => [x.compra.id, x.motivo]), vivas: r.vivas.map((x) => x.id) }
out.sinCola = M.resolverCompras(d, [c1]).vivas.length
out.porMios = M.resolverCompras(estado({ mios: ['estilo:2'] }), [c1]).confirmadas.length
const conC = M.conCompras(d, [c1])
out.conCompras = { libre: !D.estaBloqueada(conC, 'estilo:2'), otraSigue: D.estaBloqueada(conC, 'estilo:3') }
out.packConfirmado = M.resolverCompras(estado({ mios: ['ropa:9', 'estilo:3'] }), [{ id: 'p', clave: 'pack:x', precio: 4, ms: 1, claves: ['ropa:9', 'estilo:3'] }]).confirmadas.length

// --- camino y procedencia ---
const camino = M.caminoDePremios(estado({ mios: ['estilo:1'] }), 4)
out.camino = camino.map((p) => [p.n, p.alcanzado, p.confirmado])
out.siguiente = M.siguientePremio(camino)?.n ?? null
out.procedencia = ['item:casco', 'item:monteira', 'item:sueste', 'ropa:9'].map((k) => M.procedenciaDe(d, k))

// --- estilos por personaje ---
out.estilos = C.ESTILOS_DE_ROPA.length
out.noValen = C.ESTILOS_QUE_NO_VALEN
out.todosLosPatronesEnSombreador = C.ESTILOS_DE_ROPA.every((e) => e.patron in C.PATRON_EN_SOMBREADOR)
const malos = Object.entries(C.ESTILOS_QUE_NO_VALEN).flatMap(([mx, ps]) =>
  C.ESTILOS_DE_ROPA.map((e, i) => [mx, i, e.patron]).filter(([, , p]) => ps.includes(p))
)
out.noSeOfrecen = malos.every(([mx, i]) => !C.estiloValePara(mx, i))
out.seGuardadoSePintaLiso = malos.every(([mx, i]) => C.estiloQueSePinta({ mx, est: i }) === 0)
out.lisaSiempre = C.MX_IDS.every((mx) => C.estiloValePara(mx, 0))
const conEstilo = C.aspectoAParts({ mx: 'Ch01', top: 0, pants: 10, hair: 4, shoes: 1, est: 2, sole: 2, items: {} })
out.parts = conEstilo
out.vuelta = C.partsAAspecto(conEstilo)
out.sinEstiloIgualQueAntes = JSON.stringify(C.aspectoAParts({ mx: 'Ch01', top: 0, pants: 10, hair: 4, shoes: 0, items: {} }))
out.rechaza = {
  estiloFuera: C.partsAAspecto({ mx: 'Ch01', est: C.ESTILOS_DE_ROPA.length }) === null,
  suelaFuera: C.partsAAspecto({ mx: 'Ch01', sole: C.COLORES_DE_CALZADO.length }) === null,
}
out.clavesConEstilo = D.clavesDeAspecto(C.partsAAspecto(conEstilo))

// --- packs ---
out.packs = Object.fromEntries(C.CONJUNTOS.filter((c) => c.pack).map((c) => [c.pack, D.clavesDeConjunto(c)]))
out.precioDePack = [D.precioDePack([2, 2, 3]), D.precioDePack([4]), D.precioDePack([1])]
// Nada en el mismo sitio: cada pack pone como mucho un complemento por hueco y ninguna mano dos veces.
out.packsSinChoques = C.CONJUNTOS.every((c) => {
  const a = C.aplicarConjunto({ mx: 'Ch01', top: 0, pants: 0, hair: 0, shoes: 0, items: {} }, c)
  return Object.keys(a.items).length === c.items.length && C.manosOcupadas(a.items).size <= 2
})
const dPack = estado({ estrellas: { saldo: 9, ganadas: 0, extra: 9, gastadas: 0, por_nodo: 1, precios: { 'ropa:9': 2, 'estilo:11': 4, 'item:sueste': 4 } }, bloqueados: ['ropa:9', 'estilo:11'] })
const lluvia = C.CONJUNTOS.find((c) => c.pack === 'lluvia')
out.packLluvia = D.packDe(dPack, lluvia)

out.complementosNoValen = Object.entries(C.COMPLEMENTOS_QUE_NO_VALEN).every(([mx, cs]) => cs.every((c) => !C.complementoValePara(mx, c)))
out.packsConComplementosQueValen = C.CONJUNTOS.filter((c) => c.pack).every((c) => C.MX_IDS.every((mx) => c.items.every((i) => C.complementoValePara(mx, i) && !C.EN_REVISION.has(i))))
console.log(JSON.stringify(out))
