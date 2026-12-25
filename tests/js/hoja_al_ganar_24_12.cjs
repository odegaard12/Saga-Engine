// 24/12: al ganar un minijuego la hoja se queda en ESE nodo hasta que se cierra. Con la hoja, el envío y la cola de verdad.
// Uso: node tests/js/hoja_al_ganar_24_12.cjs <nodo siguiente | ultimo> [atras | repetir | historia]
// Comprobaciones en tests/test_hoja_al_ganar_24_12.py.
'use strict'
process.env.NODE_ENV = 'production'
const path = require('path')
const { crearEntorno } = require('./entorno_navegador.cjs')
const { vestirNavegador } = require('./minidom.cjs')
const RAIZ = path.resolve(__dirname, '../..')
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

const e = crearEntorno()
const { doc, React, createRoot } = vestirNavegador(e)
const w = e.sandbox
w.navigator.onLine = false

const etapas = require(path.join(RAIZ, 'sim/playwright-bench/harness/juegos/etapas.json'))
const [siguiente = 'logic_circuit', cierre] = process.argv.slice(2)
const nodo = (clave, id) => ({ ...structuredClone(etapas[clave].stage), id })
const stages = siguiente === 'ultimo' ? [nodo('place_mosaic', 501)] : [nodo('place_mosaic', 501), nodo(siguiente, 502)]

const { InteractionSheet } = e.cargar('src/player/components/InteractionSheet.tsx')
const { enviarCodigo } = e.cargar('src/player/avance/enviarCodigo.ts')
const { mapaCubierto } = e.cargar('src/player/hooks/useCubreElMapa.ts')
const { gestorDePantalla } = e.cargar('src/player/hooks/useWakeLock.ts')
const { getQueuedOfflineEvents } = e.cargar('src/player/offline/missionPack.ts')
const { tiempoDelNodo } = e.cargar('src/player/nodeClock.ts')

// El mosaico ya resuelto y guardado: al abrir la hoja se gana solo, como al colocar la última pieza.
const resolverMosaico = () => e.local.setItem('saga:partida:place_mosaic_tablero:ANA:501', JSON.stringify({ order: [...Array(16).keys()], giros: Array(16).fill(0), moves: 20, phase: 'success', intento: 0 }))
resolverMosaico()
// Diez minutos de total y dos en este nodo.
e.local.setItem('saga:nodo-abierto:ANA:501', String(Date.now() - 120_000))
let vista = {}
function Juego() {
  const [payload, setPayload] = React.useState({ user: 'ANA', display_name: 'Ana', level: 0, finished: false, stages, current_stage: stages[0], live_status: { total_time_ms: 600_000 } })
  const [abierta, setAbierta] = React.useState(true)
  const [enviando, setEnviando] = React.useState(false)
  const candado = React.useRef(false)
  const actual = payload.finished ? null : payload.stages[payload.level] || payload.current_stage || null
  vista = { payload, setPayload, abierta, setAbierta }
  return React.createElement(InteractionSheet, {
    open: abierta, user: 'ANA', currentStage: actual, helperText: '', submitting: enviando,
    onClose: () => { if (!enviando) setAbierta(false) },
    onSubmitCode: (code, timeSpentMs, penaltyMs, aMano, mantenerHoja) => enviarCodigo({
      payload, currentStage: actual, esColeccionable: false, claveDelNodo: String(actual?.id ?? ''), candado,
      setSubmitting: setEnviando, setSubmitError() {}, cerrarHoja: () => setAbierta(false), sumarAlMarcador() {}, ponerPartidaSinServidor: setPayload,
      refrescarPartida: async () => payload, aviso() {}, pantalla() {},
    }, { code, timeSpentMs, penaltyMs, aMano, mantenerHoja }),
    onShowHistory() {}, totalTimeMs: payload.live_status?.total_time_ms || 0, appPosition: { lat: 40.5, lon: -3.5 }, appAccuracy: 8,
  })
}
const texto = (n) => (n.nodeType === 3 ? n.data : n.tagName === 'STYLE' ? '' : n.childNodes.map(texto).join(' ')).replace(/\s+/g, ' ')
const boton = (re) => doc.querySelectorAll('button').find((b) => re.test(b.textContent) || re.test(b.getAttribute('aria-label') || ''))
const foto = () => ({
  nivel: vista.payload.level, terminada: vista.payload.finished, abierta: vista.abierta, mapaTapado: mapaCubierto(), pantallaEncendida: gestorDePantalla().estado().usos,
  continuar: Boolean(boton(/continuar/i)), superado: /superado/i.test(texto(doc.body)),
})
/** Espera a que pase, no un rato fijo: con el ordenador cargado, el rato fijo no llegaba. */
async function hasta(que) {
  for (const limite = Date.now() + 20_000; !que() && Date.now() < limite; ) await esperar(40)
  await esperar(300) // y lo que venga detrás
}
const ganado = () => vista.payload?.level === 1 && boton(/continuar/i)
const enElMapa = () => !mapaCubierto() && gestorDePantalla().estado().usos === 0
/** ¿La ficha del «?» de la barra ofrece la historia? (la app enseñaría la de su nodo actual, que al ganar ya es el siguiente) */
async function ofreceHistoria() {
  boton(/gu[ií]a de este juego/i).click()
  await esperar(400)
  return Boolean(boton(/historia/i))
}

;(async () => {
  createRoot(doc.body.appendChild(doc.createElement('div'))).render(React.createElement(Juego))
  await hasta(ganado)
  await esperar(700) // si saltase solo al siguiente, ya habría saltado
  const r = { alGanar: foto(), reloj: texto(doc.querySelector('.mg-reloj')).trim(), total: Math.round((vista.payload.live_status?.total_time_ms || 0) / 1000) }
  if (cierre === 'historia') {
    r.historiaAlGanar = await ofreceHistoria()
    boton(/continuar/i)?.click()
    await hasta(enElMapa)
    vista.setAbierta(true)
    await hasta(() => boton(/gu[ií]a de este juego/i))
    r.historiaEnElSiguiente = await ofreceHistoria()
    return process.stdout.write(JSON.stringify(r), () => process.exit(0))
  }
  if (cierre === 'atras') vista.setAbierta(false) // lo que hace PlayerApp con el Atrás de Android
  else boton(/continuar/i)?.click()
  await hasta(() => !vista.abierta && foto().superado)
  r.alCerrar = foto()
  await hasta(enElMapa)
  r.despues = foto()
  if (cierre === 'repetir') {
    // El servidor lo rechaza o el organizador reinicia: hay que ganarlo otra vez, y tiene que contar.
    resolverMosaico()
    vista.setPayload((p) => ({ ...p, level: 0, finished: false, current_stage: stages[0] }))
    await esperar(100)
    vista.setAbierta(true)
    await hasta(ganado)
    r.alRepetir = foto()
  } else if (cierre) {
    // El nodo siguiente se abre y se cierra sin jugarlo: no se ha superado nada.
    vista.setAbierta(true)
    await hasta(() => boton(/^\s*(cerrar|×)/i))
    boton(/^\s*(cerrar|×)/i).click()
    await hasta(() => !vista.abierta)
    r.sinJugar = foto()
  }
  const cola = await getQueuedOfflineEvents('ANA')
  r.cola = cola.map((x) => `${x.type}:${x.node_id}`)
  r.relojDelSiguiente = Math.round(tiempoDelNodo('ANA', '502'))
  process.stdout.write(JSON.stringify(r), () => process.exit(0))
})().catch((x) => { console.error(x); process.exit(1) })
