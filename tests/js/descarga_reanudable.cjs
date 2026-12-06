// 7/12: la foto entera se baja en trozos con `Range` y una descarga cortada se retoma. Carga el .ts real contra un servidor
// de mentira que sabe de `Range`, `If-Range`, ETag y cortes. Imprime un JSON que comprueba tests/test_descarga_reanudable_js.py.
'use strict'
const { crearEntorno } = require('./entorno_navegador.cjs')

const MB = 1024 * 1024
const TROZO = 512 * 1024

/** Un «JPEG» de n bytes: empieza en FFD8 y acaba en FFD9, y el medio lleva la versión (para ver si se mezclan). */
function foto(n, version) {
  const b = Buffer.alloc(n, version.charCodeAt(0))
  b[0] = 0xff
  b[1] = 0xd8
  b[n - 2] = 0xff
  b[n - 1] = 0xd9
  return b
}

/** Servidor de una foto. `fallaEn`: números de petición (1, 2...) que no llegan; `sinRange`: contesta siempre entera. */
function servidor(estado) {
  return (url, init) => {
    estado.n += 1
    const h = new Headers(init.headers || {})
    estado.vistas.push({ range: h.get('range'), ifRange: h.get('if-range'), carga: h.get('x-saga-carga') })
    if (estado.fallaEn.has(estado.n)) return null
    const cuerpo = estado.cuerpo
    const base = { 'Content-Type': 'image/jpeg', ETag: estado.etag, 'Accept-Ranges': 'bytes' }
    const rango = /^bytes=(\d+)-(\d+)$/.exec(h.get('range') || '')
    const valeIfRange = !h.get('if-range') || h.get('if-range') === estado.etag || estado.ignoraIfRange
    if (!rango || estado.sinRange || !valeIfRange) {
      return new Response(cuerpo, { status: 200, headers: { ...base, 'Content-Length': String(cuerpo.length) } })
    }
    const a = Number(rango[1])
    const b = Math.min(Number(rango[2]), cuerpo.length - 1)
    if (a >= cuerpo.length) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + cuerpo.length } })
    let parte = cuerpo.subarray(a, b + 1)
    if (estado.trozoCorto === estado.n) parte = parte.subarray(0, parte.length - 10)
    return new Response(parte, {
      status: 206,
      headers: { ...base, 'Content-Range': `bytes ${a}-${b}/${cuerpo.length}`, 'Content-Length': String(b - a + 1) },
    })
  }
}

function nuevo(opciones = {}) {
  const e = crearEntorno()
  const estado = { n: 0, vistas: [], fallaEn: new Set(), cuerpo: foto(opciones.bytes || Math.round(1.3 * MB), 'A'), etag: '"v1"', ...opciones }
  estado.fallaEn = new Set(opciones.fallaEn || [])
  e.servidor = servidor(estado)
  const m = e.cargar('src/player/offline/descargaReanudable.ts')
  return { e, estado, m }
}

const igual = (blob, buf) => blob.arrayBuffer().then((a) => Buffer.compare(Buffer.from(a), buf) === 0)
const partesGuardadas = async (e) => {
  const c = await e.caches.open('saga-foto-partes-v1')
  return (await c.keys()).length
}
const URL_FOTO = '/api/field-proofs/p1/image?v=abc'

