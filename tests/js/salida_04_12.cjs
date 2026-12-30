// 04/12: el código de salida en el móvil, sin red (offline/salidaLocal.ts) y la copia de la configuración con la cortina
// puesta (shared/offlinePublicConfig.ts). La huella se calcula aquí igual que en el servidor (PBKDF2-SHA256).
// Comprobaciones en tests/test_salida_js_04_12.py.
const path = require('path')
const nodeCrypto = require('crypto')
const { crearCargador } = require('./cargarTs.cjs')

const SRC = path.resolve(__dirname, '..', '..', 'frontend', 'src')

function almacen() {
  const d = new Map()
  return { getItem: (k) => (d.has(k) ? d.get(k) : null), setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) }
}

;(async () => {
  const localStorage = almacen()
  const ctx = { console, crypto: nodeCrypto.webcrypto, TextEncoder, localStorage, Date, JSON }
  ctx.globalThis = ctx
  ctx.window = ctx
  const cargar = crearCargador(ctx)
  const S = cargar(path.join(SRC, 'player', 'offline', 'salidaLocal.ts'))
  const sal = '0123456789abcdef0123456789abcdef'
  const clave = { s: sal, h: nodeCrypto.pbkdf2Sync('482913', Buffer.from(sal, 'hex'), 150000, 32, 'sha256').toString('hex'), i: 150000 }
  const t0 = Date.now()
  const r = {
    bueno: await S.comprobarCodigoDeSalida('482 913', clave),
    msPorComprobacion: Date.now() - t0,
    malo: await S.comprobarCodigoDeSalida('482914', clave),
    corto: await S.comprobarCodigoDeSalida('12', clave),
    sinClave: await S.comprobarCodigoDeSalida('482913', null),
    antes: S.salidaLocalDada(clave),
  }
  S.marcarSalidaLocal(clave)
  r.despues = S.salidaLocalDada(clave)
  // 29/12: caduca. En el móvil donde se probó días antes tiene que volver a salir la cortina.
  r.esaTarde = S.salidaLocalDada(clave, Date.now() + 9 * 3600000)
  r.otroDia = S.salidaLocalDada(clave, Date.now() + 24 * 3600000)
  r.otraMision = S.salidaLocalDada({ ...clave, h: 'ff' + clave.h.slice(2) })

  // La copia de la config: con la salida en el futuro NO vale (hay que preguntar), sin cortina vale 5 min.
  const C = cargar(path.join(SRC, 'shared', 'offlinePublicConfig.ts'))
  let pedidas = 0
  const pedir = async () => { pedidas += 1; return { mission_launch_at: new Date(Date.now() + 3 * 86400000).toISOString() } }
  C.cachePublicConfig({ mission_launch_at: new Date(Date.now() + 3 * 86400000).toISOString() })
  await C.pedirConfigConCache(pedir)
  r.conCortinaPide = pedidas
  C.cachePublicConfig({ mission_launch_at: new Date(Date.now() - 3600000).toISOString() })
  pedidas = 0
  await C.pedirConfigConCache(pedir)
  r.sinCortinaPide = pedidas
  process.stdout.write(JSON.stringify(r))
})().catch((e) => {
  process.stderr.write(String((e && e.stack) || e))
  process.exit(1)
})
