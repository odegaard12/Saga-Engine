// 07/12/2026: pegatinas con código más largo (SAGA + 6..16 al azar). Recibe por SAGA_CODIGOS un JSON
// {"<largo>": {nodo para el móvil, codigo}}; lo comprueba tests/test_codigos_largos_pegatinas_07_12.py.
'use strict'

const path = require('path')
const { crearEntorno, FRONT } = require('./entorno_navegador.cjs')
const { randomFillSync } = require('crypto')
const requerir = require('module').createRequire(path.join(FRONT, 'package.json'))

async function main() {
  const entrada = JSON.parse(process.env.SAGA_CODIGOS || '{}')
  const e = crearEntorno()
  const mp = e.cargar('src/player/offline/missionPack.ts')
  const cl = e.cargar('src/player/offline/clasificarQr.ts')
  const gen = e.cargar('src/shared/qrPayload.ts')
  const React = requerir('react')
  const { renderToStaticMarkup } = requerir('react-dom/server')
  const { QRCodeSVG } = requerir('qrcode.react')
  const modulos = (texto) =>
    Number(
      /viewBox="0 0 (\d+)/.exec(
        renderToStaticMarkup(React.createElement(QRCodeSVG, { value: texto, level: 'H', minVersion: 2, marginSize: 4 }))
      )[1]
    ) - 8

  const salida = { generador: {}, movil: {}, qr: {} }
  for (const largo of [6, 8, 10, 12, 16, 40, 0, 3]) {
    const p = gen.generarPayloadQr((b) => randomFillSync(b), largo)
    salida.generador[largo] = {
      largo: p.length - 4,
      formatoOk: /^SAGA[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]+$/.test(p),
      avisos: gen.revisarPayloadQr(p, { titulo: 'Fuente', indice: 3, id: 12 }),
    }
    salida.qr[largo] = modulos(p)
  }
  salida.generador.porDefecto = gen.generarPayloadQr((b) => randomFillSync(b)).length - 4
  for (const [largo, { nodo, codigo }] of Object.entries(entrada)) {
    const resto = codigo.slice(4).replace(/(.{4})/g, '$1-').replace(/-$/, '')
    const agrupado = codigo.slice(0, 4) + '-' + resto
    const formas = [
      codigo,
      codigo.toLowerCase(),
      agrupado,
      agrupado.toLowerCase().replace(/-/g, ' '),
      codigo.slice(0, -1),
      codigo + 'X',
    ]
    const huella = cl.huellaQr(nodo)
    salida.movil[largo] = []
    for (const forma of formas) {
      const r = await mp.advanceLocalProgress({
        payload: { user: 'A', level: 0, stages: [nodo] },
        currentStage: nodo,
        code: forma,
      })
      salida.movil[largo].push({ forma, nodoOk: r.ok, clasifica: cl.esDeLaHuella(forma, huella) })
    }
  }
  process.stdout.write(JSON.stringify(salida))
  process.exit(0)
}

main().catch((error) => {
  process.stdout.write(JSON.stringify({ __error: String((error && error.stack) || error) }))
  process.exit(0)
})
