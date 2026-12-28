// Descarga 04/12 (incidente 6.12.23): la barra avanza por bytes recibidos (también dentro de cada lote), dice la velocidad y
// el tiempo que queda, avisa si va lenta, y los lotes a la vez se ajustan al caudal real. Imprime un JSON que comprueba
// tests/test_precalentado_04_12.py.
'use strict'
const { crearEntorno } = require(process.env.RAIZ_PRUEBAS ? process.env.RAIZ_PRUEBAS + '/tests/js/entorno_navegador.cjs' : './entorno_navegador.cjs')
const { ServidorFalso } = require('./servidor_falso.cjs')

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
const FOTO = Buffer.alloc(66000, 7)
function cuerpoDeLote(rutas) {
  const partes = [Buffer.from('SAGT'), u32(rutas.length)]
  for (const r of rutas) {
    const rb = Buffer.from(r), tb = Buffer.from('image/jpeg')
    partes.push(u16(rb.length), rb, u16(tb.length), tb, u32(FOTO.length), FOTO)
  }
  return Buffer.concat(partes)
}
// Una respuesta que llega a trozos de 64 KB cada `msPorTrozo` ms (el enlace lento del origen).
function respuestaLenta(buf, msPorTrozo) {
  let o = 0
  const flujo = new ReadableStream({
    async pull(control) {
      if (o >= buf.length) return control.close()
      await new Promise((r) => setTimeout(r, msPorTrozo))
      control.enqueue(new Uint8Array(buf.subarray(o, o + 65536)))
      o += 65536
    },
  })
  return new Response(flujo, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
}

;(async () => {
  const res = {}
  // 1. Las piezas puras.
  if (!process.env.SOLO_CARGA) {
    const e = crearEntorno()
    const v = e.cargar('src/player/offline/velocidadDeCarga.ts')
    const m = v.crearMedidorDeVelocidad()
    m.registrar(0, 0); m.registrar(1000000, 4000)
    const bps = m.bps(4000)
    const det = v.crearDetectorDeLentitud()
    const lenta = [det(100000, 900000, 0), det(100000, 900000, 10000), det(100000, 900000, 16000), det(900000, 900000, 17000)]
    // Control: origen limitado (el caudal no sube al subir los lotes): sonda +1 y vuelve; no sube más en un minuto.
    const c1 = v.crearControlDeLotes(4)
    const niveles1 = []
    for (let t = 0; t <= 120000; t += 1000) niveles1.push(c1.tick(500000, t))
    // Control: el caudal sube con los lotes: llega al máximo.
    const c2 = v.crearControlDeLotes(4)
    let t2 = 0
    for (; t2 <= 200000; t2 += 1000) c2.tick(150000 * c2.nivel(), t2)
    res.puras = {
      bps,
      lenta,
      origenLimitado: { max: Math.max(...niveles1), final: niveles1[niveles1.length - 1], subioYVolvio: niveles1.includes(5) },
      caudalCrece: c2.nivel(),
      restante: v.restanteSegunVelocidad(5e6, 500000),
      restanteSinVelocidad: v.restanteSegunVelocidad(5e6, null),
    }
  }

  // 2. La carga real del mapa con un origen lento: ¿se mueve la cuenta dentro de un lote?
  {
    const e = crearEntorno()
    // El entorno de pruebas acorta todo temporizador a 200 ms; aquí los tiempos de verdad (parón, tope del lote).
    e.sandbox.setTimeout = (fn, ms, ...resto) => setTimeout(fn, ms, ...resto)
    const mapa = e.cargar('src/player/offline/mapTileCache.ts')
    const srv = new ServidorFalso()
    const stages = [{ id: 1, lat: 42.5, lon: -3.7 }, { id: 2, lat: 42.512, lon: -3.712 }]
    let lotesPedidos = 0
    e.servidor = (url, init) => {
      if (url.pathname.startsWith('/api/teselas/lote/')) {
        lotesPedidos += 1
        const lista = String(url.searchParams.get('t') || '').split(',').filter(Boolean)
        return respuestaLenta(cuerpoDeLote(lista), 60) // ~1 MB/s por lote
      }
      return srv.manejar(url, init)
    }
    const eventos = []
    let parar = false
    const t0 = Date.now()
    const p = mapa.prefetchMissionMapTiles(
      stages,
      (pr) => {
        if (pr.label === 'Mapa offline') eventos.push({ t: Date.now() - t0, done: pr.done, total: pr.total, bps: pr.velocidadBps, restante: pr.restanteMs, lenta: pr.lenta, bytes: pr.bytes })
      },
      { redDeCaminos: false, cancelado: () => parar }
    )
    setTimeout(() => { parar = true }, 6000)
    await p
    // En los primeros 2,5 s ningún lote de 30 teselas (2 MB, ~2 s a este ritmo) se ha cerrado todavía.
    // (se cuenta desde el primer movimiento: con el PC cargado, preparar los lotes puede llevarse un par de segundos)
    const desde = eventos.find((x) => x.done > 0)?.t ?? 0
    const primeros = eventos.filter((x) => x.t < desde + 2400)
    const distintos = new Set(primeros.map((x) => Math.round(x.done * 10) / 10))
    // Hasta que se corta a propósito (a los 6 s los lotes en vuelo se sueltan y su parte proporcional se quita).
    const previos = eventos.filter((x) => x.t < 5500)
    // (la cuenta se ajusta al peso real de una tesela al cerrar el primer lote: un bache de menos de media tesela)
    const monotono = previos.every((x, i) => i === 0 || x.done + 0.5 >= previos[i - 1].done)
    // El rato más largo que la barra pasó sin moverse (de 0,5 s a 5,5 s: ya con lotes en vuelo, aún sin cortar).
    let ultimoCambio = previos.length ? previos[0].t : 0
    let maxSinMoverse = 0
    previos.forEach((x, i) => {
      if (i && Math.abs(x.done - previos[i - 1].done) > 0.05) { maxSinMoverse = Math.max(maxSinMoverse, x.t - ultimoCambio); ultimoCambio = x.t }
    })
    res.carga = {
      maxSinMoverse,
      eventos: eventos.length,
      avancesAntesDelPrimerLote: distintos.size,
      primeraDoneFraccionaria: primeros.some((x) => x.done > 0 && x.done < 30 && !Number.isInteger(x.done)),
      velocidadDicha: eventos.some((x) => typeof x.bps === 'number' && x.bps > 100000),
      restanteDicho: eventos.some((x) => typeof x.restante === 'number' && x.restante > 0),
      sinAvisoDeLentaConBuenaRed: eventos.every((x) => !x.lenta),
      bytesMonotonos: eventos.every((x, i) => i === 0 || (x.bytes || 0) >= (eventos[i - 1].bytes || 0)),
      lotesPedidos,
      monotono,
    }
  }
  console.log(JSON.stringify(res))
  process.exit(0)
})().catch((error) => { console.error(error); process.exit(1) })
