// 15/12/2026 (revisión de las franjas): una foto lejos no aparta a nadie (sólo quien pisa su huella sale de ella) y un corro encadenado y
// estirado en el que nadie se pisa no encoge (encoger sólo quita lo que el reparto añade). Lo comprueba tests/test_franjas_revision_15_12.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const ent = crearEntorno()
const F = ent.cargar('src/player/posicion/fuentePosicion.ts')
const yo = { lat: 42.71, lon: -3.69 }
const kLon = 111320 * Math.cos((yo.lat * Math.PI) / 180)
const en = (e, n) => ({ lat: yo.lat + n / 111320, lon: yo.lon + e / kLon })
const mayor = (m) => Math.max(0, ...[...m.values()].map((a) => Math.hypot(a.este, a.norte)))

// tú en medio de dos a 1 m; la foto, 300 m al sur
const dos = [{ id: 'n', real: en(0, 1) }, { id: 's', real: en(0, -1) }]
const conFotoLejos = F.separarPorFranjas(yo, dos, 7, [{ ...en(0, -300), radioM: 3 }])
const sinFoto = F.separarPorFranjas(yo, dos, 7, [])
// una cadena de 10 hacia el este, cada uno a 6,95 m del anterior (con la separación de 7, casi sin pisarse): mide 69,5 m, más que el corro
const cadena = Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, real: en(6.95 * (i + 1), 0) }))
const escCadena = F.escalasDeCorros(yo, cadena, 7, { radioM: 20, t: 1 })
// y 14 en 2 m: sí encogen
const quince = Array.from({ length: 14 }, (_, i) => ({ id: 'j' + i, real: en(Math.cos(i) * 2, Math.sin(i * 1.7) * 2) }))
const escDenso = F.escalasDeCorros(yo, quince, 7, { radioM: 10, t: 1 })
process.stdout.write(JSON.stringify({
  fotoLejosMayorM: mayor(conFotoLejos),
  sinFotoMayorM: mayor(sinFoto),
  cadenaMinima: Math.min(1, ...escCadena.values()),
  densoMinima: Math.min(1, ...escDenso.values()),
}))
