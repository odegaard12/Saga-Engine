// 27/11: pegar un código. La limpieza de lo pegado y el botón «Pegar» con y sin permiso del portapapeles. Imprime un
// JSON que comprueba tests/test_ui_pasada_27_11.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

function cargarCon(navigator) {
  const sandbox = { console, navigator }
  sandbox.globalThis = sandbox
  return crearCargador(sandbox)(path.join(RAIZ, 'frontend', 'src', 'shared', 'pegarCodigo.ts'))
}

async function main() {
  const m = cargarCon({})
  const salida = {
    limpio: [
      m.limpiarCodigoPegado('  RIA2026 \n', 16),
      m.limpiarCodigoPegado('\tclave de ria\r\n', 16),
      m.limpiarCodigoPegado('\u00a0ABC\u200b', 16),
      m.limpiarCodigoPegado('A  B', 16),
      m.limpiarCodigoPegado('ABCDEFGHIJKLMNOPQRST', 16),
      m.limpiarCodigoPegado(null, 16),
      m.limpiarCodigoPegado(' \n ', 16),
    ],
  }
  salida.sinApi = await m.leerCodigoDelPortapapeles(16)
  salida.conPermiso = await cargarCon({ clipboard: { readText: async () => ' 1234 \n' } }).leerCodigoDelPortapapeles(16)
  salida.sinPermiso = await cargarCon({
    clipboard: {
      readText: async () => {
        throw new Error('NotAllowedError')
      },
    },
  }).leerCodigoDelPortapapeles(16)
  console.log(JSON.stringify(salida))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
