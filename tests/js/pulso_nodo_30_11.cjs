// 30/11: el aro del nodo en juego (mapa/pulsoDelNodo.ts) con un mapa, un DOM y un reloj falsos. Salida: JSON con los casos.
// Lo que se vigila: el latido NO toca el estilo del mapa (ni setPaintProperty, ni setData, ni setFeatureState, ni repintado) en
// ningún fotograma, y se pausa con la pestaña oculta, con algo encima o con el mapa moviéndose.
const { crearCargador } = require('./cargarTs.cjs')

function entorno({ reducido = false, ahorro = false } = {}) {
  let ahora = 1000
  let hasta = 0
  const temporizadores = new Map()
  let n = 0
  const oyentesDoc = []
  const llamadasAlMapa = { setPaintProperty: 0, setData: 0, setFeatureState: 0, setLayoutProperty: 0, triggerRepaint: 0, setTerrain: 0 }
  const oyentesMapa = new Map()
  const mapa = new Proxy(
    {
      getZoom: () => 17,
      on: (t, f) => { if (!oyentesMapa.has(t)) oyentesMapa.set(t, new Set()); oyentesMapa.get(t).add(f) },
      off: (t, f) => oyentesMapa.get(t)?.delete(f),
    },
    { get: (o, k) => (k in o ? o[k] : k in llamadasAlMapa ? () => { llamadasAlMapa[k]++ } : undefined) }
  )
  const crearElemento = () => {
    const clases = new Set()
    return {
      style: {}, hijos: [], className: '',
      classList: { toggle: (c, v) => (v ? clases.add(c) : clases.delete(c)), contains: (c) => clases.has(c) },
      setAttribute() {}, appendChild(h) { this.hijos.push(h) },
    }
  }
  const document = {
    visibilityState: 'visible',
    createElement: crearElemento,
    addEventListener: (t, f) => oyentesDoc.push([t, f]),
    removeEventListener: (t, f) => { const i = oyentesDoc.findIndex((o) => o[0] === t && o[1] === f); if (i >= 0) oyentesDoc.splice(i, 1) },
  }
  const window = {
    setTimeout: (f, ms) => { n += 1; temporizadores.set(n, [f, ahora + ms]); return n },
    clearTimeout: (id) => temporizadores.delete(id),
    requestAnimationFrame: () => { throw new Error('el latido no necesita requestAnimationFrame') },
    setInterval: () => { throw new Error('el latido no necesita setInterval') },
  }
  const cargar = crearCargador({ window, document })
  const { crearPulsoDelNodo } = cargar('src/player/components/mapa/pulsoDelNodo.ts')
  const marcadores = []
  const p = crearPulsoDelNodo({
    crearMarcador: (el) => { const m = { el, pos: null, quitado: false, setLngLat(x) { this.pos = x }, addTo() {}, remove() { this.quitado = true } }; marcadores.push(m); return m },
    despiertoHasta: () => hasta, ahora: () => ahora, reducido: () => reducido, ahorro: () => ahorro,
  })
  const avanzar = (ms) => {
    ahora += ms
    for (const [id, [f, t]] of [...temporizadores]) if (t <= ahora) { temporizadores.delete(id); f() }
  }
  const disparar = (t) => { for (const f of [...(oyentesMapa.get(t) ?? [])]) f() }
  const cambiarVisibilidad = (v) => { document.visibilityState = v; for (const [t, f] of [...oyentesDoc]) if (t === 'visibilitychange') f() }
  const nodo = { lat: 42.6, lon: -8.7, color: '#38bdf8', ladoPx: (z) => 100 + (z - 17) * 50 }
  return { p, mapa, nodo, llamadasAlMapa, marcadores, temporizadores, oyentesDoc, oyentesMapa, avanzar, disparar, cambiarVisibilidad, despertar: (ms) => { hasta = ahora + ms; p.refrescar() } }
}

const salida = {}
const clases = (e) => ['late', 'pausa', 'ahorro'].filter((c) => e.marcadores[0].el.classList.contains(c))

{ // 10 s de latido a 60 fotogramas por segundo: ninguna llamada al estilo del mapa, ningún bucle de fotogramas
  const e = entorno()
  e.p.poner(e.mapa, e.nodo)
  e.despertar(10000)
  const alEmpezar = clases(e)
  for (let f = 0; f < 600; f++) e.avanzar(16.7)
  const alAcabar = clases(e)
  salida.latido = { alEmpezar, alAcabar, llamadas: { ...e.llamadasAlMapa }, temporizadores: e.temporizadores.size, marcadores: e.marcadores.length, lado: e.marcadores[0].el.style.width, pos: e.marcadores[0].pos }
}
{ // pausas: oculta, cubierta, movimiento; vuelve a latir al quitarlas
  const e = entorno()
  e.p.poner(e.mapa, e.nodo)
  e.despertar(10000)
  const r = {}
  e.cambiarVisibilidad('hidden'); r.oculta = clases(e)
  e.cambiarVisibilidad('visible'); r.visible = clases(e)
  e.p.pausar('cubierta', true); r.cubierta = clases(e)
  e.p.pausar('cubierta', false); r.descubierta = clases(e)
  e.disparar('movestart'); r.mover = clases(e)
  e.disparar('moveend'); r.parado = clases(e)
  e.cambiarVisibilidad('hidden'); e.p.pausar('cubierta', true); e.cambiarVisibilidad('visible'); r.dosMotivos = clases(e)
  e.p.pausar('cubierta', false); r.sinMotivos = clases(e)
  r.llamadas = { ...e.llamadasAlMapa }
  salida.pausas = r
}
{ // «menos movimiento»: nunca late; y el modo ahorro marca la clase
  const e = entorno({ reducido: true })
  e.p.poner(e.mapa, e.nodo); e.despertar(10000)
  const e2 = entorno({ ahorro: true })
  e2.p.poner(e2.mapa, e2.nodo); e2.despertar(10000)
  salida.reducido = clases(e)
  salida.ahorro = clases(e2)
}
{ // idempotente y limpio: poner lo mismo no crea otro marcador; quitar el nodo lo oculta; destruir suelta todo
  const e = entorno()
  e.p.poner(e.mapa, e.nodo); e.p.poner(e.mapa, e.nodo); e.p.poner(e.mapa, { ...e.nodo, lat: 42.7 })
  const r = { marcadores: e.marcadores.length, pos: e.marcadores[0].pos }
  e.p.poner(e.mapa, null); r.oculto = e.marcadores[0].el.style.display
  e.p.poner(e.mapa, e.nodo); r.visibleOtraVez = e.marcadores[0].el.style.display
  e.despertar(10000)
  e.p.destruir()
  r.quitado = e.marcadores[0].quitado
  r.oyentesDoc = e.oyentesDoc.length
  r.oyentesMapa = [...e.oyentesMapa.values()].reduce((a, s) => a + s.size, 0)
  r.temporizadores = e.temporizadores.size
  salida.ciclo = r
}
{ // cambia el zoom: el aro mide lo que el radio real a ese zoom
  const e = entorno()
  e.p.poner(e.mapa, e.nodo)
  const antes = e.marcadores[0].el.style.width
  e.mapa.getZoom = () => 18
  e.disparar('zoom')
  salida.zoom = { antes, despues: e.marcadores[0].el.style.width }
}
process.stdout.write(JSON.stringify(salida))
