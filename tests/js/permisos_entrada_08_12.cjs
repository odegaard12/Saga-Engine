// 08/12: las reglas de los permisos en la entrada (hooks/permisosDeEntrada.ts). Imprime un JSON que comprueba tests/test_permisos_entrada_08_12.py.
const path = require('path')
const RAIZ = path.resolve(__dirname, '..', '..')
const { crearCargador } = require('./cargarTs.cjs')

const cargar = crearCargador({ console, Math, Date })
const m = cargar(path.join(RAIZ, 'frontend', 'src', 'player', 'hooks', 'permisosDeEntrada.ts'))

const base = { velo: false, prologo: false, prepCerrada: false, finished: false, pendientes: true, yaPreguntado: false }

const salida = {
  estados: ['granted', 'prompt', 'denied', undefined, 'otra'].map((e) => m.estadoDelPermisoGps(e)),
  // En silencio (volver a la app, 90 s, reintento) sólo con el permiso dado o sin forma de saberlo; con un toque, siempre.
  silencio: ['concedido', 'desconocido', 'pendiente', 'denegado'].map((p) => m.puedePedirLaPosicion(p, true)),
  toque: ['concedido', 'desconocido', 'pendiente', 'denegado'].map((p) => m.puedePedirLaPosicion(p, false)),
  // El encuadre: sin permiso no se espera a un fix que no va a llegar; con permiso y buscando, hasta el tope.
  gpsAlDia: {
    sinPermisoBuscando: m.gpsAlDiaTrasMs(1300, true, 'pendiente'),
    denegadoBuscando: m.gpsAlDiaTrasMs(1300, true, 'denegado'),
    concedidoBuscando: m.gpsAlDiaTrasMs(1300, true, 'concedido'),
    concedidoBuscandoTope: m.gpsAlDiaTrasMs(8000, true, 'concedido'),
    concedidoConFix: m.gpsAlDiaTrasMs(1300, false, 'concedido'),
    muyPronto: m.gpsAlDiaTrasMs(500, false, 'concedido'),
  },
  // 13/12: lo sin contestar (cámara/movimiento sin pedir o pidiéndose, ubicación en «prompt») retiene el velo; lo ya dado o denegado no.
  porPedir: {
    todoSinPedir: m.quedanPermisosPorPedir({ camara: 'idle', movimiento: 'idle', gps: 'pendiente' }),
    pidiendo: m.quedanPermisosPorPedir({ camara: 'ok', movimiento: 'pidiendo', gps: 'concedido' }),
    soloUbicacion: m.quedanPermisosPorPedir({ camara: 'ok', movimiento: 'ok', gps: 'pendiente' }),
    todoDado: m.quedanPermisosPorPedir({ camara: 'ok', movimiento: 'ok', gps: 'concedido' }),
    denegados: m.quedanPermisosPorPedir({ camara: 'error', movimiento: 'error', gps: 'denegado' }),
    sinSaber: m.quedanPermisosPorPedir({ camara: 'ok', movimiento: 'ok', gps: 'desconocido' }),
  },
  veloConTarjeta: {
    retiene: m.veloPuedeRetirarse({ ready: true, eleccionBloquea: false, mapaListo: true, gpsAlDia: true, tarjetaRetiene: true }),
    sinTarjeta: m.veloPuedeRetirarse({ ready: true, eleccionBloquea: false, mapaListo: true, gpsAlDia: true, tarjetaRetiene: false }),
  },
  velo: {
    mapaYEncuadre: m.veloPuedeRetirarse({ ready: true, eleccionBloquea: false, mapaListo: true, gpsAlDia: true }),
    sinMapa: m.veloPuedeRetirarse({ ready: true, eleccionBloquea: false, mapaListo: false, gpsAlDia: true }),
    sinEncuadre: m.veloPuedeRetirarse({ ready: true, eleccionBloquea: false, mapaListo: true, gpsAlDia: false }),
    eligiendoPersonaje: m.veloPuedeRetirarse({ ready: true, eleccionBloquea: true, mapaListo: true, gpsAlDia: true }),
    sinPartida: m.veloPuedeRetirarse({ ready: false, eleccionBloquea: false, mapaListo: false, gpsAlDia: false }),
  },
  // La tarjeta dentro del juego: una vez.
  tarjeta: {
    primeraVez: m.tarjetaEnElJuego(base),
    yaContesto: m.tarjetaEnElJuego({ ...base, yaPreguntado: true }),
    conElVelo: m.tarjetaEnElJuego({ ...base, velo: true }),
    conElPrologo: m.tarjetaEnElJuego({ ...base, prologo: true }),
    cerrada: m.tarjetaEnElJuego({ ...base, prepCerrada: true }),
    nadaPendiente: m.tarjetaEnElJuego({ ...base, pendientes: false }),
    partidaTerminada: m.tarjetaEnElJuego({ ...base, finished: true }),
    conUnRetoAbierto: m.tarjetaEnElJuego({ ...base, retoAbierto: true }),
  },
  unoALaVez: [m.puedePedirOtroPermiso(false), m.puedePedirOtroPermiso(true)],
}
console.log(JSON.stringify(salida))
