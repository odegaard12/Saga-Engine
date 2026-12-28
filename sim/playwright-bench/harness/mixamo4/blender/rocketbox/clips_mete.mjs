// node clips_mete.mjs <anims.glb de antes> <clips.json> <salida.glb> : quita los clips que ya no se usan y mete los nuevos (int16 + meshopt). Se lanza desde frontend/
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const { MeshoptDecoder, MeshoptEncoder } = await import(pathToFileURL(createRequire(process.cwd() + '/x.js').resolve('meshoptimizer')).href)
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const [viejo, clips, sal] = process.argv.slice(2), d = readFileSync(viejo), n = d.readUInt32LE(12), j = JSON.parse(d.subarray(20, 20 + n)), bin = d.subarray(28 + n), EXT = 'EXT_meshopt_compression'
const T = { 5120: Int8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array }, P = { SCALAR: 1, VEC3: 3, VEC4: 4 }, V = new Map()
const vista = i => { if (!V.has(i)) { const e = j.bufferViews[i].extensions[EXT], o = new Uint8Array(e.count * e.byteStride); MeshoptDecoder.decodeGltfBuffer(o, e.count, e.byteStride, bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.mode, e.filter); V.set(i, [o, e.byteStride]) } return V.get(i) }
const leer = i => { const a = j.accessors[i], [o, s] = vista(a.bufferView), C = T[a.componentType], c = P[a.type], v = new Float32Array(a.count * c); for (let k = 0; k < a.count; k++) { const b = (a.byteOffset || 0) + k * s; v.set(new C(o.slice(b, b + c * C.BYTES_PER_ELEMENT).buffer), k * c) } if (a.normalized) for (let k = 0; k < v.length; k++) v[k] /= 32767; return v }
const N = JSON.parse(readFileSync(clips)), nuevos = new Set(Object.keys(N).map(x => x.split('@')[0]).concat('ge__happy_hand_gesture')), nodo = Object.fromEntries(j.nodes.map((x, i) => [x.name.replace('mixamorig:', ''), i]))
// dos bufferView: tiempos (f32) y giros (i16 ×4), más las posiciones de la cadera (f32 ×3)
const tm = [], qt = [], ps = [], AC = [], AN = [], cache = new Map()
const pon = (b, v, c) => { const o = b.length / c; for (const x of v) b.push(x); return o }
const tiempos = t => { const k = t.join(); if (!cache.has(k)) { AC.push({ bufferView: 0, byteOffset: pon(tm, t, 1) * 4, componentType: 5126, count: t.length, type: 'SCALAR', min: [Math.min(...t)], max: [Math.max(...t)] }); cache.set(k, AC.length - 1) } return cache.get(k) }
const giros = q => { AC.push({ bufferView: 1, byteOffset: pon(qt, q, 4) * 8, componentType: 5122, normalized: true, count: q.length / 4, type: 'VEC4' }); return AC.length - 1 }
for (const a of j.animations) { if (nuevos.has(a.name)) continue; const S = [], C = []
  for (const c of a.channels) { const s = a.samplers[c.sampler], v = leer(s.output); let o
    if (c.target.path === 'rotation') o = giros(Array.from(v, x => Math.round(Math.max(-1, Math.min(1, x)) * 32767)))
    else { AC.push({ bufferView: 2, byteOffset: pon(ps, v, 3) * 12, componentType: 5126, count: v.length / 3, type: 'VEC3' }); o = AC.length - 1 }
    S.push({ input: tiempos(Array.from(leer(s.input))), output: o, interpolation: 'LINEAR' }); C.push({ sampler: S.length - 1, target: { node: c.target.node, path: c.target.path } }) }
  AN.push({ name: a.name, samplers: S, channels: C }) }
for (const [name, H] of Object.entries(N)) { const S = [], C = []; for (const [h, { t, q, p }] of Object.entries(H)) { const inn = tiempos(t); if (q) { S.push({ input: inn, output: giros(q), interpolation: 'LINEAR' }); C.push({ sampler: S.length - 1, target: { node: nodo[h], path: 'rotation' } }) }
    if (p) { AC.push({ bufferView: 2, byteOffset: pon(ps, p, 3) * 12, componentType: 5126, count: p.length / 3, type: 'VEC3' }); S.push({ input: inn, output: AC.length - 1, interpolation: 'LINEAR' }); C.push({ sampler: S.length - 1, target: { node: nodo.Hips, path: 'translation' } }) } }
  AN.push({ name, samplers: S, channels: C }) }
const crudo = [[new Float32Array(tm), 4], [new Int16Array(qt), 8], [new Float32Array(ps), 12]], BV = [], tro = []; let l = 0, l2 = 0
for (const [a, s] of crudo) { const u = new Uint8Array(a.buffer), e = Buffer.from(MeshoptEncoder.encodeGltfBuffer(u, u.length / s, s, 'ATTRIBUTES')); BV.push({ buffer: 1, byteOffset: l2, byteLength: u.length, extensions: { [EXT]: { buffer: 0, byteOffset: l, byteLength: e.length, byteStride: s, mode: 'ATTRIBUTES', count: u.length / s } } }); tro.push(e, Buffer.alloc((4 - e.length % 4) % 4)); l += e.length + (4 - e.length % 4) % 4; l2 += u.length }
const J = { ...j, asset: { ...j.asset, copyright: 'Movimientos @m y @f y ge__dismissing_gesture: Microsoft Rocketbox (c) 2020 Microsoft, licencia MIT' }, accessors: AC, bufferViews: BV, animations: AN, buffers: [{ byteLength: l }, { byteLength: l2, extensions: { [EXT]: { fallback: true } } }] }
let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const b = Buffer.concat(tro), h = Buffer.alloc(20), h2 = Buffer.alloc(8)
h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + b.length, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16); h2.writeUInt32LE(b.length, 0); h2.write('BIN\0', 4)
writeFileSync(sal, Buffer.concat([h, js, h2, b])); console.log(sal, 28 + js.length + b.length, 'bytes', AN.map(a => a.name).join(' '))
