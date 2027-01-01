// 4/12: los juegos de grupo ligeros sin React (player/minigames/families/grupo/grupo.ts). Salida: JSON.
// Lo comprueba tests/test_juegos_grupo.py: los mismos mensajes, huellas y dados que el servidor para las mismas claves,
// los papeles de la cadena (con ausentes) y la partida de Contrabando contada igual.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ Math, Number, String, Array, Object, JSON, TextEncoder, Uint8Array, Uint32Array, DataView, parseInt, Boolean })
const G = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'minigames', 'families', 'grupo', 'grupo.ts'))

const arg = JSON.parse(process.argv[2] || '{}')
const claves = arg.claves || []
const out = {}
out.mensajes = claves.map((c) => [0, 1, 2].map((r) => G.mensajeDe(c, r)))
out.dados = claves.map((c) => [0, 1, 2, 3].map((r) => G.dadosDe(c, r, 3)))
out.huellas = (arg.huellas || []).map(([sal, msg]) => G.huellaDe(sal, msg))
const cadena = (arg.cadena || []).map((id) => ({ id, nombre: id }))
out.roles = [0, 1, 2].map((r) => cadena.map((m) => G.rolDe(cadena, m.id, r, arg.ausentes || [])))
const config = { cadena, huellas: arg.config_huellas || {}, huellas_de: arg.config_huellas_de }
out.comprueba = (arg.tecleados || []).map(([r, t, aus]) => G.comprobar(config, r, t, aus || []))
out.puede = (arg.puede || []).map(([quien, r, aus]) => G.puedeComprobar(config, quien, r, aus))
out.palabras = (arg.palabras || []).map(([equipo, ids, aus]) => G.palabraDelGrupo(equipo, ids, aus))
// Contrabando: tres dudas sobre una mesa de tres con dos dados (ni apostador ni retador pierden fuera de turno).
let e = G.dudoInicial({ mesa: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], dados: 2 }, [])
for (const d of arg.log || []) e = G.aplicarDuda(e, d)
out.vivos = e.vivos
out.ganadores = G.ganadoresDe(e)
out.terminado = G.terminado(e, arg.rondas_max || 10)
out.pierde = G.quienPierde(5, 4, 0, 1) + ',' + G.quienPierde(3, 4, 0, 1)
out.evidencia = G.evidenciaDudo(e, 1000).grupo
// 6/12: Contrabando con quien deja la mesa (máscara) y los tres juegos nuevos.
let m = G.dudoInicial({ mesa: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], dados: 2 }, [])
m = G.aplicarDuda(m, [-1, -1, -1, -1, 0, G.mascaraDe([{ id: 'a' }, { id: 'b' }, { id: 'c' }], ['c'])])
out.vivosConMascara = m.vivos
const aus = arg.ausentes || []
out.fragmentos = claves.map((c) => [0, 1, 2].map((r) => G.fragmentoDe(c, r, 4)))
out.codigosTramo = claves.map((c) => [0, 1, 2, 3, 4].map((t) => G.codigoDeTramo(c, t)))
out.teclistas = [0, 1, 2].map((r) => G.teclistaDe(cadena, r, aus))
out.dictan = [0, 1, 2].map((r) => G.dictanEn(cadena, r, aus))
out.corredores = [0, 1, 2, 3].map((t) => G.corredorDe(cadena, t, aus))
if (arg.a && arg.b) out.distancia = G.distanciaM(arg.a, arg.b)
if (arg.codigo_huellas) out.trozos = (arg.trozos || []).map(([r, mi, t]) => G.trozoCorrecto({ huellas: arg.codigo_huellas }, r, mi, t))
if (arg.relevo_huellas) out.tramoDel = (arg.codigos || []).map((c) => G.tramoDelCodigo({ tramos: arg.n_tramos, huellas: arg.relevo_huellas }, c))
process.stdout.write(JSON.stringify(out))
