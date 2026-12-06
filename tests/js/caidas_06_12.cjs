// 06/12: el servidor inalcanzable (bloqueo de IPs en días de partido) sólo da cortes por tiempo. Salida: JSON.
const path = require('path')
const vm = require('vm')
const RAIZ = path.resolve(__dirname, '..', '..')
const { transpilar } = require('./cargarTs.cjs')

function cargar(rel, extra) {
  const m = { exports: {} }
  vm.runInNewContext(transpilar(path.join(RAIZ, 'frontend', 'src', rel)), { module: m, exports: m.exports, Math, Number, ...extra })
  return m.exports
}

let t = 1_000_000
const R = cargar('player/offline/redEstado.ts', { navigator: { onLine: true }, Date: { now: () => t }, TypeError })
const corte = () => R.notarFalloDePeticion(Object.assign(new Error('corte'), { name: 'AbortError' }))
const r = {}
R.olvidarEstadoDeRed()
corte()
r.unCorte = R.sinRedAhora()
t += 5_000
corte()
r.dosJuntos = R.sinRedAhora() // dos peticiones del arranque que se cortan a la vez: no es «sin servidor»
t += 25_000
corte()
r.racha = R.sinRedAhora()
r.rachaVaAlMovil = R.sinCoberturaAhora()
t += 60_000
r.entreReintentos = R.sinRedAhora() // 60 s sin nada nuevo: la ventana larga lo cubre
r.nodoEntreReintentos = R.sinCoberturaAhora() // y un nodo ganado ahora va directo al móvil, sin esperar otro corte
R.notarRedOk()
r.trasExito = R.sinRedAhora()
r.recuperada = R.consumirRedRecuperada()
corte()
t += 25_000
r.unoTrasExito = R.sinRedAhora() // la racha empezó de cero con el éxito
const C = cargar('player/offline/estadoDeCobertura.ts', {})
r.textos = { es: C.TEXTOS_DE_COBERTURA.es.sinServidor, gl: C.TEXTOS_DE_COBERTURA.gl.sinServidor }
// «Todo subido»: una sola vez, sólo tras haber avances esperando sin red.
{
  let habia = false
  const dichos = []
  const secuencia = [null, C.estadoDeCobertura(true, 0), C.estadoDeCobertura(true, 2), C.estadoDeCobertura(false, 2),
    C.estadoDeCobertura(false, 1), null, null, C.estadoDeCobertura(false, 1), null]
  for (const nuevo of secuencia) {
    const t = C.trasLaCaida(habia, nuevo)
    habia = t.esperando
    dichos.push(t.todoSubido)
  }
  r.todoSubido = dichos
  r.textoSubido = [C.TEXTOS_DE_COBERTURA.es.todoSubido, C.TEXTOS_DE_COBERTURA.gl.todoSubido]
}
{
  const P = cargar('player/components/textosDePantallas.ts', {}).TEXTOS_DE_PANTALLAS
  r.final = ['es', 'gl'].map((l) => [P[l].final.sinServidor('12:05'), P[l].final.sinCobertura('12:05'), P[l].final.llegasteTexto,
    P[l].final.salirSinConfirmar, P[l].avance.misionSinRed])
}
{
  const S = cargar('admin/lib/porSubir.ts', {})
  r.porSubir = [S.textoPorSubir(0), S.textoPorSubir(1), S.textoPorSubir(3), S.avisoPorSubirAlCerrar([]),
    S.avisoPorSubirAlCerrar([{ nombre: 'Ana', n: 2 }, { nombre: 'Luis', n: 1 }])]
}
const E = cargar('player/offline/equipoPorDiferencias.ts', {})
r.resumen = [E.resumenDeAvancesDelEquipo(['Ana » 3']), E.resumenDeAvancesDelEquipo(['A', 'B', 'C', 'D', 'E'])]
console.log(JSON.stringify(r))
