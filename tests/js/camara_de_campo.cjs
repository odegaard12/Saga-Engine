// 13/12: la cámara de campo (barra inferior): motivos de fallo, plataforma para las instrucciones del permiso, cortes
// seguidos y la miniatura de la última foto. Vuelca un JSON para tests/test_camara_de_campo_13_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const SRC = path.join(RAIZ, 'frontend', 'src', 'player')
const { crearCargador } = require('./cargarTs.cjs')

const cargar = crearCargador({ Math, Number, String, Array, Set, Map, Boolean, Object, JSON, Infinity, Error, RegExp }, {
  externo: (n) => {
    throw new Error('import no permitido en un módulo puro: ' + n)
  },
})
const F = cargar(path.join(SRC, 'utils', 'fallosDeCamara.ts'))
const V = cargar(path.join(SRC, 'components', 'fotoDelVisor.ts'))

const out = {}
out.fallos = Object.fromEntries(
  ['NotAllowedError', 'SecurityError', 'PermissionDeniedError', 'NotReadableError', 'TrackStartError', 'AbortError',
    'NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError', 'TypeError', undefined].map((n) => [String(n), F.falloDeCamara(n)])
)
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'
out.plataformas = {
  iphone: F.plataformaDe(IPHONE, 5),
  android: F.plataformaDe(ANDROID, 5),
  ipadComoMac: F.plataformaDe(MAC, 5),
  mac: F.plataformaDe(MAC, 0),
  vacio: F.plataformaDe('', 0),
}
// Tres cortes a los pocos instantes cuentan 1, 2, 3; una cámara que aguantó 10 s empieza otra vez.
let c = 0
const cuenta = []
for (const vida of [200, 300, 400, 10_000, 100]) {
  c = F.cortesTrasCorte(c, vida)
  cuenta.push(c)
}
out.cortes = { cuenta, maximo: F.CORTES_SEGUIDOS_MAXIMOS }

const prueba = (o) => ({ id: 'a', user: 'u', lat: 0, lon: 0, created_at: 1, image_url: '', ...o })
out.ultima = {
  vacia: V.ultimaFotoParaLaCamara([]),
  conMiniatura: V.ultimaFotoParaLaCamara([prueba({ id: 'x', thumbnail_url: '/api/m/x', image_url: '/api/f/x' })])?.miniatura,
  sinMiniatura: V.ultimaFotoParaLaCamara([prueba({ id: 'y', image_url: '/api/f/y' })])?.miniatura,
  pendienteGrande: V.ultimaFotoParaLaCamara([prueba({ id: 'z', image_url: 'data:image/jpeg;base64,AAAA' })]),
  laPrimera: V.ultimaFotoParaLaCamara([prueba({ id: 'nueva', thumbnail_url: '/n' }), prueba({ id: 'vieja', thumbnail_url: '/v' })])?.foto.id,
}
process.stdout.write(JSON.stringify(out))
