/**
 * Aligera la geometría de los personajes (assets_privados/avatares/Ch*.glb) sin tocar materiales, esqueleto ni imágenes.
 *
 *   node scripts/aligerar-cuerpos.mjs <carpeta de origen> <carpeta de destino>
 *
 * 23/12: de los 7,7 MB que baja la app, 5,7 eran estos diez cuerpos (~55 000 triángulos y normales a 16 bits para un
 * personaje que en la tienda mide 600 px). Aquí: menos triángulos con un error de forma acotado (`ERROR`, relativo a la
 * pieza: ~2 mm en el cuerpo), las normales en octaedro de 8 bits, y posiciones y UV sin los bits que no se ven.
 * Los vértices que quedan son de los de antes: pesos y huesos no cambian. Escribe con el mismo nombre base y su huella nueva.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

const [origen, destino] = process.argv.slice(2)
if (!origen || !destino) throw new Error('uso: aligerar-cuerpos.mjs <origen> <destino>')
const FRACCION = Number(process.env.FRACCION || 0.5)
const ERROR = Number(process.env.ERROR || 0.0015)
const MINIMO_INDICES = 9000 // las piezas pequeñas (ojos, pestañas) se quedan como están
const EXT = 'EXT_meshopt_compression'
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
mkdirSync(destino, { recursive: true })

const TIPOS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const PARTES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

function aligerar(d) {
  const largoJson = d.readUInt32LE(12)
  const j = JSON.parse(d.subarray(20, 20 + largoJson))
  const bin = d.subarray(28 + largoJson)
  const vistas = new Map()
  const vista = (i) => {
    if (!vistas.has(i)) {
      const e = j.bufferViews[i].extensions[EXT]
      const o = new Uint8Array(e.count * e.byteStride)
      MeshoptDecoder.decodeGltfBuffer(o, e.count, e.byteStride, bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.mode, e.filter)
      vistas.set(i, { o, paso: e.byteStride })
    }
    return vistas.get(i)
  }
  const leer = (i) => {
    const a = j.accessors[i]
    const { o, paso } = vista(a.bufferView)
    const T = TIPOS[a.componentType]
    const c = PARTES[a.type]
    const v = new T(a.count * c)
    for (let k = 0; k < a.count; k += 1) {
      const b = (a.byteOffset || 0) + k * paso
      v.set(new T(o.slice(b, b + c * T.BYTES_PER_ELEMENT).buffer), k * c)
    }
    return { v, c, n: a.count, T, a }
  }

  const nuevas = [] // { datos, ext, target }
  const poner = (indice, cambios, datos, count, byteStride, mode, filter) => {
    const a = j.accessors[indice]
    delete a.byteOffset
    Object.assign(a, cambios, { count, bufferView: -1 - nuevas.length })
    nuevas.push({ datos: Buffer.from(datos), ext: { byteStride, count, mode, ...(filter ? { filter } : {}) }, target: mode === 'TRIANGLES' ? 34963 : 34962 })
  }
  const usados = new Set()
  const cuenta = { antes: 0, despues: 0 }
  for (const malla of j.meshes) {
    for (const p of malla.primitives) {
      if (p.targets) throw new Error('con morphs no: ' + malla.name)
      for (const i of [p.indices, ...Object.values(p.attributes)]) {
        if (usados.has(i)) throw new Error('acceso compartido entre piezas: ' + malla.name)
        usados.add(i)
      }
      let indices = Uint32Array.from(leer(p.indices).v)
      cuenta.antes += indices.length / 3
      const at = Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, leer(i)]))
      const P = at.POSITION
      const N = at.NORMAL
      const U = at.TEXCOORD_0
      if (indices.length > MINIMO_INDICES) {
        const pos = Float32Array.from(P.v, (x) => x / 32767)
        const extra = new Float32Array(P.n * 5)
        for (let i = 0; i < P.n; i += 1) {
          for (let k = 0; k < 3; k += 1) extra[i * 5 + k] = N.v[i * 3 + k] / 32767
          extra[i * 5 + 3] = U.v[i * 2] / 65535
          extra[i * 5 + 4] = U.v[i * 2 + 1] / 65535
        }
        indices = MeshoptSimplifier.simplifyWithAttributes(
          indices, pos, 3, extra, 5, [0.5, 0.5, 0.5, 1, 1], null, Math.floor((indices.length * FRACCION) / 3) * 3, ERROR, ['LockBorder']
        )[0]
      }
      cuenta.despues += indices.length / 3
      const [nuevoDe, unicos] = MeshoptEncoder.reorderMesh(indices, true, false)
      if (unicos > 65535) throw new Error('demasiados vértices')
      const mover = (x, ancho, f) => {
        const o = new x.T(unicos * ancho)
        for (let i = 0; i < x.n; i += 1) {
          if (nuevoDe[i] === 0xffffffff) continue
          for (let k = 0; k < x.c; k += 1) o[nuevoDe[i] * ancho + k] = f ? f(x.v[i * x.c + k]) : x.v[i * x.c + k]
        }
        return o
      }
      const bytes = (t) => new Uint8Array(t.buffer)
      const codificar = (t, paso, modo = 'ATTRIBUTES') => MeshoptEncoder.encodeGltfBuffer(bytes(t), t.byteLength / paso, paso, modo)
      poner(p.indices, { componentType: 5123 }, codificar(Uint16Array.from(indices), 2, 'TRIANGLES'), indices.length, 2, 'TRIANGLES')
      for (const [nombre, x] of Object.entries(at)) {
        if (nombre === 'NORMAL') {
          const nf = new Float32Array(unicos * 4)
          for (let i = 0; i < x.n; i += 1) if (nuevoDe[i] !== 0xffffffff) for (let k = 0; k < 3; k += 1) nf[nuevoDe[i] * 4 + k] = x.v[i * 3 + k] / 32767
          const oct = MeshoptEncoder.encodeFilterOct(nf, unicos, 4, 8)
          poner(p.attributes.NORMAL, { componentType: 5120, normalized: true }, MeshoptEncoder.encodeGltfBuffer(oct, unicos, 4, 'ATTRIBUTES'), unicos, 4, 'ATTRIBUTES', 'OCTAHEDRAL')
          delete j.accessors[p.attributes.NORMAL].min
          delete j.accessors[p.attributes.NORMAL].max
          continue
        }
        const ancho = nombre === 'POSITION' ? 4 : x.c
        const paso = ancho * x.T.BYTES_PER_ELEMENT
        const redondeo =
          nombre === 'POSITION' ? (v) => Math.max(-32764, Math.min(32764, Math.round(v / 4) * 4)) // 14 bits: 0,1 mm
          : nombre.startsWith('TEXCOORD') ? (v) => Math.min(65520, Math.round(v / 16) * 16) // 12 bits: 1/8 de texel
          : null
        const o = mover(x, ancho, redondeo)
        const cambios = {}
        if (nombre === 'POSITION') {
          cambios.min = [0, 1, 2].map((k) => o.reduce((m, v, i) => (i % 4 === k && v < m ? v : m), 32767))
          cambios.max = [0, 1, 2].map((k) => o.reduce((m, v, i) => (i % 4 === k && v > m ? v : m), -32767))
        }
        poner(p.attributes[nombre], cambios, codificar(o, paso), unicos, paso, 'ATTRIBUTES')
      }
    }
  }

  // El binario nuevo: lo que no es geometría (imágenes, matrices del esqueleto) tal cual, y la geometría detrás.
  const enUso = new Set()
  for (const a of j.accessors) if (a.bufferView >= 0) enUso.add(a.bufferView)
  for (const g of j.images || []) enUso.add(g.bufferView)
  const trozos = []
  let largo = 0
  let sinComprimir = 0
  const meter = (b) => {
    const desde = largo
    const relleno = (4 - (b.length % 4)) % 4
    trozos.push(b, Buffer.alloc(relleno))
    largo += b.length + relleno
    return desde
  }
  const nuevoIndice = new Map()
  const bufferViews = []
  const conExtension = (v, ext, datos) => {
    v.buffer = 1
    v.byteOffset = sinComprimir
    v.byteLength = ext.count * ext.byteStride
    sinComprimir += Math.ceil(v.byteLength / 4) * 4
    v.extensions = { [EXT]: { buffer: 0, byteOffset: meter(datos), byteLength: datos.length, ...ext } }
    bufferViews.push(v)
  }
  j.bufferViews.forEach((v, i) => {
    if (!enUso.has(i)) return
    nuevoIndice.set(i, bufferViews.length)
    const e = v.extensions?.[EXT]
    if (e) {
      const { buffer: _b, byteOffset, byteLength, ...resto } = e
      conExtension(v, resto, bin.subarray(byteOffset, byteOffset + byteLength))
    } else {
      v.byteOffset = meter(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength))
      bufferViews.push(v)
    }
  })
  nuevas.forEach((n, i) => {
    nuevoIndice.set(-1 - i, bufferViews.length)
    conExtension({ ...(n.ext.mode === 'ATTRIBUTES' ? { byteStride: n.ext.byteStride } : {}), target: n.target }, n.ext, n.datos)
  })
  for (const a of j.accessors) if (a.bufferView !== undefined) a.bufferView = nuevoIndice.get(a.bufferView)
  for (const g of j.images || []) g.bufferView = nuevoIndice.get(g.bufferView)
  j.bufferViews = bufferViews
  j.buffers = [{ byteLength: largo }, { byteLength: sinComprimir, extensions: { [EXT]: { fallback: true } } }]

  let texto = Buffer.from(JSON.stringify(j))
  texto = Buffer.concat([texto, Buffer.alloc((4 - (texto.length % 4)) % 4, 0x20)])
  const cab = Buffer.alloc(20)
  cab.write('glTF', 0)
  cab.writeUInt32LE(2, 4)
  cab.writeUInt32LE(28 + texto.length + largo, 8)
  cab.writeUInt32LE(texto.length, 12)
  cab.write('JSON', 16)
  const cabBin = Buffer.alloc(8)
  cabBin.writeUInt32LE(largo, 0)
  cabBin.write('BIN\0', 4)
  return { glb: Buffer.concat([cab, texto, cabBin, ...trozos]), cuenta }
}

for (const n of readdirSync(origen).filter((f) => /^Ch\d+\.[0-9a-f]{8}\.glb$/.test(f))) {
  const antes = readFileSync(resolve(origen, n))
  const { glb, cuenta } = aligerar(antes)
  const nombre = process.env.MISMO_NOMBRE ? n : `${n.split('.')[0]}.${createHash('sha1').update(glb).digest('hex').slice(0, 8)}.glb`
  writeFileSync(resolve(destino, nombre), glb)
  console.log(nombre, `${antes.length >> 10} -> ${glb.length >> 10} KB`, `${cuenta.antes} -> ${cuenta.despues} triángulos`)
}
