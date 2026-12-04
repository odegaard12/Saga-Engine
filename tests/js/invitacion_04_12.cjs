// 04/12: enlace de invitación del panel (frontend/src/admin/lib/invitacion.ts). Lo lee la MISMA función que la pantalla
// de la clave del jugador (codigoDeEnlace, shared/pegarCodigo.ts). Imprime un JSON que comprueba
// tests/test_invitacion_04_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console, URLSearchParams, encodeURIComponent, decodeURIComponent }
sandbox.globalThis = sandbox
const cargar = crearCargador(sandbox)
const inv = cargar(path.join(RAIZ, 'frontend', 'src', 'admin', 'lib', 'invitacion.ts'))
const pegar = cargar(path.join(RAIZ, 'frontend', 'src', 'shared', 'pegarCodigo.ts'))

function almacen() {
  const d = new Map()
  return { getItem: (k) => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) }
}

const ORIGEN = 'https://saga.example.org/'
const claves = ['KX3TQ7DMAA', 'a&b=c#d+e%f', 'clave con espacio', 'ñandú-ÁÉ/?x', 'ACDE FGHJ KM', '"ENTRECOMILLAS"', '  BORDES12  ']
const salida = { casos: [] }
for (const clave of claves) {
  const enlace = inv.enlaceDeInvitacion(ORIGEN, clave)
  const hash = enlace.slice(enlace.indexOf('#'))
  salida.casos.push({
    clave,
    enlace,
    // Lo que hace la pantalla del jugador al abrirlo: codigoDeEnlace(location.hash, location.search).
    leida: pegar.codigoDeEnlace(hash, ''),
    viaja: inv.viajaBien(clave, enlace),
    // Y la dirección queda limpia tras leerla.
    limpia: pegar.direccionSinCodigo('/', '', hash),
  })
}
salida.sinClave = inv.enlaceDeInvitacion('https://saga.example.org', '')
salida.texto = inv.textoDeInvitacion(inv.enlaceDeInvitacion(ORIGEN, 'KX3TQ7DMAA'), 'KX3TQ7DMAA', 'Ruta de febrero')

const a = almacen()
salida.estados = {}
salida.estados.sinClave = inv.estadoDeLaClave(false, '', a).estado
salida.estados.desconocida = inv.estadoDeLaClave(true, 'h1', a).estado
inv.recordarClave('KX3TQ7DMAA', 'h1', true, a)
salida.estados.vale = inv.estadoDeLaClave(true, 'h1', a)
salida.estados.cambiada = inv.estadoDeLaClave(true, 'h2', a)
inv.olvidarClave(a)
salida.estados.olvidada = inv.estadoDeLaClave(true, 'h1', a).estado
inv.anotarPuerta({ activa: true, huella: 'h9', nombre: 'X' }, a)
salida.puerta = inv.leerPuerta(a)
console.log(JSON.stringify(salida))
