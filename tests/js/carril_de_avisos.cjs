// 30/11: el carril de avisos del mapa (player/ui/logicaCarrilDeAvisos.ts): prioridad, grupos y tope. Salida: JSON.
// Lo comprueba tests/test_carril_de_avisos.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ Math, Number, String, Array, Set, Map, Boolean, Object, JSON })
const C = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'ui', 'logicaCarrilDeAvisos.ts'))
const P = C.PRIORIDAD_EN_CARRIL
const R = C.GRUPO_SIN_RED
const a = (id, prioridad, grupo) => ({ id, prioridad, grupo })

const out = {}
// El caso de la captura del organizador: sin cobertura (chip) + faltan personajes sin red -> una sola línea.
out.capturaSinRed = C.repartirCarril([a('personajes', P.personajes, R), a('cobertura', P.cobertura, R)])
// Con red, faltan personajes y el chip dice otra cosa (sincronizando): los dos, el chip arriba.
out.conRed = C.repartirCarril([a('personajes', P.personajes), a('cobertura', P.cobertura)])
// La caja de lo guardado y el chip dicen «sin cobertura»: sale la caja; el chip, cuando ella se cierre.
out.guardadoYChip = C.repartirCarril([a('cobertura', P.cobertura, R), a('lo-guardado', P.loGuardado, R)])
out.trasCerrarGuardado = C.repartirCarril([a('cobertura', P.cobertura, R)])
// Todo a la vez, llegado en cualquier orden: lo que pide una acción arriba y como mucho MAX_EN_CARRIL.
const todos = [
  a('personajes', P.personajes), a('cobertura', P.cobertura, R), a('carteles', P.carteles), a('tiempo', P.tiempo),
  a('sin-espacio', P.sinEspacio), a('lo-guardado', P.loGuardado, R), a('fotos-fallidas', P.fotosFallidas),
  a('nodos-no-aceptados', P.nodosNoAceptados),
]
out.todos = C.repartirCarril(todos)
out.todosAlReves = C.repartirCarril([...todos].reverse())
out.todosSinTope = C.repartirCarril(todos, 99)
// Se va el de arriba: sube el siguiente que esperaba.
out.seVaUno = C.repartirCarril(todos.filter((x) => x.id !== 'sin-espacio'))
out.vacio = C.repartirCarril([])
out.topeCero = C.repartirCarril(todos, 0)
// Misma prioridad: orden estable por id (no baila entre pintadas).
out.empate = [C.repartirCarril([a('b', 5), a('a', 5)]), C.repartirCarril([a('a', 5), a('b', 5)])]
out.max = C.MAX_EN_CARRIL
out.prioridades = P
out.reservaMovil = C.RESERVA_DERECHA_MOVIL
out.separacion = C.SEPARACION_CARRIL
console.log(JSON.stringify(out))
