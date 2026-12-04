// 2/12: pintarRadiosDeEntrada (mapa/radiosDeEntrada.ts) con un mapa de mentira: el mismo dibujo dos veces NO vuelve a llamar a
// `setData` (cada llamada rehace teselas y repinta todo el mapa con relieve); un dibujo distinto, o una fuente nueva (estilo
// rehecho), si. Salida: JSON con las cuentas.
const { crearCargador } = require('./cargarTs.cjs')
const nada = () => {}
const window = { addEventListener: nada, removeEventListener: nada, matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null, setItem: nada }, setTimeout, clearTimeout }
const document = { addEventListener: nada, removeEventListener: nada, createElement: () => ({ getContext: () => null, style: {} }), documentElement: { classList: { contains: () => false } }, visibilityState: 'visible' }
const cargar = crearCargador({ window, document, navigator: { onLine: true }, localStorage: window.localStorage })
const { pintarRadiosDeEntrada, FUENTE_RADIOS_2D, FUENTE_HILOS_2D } = cargar('src/player/components/mapa/radiosDeEntrada.ts')

function mapaFalso() {
  const llamadas = { radios: 0, hilos: 0, capas: 0 }
  const fuentes = {
    [FUENTE_RADIOS_2D]: { setData: () => { llamadas.radios++ } },
    [FUENTE_HILOS_2D]: { setData: () => { llamadas.hilos++ } },
  }
  const visibilidad = {}
  const mapa = {
    getSource: (id) => fuentes[id],
    getLayer: () => true,
    getLayoutProperty: (id) => visibilidad[id],
    setLayoutProperty: (id, _p, v) => { visibilidad[id] = v; llamadas.capas++ },
  }
  return { mapa, llamadas, fuentes }
}
const nodo = (n, estado = 'pendiente') => ({ lat: 40.5 + n * 0.001, lon: -3.5, radio: 25, estado, siguiente: n === 1, tipo: 'checkpoint', sitio: { lat: 40.5 + n * 0.001, lon: -3.5001 } })
const salida = {}
{
  const { mapa, llamadas } = mapaFalso()
  const nodos = [nodo(0, 'actual'), nodo(1), nodo(2)]
  for (let i = 0; i < 6; i++) pintarRadiosDeEntrada(mapa, nodos, true) // 6 repintados identicos (cerrar hojas, 2D/3D, zoom)
  salida.iguales = { ...llamadas }
  pintarRadiosDeEntrada(mapa, [nodo(0, 'hecho'), nodo(1, 'actual'), nodo(2)], true) // el nodo en juego cambia
  salida.tras_cambio = { ...llamadas }
}
{
  const a = mapaFalso()
  const nodos = [nodo(0, 'actual'), nodo(1)]
  pintarRadiosDeEntrada(a.mapa, nodos, true)
  const b = mapaFalso() // estilo rehecho: fuentes nuevas, hay que volver a rellenarlas
  pintarRadiosDeEntrada(b.mapa, nodos, true)
  salida.fuente_nueva = { a: { ...a.llamadas }, b: { ...b.llamadas } }
}
{
  const { mapa, llamadas } = mapaFalso()
  pintarRadiosDeEntrada({ ...mapa, getSource: () => undefined }, [nodo(0, 'actual')], true) // el estilo aun no esta: no revienta
  salida.sin_fuente = { ...llamadas }
}
process.stdout.write(JSON.stringify(salida))