;(async () => {
  const res = {}

  // 1. Sin cortes: 3 trozos de 512 KB, con X-Saga-Carga y Range, y la foto igual al original.
  {
    const { e, estado, m } = nuevo()
    const f = await m.descargarEnTrozos(URL_FOTO)
    res.entera = {
      peticiones: estado.n,
      rangos: estado.vistas.map((v) => v.range),
      carga: estado.vistas.every((v) => v.carga === '1'),
      igual: await igual(f.blob, estado.cuerpo),
      tipo: f.blob.type,
      partesAntes: await partesGuardadas(e),
    }
    await f.limpiar()
    res.entera.partesDespues = await partesGuardadas(e)
  }

  // 2. Corte a mitad: la segunda llamada retoma por el trozo siguiente, no por el principio.
  {
    const { e, estado, m } = nuevo({ fallaEn: [3, 4] }) // el trozo 3 falla (y su reintento)
    let fallo = false
    try {
      await m.descargarEnTrozos(URL_FOTO)
    } catch {
      fallo = true
    }
    const guardadasTrasCorte = await partesGuardadas(e)
    const marca = estado.vistas.length
    const f = await m.descargarEnTrozos(URL_FOTO)
    res.corte = {
      fallo,
      guardadasTrasCorte, // 2 trozos + la ficha
      primeraPeticionAlRetomar: estado.vistas[marca].range,
      ifRangeAlRetomar: estado.vistas[marca].ifRange,
      peticionesAlRetomar: estado.vistas.length - marca,
      reanudada: f.reanudada,
      igual: await igual(f.blob, estado.cuerpo),
    }
    await f.limpiar()
  }

  // 3. Cambia la foto en el servidor entre el corte y el retomar: el servidor (If-Range) da la nueva entera.
  {
    const { e, estado, m } = nuevo({ fallaEn: [3, 4] })
    await m.descargarEnTrozos(URL_FOTO).catch(() => null)
    estado.cuerpo = foto(Math.round(1.1 * MB), 'B')
    estado.etag = '"v2"'
    const f = await m.descargarEnTrozos(URL_FOTO)
    res.cambioConIfRange = { igualALaNueva: await igual(f.blob, estado.cuerpo), mezcla: Buffer.from(await f.blob.arrayBuffer()).includes(Buffer.from('A')) }
    await f.limpiar()
    res.cambioConIfRange.partesDespues = await partesGuardadas(e)
  }

  // 4. Un servidor/proxy que NO respeta If-Range y da un trozo de la versión nueva: se tiran los viejos y se empieza de cero.
  {
    const { e, estado, m } = nuevo({ fallaEn: [3, 4], ignoraIfRange: true })
    await m.descargarEnTrozos(URL_FOTO).catch(() => null)
    estado.cuerpo = foto(Math.round(1.3 * MB), 'C')
    estado.etag = '"v3"'
    const marca = estado.vistas.length
    const f = await m.descargarEnTrozos(URL_FOTO)
    const buf = Buffer.from(await f.blob.arrayBuffer())
    res.cambioSinIfRange = {
      igualALaNueva: Buffer.compare(buf, estado.cuerpo) === 0,
      sinBytesDeLaVieja: !buf.includes(Buffer.from('A')),
      empezoDeCero: estado.vistas.slice(marca).some((v) => v.range === `bytes=0-${TROZO - 1}`),
    }
    await f.limpiar()
  }

  // 5. Un servidor sin Range (200 entera): vale con una sola petición.
  {
    const { estado, m } = nuevo({ sinRange: true })
    const f = await m.descargarEnTrozos(URL_FOTO)
    res.sinRange = { peticiones: estado.n, igual: await igual(f.blob, estado.cuerpo) }
  }

  // 6. Un trozo que llega más corto de lo que dice su Content-Range no se guarda como bueno: se reintenta ese trozo.
  {
    const { estado, m } = nuevo({ trozoCorto: 2 })
    const f = await m.descargarEnTrozos(URL_FOTO)
    res.trozoCorto = { peticiones: estado.n, igual: await igual(f.blob, estado.cuerpo) }
  }

  // 7. Un trozo guardado que se estropea: no cuadra con el total, se tira todo y no se da por buena.
  {
    const { e, estado, m } = nuevo({ fallaEn: [3, 4] })
    await m.descargarEnTrozos(URL_FOTO).catch(() => null)
    const cache = await e.caches.open('saga-foto-partes-v1')
    const clave = (await cache.keys()).map((k) => new URL(k.url).pathname).find((p) => p.endsWith('/0'))
    await cache.put(clave, new Response(Buffer.alloc(1000, 1)))
    let error = ''
    try {
      await m.descargarEnTrozos(URL_FOTO)
    } catch (x) {
      error = String(x.message)
    }
    res.estropeado = { error, partesDespues: await partesGuardadas(e), peticionesNuevas: estado.n }
  }

  // 8. Dos llamadas a la vez para la misma foto comparten la descarga (una sola ronda de peticiones).
  {
    const { estado, m } = nuevo()
    const [a, b] = await Promise.all([m.descargarEnTrozos(URL_FOTO), m.descargarEnTrozos(URL_FOTO)])
    res.compartida = { peticiones: estado.n, mismaFoto: a === b }
  }

  // 9. guardarFotoEntera la deja en la caché de fotos como un 200 normal, sin trozos sueltos, con su ETag.
  {
    const { e, estado } = nuevo()
    const fp = e.cargar('src/player/offline/fieldProofCache.ts')
    const cache = await e.caches.open('saga-field-proof-assets-v3.9.6')
    await fp.guardarFotoEntera(cache, URL_FOTO)
    const guardada = await cache.match(URL_FOTO)
    res.guardada = {
      estado: guardada.status,
      etag: guardada.headers.get('etag'),
      igual: Buffer.compare(Buffer.from(await guardada.arrayBuffer()), estado.cuerpo) === 0,
      partes: await partesGuardadas(e),
    }
    // La segunda vez, obtenerFotoEntera sale de la caché sin pedir nada.
    const marca = estado.n
    const blob = await fp.obtenerFotoEntera(URL_FOTO)
    res.guardada.sinPedir = estado.n === marca && blob.size === estado.cuerpo.length
  }

  // 10. Los trozos de fotos que ya no existen (o los de un móvil sin acceso) se limpian.
  {
    const { e, m } = nuevo({ fallaEn: [3, 4] })
    const fp = e.cargar('src/player/offline/fieldProofCache.ts')
    await m.descargarEnTrozos(URL_FOTO).catch(() => null)
    res.limpieza = { conTrozos: await partesGuardadas(e) > 0 }
    await fp.olvidarFotosRetiradas([{ id: 'p1', image_url: URL_FOTO }])
    res.limpieza.sigueSiLaFotoExiste = (await partesGuardadas(e)) > 0
    await fp.olvidarFotosRetiradas([{ id: 'otra', image_url: '/api/field-proofs/otra/image' }])
    res.limpieza.tiradaSiYaNoExiste = (await partesGuardadas(e)) === 0
  }

  console.log(JSON.stringify(res))
})().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error))
  process.exit(1)
})
