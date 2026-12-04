// 2/12: la entrada del código de misión. Normalización de lo pegado (formatos raros), enlace de invitación y pistas de fallo.
// Imprime un JSON que comprueba tests/test_entrada_codigo_2_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const sandbox = { console, navigator: {}, URLSearchParams }
sandbox.globalThis = sandbox
const m = crearCargador(sandbox)(path.join(RAIZ, 'frontend', 'src', 'shared', 'pegarCodigo.ts'))

const U = (...cs) => String.fromCharCode(...cs)
const casos = {
  espacios_y_salto: '  Faro-de-Cabo-26 \n',
  tabulador_y_crlf: '\tFaro-de-Cabo-26\r\n',
  etiqueta: 'Clave: Faro-de-Cabo-26',
  etiqueta_igual: 'clave = ACDEF34MQR',
  etiqueta_gallego: 'A clave é ACDEF34MQR',
  frase_con_punto: 'La clave es ACDEF34MQR.',
  mensaje_varias_lineas: 'Hola!\nClave: ACDEF34MQR\nGracias',
  mensaje_sin_etiqueta: 'ACDEF34MQR\nNos vemos',
  minusculas_se_respetan: 'faro-de-cabo-26',
  guion_largo: 'Faro' + U(0x2013) + 'de' + U(0x2014) + 'Cabo' + U(0x2212) + '26',
  espacios_alrededor_del_guion: 'Faro - de - Cabo - 26',
  comillas_curvas: U(0x201c) + 'ACDEF34MQR' + U(0x201d),
  comillas_latinas: U(0xab) + 'ACDEF34MQR' + U(0xbb),
  comilla_inversa: '`ACDEF34MQR`',
  invisibles: 'ACDEF' + U(0x200b) + '34MQR' + U(0xfeff) + U(0xad),
  ancho_completo: U(0xff21, 0xff22, 0xff23, 0xff11, 0xff12, 0xff13),
  nbsp: U(0xa0) + 'ACDEF34MQR' + U(0xa0),
  clave_con_espacios_dentro: 'clave de ria',
  sin_confundir_con_etiqueta: 'clave-ria-26',
  vacio: '',
  nulo: null,
  solo_espacios: ' \n \t ',
}
const salida = { normalizado: {}, tecleado: {}, variantes: {}, enlace: {}, direccion: {}, pista: {} }
for (const [k, v] of Object.entries(casos)) salida.normalizado[k] = m.normalizarCodigo(v)
salida.largoRecortado = m.limpiarCodigoPegado('A'.repeat(100), m.MAX_CLAVE).length
salida.largoSinRecortar = m.normalizarCodigo('A'.repeat(100)).length
salida.limites = [m.MAX_CLAVE, m.MIN_CLAVE]

salida.tecleado.guion = m.normalizarTecleado('AB' + U(0x2013) + 'CD')
salida.tecleado.espacio_final_se_queda = m.normalizarTecleado('Faro ')
salida.tecleado.igual = m.normalizarTecleado('ACDEF')

salida.variantes.con_espacios = m.variantesDeClave('ACDEF GHJKM')
salida.variantes.sin_espacios = m.variantesDeClave('ACDEFGHJKM')

salida.enlace.hash = m.codigoDeEnlace('#clave=ACDEF34MQR', '')
salida.enlace.query = m.codigoDeEnlace('', '?x=1&clave=ACDEF34MQR')
salida.enlace.codificado = m.codigoDeEnlace('#clave=Faro-de-Cabo%2026', '')
salida.enlace.otro_nombre = m.codigoDeEnlace('#codigo=ACDEF34MQR', '')
salida.enlace.sin_clave = m.codigoDeEnlace('#/algo', '?pin=1')
salida.enlace.con_basura = m.codigoDeEnlace('#clave=' + encodeURIComponent('  "ACDEF34MQR"\n'), '')

salida.direccion.query_y_hash = m.direccionSinCodigo('/player/Garza', '?user=Garza&clave=XX', '#clave=YY')
salida.direccion.conserva_otros = m.direccionSinCodigo('/', '?pin=Garza', '#clave=YY&a=1')
salida.direccion.sin_nada = m.direccionSinCodigo('/', '', '')

for (const c of ['ABC', 'ACDEFGHJKM', 'acdefghjkm', 'ACDEF GHJKM', 'ACDEF0HJKM', 'AcDEFGHJKM', 'ACDEFGHJK'])
  salida.pista[c] = m.pistaDeClaveIncorrecta(c)

console.log(JSON.stringify(salida))
