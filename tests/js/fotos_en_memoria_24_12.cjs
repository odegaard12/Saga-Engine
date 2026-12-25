// 24/12: las fotos pendientes no se quedan enteras en memoria: el mapa lleva su miniatura y el visor lee la entera del
// móvil sólo mientras se mira. Con el gancho y el visor de verdad. Comprobaciones en tests/test_cola_y_fotos_24_12.py.
'use strict'
process.env.NODE_ENV = 'production'
const { crearEntorno } = require('./entorno_navegador.cjs')
const { vestirNavegador } = require('./minidom.cjs')
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const ENTERA = 'data:image/jpeg;base64,' + 'A'.repeat(4000)
const MINI = 'data:image/jpeg;base64,BB'

const e = crearEntorno()
const { doc, React, createRoot } = vestirNavegador(e)
e.servidor = (url) => (url.pathname === '/api/field-proofs' ? new Response('{"proofs":[]}', { headers: { 'content-type': 'application/json' } }) : null)
const lf = e.cargar('src/player/offline/localFirst.ts')
let lecturas = 0
const leerTodas = lf.listarFotosPendentes
lf.listarFotosPendentes = (...a) => ((lecturas += 1), leerTodas(...a))
const { useFotosDeCampo } = e.cargar('src/player/hooks/useFotosDeCampo.ts')
const { FieldPhotoViewer } = e.cargar('src/player/components/FieldPhotoViewer.tsx')

let v = {}
function Pantalla() {
  const fotos = useFotosDeCampo('A')
  const [abierto, setAbierto] = React.useState(false)
  v = { fotos, setAbierto }
  return React.createElement(FieldPhotoViewer, { proofs: abierto ? fotos.todas : [], viewerUser: 'A', open: abierto, onClose() {}, onDelete() {} })
}
const imagen = () => doc.querySelector('img')?.getAttribute('src') ?? null

;(async () => {
  createRoot(doc.body.appendChild(doc.createElement('div'))).render(React.createElement(Pantalla))
  await esperar(100)
  const id = await lf.saveOfflinePhoto({ user: 'A', image_data_url: ENTERA, miniatura_data_url: MINI, lat: 1, lon: 2 })
  for (let i = 0; i < 4; i++) await v.fotos.repasarPendientes('A') // el ciclo de 30 s, cuatro vueltas
  await esperar(50)
  const r = { lecturas, lista: v.fotos.pendientes.map((f) => [f.image_url === '', f.thumbnail_url === MINI, f.status]) }
  v.setAbierto(true)
  await esperar(400)
  r.visor = imagen() === ENTERA ? 'entera' : imagen() === MINI ? 'miniatura' : imagen()
  r.entera = (await lf.enteraDeLaPendiente(id)) === ENTERA
  // Llega otra foto y esa lectura falla (iPhone, al volver de segundo plano): sigue lo pintado y en el ciclo siguiente están las dos.
  const otra = await lf.saveOfflinePhoto({ user: 'A', image_data_url: ENTERA, miniatura_data_url: MINI, lat: 1, lon: 2 })
  e.cuota.idbGetAllFalla = true
  r.trasUnaLecturaFallida = []
  for (let i = 0; i < 2; i++) {
    await v.fotos.repasarPendientes('A')
    await esperar(50)
    r.trasUnaLecturaFallida.push(v.fotos.pendientes.length)
  }
  await lf.borrarFotoPendente(id)
  await lf.borrarFotoPendente(otra)
  await v.fotos.repasarPendientes('A')
  await esperar(50)
  r.alBorrarla = v.fotos.pendientes.length
  process.stdout.write(JSON.stringify(r), () => process.exit(0))
})().catch((x) => { console.error(x); process.exit(1) })
