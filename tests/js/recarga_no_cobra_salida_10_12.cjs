// 10/12/2026: recargar la página a mitad de un reto no cobra la salida pendiente si la página vuelve a cargar enseguida,
// aunque el jugador tarde en reabrir el reto. Lo lanza tests/test_recarga_no_cobra_salida_10_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')
const cargar = crearCargador({ console, Math, Number, String, Array, Object, JSON, Date })
const S = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'hooks', 'salidasDeLaApp.ts'))
const p = { desde: 1000, motivo: 'salio_app' }
// El reto se reabre a los 60 s de irse; la página recargada empezó a cargar a los `carga` ms.
const t = (carga) => S.salidaPendienteQueCuenta(p, 61_000, carga == null ? carga : 1000 + carga)
process.stdout.write(
  JSON.stringify({
    recargaLentaReabreTarde: t(10_000),
    recargaCorta: t(3_000),
    recargaQueTardoMucho: t(S.RECARGA_RAPIDA_MS),
    abrirDeNuevo: t(null),
    sinIndicar: t(undefined),
  })
)
